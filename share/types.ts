export type Gallery = {
	id: string;
	title: string;
	invite?: string;
	faces: number;
	count: number;
	cover: string | null;
};
export type Session = { shareOrigin?: string; name: string; owner: boolean; galleries: Gallery[] };
export type Item = {
	id: string;
	name: string;
	kind: "photo" | "video";
	uploader: string;
	canDelete: boolean;
	aspect: number;
	size: number;
	duration: number | null;
	state: "pending" | "ready" | "failed";
	taken: number;
	people: string[];
	scanned: number;
};
export type Person = { id: string; name: string };
export type Album = { title: string; media: Item[]; people: Person[]; available: number };
