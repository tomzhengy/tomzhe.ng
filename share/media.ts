import { execFile } from "node:child_process";
import { mkdtemp, rename, rm, stat, statfs } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const exec = promisify(execFile);
const photo = fileURLToPath(new URL("./photo.py", import.meta.url));
const limits = { timeout: 60_000, killSignal: "SIGKILL" } as const;
export const diskReserve = 15e9;

type MediaInfo = {
	width: number;
	height: number;
	duration: number | null;
	takenAt: number | null;
};

function scale(edge: number) {
	return `scale=w='min(${edge},iw)':h='min(${edge},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2`;
}

async function video(input: string, thumb: string, preview: string, budget: number): Promise<MediaInfo> {
	// restrict untrusted inputs to local video containers, never playlists or urls.
	const source = [
		"-v", "error", "-protocol_whitelist", "file",
		"-format_whitelist", "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm",
		"-threads", "2", "-max_pixels", "40000000", "-i", input,
	];
	const { stdout } = await exec("ffprobe", [
		...source, "-select_streams", "V:0", "-of", "json", "-show_entries",
		"stream=width,height,color_transfer:stream_side_data=rotation:format=duration,bit_rate:format_tags=creation_time,com.apple.quicktime.creationdate",
	], limits);
	const { streams, format } = JSON.parse(stdout);
	const stream = streams[0];
	const duration = Number(format.duration);
	if (!stream?.width || !stream.height || !(duration > 0 && Number.isFinite(duration))) {
		throw new Error("Invalid video");
	}
	const rotation = stream.side_data_list?.find((item: { rotation?: number }) => item.rotation)?.rotation;
	const { width, height } = stream;
	const date = Date.parse(format.tags?.["com.apple.quicktime.creationdate"] ?? format.tags?.creation_time);
	const bitrate = Math.min(2_500_000, Math.max(400_000, Number(format.bit_rate) || 2_500_000));

	// homebrew's ffmpeg 9 handles hdr via scale. ubuntu's ffmpeg 6 uses zscale.
	const mac = process.platform === "darwin";
	const hdr = ["arib-std-b67", "smpte2084"].includes(stream.color_transfer);
	const color = mac
		? ":out_primaries=bt709:out_transfer=bt709:out_color_matrix=bt709:intent=perceptual"
		: hdr ? ",zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable,zscale=t=bt709:m=bt709:r=tv" : "";
	const encoder = mac
		? ["-c:v", "h264_videotoolbox", "-allow_sw", "1"]
		: ["-c:v", "libx264", "-preset", "veryfast", "-threads", "2"];
	await exec("ffmpeg", [
		"-nostdin", ...source, "-map", "0:V:0", "-map", "0:a:0?",
		"-map_metadata", "-1", "-map_chapters", "-1", "-filter_threads", "2",
		"-vf", scale(1440) + color + ",format=yuv420p", "-fpsmax", "30",
		...encoder, "-b:v", String(bitrate), "-g", "60",
		"-c:a", "aac", "-b:a", "128k", "-ac", "2", "-movflags", "+faststart",
		"-fs", String(budget), "-f", "mp4", preview,
	], { ...limits, timeout: 3_600_000 });
	// ffmpeg can report success even if the file size limit cuts a clip short.
	if ((await stat(preview)).size >= budget) throw new Error("Video exceeds available space");
	await exec("ffmpeg", [
		"-nostdin", "-v", "error", "-i", preview, "-frames:v", "1",
		"-vf", scale(640) + ":out_range=full,thumbnail=30", "-q:v", "3", "-f", "mjpeg", thumb,
	], limits);
	return {
		width: Math.abs(rotation) === 90 ? height : width,
		height: Math.abs(rotation) === 90 ? width : height,
		duration,
		takenAt: Number.isFinite(date) ? date : null,
	};
}

export async function processMedia(
	input: string, thumb: string, preview: string, kind: "photo" | "raw" | "video",
	byteLimit = Infinity,
): Promise<MediaInfo> {
	const disk = await statfs(dirname(preview));
	const budget = Math.floor(Math.min(byteLimit, disk.bavail * disk.bsize - diskReserve));
	if (budget <= 0) throw new Error("No space for previews");
	const staging = await mkdtemp(join(dirname(preview), ".preview-"));
	const image = join(staging, "thumb");
	const output = join(staging, "preview");
	try {
		const info = kind === "video"
			? await video(input, image, output, budget)
			: JSON.parse((await exec("uv", ["run", "--script", photo, input, image, output, kind], limits)).stdout);
		if ((await stat(image)).size + (await stat(output)).size > budget) {
			throw new Error("Previews exceed available space");
		}
		await rename(image, thumb);
		await rename(output, preview);
		return info;
	} finally {
		await rm(staging, { recursive: true, force: true });
	}
}
