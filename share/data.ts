import { Database } from "bun:sqlite";
import { mkdirSync, rmSync, statfsSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { processMedia, diskReserve } from "./media";
import { clusterFaces, detectFaces } from "./faces";
import type { Item } from "./types";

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
create table if not exists tags(media text references media,person text references people,primary key(media,person));
`);
export function available(gid: string) {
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
				(disk.bavail * disk.bsize - diskReserve - reserved) / 1.25,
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
let working = false;
export async function processQueue() {
	if (working) return;
	working = true;
	try {
		for (;;) {
			const job = db
				.query<Job, []>("select id,kind,gid from media m where state='pending' order by m.rowid limit 1")
				.get();
			if (!job) break;
			const { id, kind } = job;
			try {
				const info = await processMedia(path(id), path(id + ".thumb"), path(id + ".preview"), kind);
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
				const faces = await detectFaces(path(id + ".preview"), kind, root);
				const people = db
					.query<{ id: string; embedding: string }, [string]>(
						"select id,embedding from people where gid=?",
					)
					.all(gid)
					.map((p) => ({ id: p.id, embedding: JSON.parse(p.embedding) }));
				const matches = clusterFaces(faces, people);
				db.transaction(() => {
					let n = people.length;
					for (const { personId, file, embedding } of matches) {
						const pid = personId ?? token();
						if (personId) {
							db.run("update people set embedding=? where id=?", [JSON.stringify(embedding), pid]);
							rmSync(path(file), { force: true });
						} else
							db.run("insert into people values(?,?,?,?,?)", [
								pid,
								gid,
								"Person " + ++n,
								file,
								JSON.stringify(embedding),
							]);
						db.run("insert into tags values(?,?)", [id, pid]);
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
