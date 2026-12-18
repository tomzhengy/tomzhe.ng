import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const exec = promisify(execFile);
const scanner = fileURLToPath(new URL("./faces.py", import.meta.url));

type Detection = { embedding: number[]; file: string };
type Person = { id: string; embedding: number[] };

export async function detectFaces(
	preview: string, kind: "photo" | "video", outputDir: string,
): Promise<Detection[]> {
	const { stdout } = await exec("uv", ["run", "--script", scanner, preview, kind, outputDir], {
		timeout: 180_000, killSignal: "SIGKILL", maxBuffer: 8 * 1024 * 1024,
	});
	return JSON.parse(stdout);
}

export function clusterFaces(
	detections: Detection[], existingPeople: Person[],
): Array<Detection & { personId: string | null }> {
	// sface vectors are unit length, so their dot product is cosine similarity.
	const candidates = [];
	for (const [index, face] of detections.entries()) {
		for (const person of existingPeople) {
			const score = face.embedding.reduce((sum, x, i) => sum + x * person.embedding[i], 0);
			if (score >= 0.45) candidates.push({ index, person, score });
		}
	}

	// assign strong matches first, using each person at most once per item.
	const used = new Set<string>();
	const matches = new Map<number, Person>();
	for (const { index, person } of candidates.sort((a, b) => b.score - a.score)) {
		if (matches.has(index) || used.has(person.id)) continue;
		matches.set(index, person);
		used.add(person.id);
	}

	return detections.map((face, index) => {
		const person = matches.get(index);
		if (!person) return { ...face, personId: null };
		// update gradually as the gallery gains new lighting and viewpoints.
		const mixed = person.embedding.map((x, i) => 0.8 * x + 0.2 * face.embedding[i]);
		const norm = Math.hypot(...mixed);
		return { file: face.file, personId: person.id, embedding: mixed.map(x => x / norm) };
	});
}
