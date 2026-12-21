import { Database } from "bun:sqlite";
import { mkdirSync, rmSync, statfsSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { processMedia, diskReserve } from "./media";
import { mediaFormat } from "./formats";
import { clusterFaces, detectFaces } from "./faces";
import type { Item } from "./types";
import { r2 } from "./r2";

const limit = Number(process.env.SHARE_LIMIT_BYTES ?? 10e9);
if (!Number.isSafeInteger(limit) || limit <= 0) throw Error("invalid gallery storage limit");
const defaultRoot =
	process.platform === "darwin"
		? join(homedir(), "Library/Application Support/tom-share")
		: join(process.env.XDG_DATA_HOME || join(homedir(), ".local/share"), "tom-share");
export const root = resolve(process.env.SHARE_DATA || defaultRoot);
process.umask(0o077);
mkdirSync(root, { recursive: true, mode: 0o700 });
export const path = (name: string) => join(root, name);
export const token = () => randomBytes(24).toString("base64url");
if (!existsSync(path("owner-key"))) writeFileSync(path("owner-key"), token() + "\n", { flag: "wx" });
export const ownerKey = readFileSync(path("owner-key"), "utf8").trim();
if (ownerKey.length < 30) throw Error("invalid owner key");
export const db = new Database(path("share.sqlite"), { create: true, strict: true });
db.exec(`
pragma journal_mode=wal;
pragma foreign_keys=on;
create table if not exists users(id text primary key,name text,owner integer);
create table if not exists galleries(id text primary key,title text,invite text unique,faces integer);
create table if not exists members(uid text references users,gid text references galleries,primary key(uid,gid));
create table if not exists media(id text primary key,gid text references galleries,uid text references users,
name text,kind text,size integer,received integer default 0,state text default 'uploading',taken integer,
duration real,scanned integer default 0,updated integer);
create index if not exists by_gallery on media(gid,state,taken);
create table if not exists people(id text primary key,gid text references galleries,name text,file text,embedding text);
create table if not exists face_examples(id text primary key,person text references people,embedding text);
create table if not exists tags(media text references media,person text references people,primary key(media,person));
`);
export function mergePeople(gid: string, keep: string, duplicate: string) {
	if (keep === duplicate) return false;
	const removed = db.transaction(() => {
		const find = db.query<{ file: string }, [string, string]>(
			"select file from people where gid=? and id=?",
		);
		const source = find.get(gid, duplicate);
		if (!source || !find.get(gid, keep)) return;
		// keep each viewpoint as a separate match candidate for future uploads.
		db.run("update face_examples set person=? where person=?", [keep, duplicate]);
		db.run("insert into face_examples select id,?,embedding from people where id=?", [keep, duplicate]);
		db.run("insert or ignore into tags select media,? from tags where person=?", [keep, duplicate]);
		db.run("delete from tags where person=?", [duplicate]);
		db.run("delete from people where id=?", [duplicate]);
		return source.file;
	})();
	if (!removed) return false;
	try {
		rmSync(path(removed), { force: true });
	} catch (error) {
		console.error("could not remove duplicate face thumbnail", error);
	}
	return true;
}
export function available(gid: string, staging = false) {
	const disk = statfsSync(root);
	const { reserved, used, total } = db
		.query<{ reserved: number; used: number; total: number }, [string]>(
			`select
 coalesce(sum(case when state in ('uploading','pending') then size-received+size*0.25 else 0 end),0) reserved,
 coalesce(sum(size),0) total,coalesce(sum(case when gid=? then size else 0 end),0) used from media`,
		)
		.get(gid)!;
	return Math.max(
		0,
		Math.floor(
			Math.min(
				limit - total,
				100e9 - used,
				r2 && !staging ? Infinity : (disk.bavail * disk.bsize - diskReserve - reserved) / 1.25,
			),
		),
	);
}
function clean() {
	for (const { id } of db
		.query<{ id: string }, [number]>("select id from media where state='uploading' and updated<?")
		.all(Date.now() - 86400000)) {
		rmSync(path(id), { force: true });
		db.run("delete from media where id=?", [id]);
	}
}
clean();
setInterval(clean, 3600000).unref();

type Job = Pick<Item, "id" | "kind"> & { gid: string };
export const activeMedia = new Set<string>();
let working = false;
export async function processQueue() {
	if (working) return;
	working = true;
	try {
		for (;;) {
			const job = db
				.query<Pick<Item, "id" | "kind" | "name">, []>(
					"select id,kind,name from media where state='pending' order by rowid limit 1",
				)
				.get();
			if (!job) break;
			const { id } = job;
			try {
				activeMedia.add(id);
				const info = await processMedia(path(id), path(id + ".thumb"), path(id + ".preview"), mediaFormat(job))
					.finally(() => activeMedia.delete(id));
				if (!db.query("select 1 from media where id=?").get(id)) continue;
				db.run("update media set state='ready',duration=?,taken=coalesce(?,taken) where id=?", [
					info.duration,
					info.takenAt,
					id,
				]);
				void scanQueue();
			} catch (error) {
				console.error("preview failed", id, error);
				db.run("update media set state='failed' where id=?", [id]);
				continue;
			}
		}
	} finally {
		working = false;
	}
}
let scanning = false;
export async function scanQueue() {
	if (scanning) return;
	scanning = true;
	try {
		for (;;) {
			const job = db
				.query<Job, []>(
					"select m.id,m.kind,m.gid,g.faces from media m join galleries g on m.gid=g.id where state='ready' and scanned=0 and g.faces=1 order by m.rowid limit 1",
				)
				.get();
			if (!job) break;
			const { id, gid, kind } = job;
			try {
				activeMedia.add(id);
				const faces = await detectFaces(path(id + ".preview"), kind, root)
					.finally(() => activeMedia.delete(id));
				if (!db.query("select 1 from media where id=?").get(id)) {
					for (const face of faces) rmSync(path(face.file), { force: true });
					continue;
				}
				const people = db
					.query<{ id: string; embedding: string; name: string }, [string]>(
						"select id,embedding,name from people where gid=?",
					)
					.all(gid);
				const examples = db
					.query<{ id: string; person: string; embedding: string }, [string]>(
						"select e.* from face_examples e join people p on p.id=e.person where p.gid=?",
					)
					.all(gid);
				const owners = new Map(examples.map((e) => [e.id, e.person]));
				const matches = clusterFaces(faces, [...people, ...examples].map((p) => ({
					id: p.id, embedding: JSON.parse(p.embedding),
				})));
				db.transaction(() => {
					let n = people.length;
					const names = new Set(people.map((p) => p.name));
					for (const { personId, file, embedding } of matches) {
						const pid = personId ?? token();
						if (personId) {
							const table = owners.has(pid) ? "face_examples" : "people";
							db.run(`update ${table} set embedding=? where id=?`, [JSON.stringify(embedding), pid]);
							rmSync(path(file), { force: true });
						} else {
							while (names.has("Person " + (n + 1))) n++;
							db.run("insert into people values(?,?,?,?,?)", [
								pid,
								gid,
								"Person " + ++n,
								file,
								JSON.stringify(embedding),
							]);
						}
						db.run("insert or ignore into tags values(?,?)", [id, owners.get(pid) ?? pid]);
					}
					db.run("update media set scanned=1 where id=?", [id]);
				})();
			} catch (error) {
				console.error("face scan failed", id, error);
				db.run("update media set scanned=-1 where id=?", [id]);
			}
		}
	} finally {
		scanning = false;
	}
}
export function canWrite(bytes: number) {
	const disk = statfsSync(root);
	return disk.bavail * disk.bsize - bytes >= diskReserve;
}
