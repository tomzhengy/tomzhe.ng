import type { Item } from "./types";

export const rawExtensions = [
	".raw", ".dng", ".cr2", ".cr3", ".crw", ".nef", ".nrw", ".arw", ".srf", ".sr2",
	".raf", ".rw2", ".orf", ".ori", ".pef", ".srw", ".rwl", ".3fr", ".fff", ".iiq",
	".mos", ".mrw", ".x3f", ".erf", ".kdc", ".dcr", ".mef", ".mdc", ".gpr",
];

export function isRaw(name: string) {
	return rawExtensions.includes(name.slice(name.lastIndexOf(".")).toLowerCase());
}

export function mediaFormat(item: Pick<Item, "kind" | "name">) {
	return item.kind === "photo" && isRaw(item.name) ? "raw" : item.kind;
}
