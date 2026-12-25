import React, { useState, useRef, useEffect, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import * as Dialog from "@radix-ui/react-dialog";
import {
	ArrowLeft,
	ArrowUpRight,
	ArrowRight,
	ChevronDown,
	ChevronLeft,
	ChevronRight,
	Check,
	SquareCheck,
	Copy,
	Download,
	Trash2,
	Link2,
	Sun,
	Moon,
	Upload,
	Plus,
	X,
	Play,
	Pencil,
	Loader,
	Images,
	ImageOff,
} from "lucide-react";
import type { Session, Gallery, Album, Item, Person } from "./types";
import { mediaFormat, rawExtensions } from "./formats";
import "./style.css";

const temporary = location.hostname.endsWith(".trycloudflare.com");
let shareOrigin = location.origin;
const invite = new URLSearchParams(location.hash.slice(1)).get("join");
window.addEventListener("hashchange", () => {
	if (new URLSearchParams(location.hash.slice(1)).get("join") !== invite) location.reload();
});
const gid = location.pathname.split("/")[2];
const base = "/api/" + gid + "/";
const message = (err: unknown) => (err instanceof Error ? err.message : "Please try again");
const size = (n: number) => (n >= 1e9 ? (n / 1e9).toFixed(1) + " GB" : Math.ceil(n / 1e6) + " MB");
const clock = (s: number) => Math.floor(s / 60) + ":" + String(Math.floor(s) % 60).padStart(2, "0");
const date = (n: number) =>
	new Date(n).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
function visit(id: string) {
	location.replace("/g/" + id);
}
async function api<T>(url: string, data?: unknown): Promise<T> {
	const res = await fetch(
		url,
		data === undefined
			? {}
			: {
					method: "POST",
					headers: {
						"Content-Type": data instanceof Blob ? "application/octet-stream" : "application/json",
					},
					body: data instanceof Blob ? data : JSON.stringify(data),
				},
	);
	const result = await res.json();
	if (!res.ok) throw Error(result.error || "Please try again");
	return result;
}
function Header({ user, showBack }: { user?: Session | null; showBack: boolean }) {
	const [light, setLight] = useState(localStorage.theme === "light");
	useEffect(() => {
		document.documentElement.classList.toggle("light", light);
		localStorage.theme = light ? "light" : "dark";
	}, [light]);
	return (
		<header>
			{showBack && (
				<a className="back" href="/">
					<ArrowLeft /> Galleries
				</a>
			)}
			<nav>
				{user && <span>{user.name}</span>}
				<button
					className="icon"
					onClick={() => setLight(!light)}
					aria-label={light ? "Dark mode" : "Light mode"}
				>
					{light ? <Moon /> : <Sun />}
				</button>
			</nav>
		</header>
	);
}
function Modal({
	title,
	close,
	children,
	wide = false,
}: {
	title: string;
	close: () => void;
	children: React.ReactNode;
	wide?: boolean;
}) {
	return (
		<Dialog.Root
			open
			onOpenChange={(open) => {
				if (!open) close();
			}}
		>
			<Dialog.Portal>
				<Dialog.Overlay className="overlay" />
				<Dialog.Content aria-describedby={undefined} className={wide ? "viewer" : "modal"}>
					<Dialog.Title className={wide ? "sr" : ""}>{title}</Dialog.Title>
					<Dialog.Close className="icon close" aria-label="Close">
						<X />
					</Dialog.Close>
					{children}
				</Dialog.Content>
			</Dialog.Portal>
		</Dialog.Root>
	);
}
function Entry({ user }: { user: Session | null }) {
	const [info, setInfo] = useState<Gallery>();
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);
	useEffect(() => {
		if (invite)
			api<Gallery>("/api/join", { invite, inspect: true })
				.then(setInfo)
				.catch((e) => setError(message(e)));
	}, []);
	return (
		<main className="entry">
			<div className="picture" />
			<form
				onSubmit={async (e) => {
					e.preventDefault();
					const val = new FormData(e.currentTarget).get("name")?.toString().trim();
					setBusy(true);
					try {
						if (info) {
							await api("/api/join", { invite, name: val });
							visit(info.id);
						} else {
							await api("/api/open", { key: val });
							location.reload();
						}
					} catch (err) {
						setError(message(err));
						setBusy(false);
					}
				}}
			>
				<small>{invite ? "Gallery invitation" : "Private galleries"}</small>
				<h1>{info?.title ?? (invite ? "Invitation" : temporary ? "By invitation" : "Welcome back")}</h1>
				{invite && info?.faces === 1 && (
					<p>Faces in stills and videos are grouped within this gallery. Only upload with permission.</p>
				)}
				{!invite && (
					<p>
						{temporary
							? "Open the link from your friend to join a gallery."
							: "Open a friend’s invite link or enter your owner key."}
					</p>
				)}
				{((!invite && !temporary) || info) && (
					<>
						{(!info || !user) && (
							<input
								aria-label={info ? "Your name" : "Owner key"}
								placeholder={info ? "Your name" : "Owner key"}
								name="name"
								type={info ? "text" : "password"}
								maxLength={info ? 40 : 80}
								required
							/>
						)}
						<button disabled={busy} className="primary">
							{info ? "Join gallery" + (user ? " as " + user.name : "") : "Open galleries"}
							<ArrowRight />
						</button>
					</>
				)}
				{error && <p role="alert">{error}</p>}
			</form>
		</main>
	);
}
function Library({ user }: { user: Session }) {
	const [create, setCreate] = useState(false);
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);
	return (
		<main>
			<div className="title">
				<h1>Galleries</h1>
				{user.owner && (
					<button className="primary" onClick={() => setCreate(true)}>
						<Plus /> New gallery
					</button>
				)}
			</div>
			<div className="library">
				{user.galleries.map((g) => (
					<a href={"/g/" + g.id} key={g.id}>
						<div className="cover">
							{g.cover ? (
								<img src={"/api/" + g.id + "/thumb/" + g.cover} alt="" />
							) : g.title.toLowerCase() === "joshua tree" ? (
								<img src="/desert.webp" alt="" />
							) : (
								<Images />
							)}
						</div>
						<div className="between">
							<h2>{g.title}</h2>
							<ArrowUpRight />
						</div>
						<p>
							{g.count} {g.count === 1 ? "item" : "items"}
						</p>
					</a>
				))}
			</div>
			{!user.galleries.length && (
				<div className="empty">
					<Images />
					<h2>{user.owner ? "Create your first gallery" : "No galleries yet"}</h2>
				</div>
			)}
			{create && (
				<Modal title="New gallery" close={() => setCreate(false)}>
					<form
						onSubmit={async (e) => {
							e.preventDefault();
							const data = new FormData(e.currentTarget);
							setBusy(true);
							try {
								visit(
									(
										await api<Gallery>("/api/create", {
											title: data.get("title"),
											faces: data.has("faces"),
										})
									).id,
								);
							} catch (err) {
								setError(message(err));
								setBusy(false);
							}
						}}
					>
						<input
							name="title"
							aria-label="Gallery name"
							placeholder="Gallery name"
							maxLength={60}
							required
						/>
						<label>
							<input type="checkbox" name="faces" /> Group faces in stills and videos
						</label>
						<p>Only enable this with everyone’s permission.</p>
						{error && <p role="alert">{error}</p>}
						<button className="primary" disabled={busy}>
							Create gallery <ArrowRight />
						</button>
					</form>
				</Modal>
			)}
		</main>
	);
}
function Invite({ gallery, close }: { gallery: Gallery; close: () => void }) {
	const [copied, setCopied] = useState(false);
	const [confirm, setConfirm] = useState(false);
	const [error, setError] = useState("");
	const url = shareOrigin + "/#join=" + gallery.invite;
	return (
		<Modal title="Share gallery" close={close}>
			<p>Anyone with the link can join, upload and download originals.</p>
			{gallery.faces === 1 && <p>Face grouping is on. Ask everyone before uploading.</p>}
			{shareOrigin.startsWith("http:") && <p>This preview link works on this Mac only.</p>}
			{shareOrigin.endsWith(".trycloudflare.com") && (
				<p>This test link expires when the tunnel closes.</p>
			)}
			<input readOnly value={url} onFocus={(e) => e.target.select()} aria-label="Invite link" />
			<button
				className="primary"
				onClick={async () => {
					try {
						await navigator.clipboard.writeText(url);
						setCopied(true);
					} catch {
						setError("Select the link to copy it manually");
					}
				}}
			>
				{copied ? <Check /> : <Copy />}
				{copied ? "Copied" : "Copy link"}
			</button>
			{confirm && <p>This removes all guest access. Your stills and videos stay here.</p>}
			<button
				className="text"
				onClick={async () => {
					if (!confirm) return setConfirm(true);
					try {
						await api(base + "reset", {});
						location.reload();
					} catch (err) {
						setError(message(err));
					}
				}}
			>
				{confirm ? "Remove guests and replace link" : "Reset access"}
			</button>
			{error && <p role="alert">{error}</p>}
		</Modal>
	);
}
type Sources = { preview: string; full: string | null };
const { connection } = navigator as Navigator & { connection?: { saveData: boolean } };
const displayURLs = new Map<string, Promise<Sources>>();
function photoSources(id: string) {
	const cached = displayURLs.get(id);
	if (cached) return cached;
	const request = api<Sources>(base + "display/" + id)
		.catch(() => ({ preview: base + "preview/" + id, full: null }));
	displayURLs.set(id, request);
	// recheck staged photos sooner so they pick up r2 links after the upload finishes.
	void request.then(({ preview }) => {
		window.setTimeout(() => displayURLs.delete(id), preview.startsWith("/") ? 15_000 : 240_000);
	});
	return request;
}
async function preloadPhoto(item: Item) {
	if (item.kind !== "photo" || item.state !== "ready") return;
	const image = new Image();
	image.fetchPriority = "low";
	image.src = (await photoSources(item.id)).preview;
}
// wait for scrolling to settle, then give previews priority over large originals.
type Upgrade = { id: string; original: boolean; show: (src: string) => void };
const upgrades = new WeakMap<HTMLImageElement, Upgrade>();
const visible = new Set<HTMLImageElement>();
let loading = 0;
let delay: number;
let resumeAt = 0;

