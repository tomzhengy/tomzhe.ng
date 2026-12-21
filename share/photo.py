# /// script
# requires-python = ">=3.12,<3.13"
# dependencies = ["pillow==13.0.0", "pillow-heif==1.9.0", "rawpy==0.28.0"]
# ///
import io
import json
import sys
from datetime import datetime

from PIL import Image, ImageCms, ImageOps
from PIL.ExifTags import IFD, Base
from pillow_heif import register_heif_opener

register_heif_opener(
    thumbnails=False, depth_images=False, aux_images=False, decode_threads=2
)
formats = ("JPEG", "PNG", "WEBP", "HEIF", "AVIF", "GIF", "TIFF")
max_pixels = 64_000_000


def capture_time(exif):
    try:
        camera = exif.get_ifd(IFD.Exif)
        stamp = camera.get(Base.DateTimeOriginal) or exif.get(Base.DateTimeOriginal)
        if not stamp:
            return None
        offset = camera.get(Base.OffsetTimeOriginal, "")
        # a camera without a timezone is interpreted in the host's local time.
        date = datetime.strptime(
            stamp + offset, "%Y:%m:%d %H:%M:%S" + ("%z" if offset else "")
        )
        return int(date.timestamp() * 1000)
    except (ValueError, TypeError, OverflowError, OSError):
        return None


def develop_raw(path):
    import rawpy

    with rawpy.imread(path) as raw:
        sizes = raw.sizes
        width, height = sizes.width, sizes.height
        if sizes.flip & 4:
            width, height = height, width
        stamp = raw.other.timestamp
        taken = int(stamp.timestamp() * 1000) if stamp else None
        if sizes.raw_width * sizes.raw_height <= max_pixels:
            try:
                # libraw handles camera rotation and converts sensor data to srgb.
                pixels = raw.postprocess(
                    use_camera_wb=True, half_size=max(width, height) >= 4096
                )
                return Image.fromarray(pixels), width, height, taken or None
            except rawpy.LibRawError:
                pass
        # use the camera jpeg if the sensor frame is too large or cannot be developed.
        embedded = raw.extract_thumb()
        if embedded.format != rawpy.ThumbFormat.JPEG:
            raise ValueError("no embedded jpeg")
        image = Image.open(io.BytesIO(embedded.data), formats=("JPEG",))
        if Base.Orientation not in image.getexif():
            image.getexif()[Base.Orientation] = {3: 3, 5: 8, 6: 6}.get(sizes.flip, 1)
        return image, width, height, taken or None


def photo(path, thumb, preview, kind="photo"):
    if kind == "raw":
        source, width, height, taken = develop_raw(path)
    else:
        source = Image.open(path, formats=formats)
    with source:
        if source.width * source.height > max_pixels:
            raise ValueError("image too large")
        if kind != "raw":
            width, height = source.size
            exif = source.getexif()
            taken = capture_time(exif)
            # pillow already reports oriented dimensions for tiffs.
            if source.format != "TIFF" and exif.get(Base.Orientation) in (5, 6, 7, 8):
                width, height = height, width
        source.thumbnail((2048, 2048), Image.Resampling.LANCZOS)
        ImageOps.exif_transpose(source, in_place=True)
        image = source.convert("RGB")
        if profile := source.info.get("icc_profile"):
            # convert wide-gamut phone photos to srgb for browsers.
            try:
                ImageCms.profileToProfile(
                    image,
                    io.BytesIO(profile),
                    ImageCms.createProfile("sRGB"),
                    inPlace=True,
                )
            except ImageCms.PyCMSError:
                pass
        if source.has_transparency_data:
            image.paste(
                "white",
                (0, 0, *image.size),
                source.convert("RGBA").getchannel("A").point(lambda a: 255 - a),
            )
        image.info.clear()
        image.save(preview, "JPEG", quality=87, progressive=True)
        image.thumbnail((640, 640), Image.Resampling.LANCZOS)
        image.save(thumb, "JPEG", quality=81)
        return {"width": width, "height": height, "duration": None, "takenAt": taken}


if __name__ == "__main__":
    print(json.dumps(photo(*sys.argv[1:])))
