import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { archive } from "./archive";

let dir: string;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "gallery-zip-"));
});

afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
});

test("zip64 preserves local and remote originals and gives unsafe or duplicate filenames unique flat paths", async () => {
	const names = ["../../IMG.jpg", "img (2).jpg", "C:\\photos\\img.jpg", "..", "CON.mov"];
	const originals = names.map((_, i) => new Uint8Array(250_000).fill(i));
	const opened: number[] = [];
	const files = await Promise.all(names.map(async (name, i) => {
		if (i % 2) {
			const open = () => {
				opened.push(i);
				return new Blob([originals[i]]).stream();
			};
			return { name, open };
		}
		const path = join(dir, String(i));
		await Bun.write(path, originals[i]);
		return { name, path };
	}));
	const stream = archive(files);
	expect(opened).toEqual([]);
	const data = Buffer.from(await new Response(stream).arrayBuffer());
	expect(opened).toEqual([1, 3]);
	expect(data.includes(Buffer.from("PK\x06\x06"))).toBe(true);
	const zip = join(dir, "trip.zip");
	await Bun.write(zip, data);
	const out = join(dir, "out");
	const result = Bun.spawnSync(["unzip", "-qq", zip, "-d", out]);
	expect(result.exitCode).toBe(0);
	const expected = ["IMG.jpg", "img (2).jpg", "img (3).jpg", "file", "_CON.mov"];
	expect((await readdir(out)).sort()).toEqual([...expected].sort());
	for (const [i, name] of expected.entries()) {
		expect(await Bun.file(join(out, name)).bytes()).toEqual(originals[i]);
	}
});

test("an unreadable original fails the response", async () => {
	const stream = archive([{ name: "gone.jpg", path: join(dir, "missing") }]);
	await expect(new Response(stream).arrayBuffer()).rejects.toThrow();
});

test("remote failures when opening or reading an original abort the response", async () => {
	for (const open of [
		() => { throw new Error("no access"); },
		() => new ReadableStream<Uint8Array>({ pull(controller) { controller.error(new Error("interrupted")); } }),
	]) {
		const stream = archive([{ name: "remote.jpg", open }]);
		await expect(new Response(stream).arrayBuffer()).rejects.toThrow();
	}
});

test("canceling the download cancels an active remote read and skips subsequent files", async () => {
	const canceled = Promise.withResolvers<void>();
	let opened = 0;
	const open = () => {
		opened++;
		return new ReadableStream<Uint8Array>({ cancel: () => canceled.resolve() });
	};
	const reader = archive([{ name: "first.mov", open }, { name: "second.mov", open }]).getReader();
	await reader.read();
	await reader.cancel();
	await canceled.promise;
	expect(opened).toBe(1);
});

test("the client can cancel before later originals are opened", async () => {
	const path = join(dir, "video");
	await Bun.write(path, new Uint8Array(2_000_000));
	const reader = archive([{ name: "clip.mov", path }, { name: "next.jpg", path: path + "2" }]).getReader();
	const first = await reader.read();
	expect(first.value!.length).toBeLessThan(2_000_000);
	await reader.cancel();
	expect((await reader.read()).done).toBe(true);
});
