import { appendFileSync, statSync, truncateSync } from "node:fs";
import { archive } from "./archive";
import { aspect } from "./aspect";
import { isRaw } from "./formats";
import { r2 } from "./r2";
import { suggest } from "./suggest";
import { attachment, cleanDeletions, deleteMedia, remote, syncStorage } from "./storage";
import { db, ownerKey, canWrite, available, path, token, processQueue, scanQueue, mergePeople } from "./data";
import type { Item, Gallery } from "./types";

const port = Number(process.env.PORT || 8797);
const galleryHost = "gallery.tomzhe.ng";
const publicHost = process.env.SHARE_HOST || galleryHost;
if (publicHost !== galleryHost && !/^[a-z0-9-]+\.trycloudflare\.com$/.test(publicHost))
	throw Error("invalid gallery host");
const origins = new Set([
	"https://" + galleryHost,
	"http://localhost:" + port,
	"http://127.0.0.1:" + port,
	"https://" + publicHost,
]);
const json = (data: unknown) => Response.json(data);
function fail(message = "Gallery unavailable", status = 404): never {
	throw Response.json({ error: message }, { status });
}
function label(value: unknown, max = 60) {
	if (typeof value !== "string" || !value.trim() || value.length > max || /[\p{Cc}]/u.test(value))
		fail("Check the name and try again", 400);
	return value.trim().toWellFormed();
}
type User = { id: string; name: string; owner: number };
function login(name: string, owner: boolean, secure: boolean) {
	const id = token();
	db.run("insert into users values(?,?,?)", [id, name, Number(owner)]);
	return {
		id,
		response: Response.json(
			{ ok: true },
			{
				headers: {
					"Set-Cookie":
						(secure ? "__Host-" : "") +
						"share=" +
						id +
						"; HttpOnly; SameSite=Lax; Max-Age=31536000" +
						(secure ? "; Secure; Path=/" : "; Path=/api"),
				},
			},
		),
	};
}
function serveFile(req: Request, filename: string, type: string, download?: string) {
	const f = Bun.file(path(filename));
	const headers = new Headers({ "Content-Type": type, "Accept-Ranges": "bytes" });
	if (download) headers.set("Content-Disposition", attachment(download));
	const range = req.headers.get("range");
	if (!range) return new Response(f, { headers });
	const m = /^bytes=(\d*)-(\d*)$/.exec(range);
	const start = m?.[1] ? Number(m[1]) : Math.max(0, f.size - Number(m?.[2]));
	const end = m?.[1] && m[2] ? Math.min(Number(m[2]), f.size - 1) : f.size - 1;
	if (!m || (!m[1] && !m[2]) || start > end || start >= f.size)
		return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + f.size } });
	headers.set("Content-Range", `bytes ${start}-${end}/${f.size}`);
	return new Response(f.slice(start, end + 1), { status: 206, headers });
}
const chunk = 8 * 1024 * 1024;
// keep large selections out of urls and let the browser stream the zip to disk.
type Selection = { ticket: string; gid: string; ids: Set<string> };
const selections = new Map<string, Selection>();

