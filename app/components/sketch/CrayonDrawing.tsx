// one crayon drawing per screen. art comes from scripts/draw-health.cjs.
export default function CrayonDrawing({
	name,
	width = 170,
}: {
	name: "heart" | "tube";
	width?: number;
}) {
	return (
		<div
			aria-hidden="true"
			className={`crayon-drawing crayon-${name}`}
			style={{ width }}
		/>
	);
}
