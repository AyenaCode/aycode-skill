// A landscape picture in a vertical frame, for the skills that make Shorts out of a 16:9 video. Both are ffmpeg
// filtergraphs with one input and one output, so they fit in -vf or inside a longer chain.

// Cover-scaled and cropped to w×h around a column centred at x (0 left, 0.5 centre, 1 right). From 16:9 to 9:16 the
// column keeps 32 % of the width.
export const recadre = (w, h, x = 0.5) => `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h}:x=(iw-ow)*${x}:y=(ih-oh)/2,setsar=1`;

// The whole picture at the frame's width, centred on a blurred and darkened copy of itself. The blur runs on a copy
// an eighth of the size: cheap, and well under boxblur's radius limit (half the smaller side of each plane).
export function flou(w, h) {
	const even = (x) => Math.max(2, Math.round(x / 2) * 2);
	const [bw, bh] = [even(w / 8), even(h / 8)];
	return [
		`split[fl_a][fl_b]`,
		`[fl_a]scale=${bw}:${bh}:force_original_aspect_ratio=increase,crop=${bw}:${bh},boxblur=10:2,scale=${w}:${h},eq=brightness=-0.12[fl_bg]`,
		`[fl_b]scale=${w}:-2[fl_fg]`,
		`[fl_bg][fl_fg]overlay=(W-w)/2:(H-h)/2,setsar=1`
	].join(';');
}
