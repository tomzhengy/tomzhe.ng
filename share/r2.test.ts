import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

async function load(path?: string) {
	const previous = process.env.GALLERY_R2_CONFIG;
	try {
		if (path) process.env.GALLERY_R2_CONFIG = path;
		else delete process.env.GALLERY_R2_CONFIG;
		const module = `./r2.ts?test=${crypto.randomUUID()}`;
		return ((await import(module)) as typeof import("./r2")).r2;
	} finally {
		if (previous === undefined) delete process.env.GALLERY_R2_CONFIG;
		else process.env.GALLERY_R2_CONFIG = previous;
	}
}

test("unconfigured galleries need no storage credentials", async () => {
	expect(await load()).toBeUndefined();
});

test("private storage verifies uploads and reads lazily through a local s3 endpoint", async () => {
	const dir = await mkdtemp(join(tmpdir(), "gallery-r2-"));
	const parts: Uint8Array[] = [];
	let object = Buffer.alloc(0);
	let gets = 0;
	let wrongSize = false;
	let type = "";
	let disposition = "";
	const server = Bun.serve({
		hostname: "127.0.0.1", port: 0,
		async fetch(req) {
			const { pathname, searchParams } = new URL(req.url);
			if (pathname !== "/private/originals/item") return new Response(null, { status: 404 });
			if (!req.headers.has("authorization") && !searchParams.has("X-Amz-Signature")) {
				return new Response(null, { status: 403 });
			}
			if (req.method === "POST" && searchParams.has("uploads")) {
				type = req.headers.get("content-type") ?? "";
				disposition = req.headers.get("content-disposition") ?? "";
				return new Response("<InitiateMultipartUploadResult><UploadId>abc</UploadId></InitiateMultipartUploadResult>");
			}
			if (req.method === "PUT") {
				const part = Number(searchParams.get("partNumber"));
				if (part) {
					// hold the network open until both upload slots fill.
					await Bun.sleep(150);
					parts[part - 1] = await req.bytes();
				}
				else {
					object = Buffer.from(await req.bytes());
					type = req.headers.get("content-type") ?? "";
				}
				return new Response(null, { headers: { ETag: `"etag-${part}"` } });
			}
			if (req.method === "POST" && searchParams.get("uploadId") === "abc") {
				object = Buffer.concat(parts);
				return new Response('<CompleteMultipartUploadResult><ETag>"ok"</ETag></CompleteMultipartUploadResult>');
			}
			if (req.method === "HEAD") {
				return new Response(null, { headers: { "content-length": String(object.length + Number(wrongSize)) } });
			}
			gets++;
			return new Response(object);
		},
	});
	try {
		const config = join(dir, "config.json");
		const source = join(dir, "upload");
		await Bun.write(config, "{}");
		await expect(load(config)).rejects.toThrow("Incomplete");
		await Bun.write(config, JSON.stringify({
			endpoint: server.url.origin, bucket: "private", accessKeyId: "fake", secretAccessKey: "local-only",
		}));
		const r2 = (await load(config))!;
		const key = "originals/item";
		await Bun.write(source, "photo");
		await r2.upload(key, source, "image/jpeg");
		expect(type).toBe("image/jpeg");
		const stream = r2.stream(key);
		await Bun.sleep(20);
		expect(gets).toBe(0);
		expect(await Bun.readableStreamToText(stream)).toBe("photo");
		expect(gets).toBe(1);
		const url = new URL(r2.presign(key));
		expect(url.origin).toBe(server.url.origin);
		expect(url.searchParams.get("X-Amz-Expires")).toBe("60");
		expect(await (await fetch(url)).text()).toBe("photo");
		const display = new URL(await r2.inlinePhoto("item", "image/png", 300));
		expect(display.pathname).toBe("/private/originals/item");
		expect(display.searchParams.get("response-content-type")).toBe("image/png");
		expect(display.searchParams.get("response-content-disposition")).toBe("inline");
		expect(display.searchParams.get("X-Amz-Expires")).toBe("300");
		expect(display.searchParams.has("X-Amz-Signature")).toBe(true);
		expect(await (await fetch(display)).text()).toBe("photo");

		const partSize = 16 * 1024 * 1024;
		const video = Buffer.alloc(4 * partSize + 128, 3);
		video.fill(5, video.length - 128);
		await Bun.write(source, video);
		await r2.upload(key, source, "video/mp4", "attachment");
		expect(type).toBe("video/mp4");
		expect(disposition).toBe("attachment");
		expect(parts.map(p => p.length)).toEqual([partSize, partSize, partSize, partSize, 128]);
		expect(object.equals(video)).toBe(true);

		wrongSize = true;
		await Bun.write(source, "keep me");
		await expect(r2.upload(key, source, "image/jpeg")).rejects.toThrow("size mismatch");
		expect(await Bun.file(source).text()).toBe("keep me");
	} finally {
		server.stop(true);
		await rm(dir, { recursive: true, force: true });
	}
});