async function upgrade(tile: HTMLImageElement, job: Upgrade) {
	visible.delete(tile);
	observer.unobserve(tile);
	loading++;
	try {
		const sources = await photoSources(job.id);
		const src = job.original ? sources.full : sources.preview;
		if (!src || upgrades.get(tile) !== job) return;
		const image = new Image();
		image.fetchPriority = "low";
		image.decoding = "async";
		image.src = src;
		await image.decode();
		if (upgrades.get(tile) === job) job.show(src);
	} catch {
		// leave the previous image in place if the next format cannot be decoded.
	} finally {
		loading--;
		scheduleUpgrade();
	}
}

function scheduleUpgrade() {
	window.clearTimeout(delay);
	if (document.hidden || !visible.size) return;
	const remaining = resumeAt - performance.now();
	if (remaining > 0) {
		delay = window.setTimeout(scheduleUpgrade, remaining);
		return;
	}
	// fill preview slots together. only the much larger originals wait for idle time.
	for (const tile of visible) {
		if (loading >= 4) return;
		const job = upgrades.get(tile)!;
		if (!job.original) void upgrade(tile, job);
	}
	if (!loading && visible.size) {
		const tile = visible.values().next().value!;
		delay = window.setTimeout(() => void upgrade(tile, upgrades.get(tile)!), 1200);
	}
}
const observer = new IntersectionObserver((entries) => {
	for (const entry of entries) {
		const tile = entry.target as HTMLImageElement;
		if (entry.isIntersecting && upgrades.has(tile)) visible.add(tile);
		else visible.delete(tile);
	}
	scheduleUpgrade();
});
document.addEventListener("visibilitychange", scheduleUpgrade);
window.addEventListener("scroll", () => {
	resumeAt = performance.now() + 90;
	scheduleUpgrade();
}, { passive: true });

