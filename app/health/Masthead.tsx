"use client";

import { useEffect, useState } from "react";
import SketchIcon from "../components/sketch/SketchIcon";
import { formatRelativeTime } from "./format";

interface MastheadProps {
	syncedAt: number | null;
	syncing?: boolean;
	onSync?: () => void;
}

const actionButtonStyle = (
	hovered: boolean,
	disabled: boolean,
): React.CSSProperties => ({
	display: "inline-flex",
	alignItems: "center",
	gap: 8,
	padding: "8px 12px",
	border: `1px solid ${hovered && !disabled ? "var(--fg-mute)" : "var(--rule-strong)"}`,
	fontFamily: "var(--f-mono)",
	fontSize: 11,
	letterSpacing: "0.08em",
	color: disabled ? "var(--fg-mute)" : "var(--fg-soft)",
	background: "transparent",
	cursor: disabled ? "default" : "pointer",
	textTransform: "none",
	transition: "border-color 160ms ease, color 160ms ease",
	font: "inherit",
	textDecoration: "none",
});

export default function Masthead({ syncedAt, syncing, onSync }: MastheadProps) {
	const [now, setNow] = useState(() => Date.now());
	const [hover, setHover] = useState(false);
	const [linkHover, setLinkHover] = useState(false);

	useEffect(() => {
		const t = setInterval(() => setNow(Date.now()), 60_000);
		return () => clearInterval(t);
	}, []);

	// keep the label stable on hover — swapping text on hover changes the
	// button's width, which can pull the cursor out of the button and cause
	// a flicker between the two states.
	const syncLabel = syncing
		? "Syncing…"
		: syncedAt == null
			? "Sync now"
			: `Synced · ${formatRelativeTime(syncedAt, now)}`;

	return (
		<header
			className="hp-masthead"
			style={{
				display: "grid",
				gridTemplateColumns: "1fr auto",
				gap: 24,
				alignItems: "center",
				paddingBottom: 22,
				borderBottom: "1px solid var(--rule-strong)",
			}}
		>
			<div style={{ display: "flex", alignItems: "baseline", gap: 14 }}>
				<h1
					style={{
						fontFamily: "var(--f-serif)",
						fontWeight: 400,
						fontSize: 40,
						letterSpacing: "-0.01em",
						margin: 0,
						color: "var(--foreground)",
					}}
				>
					Health
				</h1>
			</div>

			<div style={{ display: "flex", gap: 8 }}>
				{/* a plain link: the health worker maps this path to /biomarkers */}
				<a
					href="/health/biomarkers"
					onMouseEnter={() => setLinkHover(true)}
					onMouseLeave={() => setLinkHover(false)}
					style={actionButtonStyle(linkHover, false)}
				>
					<SketchIcon name="flask" size={18} />
					<span
						style={{
							fontFamily: "var(--f-mono)",
							fontSize: 11,
							letterSpacing: "0.08em",
						}}
					>
						Biomarkers
					</span>
				</a>

				<button
					type="button"
					onClick={() => {
						if (!syncing && onSync) onSync();
					}}
					onMouseEnter={() => setHover(true)}
					onMouseLeave={() => setHover(false)}
					disabled={syncing || !onSync}
					style={actionButtonStyle(hover, syncing || !onSync)}
				>
					<SketchIcon
						name="sync"
						size={18}
						className={syncing ? "hp-syncing" : undefined}
					/>
					<span
						style={{
							fontFamily: "var(--f-mono)",
							fontSize: 11,
							letterSpacing: "0.08em",
						}}
					>
						{syncLabel}
					</span>
				</button>
			</div>
		</header>
	);
}
