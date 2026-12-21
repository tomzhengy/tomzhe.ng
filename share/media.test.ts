import { afterEach, beforeEach, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { processMedia } from "./media";
import { mediaFormat } from "./formats";

let dir: string, input: string, thumb: string, preview: string;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "share-media-"));
	input = join(dir, "source");
	thumb = join(dir, "thumb");
	preview = join(dir, "preview");
});
afterEach(async () => rm(dir, { recursive: true, force: true }));

function probe(path: string) {
	const json = execFileSync("ffprobe", [
		"-v", "error", "-of", "json", "-show_entries",
		"stream=width,height,codec_name,color_transfer:format_tags", path,
	]);
	return JSON.parse(json.toString());
}

test("rotated jpeg and portrait heic keep originals and produce upright jpegs", async () => {
	const jpeg = join(dir, "test.jpg");
	execFileSync("uv", ["run", "--python", "3.12", "--with", "pillow==13.0.0,pillow-heif==1.9.0", "python", "-c", `
import sys
from PIL import Image
from pillow_heif import register_heif_opener
register_heif_opener()
exif = Image.Exif()
exif[34665] = {36867: "2024:01:02 03:04:05", 36881: "-08:00"}
Image.new("RGB", (512, 1024), "red").save(sys.argv[2], "HEIF", exif=exif)
exif[274] = 6
Image.new("RGB", (1024, 512), "red").save(sys.argv[1], exif=exif)
`, jpeg, input]);
	for (const file of [jpeg, input]) {
		const original = await Bun.file(file).bytes();
		expect(await processMedia(file, thumb, preview, "photo")).toEqual({
			width: 512, height: 1024, duration: null, takenAt: Date.parse("2024-01-02T11:04:05Z"),
		});
		expect(await Bun.file(file).bytes()).toEqual(original);
		expect(probe(thumb).streams[0]).toMatchObject({ codec_name: "mjpeg", width: 320, height: 640 });
		expect(probe(preview).streams[0]).toMatchObject({ codec_name: "mjpeg", width: 512, height: 1024 });
		expect(Buffer.from(await Bun.file(preview).bytes()).includes("Exif")).toBe(false);
	}
}, 20000);

test("rotated hdr mov becomes a browser-ready mp4 and jpeg without location data", async () => {
	const clip = join(dir, "clip.mov");
	execFileSync("ffmpeg", [
		"-v", "error", "-f", "lavfi", "-i", "testsrc2=s=720x408:r=30",
		"-f", "lavfi", "-i", "sine=frequency=330", "-t", "1",
		"-c:v", "libx265", "-preset", "ultrafast", "-pix_fmt", "yuv420p10le", "-tag:v", "hvc1",
		"-x265-params", "log-level=error:pools=2:colorprim=bt2020:transfer=arib-std-b67:colormatrix=bt2020nc",
		"-c:a", "aac", clip,
	]);
	execFileSync("ffmpeg", [
		"-v", "error", "-display_rotation", "90", "-i", clip, "-metadata", "location=+01+002/",
		"-metadata", "creation_time=2025-05-02T01:01:01Z", "-c", "copy", "-f", "mov", input,
	]);
	expect(probe(input).streams[0].color_transfer).toBe("arib-std-b67");
	const original = await Bun.file(input).bytes();
	await expect(processMedia(input, thumb, preview, "video", 1024)).rejects.toThrow();
	expect(await Bun.file(preview).exists()).toBe(false);
	const info = await processMedia(input, thumb, preview, "video");
	expect(info).toMatchObject({
		width: 408, height: 720, takenAt: Date.parse("2025-05-02T01:01:01Z"),
	});
	expect(info.duration).toBeCloseTo(1, 1);
	expect(await Bun.file(input).bytes()).toEqual(original);
	const { streams, format } = probe(preview);
	expect(streams[0]).toMatchObject({ codec_name: "h264", width: 408, height: 720, color_transfer: "bt709" });
	expect(streams[1].codec_name).toBe("aac");
	expect(format.tags.location).toBeUndefined();
	expect(probe(thumb).streams[0]).toMatchObject({ codec_name: "mjpeg", height: 640 });
}, 20000);

test("raw and edited versions of the same photo stay separate", () => {
	for (const ext of ["raw", "DNG", "CR2", "Cr3", "NEF", "arw", "rw2", "raf", "orf", "pef"])
		expect(mediaFormat({ name: "park." + ext, kind: "photo" })).toBe("raw");
	for (const ext of ["jpg", "heic", "png", "avif", "tiff"])
		expect(mediaFormat({ name: "park.raw." + ext, kind: "photo" })).toBe("photo");
	expect(mediaFormat({ name: "park.raw.mov", kind: "video" })).toBe("video");
});

test("bad inputs leave no derivatives", async () => {
	await Bun.write(input, "not a photo or video");
	for (const kind of ["photo", "raw", "video"] as const) {
		await expect(processMedia(input, thumb, preview, kind)).rejects.toThrow();
	}
	expect(await readdir(dir)).toEqual(["source"]);
});