function MosaicImage({ item }: { item: Item }) {
	const [{ src, stage }, setImage] = useState({ src: base + "thumb/" + item.id, stage: "thumb" });
	const [loaded, setLoaded] = useState(false);
	const ref = useRef<HTMLImageElement>(null);
	async function refreshSource() {
		if (stage === "thumb") return;
		const sources = await photoSources(item.id);
		const next = stage === "full" ? sources.full : sources.preview;
		if (next && next !== src) {
			setImage((current) => current.src === src ? { src: next, stage } : current);
		}
	}
	useEffect(() => {
		if (!loaded || item.kind !== "photo") return;
		if (stage === "full") return;
		const original = stage === "preview";
		if (original && (connection?.saveData || mediaFormat(item) === "raw")) return;
		const tile = ref.current!;
		upgrades.set(tile, {
			id: item.id, original,
			show: (src) => setImage({ src, stage: original ? "full" : "preview" }),
		});
		observer.observe(tile);
		return () => {
			observer.unobserve(tile);
			upgrades.delete(tile);
			visible.delete(tile);
			scheduleUpgrade();
		};
	}, [loaded, stage, item.kind, item.name, item.id]);
	return (
		<img
			ref={ref}
			loading="lazy"
			decoding="async"
			src={src}
			alt=""
			className={loaded ? "loaded" : ""}
			onLoad={() => setLoaded(true)}
			onPointerEnter={refreshSource}
		/>
	);
}
function Photo({ item }: { item: Item }) {
	const [ready, setReady] = useState(false);
	const [src, setSrc] = useState<string>();
	useEffect(() => {
		// native copy can fetch the jpeg again long after the viewer opened.
		function refreshPreview() {
			if (!document.hidden) void photoSources(item.id).then((sources) => setSrc(sources.preview));
		}
		refreshPreview();
		const timer = window.setInterval(refreshPreview, 30_000);
		document.addEventListener("visibilitychange", refreshPreview);
		return () => {
			window.clearInterval(timer);
			document.removeEventListener("visibilitychange", refreshPreview);
		};
	}, [item.id]);
	return (
		<>
			<img className="placeholder" src={base + "thumb/" + item.id} alt="" />
			<img
				className={ready ? "detail loaded" : "detail"}
				src={src}
				alt={item.name}
				fetchPriority="high"
				onPointerEnter={async () => setSrc((await photoSources(item.id)).preview)}
				onLoad={(event) => {
					const image = event.currentTarget;
					void image.decode().then(
						() => setReady(true),
						() => setReady(image.naturalWidth > 0),
					);
				}}
			/>
		</>
	);
}
async function clipboardPhoto(id: string) {
	const image = new Image();
	image.src = base + "copy/" + id;
	await image.decode();
	const canvas = document.createElement("canvas");
	canvas.width = image.naturalWidth;
	canvas.height = image.naturalHeight;
	canvas.getContext("2d")!.drawImage(image, 0, 0);
	return new Promise<Blob>((resolve, reject) => {
		canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Image unavailable")), "image/png");
	});
}
function CopyImage({ id }: { id: string }) {
	const [status, setStatus] = useState("Copy image");
	useEffect(() => {
		if (status === "Copy image" || status === "Copying…") return;
		const timer = window.setTimeout(() => setStatus("Copy image"), 3000);
		return () => window.clearTimeout(timer);
	}, [status]);
	async function copy() {
		setStatus("Copying…");
		try {
			// safari requires the clipboard write to start during the click.
			await navigator.clipboard.write([new ClipboardItem({ "image/png": clipboardPhoto(id) })]);
			setStatus("Copied");
		} catch {
			setStatus("Copy failed");
		}
	}
	return (
		<button className="copy-image" onClick={copy} disabled={status === "Copying…"} aria-live="polite">
			{status === "Copied" ? <Check /> : <Copy />}
			{status}
		</button>
	);
}
function Viewer({ items, start, close, refresh }: {
	items: Item[]; start: string; close: () => void; refresh: () => void;
}) {
	const [id, setId] = useState(start);
	const [confirm, setConfirm] = useState<Item>();
	const [deleting, setDeleting] = useState(false);
	const [error, setError] = useState("");
	async function remove() {
		if (!confirm || deleting) return;
		setDeleting(true);
		try {
			await api(base + "delete/" + confirm.id, {});
			close();
			refresh();
		} catch (err) {
			setError(message(err));
			setDeleting(false);
		}
	}
	const index = Math.max(
		0,
		items.findIndex((i) => i.id === id),
	);
	const item = items[index];
	const origin = useRef(0);
	const previous = items[(index + items.length - 1) % items.length];
	const following = items[(index + 1) % items.length];
	useEffect(() => {
		if (connection?.saveData || previous === item) return;
		// wait for a pause in navigation before warming the adjacent raw previews.
		const timer = window.setTimeout(() => {
			if (document.hidden) return;
			for (const neighbor of new Set([previous, following])) {
				if (mediaFormat(neighbor) === "raw") void preloadPhoto(neighbor);
			}
		}, 250);
		return () => window.clearTimeout(timer);
	}, [item, previous, following]);
	function next(n: number) {
		setId(n < 0 ? previous.id : following.id);
	}
	useEffect(() => {
		const key = (e: KeyboardEvent) => {
			if (confirm || e.target instanceof HTMLVideoElement) return;
			if (e.key === "ArrowLeft") next(-1);
			if (e.key === "ArrowRight") next(1);
		};
		window.addEventListener("keydown", key);
		return () => window.removeEventListener("keydown", key);
	});
	return (
		<Modal title={item.name} wide close={close}>
			<div className="counter">
				{index + 1} / {items.length}
				{item.kind === "photo" && item.state === "ready" && <CopyImage key={item.id} id={item.id} />}
			</div>
			<div
				className="stage"
				onTouchStart={(e) => (origin.current = e.touches[0].clientX)}
				onTouchEnd={(e) => {
					const diff = e.changedTouches[0].clientX - origin.current;
					if (Math.abs(diff) > 60) next(diff < 0 ? 1 : -1);
				}}
			>
				{item.state === "ready" ? (
					item.kind === "photo" ? (
						<Photo key={item.id} item={item} />
					) : (
						<video key={id} src={base + "preview/" + item.id} controls autoPlay playsInline />
					)
				) : (
					<p>
						{item.state === "pending"
							? "Preparing preview…"
							: "Preview unavailable. Download the original below."}
					</p>
				)}
			</div>
			{items.length > 1 && (
				<>
					<button className="icon prev" aria-label="Previous" onClick={() => next(-1)}>
						<ChevronLeft />
					</button>
					<button className="icon next" aria-label="Next" onClick={() => next(1)}>
						<ChevronRight />
					</button>
				</>
			)}
			<footer>
				<div>
					{item.name}
					<span>
						{item.uploader} · {date(item.taken)} · {size(item.size)}
					</span>
				</div>
				{item.canDelete && (
					<button className="icon delete" aria-label="Delete" onClick={() => {
						setError("");
						setConfirm(item);
					}}>
						<Trash2 />
					</button>
				)}
				<a className="button" download href={base + "original/" + item.id}>
					<Download />
					Original
				</a>
			</footer>
			{confirm && (
				<Modal title={confirm.kind === "photo" ? "Delete still?" : "Delete video?"}
					close={() => !deleting && setConfirm(undefined)}>
					<p>This permanently deletes {confirm.name} for everyone in the gallery.</p>
					{error && <p role="alert">{error}</p>}
					<div className="delete-actions">
						<button className="button" disabled={deleting} onClick={() => setConfirm(undefined)}>Cancel</button>
						<button className="primary" disabled={deleting} onClick={remove}>Delete permanently</button>
					</div>
				</Modal>
			)}
		</Modal>
	);
}
async function upload(file: File, progress: (n: number) => void) {
	const { id } = await api<{ id: string }>(base + "start", { name: file.name, size: file.size });
	let offset = 0;
	while (offset < file.size) {
		const block = file.slice(offset, offset + 8 * 1024 * 1024);
		for (let n = 0; ; n++) {
			try {
				const { received } = await api<{ received: number }>(
					base + "chunk/" + id + "?offset=" + offset,
					block,
				);
				offset = received;
				progress(received);
				break;
			} catch (e) {
				if (n >= 2) throw e;
				await new Promise((r) => setTimeout(r, 1000 * (n + 1)));
			}
		}
	}
}
function MergePeople({
	people, close, merged,
}: {
	people: Person[];
	close: () => void;
	merged: (keep: string, duplicate: string) => void;
}) {
	const [selected, select] = useState<string[]>([]);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [keep, duplicate] = selected.map((id) => people.find((p) => p.id === id));
	async function merge() {
		if (!keep || !duplicate || busy) return;
		setBusy(true);
		try {
			await api(base + "merge/" + keep.id, { duplicate: duplicate.id });
			merged(keep.id, duplicate.id);
		} catch (err) {
			setError(message(err));
			select([]);
			setBusy(false);
		}
	}
	return (
		<Modal title="Merge people" close={close}>
			<p>Choose the face to keep, then its duplicate.</p>
			<div className="merge-options">
				{people.map((p) => (
					<button
						key={p.id}
						aria-pressed={selected.includes(p.id)}
						disabled={busy}
						onClick={() => {
							setError("");
							select(selected.includes(p.id)
								? selected.filter((id) => id !== p.id)
								: [...selected.slice(0, 1), p.id]);
						}}
					>
						<img loading="lazy" src={base + "face/" + p.id} alt="" />
						<span>{p.name}</span>
						{p === keep ? <small>Keep</small> : p === duplicate && <Check />}
					</button>
				))}
			</div>
			{error && <p role="alert">{error}</p>}
			{keep && duplicate && (
				<>
					<p>Merge {duplicate.name} into {keep.name}? This can’t be undone.</p>
					<button className="primary" disabled={busy} onClick={merge}>Confirm merge</button>
				</>
			)}
		</Modal>
	);
}

