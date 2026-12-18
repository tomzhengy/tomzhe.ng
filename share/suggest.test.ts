import { expect, test } from "bun:test";
import { suggest } from "./suggest";

test("there are no suggestions when the gallery is empty or fully tagged", async () => {
	const photos = [{ id: "tagged", path: "unused", people: ["target"] }];
	expect(await suggest([], [[1]], "target")).toEqual([]);
	expect(await suggest(photos, [[1]], "target")).toEqual([]);
	expect(await suggest(photos, [], "other")).toEqual([]);
});

test("suggestions rank profiles and back views without changing tags", async () => {
	const proc = Bun.spawn(["uv", "run", "--script", import.meta.dir + "/suggest_test.py"], {
		env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" }, stderr: "inherit",
	});
	expect(await proc.exited).toBe(0);
}, 30_000);
