import { chromium, expect } from "@playwright/test";
import { Database } from "bun:sqlite";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const tmp = mkdtempSync(join(tmpdir(), "share-test-"));
const port = String(20000 + Math.floor(Math.random() * 20000));
const host = "http://127.0.0.1:" + port;
const server = Bun.spawn(["bun", "server.ts"], {
	env: { ...process.env, PORT: port, SHARE_HOST: "", SHARE_DATA: tmp, SHARE_LIMIT_BYTES: "25000000", GALLERY_R2_CONFIG: "" },
	stderr: "inherit",
});
try {
	const browser = await chromium.launch({
		channel: process.platform === "darwin" ? "chrome" : undefined,
	});
	try {
		const admin = await browser.newPage({ viewport: { width: 1280, height: 820 } });
		const guest = await browser.newPage({ viewport: { width: 390, height: 844 } });
		const logs: string[] = [];
		for (const p of [admin, guest]) {
			p.setDefaultTimeout(6000);
			p.on("pageerror", (e) => logs.push(e.message));
			p.on("console", (m) => {
				if (m.type() === "error") logs.push(m.text());
			});
		}
		await admin.goto(host);
		await admin.getByLabel("Owner key").fill(readFileSync(join(tmp, "owner-key"), "utf8").trim());
		await admin.getByText("Open galleries").click();
		await admin.getByText("New gallery").click();
		await admin.getByLabel("Gallery name").fill("Joshua Tree");
		await admin.getByRole("checkbox").check();
		await admin.getByText("Create gallery").click();
		await admin.locator(".first").waitFor();
		const snap = async (page: typeof admin, name: string) => {
			if (process.env.CAPTURES)
				await page.evaluate(async () => {
					await Promise.all(Array.from(document.images, (i) => i.decode()));
				});
			if (process.env.CAPTURES)
				await page.screenshot({ path: join(process.env.CAPTURES, name + ".png") });
		};
		await snap(admin, "album");
		await admin.getByRole("button", { name: "Share" }).click();
		const invite = await admin.getByLabel("Invite link").inputValue();
		await guest.goto(host);
		await guest.getByLabel("Owner key").waitFor();
		await guest.goto(invite);
		await guest.getByLabel("Your name").fill("Casey");
		await snap(guest, "join");
		await guest.getByText("Join gallery").click();
		await guest.locator(".first").waitFor();
		await snap(guest, "empty");
		const api = guest.url().replace("/g/", "/api/") + "/";
		expect(
			(
				await guest.request.post(host + "/api/create", {
					data: { title: "Private" },
					headers: { Origin: host },
				})
			).ok(),
		).toBe(false);
		const post = (url: string, data: Record<string, unknown> | Buffer) =>
			guest.request.post(url, { data, headers: { Origin: host } });
		await expect(guest.getByLabel("Rename gallery")).toHaveCount(0);
		expect((await post(api + "rename", { title: "Guest edit" })).status()).toBe(404);
		await admin.getByLabel("Close", { exact: true }).click();
		await admin.getByRole("button", { name: "Rename gallery" }).click();
		await admin.getByLabel("Gallery name").fill(" Desert weekend ");
		await admin.getByRole("button", { name: "Save" }).click();
		await expect(admin.locator("h1")).toHaveText("Desert weekend");
		await guest.reload();
		await expect(guest.locator("h1")).toHaveText("Desert weekend");
		expect((await (await post(host + "/api/join", { invite: invite.split("=")[1], inspect: true })).json()).title)
			.toBe("Desert weekend");
		expect((await post(api + "start", { name: "huge.mov", size: 25000001 })).status()).toBe(507);
		const other = await (
			await admin.request.post(host + "/api/create", {
				headers: { Origin: host },
				data: { title: "Private" },
			})
		).json();
		expect((await guest.request.get(host + "/api/" + other.id + "/list")).status()).toBe(404);
		const files = [join(import.meta.dir, "desert.webp")];
		if (process.env.TEST_PORTRAIT) files.push(process.env.TEST_PORTRAIT);
		const clip = join(tmp, "clip.mp4");
		const encoder = Bun.spawnSync([
			"ffmpeg",
			"-loglevel",
			"error",
			"-loop",
			"1",
			"-i",
			files[0],
			"-t",
			"1",
			"-vf",
			"scale=640:-2",
			"-pix_fmt",
			"yuv420p",
			"-c:v",
			process.platform === "darwin" ? "h264_videotoolbox" : "libx264",
			clip,
		]);
		expect(encoder.exitCode, encoder.stderr.toString()).toBe(0);
		files.push(clip);
		await guest.locator("input[type=file]").setInputFiles(files);
		await expect(guest.locator(".grid img")).toHaveCount(files.length, { timeout: 20000 });
		await guest.reload();
		await guest.locator(".grid img").first().waitFor();
		await snap(guest, "guest");
		await guest.getByRole("button", { name: "Edited", exact: true }).click();
		await expect(guest.locator(".grid button")).toHaveCount(files.length - 1);
		await expect(guest.getByRole("button", { name: "desert.webp", exact: true })).toBeVisible();
		await guest.getByRole("button", { name: "Videos", exact: true }).click();
		await expect(guest.locator(".grid button")).toHaveCount(1);
		await guest.locator(".grid button").click();
		await guest.locator("video").waitFor();
		await expect(guest.getByRole("button", { name: "Copy image" })).toHaveCount(0);
		await guest.getByLabel("Close").click();
		const album = await (await guest.request.get(api + "list")).json();
		expect(album.media.length).toBe(files.length);
		const photo = album.media.find((item: { name: string }) => item.name === "desert.webp");
		const preview = api + "preview/" + photo.id;
		const tile = guest.getByRole("button", { name: photo.name, exact: true });
		// the mosaic should start a preview on its own and share it with the viewer.
		const gate = Promise.withResolvers<void>();
		let requests = 0;
		await guest.route(preview, async (route) => {
			requests++;
			await gate.promise;
			await route.continue();
		});
		await guest.mouse.move(0, 0);
		await guest.getByRole("button", { name: "All", exact: true }).click();
		await expect(tile.locator("img")).toHaveCSS("opacity", "1");
		await expect.poll(() => requests).toBe(1);
		const bounds = await tile.boundingBox();
		await expect(tile.locator("img")).toHaveJSProperty("naturalWidth", 640);
		await tile.hover();
		await tile.click();
		const placeholder = guest.locator(".stage .placeholder");
		const detail = guest.locator(".stage .detail");
		await expect(placeholder).toHaveCSS("opacity", "1");
		await expect
			.poll(() => placeholder.evaluate((img: HTMLImageElement) => img.naturalWidth))
			.toBe(640);
		await expect(detail).toHaveCSS("opacity", "0");
		gate.resolve();
		await expect(detail).toHaveCSS("opacity", "1");
		await expect(placeholder).toHaveCSS("opacity", "0");
		expect(await detail.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(640);
		expect(requests).toBe(1);
		await guest.unroute(preview);
		await guest.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: host });
		await guest.bringToFront();
		await guest.getByRole("button", { name: "Copy image" }).click();
		await expect(guest.getByRole("button", { name: "Copied" })).toBeVisible();
		const copied = await guest.evaluate(async () => {
			const [entry] = await navigator.clipboard.read();
			const image = await createImageBitmap(await entry.getType("image/png"));
			return [image.width, image.height];
		});
		expect(copied).toEqual(await detail.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight]));
		expect((await guest.request.get(host + "/api/" + other.id + "/copy/" + photo.id)).status()).toBe(404);
		const video = album.media.find((item: { kind: string }) => item.kind === "video");
		expect((await guest.request.get(api + "copy/" + video.id)).status()).toBe(404);
		await guest.getByLabel("Close").click();
		await expect(tile.locator("img")).toHaveAttribute("src", new URL(api + "inline/" + photo.id).pathname);
		const imageURL = await tile.locator("img").evaluate((img: HTMLImageElement) => img.currentSrc);
		const inline = await guest.request.get(imageURL);
		expect(inline.headers()["content-type"]).toBe("image/webp");
		expect(inline.headers()["content-disposition"]).toBeUndefined();
		expect((await inline.body()).equals(readFileSync(files[0]))).toBe(true);
		expect((await guest.request.head(api + "original/" + photo.id)).headers()["content-disposition"]).toContain("attachment");
		for (const action of ["display", "inline"]) {
			expect((await guest.request.get(host + "/api/" + other.id + "/" + action + "/" + photo.id)).status()).toBe(404);
			expect((await guest.request.get(api + action + "/" + video.id)).status()).toBe(404);
			expect((await fetch(api + action + "/" + photo.id)).status).toBe(401);
		}
		expect(await tile.locator("img").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(640);
		expect(await tile.boundingBox()).toEqual(bounds);
		for (const f of album.media) {
			const original = readFileSync(files.find((path) => path.endsWith(f.name))!);
			const download = await guest.request.get(api + "original/" + f.id);
			expect((await download.body()).equals(original)).toBe(true);
			const range = await guest.request.get(api + "preview/" + f.id, {
				headers: { Range: "bytes=10-109" },
			});
			expect(range.status()).toBe(206);
			expect((await range.body()).length).toBe(100);
		}
		const zip = await guest.request.get(api + "all.zip");
		const zipPath = join(tmp, "test.zip");
		await Bun.write(zipPath, await zip.body());
		for (const f of files)
			expect(
				Buffer.from(Bun.spawnSync(["unzip", "-p", zipPath, f.split("/").at(-1)!]).stdout).equals(
					readFileSync(f),
				),
			).toBe(true);
		if (process.env.TEST_PORTRAIT) {
			await guest.getByLabel("Rename Person 1").click();
			await guest.getByLabel("Name", { exact: true }).fill("Alex");
			await guest.getByText("Save").click();
			await guest.getByText("Alex").click();
			await expect(guest.locator(".grid img")).toHaveCount(1);
		}
		// simulate an interrupted transfer and a lost response on the last chunk.
		const block = Buffer.alloc(8388608);
		const portrait = Bun.spawnSync([
			"ffmpeg", "-loglevel", "error", "-i", files[0], "-vf", "transpose=1",
			"-f", "image2pipe", "-vcodec", "png", "-",
		]);
		expect(portrait.exitCode).toBe(0);
		const pic = Buffer.from(portrait.stdout);
		pic.copy(block);
		const { id } = await (
			await post(api + "start", { name: "large.webp", size: block.length + 10 })
		).json();
		const url = api + "chunk/" + id + "?offset=";
		expect((await post(url + "1", block)).status()).toBe(409);
		expect((await post(url + "0", block)).status()).toBe(200);
		expect((await guest.request.get(api + "original/" + id)).status()).toBe(404);
		for (let n = 0; n < 2; n++)
			expect((await post(url + block.length, Buffer.alloc(10))).status()).toBe(200);
		expect((await (await guest.request.get(api + "original/" + id)).body()).length).toBe(
			block.length + 10,
		);
		// simulate two face groups with overlapping tags and a third in another gallery.
		const db = new Database(join(tmp, "share.sqlite"));
		const gid = guest.url().split("/g/")[1];
		const photoId = photo.id;
		const videoId = album.media.find((item: { kind: string }) => item.kind === "video").id;
		const embedding = JSON.stringify([1, ...Array(127).fill(0)]);
		for (const [id, name, gallery] of [
			["keep", "Casey", gid], ["copy", "Duplicate", gid], ["outside", "Other", other.id],
		]) {
			await Bun.write(join(tmp, id + ".jpg"), Bun.file(join(tmp, photoId + ".thumb")));
			db.run("insert into people values(?,?,?,?,?)", [id, gallery, name, id + ".jpg", embedding]);
		}
		db.run("insert into tags values(?, 'keep'), (?, 'copy'), (?, 'copy')", [photoId, photoId, videoId]);
		const merge = api + "merge/keep";
		expect((await post(merge, { duplicate: "copy" })).status()).toBe(404);
		expect((await guest.request.get(api + "suggest/keep")).status()).toBe(404);
		for (const duplicate of ["keep", "outside", "missing"]) {
			const response = await admin.request.post(merge, { headers: { Origin: host }, data: { duplicate } });
			expect(response.status()).toBe(400);
		}
		await expect.poll(() => db.query("select state from media where id=?").get(id)).toEqual({state: "ready"});
		await guest.reload();
		const select = guest.getByRole("button", { name: "Select", exact: true });
		const download = guest.getByRole("button", { name: "Download", exact: true });
		await guest.setViewportSize({ width: 390, height: 520 });
		await select.click();
		await expect(download).toBeDisabled();
		await tile.click();
		await expect(tile).toHaveAttribute("aria-pressed", "true");
		await tile.click();
		await expect(download).toBeDisabled();
		await tile.click();
		const single = guest.waitForEvent("download");
		await download.click();
		expect(readFileSync(await (await single).path()).equals(readFileSync(files[0]))).toBe(true);
		await guest.getByRole("button", { name: "Videos", exact: true }).click();
		await guest.getByRole("button", { name: "clip.mp4" }).click();
		await expect(guest.getByText("2 selected")).toBeVisible();
		await guest.evaluate(() => window.scrollTo(0, 0));
		const top = await download.boundingBox();
		await guest.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
		expect(await guest.evaluate(() => window.scrollY)).toBeGreaterThan(0);
		expect(await download.boundingBox()).toEqual(top);
		const selected = guest.waitForEvent("download");
		await download.click();
		const selection = await selected;
		expect(selection.suggestedFilename()).toBe("Desert weekend - selection.zip");
		const selectedPath = await selection.path();
		const names = Bun.spawnSync(["unzip", "-Z1", selectedPath]).stdout.toString().trim().split("\n");
		expect(names.sort()).toEqual(["clip.mp4", "desert.webp"]);
		for (const name of names) {
			const data = Bun.spawnSync(["unzip", "-p", selectedPath, name]).stdout;
			expect(data.equals(readFileSync(name === "clip.mp4" ? clip : files[0]))).toBe(true);
		}
		await guest.getByRole("button", { name: "Cancel selection" }).click();
		await expect(select).toBeVisible();
		await expect(guest.locator(".grid [aria-pressed]")).toHaveCount(0);
		expect((await post(api + "selection", { ids: [] })).status()).toBe(400);
		expect((await post(api + "selection", { ids: [photoId, "x".repeat(32)] })).status()).toBe(404);
		const { ticket } = await (await post(api + "selection", { ids: [photoId, videoId] })).json();
		expect((await admin.request.get(api + "selected.zip/" + ticket)).status()).toBe(404);
		expect((await guest.request.get(api + "selected.zip/invalid")).status()).toBe(404);
		await admin.route(api + "suggest/keep", (route) => route.fulfill({ json: { ids: [id] } }));
		// make capture order the reverse of the stable shuffle, regardless of generated ids.
		const timeline = db.query<{ id: string; name: string }, [string]>(
			"select id,name from media where gid=? order by id desc",
		).all(gid);
		timeline.forEach((item, i) => {
			db.run("update media set taken=? where id=?", [Date.UTC(2025, 0, i + 1), item.id]);
		});
		await admin.reload();
		const checkMosaic = async () => {
			await expect.poll(() => admin.locator(".grid img").evaluateAll((images) => {
				const rects = images.map((img) => img.getBoundingClientRect());
				const gap = innerWidth < 600 ? 3 : 6;
				const near = (a: number, b: number) => Math.abs(a - b) < 0.1;
				const staggered = new Set(rects.map((r) => Math.round(r.top))).size > 1;
				const gutter = rects.some((a) => rects.some((b) => near(b.left - a.right, gap)));
				const steppedSide = rects.some((a) => rects.some((b) => near(b.top - a.bottom, gap) &&
					!near(a.width, b.width) && (near(a.left, b.left) || near(a.right, b.right))));
				return gutter && staggered && (innerWidth > 600 || steppedSide) &&
					document.documentElement.scrollWidth === innerWidth && images.every((el, i) => {
					const img = el as HTMLImageElement;
					const a = rects[i];
					return img.naturalWidth > 0 && a.width > 0 && a.left > 0 && a.right < innerWidth &&
						getComputedStyle(img).objectFit === "cover" &&
						Math.abs(a.width / a.height - img.naturalWidth / img.naturalHeight) < 0.01 &&
						rects.slice(i + 1).every((b) => Math.max(b.left - a.right, a.left - b.right,
							b.top - a.bottom, a.top - b.bottom) >= gap - 0.1);
				}) && rects.some((a) => a.height > a.width) && rects.some((a) => a.height < a.width);
			})).toBe(true);
		};
		await checkMosaic();
		const order = () => admin.locator(".grid button").evaluateAll((buttons) =>
			buttons.map((button) => button.getAttribute("aria-label")));
		const desktopOrder = await order();
		const ordering = admin.getByRole("combobox", { name: "Gallery order" });
		await expect(ordering).toHaveValue("random");
		const chronological = timeline.map((item) => item.name);
		expect(desktopOrder).toEqual(chronological.toReversed());
		await admin.setViewportSize({width: 390, height: 844});
		await checkMosaic();
		expect(await order()).toEqual(desktopOrder);
		await ordering.selectOption("chronological");
		await checkMosaic();
		expect(await order()).toEqual(chronological);
		await snap(admin, "chronological");
		await admin.locator(".grid button").first().click();
		await expect(admin.getByRole("dialog")).toHaveAccessibleName(chronological[0]);
		await admin.getByRole("button", { name: "Next", exact: true }).click();
		await expect(admin.getByRole("dialog")).toHaveAccessibleName(chronological[1]);
		await admin.getByLabel("Close", { exact: true }).click();
		await admin.reload();
		await expect(ordering).toHaveValue("chronological");
		expect(await order()).toEqual(chronological);
		await expect(guest.getByRole("combobox", { name: "Gallery order" })).toHaveValue("random");
		await admin.setViewportSize({width: 1280, height: 820});
		await admin.getByRole("button", { name: "Casey", exact: true }).click();
		await expect(admin.locator(".grid .suggested")).toHaveCount(1);
		await expect(admin.locator(".grid img")).toHaveCount(2);
		const matchesCasey = (name: string | null) => name === photo.name || name === "large.webp";
		expect(await order()).toEqual(chronological.filter(matchesCasey));
		await ordering.selectOption("random");
		expect(await order()).toEqual(desktopOrder.filter(matchesCasey));
		expect(db.query("select count(*) n from tags where person='keep'").get()).toEqual({ n: 1 });
		await admin.getByRole("button", { name: "Videos", exact: true }).click();
		await expect(admin.locator(".grid img")).toHaveCount(0);
		await admin.getByRole("button", { name: "All", exact: true }).click();
		await admin.getByRole("button", { name: "Duplicate", exact: true }).click();
		await expect(admin.locator(".grid img")).toHaveCount(1);
		await admin.getByRole("button", { name: "Duplicate", exact: true }).click();
		await expect(admin.locator(".grid .suggested")).toHaveCount(1);
		await admin.getByText("Clear", { exact: true }).click();
		await expect(admin.locator(".grid .suggested")).toHaveCount(0);
		await admin.unroute(api + "suggest/keep");
		await admin.getByRole("button", { name: "Duplicate", exact: true }).click();
		await admin.getByText("Merge people", { exact: true }).click();
		const dialog = admin.getByRole("dialog");
		await dialog.getByRole("button", { name: "Casey" }).click();
		await dialog.getByRole("button", { name: "Duplicate" }).click();
		await snap(admin, "merge");
		await dialog.getByText("Confirm merge").click();
		await expect(admin.getByLabel("Rename Duplicate")).toHaveCount(0);
		await expect(admin.getByRole("button", { name: "Casey", exact: true })).toHaveAttribute("aria-pressed", "true");
		await expect(admin.locator(".grid img")).toHaveCount(2);
		expect(db.query("select count(*) n from tags where person='keep'").get()).toEqual({ n: 2 });
		expect(db.query("select person from face_examples where id='copy'").get()).toEqual({ person: "keep" });
		expect(db.query("select name from people where id='outside'").get()).toEqual({ name: "Other" });
		await admin.getByText("Clear", { exact: true }).click();
		const ownerId = (db.query("select id from users where owner=1").get() as {id: string}).id;
		db.run("update media set uid=? where id=?", [ownerId, id]);
		expect((await post(api + "delete/" + id, {})).status()).toBe(404);
		const wrongGallery = await admin.request.post(host + "/api/" + other.id + "/delete/" + id, {
			data: {}, headers: { Origin: host },
		});
		expect(wrongGallery.status()).toBe(404);
		await admin.getByRole("button", { name: "large.webp", exact: true }).click();
		await admin.getByRole("button", { name: "Delete", exact: true }).click();
		await admin.getByText("Cancel", { exact: true }).click();
		expect(await Bun.file(join(tmp, id)).exists()).toBe(true);
		await admin.getByRole("button", { name: "Delete", exact: true }).click();
		await admin.getByText("Delete permanently").click();
		await expect(admin.getByRole("button", { name: "large.webp", exact: true })).toHaveCount(0);
		for (const suffix of ["", ".thumb", ".preview"]) {
			expect(await Bun.file(join(tmp, id + suffix)).exists()).toBe(false);
		}
		expect((await guest.request.get(api + "original/" + id)).status()).toBe(404);
		expect((await post(api + "delete/" + videoId, {})).ok()).toBe(true);
		expect(db.query("select count(*) n from tags where person='keep'").get()).toEqual({ n: 1 });
		// upload a real sensor frame with no embedded jpeg under the generic raw extension.
		const sensor = join(tmp, "desert.RAW");
		const generate = Bun.spawnSync([
			"uv", "run", "--python", "3.12", "--with", "tifffile==2026.12.12", "python", "-c", `
import sys
import numpy as np
import tifffile
# a small bayer sensor frame with no embedded jpeg, rotated 90 degrees.
height, width = 512, 1024
pixels = np.arange(width, dtype=np.uint16)[None, :].repeat(height, axis=0) * 32
tifffile.imwrite(sys.argv[1], pixels, photometric=32803, metadata=None, extratags=[
    (271, "s", 0, "Camera", False), (272, "s", 0, "Test", False),
    (274, "H", 1, 6, False), (33421, "H", 2, (2, 2), False),
    (33422, "B", 4, (0, 1, 1, 2), False), (50706, "B", 4, (1, 4, 0, 0), False),
    (50708, "s", 0, "Camera Test", False), (50717, "I", 1, 65535, False),
    (50721, "2i", 9, (1,1,0,1,0,1,0,1,1,1,0,1,0,1,0,1,1,1), False),
    (50728, "2I", 3, (1,1,1,1,1,1), False), (50778, "H", 1, 21, False),
])
`, sensor,
		]);
		expect(generate.exitCode, generate.stderr.toString()).toBe(0);
		const picker = guest.locator("input[type=file]");
		await expect(picker).toHaveAttribute("accept", /\.raw,/);
		await picker.setInputFiles(sensor);
		const raw = guest.getByRole("button", { name: "desert.RAW", exact: true });
		await expect(raw.locator("img")).toBeVisible({ timeout: 20000 });
		await guest.getByRole("button", { name: "RAW", exact: true }).click();
		await expect(guest.locator(".grid button")).toHaveCount(1);
		await expect(raw.locator("img")).toHaveJSProperty("naturalHeight", 1024);
		await raw.click();
		const rawPreview = guest.locator(".stage .detail.loaded");
		await expect(rawPreview).toHaveJSProperty("naturalWidth", 512);
		// check the actual right-click target after the placeholder transition ends.
		await expect(guest.locator(".stage .placeholder")).toHaveCSS("opacity", "0");
		expect(await rawPreview.evaluate((img) => {
			const box = img.getBoundingClientRect();
			return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === img;
		})).toBe(true);
		const saveRaw = guest.waitForEvent("download");
		await guest.getByRole("link", { name: "Original" }).click();
		const rawFile = await saveRaw;
		expect(rawFile.suggestedFilename()).toBe("desert.RAW");
		expect(readFileSync(await rawFile.path()).equals(readFileSync(sensor))).toBe(true);
		await guest.getByLabel("Close").click();
		await guest.getByRole("button", { name: "Edited", exact: true }).click();
		await expect(raw).toHaveCount(0);
		await expect(tile).toBeVisible();
		db.close();
		await admin.getByRole("button", { name: "Share" }).click();
		await admin.getByText("Reset access").click();
		await admin.getByText("Remove guests and replace link").click();
		await admin.locator(".grid img").first().waitFor();
		await snap(admin, "grid");
		expect((await post(host + "/api/join", { invite: invite.split("=")[1] })).status()).toBe(404);
		expect((await guest.request.get(api + "all.zip")).status()).toBe(404);
		expect((await guest.request.get(api + "selected.zip/" + ticket)).status()).toBe(404);
		expect((await guest.request.get(api + "original/" + album.media[0].id)).status()).toBe(404);
		await admin.getByText("Galleries", { exact: true }).click();
		await admin.locator(".cover img").first().waitFor();
		await snap(admin, "library");
		expect(logs).toEqual([]);
		console.log("owner and guest browser checks passed");
	} finally {
		await browser.close();
	}
} finally {
	server.kill();
	await server.exited;
	rmSync(tmp, { recursive: true, force: true });
}
