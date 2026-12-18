import { createReadStream, type ReadStream } from "node:fs";
import { extname, win32 } from "node:path";
import { Readable } from "node:stream";
import { ZipFile } from "yazl";

function uniqueName(name: string, used: Map<string, number>) {
	// keep entries flat even for windows paths and case-insensitive filesystems.
	let base = win32.basename(name.normalize("NFC"))
		.replace(/[\p{Cc}<>:"|?*]/gu, "_")
		.replace(/^[. ]+|[. ]+$/g, "") || "file";
	if (/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(base)) base = "_" + base;
	const extension = extname(base);
	const ext = Buffer.byteLength(extension) <= 32 ? extension : "";
	let stem = "";
	let length = 0;
	for (const char of base.slice(0, base.length - ext.length)) {
		length += Buffer.byteLength(char);
		if (length > 200) break;
		stem += char;
	}
	const key = (stem + ext).toLowerCase();
	let n = used.get(key) ?? 1;
	let candidate = stem + ext;
	while (used.has(candidate.toLowerCase())) candidate = `${stem} (${++n})${ext}`;
	used.set(key, n);
	used.set(candidate.toLowerCase(), 1);
	return candidate;
}

export function archive(files: Array<{ name: string; path: string }>): ReadableStream<Uint8Array> {
	const zip = new ZipFile();
	const output = zip.outputStream as Readable;
	const used = new Map<string, number>();
	let active: ReadStream | undefined;
	zip.on("error", error => output.destroy(error));
	output.once("close", () => active?.destroy());

	// open only the current original, and stop reading when the client disconnects.
	for (const { name, path } of files) {
		zip.addReadStreamLazy(uniqueName(name, used), { compress: false }, ready => {
			if (output.destroyed) return;
			active = createReadStream(path);
			active.once("error", error => output.destroy(error));
			ready(null, active);
		});
	}
	zip.end({ forceZip64Format: true, comment: "" });
	// node and bun declare different byob reader overloads on the same web stream.
	return Readable.toWeb(output, { strategy: { highWaterMark: 1 } }) as unknown as ReadableStream<Uint8Array>;
}
