# /// script
# requires-python = ">=3.12,<3.13"
# dependencies = ["opencv-python-headless==4.13.0.92", "numpy==2.5.5"]
# ///

import unittest
from unittest.mock import patch

import numpy as np

import suggest


def outfit(x, color):
    image = np.full((280, 360, 3), 220, dtype=np.uint8)
    image[52:108, x - 25 : x + 25] = 45
    image[110:168, x - 35 : x + 35] = color
    return image


class Suggestions(unittest.TestCase):
    @patch("suggest.Path.is_file", return_value=False)
    @patch("suggest.cv2.imread", return_value=None)
    def test_trimmed_preview_uses_sibling_thumbnail(self, read, _exists):
        photos = [{"id": "one", "path": "one.preview", "tagged": False}]
        self.assertEqual(suggest.rank(photos, None, None, None), [])
        read.assert_called_once_with("one.thumb")

    @patch("suggest.detections")
    @patch("suggest.cv2.imread")
    def test_profiles_and_back_views(self, read, detect):
        samples = {
            "known": (100, 0.77, "blue"),
            "weak": (180, 0.36, "red"),
            "profile": (180, 0.38, "blue"),
            "back": (240, None, "blue"),
            "different": (260, None, "red"),
            "face": (120, 0.48, "red"),
        }
        photos = [
            {"id": name, "path": name, "tagged": name == "known"} for name in samples
        ]
        read.side_effect = [
            outfit(x, (255, 0, 0) if color == "blue" else (0, 0, 255))
            for x, _, color in samples.values()
        ]
        detect.side_effect = [
            [(score, 0.70, (x / 360, 80 / 280, 40 / 360, 40 / 280))] if score else []
            for x, score, _ in samples.values()
        ]
        result = suggest.rank(photos, None, None, None)
        self.assertEqual(result, ["face", "profile", "back"])


if __name__ == "__main__":
    unittest.main()