const mediaFilters = [["all", "All"], ["photo", "Edited"], ["raw", "RAW"], ["video", "Videos"]] as const;

function useSuggestions(filter: string[], media: Item[]) {
	const [matches, setMatches] = useState(new Map<string, Set<string>>());
	const people = filter.join(",");
	// refresh when new stills or tags arrive, without rescanning on every poll.
	const revision = people && media
		.filter((item) => item.kind === "photo" && item.state === "ready")
		.map((item) => item.id + ":" + item.people.join(","))
		.join("/");
	useEffect(() => {
		if (!people) {
			setMatches(new Map());
			return;
		}
		const controller = new AbortController();
		const { signal } = controller;
		async function load() {
			// keep the scanner bounded even when several people are selected.
			for (const id of people.split(",")) {
				let ids: string[] = [];
				try {
					const response = await fetch(base + "suggest/" + id, { signal });
					if (response.ok) ids = (await response.json()).ids;
				} catch {
					// confirmed tags still work when suggestions are unavailable.
				}
				if (signal.aborted) return;
				setMatches((current) => new Map(current).set(id, new Set(ids)));
			}
		}
		void load();
		return () => controller.abort();
	}, [people, revision]);
	return matches;
}

function useMosaic(items: Item[], visible: boolean, chronological: boolean) {
	const grid = useRef<HTMLDivElement>(null);
	const [width, setWidth] = useState(0);
	useLayoutEffect(() => {
		const element = grid.current;
		if (!element) return;
		setWidth(element.getBoundingClientRect().width);
		const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
		observer.observe(element);
		return () => observer.disconnect();
	}, [visible]);

	if (!items.length || !width) return { grid, positions: [], height: 0 };
	const gap = width < 600 ? 3 : 6;
	const columns = Math.min(items.length, 5, Math.max(2, Math.round(width / 320)));
	const usable = width - gap * (columns - 1);
	const unit = usable / columns;
	if (columns === 1) {
		const tile = Math.min(width, 660, 640 * (items[0].aspect || 1));
		const height = tile / (items[0].aspect || 1);
		return { grid, positions: [{ top: 0, left: (width - tile) / 2, width: tile, height }], height };
	}
	// stagger the skyline and vary column widths without breaking the interior seams.
	const weights = [1.04, 0.92, 1.12, 0.96, 1].slice(0, columns);
	const total = weights.reduce((sum, w) => sum + w, 0);
	const widths = weights.map((w) => usable * w / total);
	const heights = [0.17, 0, 0.24, 0.08, 0.19].slice(0, columns).map((h) => h * unit);
	// start at the top left and keep the stagger when following capture time.
	if (chronological) heights.sort((a, b) => a - b);
	const counts = Array<number>(columns).fill(0);
	const positions = items.map((item) => {
		const top = Math.min(...heights);
		const column = heights.indexOf(top);
		const left = widths.slice(0, column).reduce((sum, w) => sum + w + gap, 0);
		// only the outside edge steps in and out. the inside edge stays aligned.
		const outer = column === 0 || column === columns - 1;
		const step = (counts[column]++ + (column === 0 ? 0 : 1)) % 4;
		const inset = outer ? [0.1, 0, 0.16, 0.04][step] * unit : 0;
		const tile = widths[column] - inset;
		const height = tile / (item.aspect || 1);
		heights[column] += height + gap;
		return { top, left: left + (column === 0 ? inset : 0), width: tile, height };
	});
	return { grid, positions, height: Math.max(...heights) - gap };
}

