import { useEffect, useState } from "react";
import { Check, Play } from "lucide-react";
import type { Item, Person } from "./types";
import "./review.css";

const limit = 80;

export function Review({
	person,
	base,
	media,
	close,
	refresh,
}: {
	person: Person;
	base: string;
	media: Item[];
	close: () => void;
	refresh: () => void;
}) {
	const [suggestions, setSuggestions] = useState<string[]>();
	const [selected, setSelected] = useState<string[]>([]);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState("");
	const untagged = media.filter((m) => m.state === "ready" && !m.people.includes(person.id));

	useEffect(() => {
		const controller = new AbortController();
		const { signal } = controller;
		fetch(base + "suggest/" + person.id, { signal })
			.then(async (response) => {
				const ids = response.ok && (await response.json()).ids;
				if (!signal.aborted) setSuggestions(Array.isArray(ids) ? ids : []);
			})
			.catch(() => {
				if (!signal.aborted) setSuggestions([]);
			});
		return () => controller.abort();
	}, [base, person.id]);

	// suggestions set the order only. recheck selections against the latest gallery as it refreshes.
	const remaining = new Map(untagged.map((m) => [m.id, m]));
	const chosen = selected.flatMap((id) => remaining.get(id) ?? []);
	const suggested: Item[] = [];
	for (const id of suggestions ?? []) {
		const item = remaining.get(id);
		if (item) {
			suggested.push(item);
			remaining.delete(id);
		}
	}
	const ids = chosen.map((m) => m.id);
	const noun = chosen.every((m) => m.kind === chosen[0].kind)
		? chosen[0]?.kind === "photo" ? "still" : "video"
		: "item";

	function toggle(id: string) {
		setError("");
		if (ids.includes(id)) setSelected(ids.filter((value) => value !== id));
		else if (ids.length < limit) setSelected([...ids, id]);
		else setError(`Tag up to ${limit} items at a time.`);
	}

	async function save() {
		if (!ids.length || saving) return;
		setSaving(true);
		setError("");
		try {
			const response = await fetch(base + "tag/" + person.id, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ ids }),
			});
			if (!response.ok) {
				const body = await response.json().catch(() => null);
				setError(body?.error || "Couldn’t save tags. Please try again.");
				setSaving(false);
				return;
			}
		} catch {
			setError("Couldn’t save tags. Please try again.");
			setSaving(false);
			return;
		}
		refresh();
		close();
	}

	function group(title: string, items: Item[]) {
		if (!items.length) return null;
		return (
			<section aria-label={title}>
				<small>{title}</small>
				<div className="review-grid">
					{items.map((item) => {
						const checked = ids.includes(item.id);
						return (
							<button
								key={item.id}
								aria-label={item.name}
								aria-pressed={checked}
								disabled={saving}
								onClick={() => toggle(item.id)}
							>
								<img loading="lazy" decoding="async" src={base + "thumb/" + item.id} alt="" />
								{item.kind === "video" && <Play className="review-video" />}
								{checked && <Check className="review-check" />}
							</button>
						);
					})}
				</div>
			</section>
		);
	}

	if (!untagged.length) return <p>No more stills or videos to tag.</p>;
	return (
		<div className="review">
			<div className="review-scroll">
				{!suggestions && <p role="status">Looking for suggestions…</p>}
				{group("Suggestions", suggested)}
				{group(suggested.length ? "Other stills and videos" : "Stills and videos", [
					...remaining.values(),
				])}
			</div>
			{error && <p role="alert">{error}</p>}
			<button className="primary" disabled={saving || !ids.length} onClick={save}>
				{saving
					? "Saving…"
					: ids.length
						? `Tag ${person.name} in ${ids.length} ${noun}${ids.length === 1 ? "" : "s"}`
						: "Select stills or videos"}
			</button>
		</div>
	);
}