async function handle(req: Request) {
	const url = new URL(req.url);
	const post = req.method === "POST";
	const host = req.headers.get("host");
	const secure = host === galleryHost || host === publicHost;
	if (!secure && host !== "localhost:" + port && host !== "127.0.0.1:" + port) fail();
	if (!post && !["GET", "HEAD"].includes(req.method)) fail();
	if (
		post &&
		(!origins.has(req.headers.get("origin") || "") ||
			new URL(req.headers.get("origin")!).host !== req.headers.get("host"))
	)
		fail("Invalid origin", 403);
	const p = url.pathname;
	if (!post) {
		if (p === "/" || /^\/g\/[\w-]+$/.test(p))
			return new Response(Bun.file(import.meta.dir + "/index.html"));
		if (p === "/favicon.ico") return new Response(null, { status: 204 });
		if (p === "/desert.webp") return new Response(Bun.file(import.meta.dir + p));
		if (/^\/(client\.(js|css)|[\w.-]+\.woff2)$/.test(p))
			return new Response(Bun.file(import.meta.dir + "/dist" + p));
	}
	const key = new Bun.CookieMap(req.headers.get("cookie") || "").get(secure ? "__Host-share" : "share");
	const session = () =>
		key ? db.query<User, [string]>("select * from users where id=?").get(key) : null;
	if (post) {
		const isChunk = p.includes("/chunk/");
		const selecting = /^\/api\/[\w-]+\/selection$/.test(p);
		if ((isChunk || selecting) && !session()) fail("Open your invitation to continue", 401);
		if (
			!isChunk &&
			(!req.headers.get("content-type")?.startsWith("application/json") ||
				Number(req.headers.get("content-length")) > (selecting ? chunk : 4096))
		)
			fail("Invalid request", 400);
	}
	const bytes = post && p.includes("/chunk/") ? new Uint8Array(await req.arrayBuffer()) : null;
	const body = post && !bytes ? await req.json().catch(() => null) : {};
	const user = session();
	if (!body || typeof body !== "object") fail("Invalid request", 400);
	if (p === "/api/open" && post) {
		if (secure && host.endsWith(".trycloudflare.com")) fail("Open your owner dashboard on the Mac", 403);
		if (body.key !== ownerKey) fail("That key didn’t work", 403);
		return login("Tom", true, secure).response;
	}
	if (p === "/api/join" && post) {
		const g = db
			.query<{ id: string; title: string; faces: number }, [string]>(
				"select id,title,faces from galleries where invite=?",
			)
			.get(String(body.invite));
		if (!g) fail("This invitation is no longer valid");
		if (body.inspect) return json(g);

		const fresh = user ? null : login(label(body.name, 40), false, secure);
		const uid = user?.id ?? fresh!.id;
		if (!user?.owner) db.run("insert or ignore into members values(?,?)", [uid, g.id]);
		return fresh?.response ?? json({ ok: true });
	}
	if (p === "/api/session" && !post) {
		if (!user) return json(null);
		const galleries = db
			.query(
				`select id,title,faces,case when ? then invite end invite,
   (select count(*) from media where gid=g.id and state!='uploading') count,
   (select id from media where gid=g.id and state='ready' order by taken desc limit 1) cover
   from galleries g where ? or id in (select gid from members where uid=?) order by rowid desc`,
			)
			.all(user.owner, user.owner, user.id);
		return json({
			name: user.name,
			owner: !!user.owner,
			galleries,
			shareOrigin:
				host === galleryHost
					? "https://" + galleryHost
					: process.env.SHARE_HOST
						? "https://" + publicHost
						: undefined,
		});
	}
	if (!user) fail("Open your invitation to continue", 401);
	if (p === "/api/create" && post && user.owner) {
		const id = token();
		db.run("insert into galleries values(?,?,?,?)", [
			id,
			label(body.title),
			token(),
			Number(body.faces === true),
		]);
		return json({ id });
	}
	const route = /^\/api\/([\w-]+)\/([a-z.]+)(?:\/([\w-]+))?$/.exec(p);
	if (!route) fail();
	const [, gid, action, id] = route;
	const gallery = db
		.query<Gallery, [string, number, string]>(
			"select * from galleries where id=? and (? or exists(select 1 from members where uid=? and gid=galleries.id))",
		)
		.get(gid, user.owner, user.id);
	if (!gallery) fail();
	if (user.owner && gallery.faces && id && !post && action === "suggest") {
		const person = db
			.query<{ embedding: string }, [string, string]>("select embedding from people where gid=? and id=?")
			.get(gid, id);
		if (!person) fail();
		const examples = db.query<{ embedding: string }, [string]>(
			"select embedding from face_examples where person=?",
		).all(id);
		const photos = db.query<{ id: string; tagged: number }, [string, string]>(
			`select m.id,exists(select 1 from tags where media=m.id and person=?) tagged
			 from media m where gid=? and state='ready' and kind='photo' order by taken desc,m.rowid desc`,
		).all(id, gid);
		const ids = await suggest(photos.map((p) => ({
			id: p.id,
			path: path(p.id + ".preview"),
			people: p.tagged ? [id] : [],
		})), [person, ...examples].map((e) => JSON.parse(e.embedding)), id);
		return json({ ids });
	}
	if (post) {
		if (action === "selection" && !id) {
			if (!Array.isArray(body.ids) || !body.ids.length ||
				!body.ids.every((mid: unknown) => typeof mid === "string" && /^[\w-]{32}$/.test(mid)))
				fail("Choose at least one item", 400);
			const ids = new Set<string>(body.ids);
			const matches = db.query<{ n: number }, [string, string]>(
				`select count(*) n from media where gid=? and state!='uploading'
				 and id in (select value from json_each(?))`,
			).get(gid, JSON.stringify([...ids]))!;
			if (matches.n !== ids.size) fail("Some items are no longer available. Please try again.", 404);
			const ticket = token();
			const uid = user.id;
			selections.set(uid, { ticket, gid, ids });
			setTimeout(() => {
				if (selections.get(uid)?.ticket === ticket) selections.delete(uid);
			}, 120000).unref();
			return json({ ticket });
		}
		if (action === "delete" && id) {
			if (!deleteMedia(gid, id, user.id, user.owner)) fail();
			void cleanDeletions();
			return json({ ok: true });
		}
		if (action === "reset" && user.owner) {
			db.transaction(() => {
				db.run("update galleries set invite=? where id=?", [token(), gid]);
				db.run("delete from members where gid=?", [gid]);
			})();
			return json({ ok: true });
		}
		if (action === "merge" && id && user.owner && gallery.faces) {
			if (typeof body.duplicate !== "string" || !mergePeople(gid, id, body.duplicate))
				fail("Choose two different people in this gallery.", 400);
			return json({ ok: true });
		}
		if (action === "rename" && id) {
			db.run("update people set name=? where id=? and gid=?", [label(body.name, 40), id, gid]);
			return json({ ok: true });
		}
		if (action === "rename" && !id && user.owner) {
			db.run("update galleries set title=? where id=?", [label(body.title), gid]);
			return json({ ok: true });
		}
		if (action === "start") {
			const name = label(body.name, 255).replace(/[/\\]/g, "_");
			const kind = /\.(mov|mp4|m4v|webm|mkv)$/i.test(name)
				? "video"
				: isRaw(name) || /\.(jpe?g|png|webp|heic|heif|avif|gif|tiff?)$/i.test(name)
					? "photo"
					: null;
			if (!kind || !Number.isSafeInteger(body.size) || body.size <= 0) fail("Unsupported file", 400);

			if (body.size > available(gid)) fail("Not enough space in this gallery", 507);
			if (body.size > available(gid, true)) fail("Not enough temporary space. Try again after processing.", 507);
			const file = token(),
				now = Date.now();
			db.run("insert into media(id,gid,uid,name,kind,size,taken,updated) values(?,?,?,?,?,?,?,?)", [
				file,
				gid,
				user.id,
				name,
				kind,
				body.size,
				now,
				now,
			]);
			return json({ id: file });
		}
		if (action === "chunk" && id && bytes) {
			const file = db
				.query<{ size: number; received: number; state: string }, [string, string, string]>(
					"select size,received,state from media where id=? and gid=? and uid=?",
				)
				.get(id, gid, user.id);
			if (!file) fail();
			const offset = Number(url.searchParams.get("offset"));
			if (!Number.isSafeInteger(offset) || offset < 0 || !url.searchParams.has("offset"))
				fail("Invalid offset", 400);
			if (offset < file.received && offset + bytes.length === file.received)
				return json({ received: file.received });
			if (
				file.state !== "uploading" ||
				file.received !== offset ||
				!bytes.length ||
				offset + bytes.length > file.size ||
				bytes.length > chunk
			)
				fail("Upload out of sync", 409);
			if (!canWrite(bytes.length)) fail("Not enough space", 507);
			// roll back a partial write after a crash before appending a retry.
			const current = statSync(path(id), { throwIfNoEntry: false })?.size ?? 0;
			if (current < offset) fail("Upload interrupted", 409);
			if (current > offset) truncateSync(path(id), offset);
			appendFileSync(path(id), bytes);
			const received = offset + bytes.length;
			db.run("update media set received=?,state=?,updated=? where id=?", [
				received,
				received === file.size ? "pending" : "uploading",
				Date.now(),
				id,
			]);
			if (received === file.size) void processQueue();
			return json({ received });
		}
		fail();
	}
	if (action === "list") {
		const media = db
			.query<Item & { tags: string | null }, [string, number, string]>(
				`select media.id,media.name,kind,duration,taken,state,size,scanned,users.name uploader,
   (uid=? or ?) canDelete, (select group_concat(person) from tags where tags.media=media.id) tags
   from media join users on uid=users.id where gid=? and state!='uploading' order by taken desc,media.rowid desc`,
			)
			.all(user.id, user.owner, gid);
		return json({
			title: gallery.title,
			media: media.map(({ tags, ...m }) => ({
				...m,
				aspect: m.state === "ready" ? aspect(path(m.id + ".thumb")) : 1,
				canDelete: !!m.canDelete,
				people: tags?.split(",") ?? [],
			})),
			people: db.query("select id,name from people where gid=? order by rowid").all(gid),
			available: available(gid),
		});
	}
	if (action === "all.zip" || action === "selected.zip") {
		const selection = action === "selected.zip" ? selections.get(user.id) : undefined;
		if (action === "selected.zip" && (!selection || selection.ticket !== id || selection.gid !== gid))
			fail();
		let files = db
			.query<{ id: string; name: string }, [string]>(
				"select id,name from media where gid=? and state!='uploading' order by taken",
			)
			.all(gid);
		if (selection) {
			files = files.filter((file) => selection.ids.has(file.id));
			if (files.length !== selection.ids.size) fail();
			if (req.method === "GET") selections.delete(user.id);
		}
		if (!files.length) fail();
		const originals = files.map(({ name, id }) => ({
			name,
			open: () => remote(id)?.stream("originals/" + id) ?? Bun.file(path(id)).stream(),
		}));
		return new Response(archive(originals), {
			headers: {
				"Content-Type": "application/zip",
				"Content-Disposition": attachment(gallery.title + (selection ? " - selection.zip" : ".zip")),
			},
		});
	}
	if (!id) fail();
	if (action === "face") {
		const match = db
			.query<{ file: string }, [string, string]>("select file from people where gid=? and id=?")
			.get(gid, id);
		if (!match) fail();
		return serveFile(req, match.file, "image/jpeg");
	}
	const item = db
		.query<Item, [string, string]>("select * from media where gid=? and id=? and state!='uploading'")
		.get(gid, id);
	if (!item) fail();
	const bucket = remote(id);
	if (action === "display" || action === "inline") {
		if (item.kind !== "photo" || item.state !== "ready") fail();
		const ext = item.name.split(".").pop()!.toLowerCase();
		const type = /^(jpe?g|png|webp|avif)$/.test(ext) ? "image/" + (ext === "jpg" ? "jpeg" : ext) : null;
		const lifetime = 300;
		if (action === "inline") {
			if (!type) fail();
			if (bucket) return Response.redirect(await bucket.inlinePhoto(id, type, lifetime), 307);
			return serveFile(req, id, type);
		}
		// native image menus can re-fetch the displayed url outside the browser session.
		return json({
			preview: bucket ? bucket.presign("previews/" + id, lifetime) : `/api/${gid}/preview/${id}`,
			full: !type ? null : bucket ? await bucket.inlinePhoto(id, type, lifetime) : `/api/${gid}/inline/${id}`,
		});
	}
	if (action === "copy" && item.kind === "photo" && item.state === "ready") {
		// clipboard conversion needs same-origin pixels, even when the preview lives on r2.
		if (bucket && !(await Bun.file(path(id + ".preview")).exists()))
			return new Response(bucket.stream("previews/" + id), { headers: { "Content-Type": "image/jpeg" } });
		return serveFile(req, id + ".preview", "image/jpeg");
	}
	if (bucket && (action === "original" || (item.state === "ready" && ["preview", "thumb"].includes(action)))) {
		const lifetime = action === "preview" && item.kind === "video" ? 3600 : 60;
		const location = bucket.presign(action + "s/" + id, lifetime);
		if (req.method === "HEAD") {
			const res = await fetch(location, { headers: { Range: "bytes=0-0" } });
			await res.body?.cancel();
			if (!res.ok) fail("Storage unavailable", 502);
			const headers = new Headers(res.headers);
			headers.set("Content-Length", headers.get("Content-Range")!.split("/")[1]);
			headers.delete("Content-Range");
			return new Response(null, { headers });
		}
		return new Response(null, { status: 307, headers: { Location: location } });
	}
	if (action === "original") return serveFile(req, id, "application/octet-stream", item.name);
	if (item.state !== "ready") fail();
	if (action === "thumb") return serveFile(req, id + ".thumb", "image/jpeg");
	if (action === "preview")
		return serveFile(req, id + ".preview", item.kind === "video" ? "video/mp4" : "image/jpeg");
	fail();
}
Bun.serve({
	port,
	hostname: "127.0.0.1",
	maxRequestBodySize: chunk + 1024,
	idleTimeout: 120,
	async fetch(req) {
		let res: Response;
		try {
			res = await handle(req);
		} catch (e) {
			if (e instanceof Response) res = e;
			else {
				console.error(e);
				res = Response.json({ error: "Something went wrong" }, { status: 500 });
			}
		}
		res.headers.set("Cache-Control", "private, no-store");
		res.headers.set("X-Content-Type-Options", "nosniff");
		res.headers.set("Referrer-Policy", "no-referrer");
		res.headers.set(
			"Content-Security-Policy",
			`default-src 'self'; img-src 'self' ${r2?.origin ?? ""}; media-src 'self' ${r2?.origin ?? ""}; font-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'`,
		);
		return res;
	},
});
void processQueue();
void scanQueue();
void cleanDeletions();
setInterval(cleanDeletions, 15000).unref();
if (r2) {
	void syncStorage();
	setInterval(syncStorage, 5000).unref();
}