function SelectionBar({ selected, start, cancel, refresh }: {
	selected?: Set<string>;
	start: () => void;
	cancel: () => void;
	refresh: () => void;
}) {
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	useEffect(() => setError(""), [selected]);
	useEffect(() => {
		if (!selected || busy) return;
		const escape = (e: KeyboardEvent) => {
			if (e.key === "Escape" && !document.querySelector('[role="dialog"]')) cancel();
		};
		window.addEventListener("keydown", escape);
		return () => window.removeEventListener("keydown", escape);
	}, [selected, busy, cancel]);
	if (!selected) return (
		<button className="select-start button" onClick={start}>
			<SquareCheck /> Select
		</button>
	);
	async function download() {
		if (!selected?.size || busy) return;
		setError("");
		setBusy(true);
		try {
			const ids = [...selected];
			const link = document.createElement("a");
			link.download = "";
			if (ids.length === 1) link.href = base + "original/" + ids[0];
			else {
				const { ticket } = await api<{ ticket: string }>(base + "selection", { ids });
				link.href = base + "selected.zip/" + ticket;
			}
			link.click();
		} catch (err) {
			setError(message(err));
			refresh();
		} finally {
			setBusy(false);
		}
	}
	return (
		<div className="selection-bar" role="group" aria-label="Selection">
			{error && <p role="alert">{error}</p>}
			<span aria-live="polite">{selected.size} selected</span>
			<button className="primary" disabled={!selected.size || busy} onClick={download}>
				{busy ? <Loader className="spin" /> : <Download />} Download
			</button>
			<button className="icon" aria-label="Cancel selection" disabled={busy} onClick={cancel}>
				<X />
			</button>
		</div>
	);
}

