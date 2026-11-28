// Speech measures shared by the video skills: how long a line takes to say, where a take's voice starts and ends.
import { decode, len, SR } from './dsp.mjs';

// Spoken length: syllables are a steadier measure than words (French: a final silent e is not said).
export function syllables(text) {
	let n = 0;
	for (const w of text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)) {
		if (/^\d+$/.test(w)) {
			n += Math.max(1, Math.ceil(w.length * 1.6));
			continue;
		}
		const groups = w.match(/[aeiouyàâäéèêëîïôöùûüœæ]+/g)?.length ?? 1;
		n += Math.max(1, groups - (groups > 1 && /[^aeiouéèêë](e|es|ent)$/.test(w) ? 1 : 0));
	}
	return n;
}

// Where the voice starts and ends in a clip, in seconds, with `pre` and `post` seconds of margin. The voice is
// the first and the last stretch that stays above `threshold` for `hold` seconds, so a shorter click is not
// taken for it. (silenceremove with start_duration also skips such clicks, but it drops the first `hold` seconds
// of the voice with them: the attack consonant of each line, and the end of its last word.)
export async function voiced(file, { threshold = -45, hold = 0.05, pre = 0.02, post = 0.04 } = {}) {
	const { L } = await decode(file, { mono: true });
	const hop = len(0.005);
	const win = len(0.02);
	const floor = win * 10 ** (threshold / 10); // energy of one window at the threshold
	const loud = []; // loud[j]: the window starting at j * hop is above the threshold
	let e = 0;
	for (let i = 0; i < L.length; i++) {
		e += L[i] * L[i] - (i >= win ? L[i - win] * L[i - win] : 0);
		if (i >= win - 1 && (i - win + 1) % hop === 0) loud.push(e > floor);
	}
	const need = Math.ceil(hold / 0.005);
	let first = -1;
	for (let j = 0, n = 0; j < loud.length && first < 0; j++) if ((n = loud[j] ? n + 1 : 0) >= need) first = j - need + 1;
	if (first < 0) return null;
	let last = -1;
	for (let j = loud.length - 1, n = 0; j >= 0 && last < 0; j--) if ((n = loud[j] ? n + 1 : 0) >= need) last = j + need - 1;
	return [Math.max(0, (first * hop) / SR - pre), Math.min(L.length / SR, (last * hop + win) / SR + post)];
}
