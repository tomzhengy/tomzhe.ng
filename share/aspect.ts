import { closeSync, openSync, readSync } from "node:fs";

// generated thumbnails have immutable paths and no large metadata blocks.
const ratios = new Map<string, number>();
const header = Buffer.alloc(4096);

function readRatio(path: string) {
	const fd = openSync(path, "r");
	let size: number;
	try {
		size = readSync(fd, header, 0, header.length, 0);
	} finally {
		closeSync(fd);
	}
	if (size < 2 || header.readUInt16BE(0) !== 0xffd8) return;
	let position = 2;
	while (position + 4 <= size && header[position] === 0xff) {
		while (position < size && header[position] === 0xff) position++;
		const marker = header[position++];
		if (marker === 0xda || marker === 0xd9 || position + 2 > size) return;
		const length = header.readUInt16BE(position);
		if (length < 2 || position + length > size) return;
		// baseline, extended sequential and progressive start-of-frame segments.
		if (marker >= 0xc0 && marker <= 0xc2) {
			if (length < 11 || length !== 8 + 3 * header[position + 7]) return;
			const height = header.readUInt16BE(position + 3);
			const width = header.readUInt16BE(position + 5);
			if (width && height) return width / height;
			return;
		}
		position += length;
	}
}

export function aspect(path: string): number {
	const cached = ratios.get(path);
	if (cached !== undefined) return cached;
	try {
		const ratio = readRatio(path);
		if (!ratio) return 1;
		if (ratios.size >= 16_384) ratios.delete(ratios.keys().next().value!);
		ratios.set(path, ratio);
		return ratio;
	} catch {
		// leave missing thumbnails uncached so a later render can pick them up.
		return 1;
	}
}
