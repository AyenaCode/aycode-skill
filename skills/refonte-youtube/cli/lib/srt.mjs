// The subtitles of the export (.srt): the script, punctuation included and French numbers in digits, in cues of two lines of 42
// characters at most, timed on the words of the voice and long enough to be read.
import { syllables } from '../../../../shared/parole.mjs';
import { enChiffres } from './chiffres.mjs';
import { keywordAt } from './timeline.mjs';
import { srtTime } from './util.mjs';

const LINE = 42;
const MAX = 2 * LINE;
// Under this, a cue flashes by.
export const COURT = 1;
// Two lines of the script share a cue only when the voice hardly stops between them (seconds).
const PROCHE = 0.5;
const NBSP = '\u00a0';
const length = (words) => words.join(' ').length;

// The words of a line with their marks: French sets « ? ! : ; » and quotes apart from the word they belong to.
// Same count and order as wordsOf (util.mjs), which drops the marks standing alone.
export function motsPonctues(text) {
	const out = [];
	let open = '';
	for (const m of String(text).split(/\s+/).filter(Boolean)) {
		if (/[\p{L}\p{N}]/u.test(m)) {
			out.push(open + m);
			open = '';
		} else if (/^[«“(\[]+$/.test(m) || !out.length) open += m + (m.endsWith('«') ? NBSP : '');
		else if (/^[–—-]+$/.test(m)) open += `${m} `;
		else out[out.length - 1] += (/^[….,)\]]/.test(m) ? '' : NBSP) + m;
	}
	return out;
}

// The words of a line, cut after each sentence, or after a comma once the cue is long: [{ start, words }].
export function morceaux(words) {
	const out = [];
	let cur = [];
	const push = (next) => {
		if (cur.length) out.push({ start: next - cur.length, words: cur });
		cur = [];
	};
	words.forEach((w, i) => {
		if (cur.length && length([...cur, w]) > MAX) push(i);
		cur.push(w);
		if (/[.!?…;:][»”")\]\s]*$/u.test(w) || (/,$/.test(w) && length(cur) > LINE - 2)) push(i + 1);
	});
	push(words.length);
	return out;
}

// Cues that flash by join the neighbour closest in time. « … » is a wait: what comes after it stays hidden until said.
function reunir(cues) {
	const out = cues.map((c) => ({ ...c }));
	const fits = (p, q) => p && q && !/…[»”"\s]*$/u.test(p.text) && p.text.length + 1 + q.text.length <= MAX && q.a - p.z < PROCHE;
	for (let i = 0; i < out.length; ) {
		const [p, c, n] = [out[i - 1], out[i], out[i + 1]];
		const [before, after] = [fits(p, c), fits(c, n)];
		if (c.z - c.a >= COURT || (!before && !after)) i++;
		else if (after && (!before || n.a - c.z < c.a - p.z)) out.splice(i, 2, { a: c.a, z: n.z, text: `${c.text} ${n.text}` });
		else out.splice(--i, 2, { a: p.a, z: c.z, text: `${p.text} ${c.text}` });
	}
	return out;
}

// items: those of the timeline; takes: the transcribed words of each take (work/mots.json); langue: the one of
// refonte.json. Returns [{ a, z, text }].
export function sousTitres(items, takes = {}, langue = 'fr') {
	const french = !langue || /^(auto|fr)/i.test(langue);
	const cues = [];
	for (const { voice, line } of items) {
		if (!voice) continue;
		const words = motsPonctues(line.text);
		const shown = french ? enChiffres(words) : words.map((text) => ({ text, n: 1 }));
		// Cut on what is shown; timed on the words as they are said.
		const rank = [0];
		for (const { n } of shown) rank.push(rank.at(-1) + n);
		const parts = morceaux(shown.map((t) => t.text)).map((p) => ({ words: p.words, start: rank[p.start] }));
		let last = 0;
		const starts = parts.map(({ start }, i) => {
			if (!i) return 0;
			const said = keywordAt(line, { start }, takes[voice.id]?.words, voice.dur, syllables).at;
			// A word found too early (one said twice): the share of syllables decides.
			last = said > last ? said : Math.max(last, keywordAt(line, { start }, null, voice.dur, syllables).at);
			return (last = Math.min(last, voice.dur));
		});
		parts.forEach(({ words }, i) => cues.push({ a: voice.at + starts[i], z: voice.at + (starts[i + 1] ?? voice.dur), text: words.join(' ') }));
	}
	const out = reunir(cues);
	// A short cue left alone stays up until it can be read, or until the next one.
	return out.map((c, i) => ({ ...c, z: Math.min(Math.max(c.z, c.a + COURT), out[i + 1]?.a ?? Infinity) }));
}

// Two lines, broken at the space nearest the middle.
function deuxLignes(text) {
	if (text.length <= LINE) return text;
	const spaces = [...text.matchAll(/ /g)].map((m) => m.index);
	if (!spaces.length) return text;
	const cut = spaces.reduce((b, i) => (Math.abs(i - text.length / 2) < Math.abs(b - text.length / 2) ? i : b));
	return `${text.slice(0, cut)}\n${text.slice(cut + 1)}`;
}

export const srt = (cues) => cues.map((c, i) => `${i + 1}\n${srtTime(c.a)} --> ${srtTime(c.z)}\n${deuxLignes(c.text)}\n`).join('\n');
