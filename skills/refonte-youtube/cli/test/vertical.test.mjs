// refonte-youtube vertical: the 9:16 versions of the sequences, the window of lines a Short is cut from, and the fit of
// a picture into the frame (the 16:9 one pinned as it was before the vertical render existed).
import test from 'node:test';
import assert from 'node:assert/strict';
import { fitFilter } from '../lib/render.mjs';
import vertical, { fenetre, versionsVerticales } from '../lib/vertical.mjs';

const line = (n, visual) => ({ n, text: `Réplique ${n}.`, visual });
const LINES = [
	line(1, { kind: 'motion', file: 'motion/accroche-1.mp4' }),
	line(2, { kind: 'motion', file: 'motion/accroche-2.mp4' }),
	line(3, { kind: 'image', file: 'images/x.png' }),
	line(4, { kind: 'motion', file: 'motion/agent-1.mp4' }),
	line(5, { kind: 'motion', file: 'motion/fin-1.mp4' })
];

test('versionsVerticales: a part takes its 9:16 file when it exists, inside the range only', () => {
	const there = new Set(['motion/accroche-9x16-1.mp4', 'motion/accroche-9x16-2.mp4', 'motion/fin-9x16-1.mp4']);
	const { lines, faites, manquantes } = versionsVerticales(LINES, (f) => there.has(f), 2, 4);
	assert.deepEqual(lines.map((l) => l.visual.file), ['motion/accroche-1.mp4', 'motion/accroche-9x16-2.mp4', 'images/x.png', 'motion/agent-1.mp4', 'motion/fin-1.mp4']);
	assert.deepEqual(faites, ['accroche']);
	assert.deepEqual(manquantes, ['agent']);
	assert.equal(LINES[1].visual.file, 'motion/accroche-2.mp4', 'the script lines are not changed');
});

// Three items on a 30 fps grid: 1 at 0 → 2 s, 2 at 2 → 3.5 s, 3 at 3.5 → 6 s, each with a voice and a sound.
const item = (n, start, end) => ({
	n,
	start,
	end,
	frames: Math.round((end - start) * 30),
	line: { text: `Réplique ${n}.` },
	voice: { id: `v${n}`, file: `voix/v${n}.wav`, at: start + 0.08, dur: end - start - 0.5 },
	sons: [{ type: 'pop', t: start + 0.5 }],
	keywords: [{ text: 'MOT', at: start + 0.3, end: start + 1 }],
	chapter: n === 1 ? 'Intro' : null,
	pieces: []
});
const TL = { F: 30, W: 1080, H: 1920, items: [item(1, 0, 2), item(2, 2, 3.5), item(3, 3.5, 6)], frames: 180, duration: 6, chapters: [{ title: 'Intro', at: 0, n: 1 }], sfx: [], errors: [], warnings: [] };
TL.sfx = TL.items.flatMap((it) => it.sons);

test('fenetre: lines n to m shifted to start at 0, with their sounds, frames and duration', () => {
	const w = fenetre(TL, 2, 3);
	assert.deepEqual(w.items.map((it) => [it.n, it.start, it.end, it.voice.at]), [[2, 0, 1.5, 0.08], [3, 1.5, 4, 1.58]]);
	assert.deepEqual(w.sfx.map((s) => s.t), [0.5, 2]);
	assert.equal(w.frames, 120);
	assert.equal(w.duration, 4);
	assert.deepEqual(w.chapters, []);
	assert.ok(w.items.every((it) => !it.keywords.length));
	assert.deepEqual([w.F, w.W, w.H], [30, 1080, 1920]);
	assert.equal(TL.items[1].start, 2, 'the timeline is not changed');
	assert.equal(fenetre(TL, 1, 1).duration, 2);
});

test('fenetre: an unknown line or a reversed range is refused', () => {
	assert.throws(() => fenetre(TL, 2, 9), /réplique 9 introuvable.*1 à 3/);
	assert.throws(() => fenetre(TL, 3, 2), /--de 3 vient après --a 2/);
});

test('fitFilter: the 16:9 fit is unchanged; the vertical one blurs a copy behind the whole picture', () => {
	assert.equal(fitFilter({ w: 960, h: 540, fond: '#0E0E10' }), 'scale=960:540:force_original_aspect_ratio=decrease,pad=960:540:(ow-iw)/2:(oh-ih)/2:color=0x0E0E10,setsar=1');
	const f = fitFilter({ w: 1080, h: 1920, fond: '#0E0E10', flou: true });
	assert.match(f, /boxblur/);
	assert.match(f, /overlay=\(W-w\)\/2:\(H-h\)\/2,setsar=1$/);
});

test('vertical: --de or --a given without a number shows the usage, never line 1', async () => {
	const log = console.log;
	const out = [];
	try {
		console.log = (m) => out.push(m);
		await vertical('vertical', { _: [], de: true, a: '8', sortie: 'x.mp4' });
		await vertical('vertical', { _: [], de: '1', a: true, sortie: 'x.mp4' });
	} finally {
		console.log = log;
	}
	assert.equal(out.length, 2);
	for (const m of out) assert.match(m, /^refonte-youtube vertical --de <n> --a <m>/);
});
