import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { aspect } from "./aspect";

let directory: string;
let path: string;

beforeEach(async () => {
	directory = await mkdtemp(join(tmpdir(), "gallery-aspect-"));
	path = join(directory, "photo.thumb");
});
afterEach(() => rm(directory, { recursive: true, force: true }));

function jpeg(width: number, height: number, marker = 0xc0) {
	return Buffer.from([
		0xff, 0xd8,
		// marker-like bytes inside a comment must be skipped.
		0xff, 0xfe, 0, 5, 0xff, 0xc0, 0,
		0xff, marker, 0, 17, 8, height >> 8, height & 255, width >> 8, width & 255,
		3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1,
	]);
}

test("reads landscape and portrait dimensions, caching immutable thumbnails", async () => {
	await writeFile(path, jpeg(640, 360));
	expect(aspect(path)).toBe(16 / 9);
	await unlink(path);
	expect(aspect(path)).toBe(16 / 9);
	const portrait = join(directory, "portrait.thumb");
	await writeFile(portrait, jpeg(320, 640, 0xc2));
	expect(aspect(portrait)).toBe(0.5);
});

test("missing, malformed and truncated thumbnails fall back without poisoning the cache", async () => {
	expect(aspect(path)).toBe(1);
	for (const invalid of [Buffer.from("bad"), jpeg(0, 480), jpeg(640, 0), jpeg(640, 480).subarray(0, 20)]) {
		await writeFile(path, invalid);
		expect(aspect(path)).toBe(1);
	}
	await writeFile(path, jpeg(640, 480));
	expect(aspect(path)).toBe(4 / 3);
});

test("does not scan past the bounded header", async () => {
	const metadata = Buffer.alloc(4096);
	metadata.set([0xff, 0xd8, 0xff, 0xe1, 0x0f, 0xfc]);
	await writeFile(path, Buffer.concat([metadata, jpeg(640, 360).subarray(2)]));
	expect(aspect(path)).toBe(1);
});