function Trip({ gallery }: { gallery: Gallery }) {
	const [album, setAlbum] = useState<Album>();
	const orderKey = "gallery-order:" + gallery.id;
	const [chronological, setChronological] = useState(() => localStorage.getItem(orderKey) === "chronological");
	const [selected, setSelected] = useState<Set<string>>();
	function choose(id: string) {
		if (!selected) return setView(id);
		const next = new Set(selected);
		if (next.has(id)) next.delete(id);
		else next.add(id);
		setSelected(next);
	}
	const title = album?.title ?? gallery.title;
	const [renaming, setRenaming] = useState(false);
	const [renameError, setRenameError] = useState("");
	const [saving, setSaving] = useState(false);
	const [share, setShare] = useState(false),
		[view, setView] = useState(""),
		[kind, setKind] = useState<(typeof mediaFilters)[number][0]>("all");
	const [filter, setFilter] = useState<string[]>([]),
		[merging, setMerging] = useState(false),
		[edit, setEdit] = useState<Person>();
	const [status, setStatus] = useState(""),
		[error, setError] = useState(""),
		[drag, setDrag] = useState(false);
	const input = useRef<HTMLInputElement>(null);
	const ticket = useRef(0);
	const resetFilters = useRef(false);
	async function refresh() {
		const n = ++ticket.current;
		try {
			const result = await api<Album>(base + "list");
			if (n === ticket.current) {
				setAlbum(result);
				setSelected((current) => {
					if (!current?.size) return current;
					const remaining = new Set(result.media.filter((m) => current.has(m.id)).map((m) => m.id));
					return remaining.size === current.size ? current : remaining.size ? remaining : undefined;
				});
				if (resetFilters.current) {
					resetFilters.current = false;
					setFilter([]);
					setKind("all");
				} else {
					setFilter((ids) => ids.filter((id) => result.people.some((p) => p.id === id)));
				}
			}
		} catch (e) {
			if (n === ticket.current) {
				setError(message(e));
				setAlbum(undefined);
			}
		}
	}
	const media = album?.media ?? [];
	const pending = media.some(
		(m) => m.state === "pending" || (gallery.faces && m.state === "ready" && !m.scanned),
	);
	useEffect(() => {
		void refresh();
	}, []);
	useEffect(() => {
		const poll = setInterval(
			() => {
				if (!document.hidden) void refresh();
			},
			pending ? 2200 : 20000,
		);
		return () => clearInterval(poll);
	}, [pending]);
	useEffect(() => {
		if (!status) return;
		const stop = (e: BeforeUnloadEvent) => {
			e.preventDefault();
			e.returnValue = true;
		};
		window.addEventListener("beforeunload", stop);
		return () => window.removeEventListener("beforeunload", stop);
	}, [status]);
	async function add(files: File[]) {
		if (status || !files.length) return;
		setError("");
		const failed: string[] = [];
		// switch to all with a fresh list so deleted photos don't reload during uploads.
		if (kind !== "all" || filter.length) {
			resetFilters.current = true;
			void refresh();
		}
		for (const [i, f] of files.entries()) {
			const progress = (bytes: number) =>
				setStatus(`Uploading ${i + 1} of ${files.length} · ${Math.floor((bytes / f.size) * 100)}%`);
			progress(0);
			try {
				await upload(f, progress);
			} catch (err) {
				failed.push(f.name + " · " + message(err));
			}
			if (i % 10 === 0) void refresh();
		}
		setStatus("");
		void refresh();
		if (failed.length)
			setError(
				failed.slice(0, 3).join(" / ") +
					(failed.length > 3 ? " and " + (failed.length - 3) + " more" : ""),
			);
	}
	const suggestions = useSuggestions(gallery.invite ? filter : [], media);
	const looking = gallery.invite && kind !== "video" && filter.some((id) => !suggestions.has(id));
	const list = media.filter(
		(m) =>
			(kind === "all" || mediaFormat(m) === kind) &&
			filter.every((id) => m.people.includes(id) || suggestions.get(id)?.has(m.id)),
	).sort((a, b) => {
		if (chronological && a.taken !== b.taken) return a.taken - b.taken;
		// random upload ids keep the shuffle and timestamp ties stable across refreshes.
		return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
	});
	const photos = media.filter((m) => m.kind === "photo").length;
	const pick = () => input.current?.click();
	const empty = !media.length;
	const mosaic = useMosaic(list, !empty, chronological);
	return (
		<main
			className="trip"
			onDragOver={(e) => {
				e.preventDefault();
				setDrag(true);
			}}
			onDragLeave={(e) => {
				if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrag(false);
			}}
			onDrop={(e) => {
				e.preventDefault();
				setDrag(false);
				void add(Array.from(e.dataTransfer.files));
			}}
		>
			{drag && <div className="drag">Drop to upload</div>}
			<div className="title">
				<div>
					<div className="gallery-name">
						<h1>{title}</h1>
						{gallery.invite && (
							<button className="icon" aria-label="Rename gallery" onClick={() => {
								setRenameError("");
								setRenaming(true);
							}}>
								<Pencil />
							</button>
						)}
					</div>
					{album && (
						<p>
							{photos} {photos === 1 ? "still" : "stills"} · {media.length - photos}{" "}
							{media.length - photos === 1 ? "video" : "videos"} · {size(album.available)} available
						</p>
					)}
				</div>
				<div className="actions">
					{gallery.invite && (
						<button className="button" onClick={() => setShare(true)}>
							<Link2 /> Share
						</button>
					)}
					{!empty && (
						<a className="button" href={base + "all.zip"} download>
							<Download /> Download all
						</a>
					)}
					<button className="primary" disabled={!!status} onClick={pick}>
						<Upload />
						Upload
					</button>
					<input
						hidden
						ref={input}
						type="file"
						multiple
						accept={["image/*", "video/*", ".heic", ".heif", ".mov", ".mkv", ...rawExtensions].join(",")}
						onChange={(e) => {
							void add(Array.from(e.target.files ?? []));
							e.target.value = "";
						}}
					/>
				</div>
			</div>
			{error && <p role="alert">{error}</p>}
			{status && (
				<p role="status">
					<Loader className="spin" />
					{status}
				</p>
			)}
			{album && empty && (
				<button
					className={"first " + (title.toLowerCase() === "joshua tree" ? "desert" : "")}
					disabled={!!status}
					onClick={pick}
				>
					<span>
						<Plus /> Add stills and videos
					</span>
				</button>
			)}
			{!empty && (
				<>
					<div className="filters">
						<div className="media-controls">
							{mediaFilters.map(([k, label]) => (
								<button key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>
									{label}
								</button>
							))}
							<label className="gallery-order">
								<select
									aria-label="Gallery order"
									value={chronological ? "chronological" : "random"}
									onChange={(event) => {
										const order = event.currentTarget.value;
										setChronological(order === "chronological");
										localStorage.setItem(orderKey, order);
									}}
								>
									<option value="random">Random</option>
									<option value="chronological">Chronological</option>
								</select>
								<ChevronDown aria-hidden="true" />
							</label>
						</div>
						{gallery.faces === 1 && (pending || looking) && <small>Finding faces…</small>}
						{gallery.invite && album && album.people.length > 1 && (
							<button className="merge" onClick={() => setMerging(true)}>Merge people</button>
						)}
					</div>
					{!!album?.people.length && (
						<div className="people">
							{album.people.map((p) => (
								<div key={p.id} className={filter.includes(p.id) ? "selected" : ""}>
									<button
										aria-pressed={filter.includes(p.id)}
										onClick={() =>
											setFilter(
												filter.includes(p.id) ? filter.filter((f) => f !== p.id) : [...filter, p.id],
											)
										}
									>
										<img loading="lazy" src={base + "face/" + p.id} alt="" />
										{p.name}
									</button>
									<button aria-label={"Rename " + p.name} onClick={() => setEdit(p)}>
										<Pencil />
									</button>
								</div>
							))}
							{!!filter.length && <button onClick={() => setFilter([])}>Clear</button>}
						</div>
					)}
					{media.some((m) => m.scanned === -1) && <p>Some faces couldn’t be processed.</p>}
					<SelectionBar
						selected={selected}
						start={() => setSelected(new Set())}
						cancel={() => setSelected(undefined)}
						refresh={refresh}
					/>
					<div className="grid" ref={mosaic.grid} style={{ height: mosaic.height }}>
						{list.map((m, index) => (
							<button
								key={m.id}
								style={mosaic.positions[index]}
								aria-label={m.name}
								aria-pressed={selected?.has(m.id)}
								aria-description={filter.some((id) => !m.people.includes(id)) ? "Suggested" : undefined}
								onPointerEnter={(event) => {
									if (!selected && event.pointerType === "mouse") preloadPhoto(m);
								}}
								onFocus={(event) => {
									if (!selected && event.currentTarget.matches(":focus-visible")) preloadPhoto(m);
								}}
								onClick={() => choose(m.id)}
							>
								{m.state === "ready" ? (
									<MosaicImage item={m} />
								) : m.state === "pending" ? (
									<Loader className="spin" />
								) : (
									<span>
										<ImageOff /> No preview
									</span>
								)}
								{selected && (
									<span className="selection-check" aria-hidden="true">
										{selected.has(m.id) && <Check />}
									</span>
								)}
								{filter.some((id) => !m.people.includes(id)) && (
									<span className="suggested">Suggested</span>
								)}
								{m.duration !== null && (
									<time>
										<Play />
										{clock(m.duration)}
									</time>
								)}
							</button>
						))}
					</div>
					{!list.length && !looking && <p>No matches. Try fewer filters.</p>}
				</>
			)}
			{view && !!list.length && <Viewer start={view} items={list} close={() => setView("")} refresh={refresh} />}
			{share && <Invite gallery={gallery} close={() => setShare(false)} />}
			{renaming && (
				<Modal title="Rename gallery" close={() => setRenaming(false)}>
					<form onSubmit={async (e) => {
						e.preventDefault();
						const name = new FormData(e.currentTarget).get("title");
						setSaving(true);
						try {
							await api(base + "rename", { title: name });
							await refresh();
							setRenaming(false);
						} catch (err) {
							setRenameError(message(err));
						} finally {
							setSaving(false);
						}
					}}>
						<input aria-label="Gallery name" name="title" defaultValue={title}
							maxLength={60} required onFocus={(e) => e.target.select()} />
						{renameError && <p role="alert">{renameError}</p>}
						<button className="primary" disabled={saving}>Save</button>
					</form>
				</Modal>
			)}
			{merging && album && (
				<MergePeople
					people={album.people}
					close={() => setMerging(false)}
					merged={(keep, duplicate) => {
						setMerging(false);
						setFilter((ids) => [...new Set(ids.map((id) => id === duplicate ? keep : id))]);
						void refresh();
					}}
				/>
			)}
			{edit && (
				<Modal title="Name this person" close={() => setEdit(undefined)}>
					<form
						onSubmit={async (e) => {
							const name = new FormData(e.currentTarget).get("name");
							e.preventDefault();
							try {
								await api(base + "rename/" + edit.id, { name });
								void refresh();
								setEdit(undefined);
							} catch (err) {
								setError(message(err));
								setEdit(undefined);
							}
						}}
					>
						<input
							aria-label="Name"
							name="name"
							required
							maxLength={40}
							defaultValue={edit.name}
							onFocus={(e) => e.target.select()}
						/>
						<button className="primary">Save</button>
					</form>
				</Modal>
			)}
		</main>
	);
}
function App() {
	const [user, setUser] = useState<Session | null>();
	const [error, setError] = useState("");
	useEffect(() => {
		api<Session | null>("/api/session")
			.then(setUser)
			.catch((e) => setError(message(e)));
	}, []);
	shareOrigin = user?.shareOrigin || location.origin;
	const gallery = user?.galleries.find((g) => g.id === gid);
	return (
		<>
			<Header user={user} showBack={!!gallery && !invite} />
			{error ? (
				<p role="alert">{error}</p>
			) : user === undefined ? null : !user || invite ? (
				<Entry user={user} />
			) : gallery ? (
				<Trip gallery={gallery} />
			) : (
				<Library user={user} />
			)}
		</>
	);
}
createRoot(document.getElementById("root")!).render(<App />);
