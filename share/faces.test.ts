import { expect, test } from "bun:test";
import { clusterFaces } from "./faces";

const person = { id: "one", embedding: [1, 0] };
const first = { file: "first.jpg", embedding: [0.8, 0.6] };
const second = { file: "second.jpg", embedding: [1, 0] };

test("the strongest match wins, even if it was detected later", () => {
	const matches = clusterFaces([first, second], [person]);
	expect(matches.map(m => m.personId)).toEqual([null, "one"]);
	expect(matches.map(m => m.file)).toEqual(["first.jpg", "second.jpg"]);
});

test("the updated embedding stays normalized without changing earlier records", () => {
	const [match] = clusterFaces([first], [person]);
	expect(match.personId).toBe("one");
	expect(Math.hypot(...match.embedding)).toBeCloseTo(1);
	expect(match.embedding[1]).toBeGreaterThan(0);
	expect(person.embedding).toEqual([1, 0]);
});

test("only people supplied for this gallery can match", () => {
	expect(clusterFaces([first], [person])[0].personId).toBe("one");
	expect(clusterFaces([first], [])[0].personId).toBeNull();
	expect(clusterFaces([{ file: "other.jpg", embedding: [0, 1] }], [person])[0].personId).toBeNull();
	expect(clusterFaces([], [person])).toEqual([]);
});
