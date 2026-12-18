import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

type Photo = { id: string; path: string; people: string[] };
type Input = { id: string; path: string; tagged: boolean };

const scanner = fileURLToPath(new URL("./suggest.py", import.meta.url));
const cache = new Map<string, { expires: number; ids: string[] }>();
const running = new Map<string, Promise<string[]>>();

// photos arrive in capture order. cap work and prefer neighbors of known shots.
function select(photos: Photo[], person: string): Input[] {
	const anchors = photos.flatMap((p, i) => p.people.includes(person) ? [i] : []);
	if (anchors.length === photos.length) return [];
	if (!anchors.length) {
		// a person may have been tagged only in videos.
		return photos.slice(0, 36).map(({ id, path }) => ({ id, path, tagged: false }));
	}
	const selected = new Set<number>();
	const count = Math.min(anchors.length, 6);
	for (let i = 0; i < count; i++) {
		selected.add(anchors[Math.round(i * (anchors.length - 1) / Math.max(1, count - 1))]);
	}
	const references = [...selected];
	for (let radius = 1; radius < photos.length && selected.size < 36; radius++) {
		for (const index of references) {
			for (const next of [index - radius, index + radius]) {
				if (photos[next] && !photos[next].people.includes(person)) selected.add(next);
				if (selected.size === 36) break;
			}
			if (selected.size === 36) break;
		}
	}
	return [...selected].map(i => ({
		id: photos[i].id, path: photos[i].path, tagged: photos[i].people.includes(person),
	}));
}

async function scan(input: string, photos: Input[]): Promise<string[]> {
	// private paths and face vectors only travel over stdin, never argv or logs.
	const child = Bun.spawn(["uv", "run", "--offline", "--script", scanner], {
		env: { PATH: process.env.PATH, HOME: process.env.HOME, PYTHONDONTWRITEBYTECODE: "1" },
		stdin: new Blob([input]), stdout: "pipe", stderr: "ignore",
		timeout: 25_000, killSignal: "SIGKILL",
	});
	const [code, output] = await Promise.all([child.exited, new Response(child.stdout).text()]);
	if (code !== 0) throw new Error("Photo suggestions unavailable");
	const allowed = new Set(photos.filter(p => !p.tagged).map(p => p.id));
	const ids: string[] = JSON.parse(output);
	return ids.filter(id => allowed.delete(id));
}

export async function suggest(photos: Photo[], embeddings: number[][], person: string): Promise<string[]> {
	const selected = select(photos, person);
	if (!selected.length || !embeddings.length) return [];
	const input = JSON.stringify({ photos: selected, embeddings: embeddings.slice(0, 16) });
	// media ids and previews are immutable. tag changes and merges invalidate this key.
	const key = createHash("sha256").update(person).update(input).digest("hex");
	const hit = cache.get(key);
	if (hit && hit.expires > Date.now()) return hit.ids.slice();
	const pending = running.get(key);
	if (pending) return (await pending).slice();
	if (running.size >= 2) throw new Error("Photo suggestions busy. Try again shortly.");
	const job = scan(input, selected);
	running.set(key, job);
	try {
		const ids = await job;
		if (cache.size >= 32) cache.delete(cache.keys().next().value!);
		cache.set(key, { ids, expires: Date.now() + 300_000 });
		return ids.slice();
	} finally {
		running.delete(key);
	}
}
