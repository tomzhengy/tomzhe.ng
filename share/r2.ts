import { readFileSync } from "node:fs";

function storage(configPath: string) {
	let config;
	try {
		config = JSON.parse(readFileSync(configPath, "utf8"));
	} catch {
		// malformed json errors can contain credential fragments.
		throw new Error("Unable to read gallery R2 configuration");
	}
	const { endpoint, accessKeyId, secretAccessKey, bucket } = config ?? {};
	if (![endpoint, accessKeyId, secretAccessKey, bucket].every(value => typeof value === "string" && value.trim())) {
		throw new Error("Incomplete gallery R2 configuration");
	}
	const client = new Bun.S3Client({
		endpoint, accessKeyId, secretAccessKey, bucket, region: "auto",
		partSize: 16 * 1024 * 1024, queueSize: 2, retry: 3,
	});

	return {
		origin: new URL(endpoint).origin,
		async remove(key: string) {
			await client.delete(key);
		},
		async upload(key: string, localPath: string, contentType: string, contentDisposition?: string): Promise<void> {
			const source = Bun.file(localPath);
			const { size } = await source.stat();
			// bun streams disk files into multipart uploads. verify with a separate head.
			await client.write(key, source, { type: contentType, contentDisposition });
			if ((await client.stat(key)).size !== size) throw new Error("R2 upload size mismatch");
		},
		stream(key: string): ReadableStream<Uint8Array> {
			// constructing an s3 stream starts its get immediately. wait until the zip reads this entry.
			let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
			return new ReadableStream<Uint8Array>({
				async pull(controller) {
					reader ??= client.file(key).stream().getReader();
					const chunk = await reader.read();
					if (chunk.done) controller.close();
					else controller.enqueue(chunk.value);
				},
				cancel(reason) {
					return reader?.cancel(reason);
				},
			}, { highWaterMark: 0 });
		},
		presign(key: string, expiresIn = 60): string {
			return client.presign(key, { method: "GET", expiresIn });
		},
	};
}

const path = process.env.GALLERY_R2_CONFIG;
export const r2 = path ? storage(path) : undefined;
