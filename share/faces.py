# /// script
# requires-python = ">=3.12,<3.13"
# dependencies = ["opencv-python-headless==4.13.0.92", "numpy==2.5.5"]
# ///

import hashlib
import json
import math
import sys
import urllib.request
import uuid
from pathlib import Path

import cv2
import numpy as np

# opencv zoo: yunet (mit) and sface (apache-2.0), pinned by revision and digest.
REVISION = "48b10fa505aeb51fbd127fc60a5c660040e823b7"
CACHE = Path.home() / ".cache" / "tomzhe.ng" / REVISION


def model(name, digest):
    path = CACHE / name
    if path.exists() and hashlib.sha256(path.read_bytes()).hexdigest() == digest:
        return str(path)
    CACHE.mkdir(parents=True, exist_ok=True)
    folder = name.rsplit("_", 1)[0]
    url = f"https://media.githubusercontent.com/media/opencv/opencv_zoo/{REVISION}/models/{folder}/{name}"
    with urllib.request.urlopen(url, timeout=45) as response:
        data = response.read(40_000_000)
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError(f"invalid model checksum for {name}")
    temporary = CACHE / uuid.uuid4().hex
    temporary.write_bytes(data)
    temporary.replace(path)
    return str(path)


def frames(path, kind):
    if kind == "photo":
        image = cv2.imread(path)
        if image is None:
            raise ValueError("cannot decode photo preview")
        yield image
        return
    if kind != "video":
        raise ValueError("unexpected media type")
    video = cv2.VideoCapture(path, cv2.CAP_FFMPEG)
    try:
        total = int(video.get(cv2.CAP_PROP_FRAME_COUNT))
        fps = video.get(cv2.CAP_PROP_FPS)
        if total <= 0 or fps <= 0:
            raise ValueError("invalid video preview")
        # sample at two-second intervals, spreading the budget over long clips.
        samples = min(90, math.ceil(total / fps / 2))
        decoded = False
        for index in range(samples):
            video.set(cv2.CAP_PROP_POS_FRAMES, int((index + 0.5) * total / samples))
            ok, image = video.read()
            if ok:
                decoded = True
                yield image
        if not decoded:
            raise ValueError("cannot decode video preview")
    finally:
        video.release()


def detect(path, kind, output, detector, recognizer):
    groups = []
    limit = 1440 if kind == "photo" else 960
    for image in frames(path, kind):
        scale = limit / max(image.shape[:2])
        if scale < 1:
            image = cv2.resize(
                image, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA
            )
        detector.setInputSize((image.shape[1], image.shape[0]))
        _, faces = detector.detect(image)
        if faces is None:
            continue
        # two people in a single frame must never collapse to the same group.
        available = set(range(len(groups)))
        for face in faces:
            if min(face[2:4]) < 32:
                continue
            crop = recognizer.alignCrop(image, face)
            feature = recognizer.feature(crop).flatten()
            feature /= np.linalg.norm(feature)
            best = max(available, key=lambda i: feature @ groups[i][0], default=None)
            if best is None or feature @ groups[best][0] < 0.40:
                groups.append((feature, face[-1], crop))
            else:
                available.remove(best)
                if face[-1] > groups[best][1]:
                    groups[best] = (feature, face[-1], crop)

    output.mkdir(mode=0o700, parents=True, exist_ok=True)
    result = []
    for feature, _, crop in groups:
        name = f"{uuid.uuid4()}.jpg"
        if not cv2.imwrite(str(output / name), crop):
            raise OSError("could not save face thumbnail")
        result.append({"embedding": feature.tolist(), "file": name})
    return result


if __name__ == "__main__":
    cv2.setNumThreads(2)
    yunet = model(
        "face_detection_yunet_2023mar.onnx",
        "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4",
    )
    sface = model(
        "face_recognition_sface_2021dec.onnx",
        "0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79",
    )
    detector = cv2.FaceDetectorYN.create(yunet, "", (320, 320), 0.87)
    recognizer = cv2.FaceRecognizerSF.create(sface, "")
    if sys.argv[1:] != ["--setup"]:
        path, kind, output = sys.argv[1:]
        print(
            json.dumps(
                detect(path, kind, Path(output), detector, recognizer), allow_nan=False
            )
        )
