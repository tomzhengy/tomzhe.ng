import { rmSync, statSync } from "node:fs";
import { db, path } from "./data";
import { r2 } from "./r2";
import type { Item } from "./types";

export function attachment(name: string) {
	return (
		"attachment; filename*=UTF-8''" +
		encodeURIComponent(name).replace(/['()*]/g, (s) => "%" + s.charCodeAt(0).toString(16))
	);
}

db.exec(`create table if not exists stored(
	media text primary key references media, sha256 text not null, preview_size integer not null
)`);

export function remote(id: string) {
	return r2 && db.query("select 1 from stored where media=?").get(id) ? r2 : undefined;
}

async function hash(stream: ReadableStream<Uint8Array>) {
	const digest = new Bun.CryptoHasher("sha256");
	for await (const bytes of stream) digest.update(bytes);
	return digest.digest("hex");
}

type Upload = Pick<Item, "id" | "state" | "size" | "name" | "kind">;
async function save(item: Upload) {
	if (!r2) return;
	const { id, kind, name, size } = item;
	if (statSync(path(id)).size !== size) throw Error("incomplete original");
	const key = "originals/" + id;
	await r2.upload(key, path(id), "application/octet-stream", attachment(name));
	const digest = await hash(Bun.file(path(id)).stream());
	if (digest !== await hash(r2.stream(key))) throw Error("original checksum mismatch");
	let previewSize = 0;
	if (item.state === "ready") {
		const preview = path(id + ".preview");
		previewSize = statSync(preview).size;
		await r2.upload("previews/" + id, preview, kind === "photo" ? "image/jpeg" : "video/mp4");
		await r2.upload("thumbs/" + id, path(id + ".thumb"), "image/jpeg");
	}
	// commit before removing any local file. an interrupted copy can safely restart.
	db.run("insert into stored values(?,?,?)", [id, digest, previewSize]);
	rmSync(path(id), { force: true });
	if (kind === "video") rmSync(path(id + ".preview"), { force: true });
}

// keep a small working set of photo previews for local face suggestions.
function trimPreviews() {
	const photos = db.query<{ id: string; preview_size: number }, []>(
		`select id,preview_size from stored join media on media.id=stored.media
		 where kind='photo' order by media.rowid desc`,
	).all();
	let bytes = 0;
	for (const photo of photos) {
		bytes += photo.preview_size;
		if (bytes > 3e9) rmSync(path(photo.id + ".preview"), { force: true });
	}
}

let busy = false;
let retryAt = 0;
export async function syncStorage() {
	if (!r2 || busy || Date.now() < retryAt) return;
	busy = true;
	try {
		// face detection needs the local preview until its scan finishes.
		const jobs = db.query<Upload, []>(
			`select m.id,m.state,m.kind,m.name,m.size from media m join galleries g on m.gid=g.id
			 where (state='failed' or (state='ready' and (g.faces=0 or scanned!=0)))
			 and not exists(select 1 from stored where media=m.id) order by m.rowid limit 25`,
		).all();
		for (const job of jobs) {
			try {
				await save(job);
			} catch (error) {
				// never log signed urls or credentials.
				console.error("gallery storage sync failed", job.id, (error as Error).name);
				retryAt = Date.now() + 60000;
			}
		}
		if (jobs.length) trimPreviews();
	} catch {
		console.error("gallery storage queue unavailable");
		retryAt = Date.now() + 60000;
	} finally {
		busy = false;
	}
}
