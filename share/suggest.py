# /// script
# requires-python = ">=3.12,<3.13"
# dependencies = ["opencv-python-headless==4.13.0.92", "numpy==2.5.5"]
# ///

import json
import sys
from pathlib import Path

import cv2
import numpy as np

from faces import CACHE


def resize(image, edge):
    scale = min(1, edge / max(image.shape[:2]))
    return cv2.resize(image, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)


def detections(image, detector, recognizer, targets, tagged):
    # lower-confidence profile detections are only used for human review.
    if max(image.shape[:2]) <= 640:
        # on small thumbnails, vary scale and view direction for partial profiles.
        views = ((640, False), (960, False), (384, True), (576, True))
    else:
        views = (
            ((896, False), (1440, False))
            if tagged
            else ((768, False), (896, False), (1280, False))
        )
    for edge, mirrored in views:
        scale = min(1.5, edge / max(image.shape[:2]))
        view = cv2.resize(image, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
        if mirrored:
            view = cv2.flip(view, 1)
        h, w = view.shape[:2]
        detector.setInputSize((w, h))
        _, faces = detector.detect(view)
        for face in () if faces is None else faces[:12]:
            x, y, width, height = face[:4]
            if min(width, height) < 20:
                continue
            crop = recognizer.alignCrop(view, face)
            feature = recognizer.feature(crop).flatten()
            feature /= max(np.linalg.norm(feature), 1e-8)
            score = float((targets @ feature).max())
            if mirrored:
                x = w - x - width
            yield (
                score,
                face[-1],
                ((x + width / 2) / w, (y + height / 2) / h, width / w, height / h),
            )


def colors(image):
    lab = cv2.cvtColor(resize(image, 384), cv2.COLOR_BGR2LAB)
    # include highly saturated clothing in the outer histogram bins.
    np.clip(lab[:, :, 1:], 80, 175, out=lab[:, :, 1:])
    return lab


def appearance(lab, box):
    # compare head and upper clothing independently to discount the background.
    h, w = lab.shape[:2]
    cx, cy, width, height = box
    x, y, dx, dy = cx * w, cy * h, width * w, height * h
    if y + 1.7 * dy > h or dx < 5 or dy < 5:
        return None
    patches = []
    for offset, half_width, half_height in [(0, 0.75, 0.65), (1.5, 0.90, 0.625)]:
        center = y + offset * dy
        region = lab[
            max(0, int(center - half_height * dy)) : int(center + half_height * dy),
            max(0, int(x - half_width * dx)) : int(x + half_width * dx),
        ]
        if not region.size:
            return None
        hist = cv2.calcHist(
            [region], [0, 1, 2], None, [10, 12, 12], [0, 256, 80, 176, 80, 176]
        )
        patches.append(np.sqrt(hist.ravel() / max(hist.sum(), 1)))
    return np.array(patches)


def back_score(lab, reference):
    descriptor, template = reference
    # search a few scales for the same head-over-shirt pattern without a face.
    # template correlation proposes locations; histogram overlap verifies both parts.
    best = 0
    h, w = lab.shape[:2]
    for scale in (0.75, 1, 1.3):
        tw, th = int(template.shape[1] * scale), int(template.shape[0] * scale)
        if tw > w or th > h:
            continue
        patch = cv2.resize(template, (tw, th))
        _, correlation, _, (left, top) = cv2.minMaxLoc(
            cv2.matchTemplate(lab, patch, cv2.TM_CCOEFF_NORMED)
        )
        if correlation < 0.5:
            continue
        proposal = (
            (left + tw * 0.5) / w,
            (top + th * 0.25) / h,
            tw / (1.6 * w),
            th / (2.8 * h),
        )
        observed = appearance(lab, proposal)
        if observed is not None:
            head, shirt = (descriptor * observed).sum(axis=1)
            if shirt >= 0.78 and head >= 0.62:
                best = max(best, 0.55 * shirt + 0.25 * head + 0.20 * correlation)
    return best


def rank(photos, targets, detector, recognizer):
    def scan(photo):
        path = Path(photo["path"])
        if path.suffix == ".preview" and not path.is_file():
            path = path.with_suffix(".thumb")
        image = cv2.imread(str(path))
        if image is None or min(image.shape[:2]) < 32:
            return None, []
        return colors(image), list(
            detections(image, detector, recognizer, targets, photo["tagged"])
        )

    references = []
    for photo in photos:
        if not photo["tagged"]:
            continue
        lab, faces = scan(photo)
        if not faces:
            continue
        score, _, box = max(faces, key=lambda face: face[0])
        descriptor = appearance(lab, box)
        if score < 0.45 or descriptor is None:
            continue
        h, w = lab.shape[:2]
        x, y, dx, dy = box
        template = cv2.getRectSubPix(
            lab, (int(dx * w * 1.6), int(dy * h * 2.8)), (x * w, (y + 0.7 * dy) * h)
        )
        references.append((descriptor, template))

    scores = []
    for photo in photos:
        if photo["tagged"]:
            continue
        lab, faces = scan(photo)
        if lab is None:
            continue
        best = 0
        for score, confidence, box in faces:
            if score < 0.35:
                continue
            observed = appearance(lab, box)
            shirt = (
                max((float(desc[1] @ observed[1]) for desc, _ in references), default=0)
                if observed is not None
                else 0
            )
            # require corroborating clothing for the less convincing profiles.
            if score >= 0.42 or (score >= 0.40 and shirt >= 0.55) or shirt >= 0.70:
                best = max(best, score + 0.06 * confidence + 0.08 * shirt)
        if not best:
            best = 0.4 * max((back_score(lab, ref) for ref in references), default=0)
        if best:
            scores.append((best, photo["id"]))
    return [item for _, item in sorted(scores, reverse=True)]


if __name__ == "__main__":
    cv2.setNumThreads(2)
    request = json.load(sys.stdin)
    detector = cv2.FaceDetectorYN.create(
        str(CACHE / "face_detection_yunet_2023mar.onnx"), "", (320, 320), 0.40
    )
    recognizer = cv2.FaceRecognizerSF.create(
        str(CACHE / "face_recognition_sface_2021dec.onnx"), ""
    )
    print(
        json.dumps(
            rank(
                request["photos"],
                np.asarray(request["embeddings"], dtype=np.float32),
                detector,
                recognizer,
            )
        )
    )
