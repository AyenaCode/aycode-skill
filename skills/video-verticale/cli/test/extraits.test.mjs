// video-verticale extraits: which local project made a published video, and reading yt-dlp's answer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { projetMotion } from '../../../../shared/atelier.mjs';
import { flou, recadre } from '../../../../shared/cadre.mjs';
import { run } from '../../../../shared/proc.mjs';
import { lireInfos } from '../../../../shared/ytdlp.mjs';
import extraits, { bornes, trouver } from '../lib/extraits.mjs';

const P = '/atelier/projets';
const cand = (name, nom, duree) => ({ dossier: `${P}/${name}`, nom, export: `${P}/${name}/exports/${nom}.mp4`, duree });
const IA = cand('2026-11-28-ia-expliquee-youtube', '2026-11-28-ia-expliquee', 591.4);
const MCP = cand('2026-11-26-mcp-youtube', '2026-11-26-mcp', 548.03);
const LAB = cand('lab-k8s-refonte', 'lab-k8s', 702.5);
const ALL = [IA, MCP, LAB];

test('the export itself is found, whatever its length says', () => {
	assert.deepEqual(trouver(ALL, { fichier: IA.export, duree: 12 }), { etat: 'trouvé', projet: IA });
});

test('the copy in exports/<vidéo>/ is found by its folder name, -youtube or -refonte', () => {
	assert.equal(trouver(ALL, { fichier: '/atelier/exports/2026-11-26-mcp/2026-11-26-mcp.mp4', duree: 0 }).projet, MCP);
	assert.equal(trouver(ALL, { fichier: '/atelier/exports/lab-k8s/final.mp4', duree: 0 }).projet, LAB);
});

test('a length within 1 s is only « à confirmer »; beyond it, nothing', () => {
	assert.deepEqual(trouver(ALL, { fichier: null, duree: 592 }), { etat: 'à confirmer', projet: IA });
	assert.deepEqual(trouver(ALL, { fichier: '/downloads/x.mp4', duree: 547.5 }), { etat: 'à confirmer', projet: MCP });
	assert.deepEqual(trouver(ALL, { fichier: null, duree: 592.9 }), { etat: 'introuvable' });
});

test('two projects within 1 s are ambiguous; no project, or no length, is not found', () => {
	const twin = cand('2026-11-30-autre-youtube', '2026-11-30-autre', 591.9);
	const r = trouver([...ALL, twin], { fichier: null, duree: 591.5 });
	assert.equal(r.etat, 'ambigu');
	assert.deepEqual(r.projets, [IA, twin]);
	assert.deepEqual(trouver([], { fichier: '/x.mp4', duree: 591.4 }), { etat: 'introuvable' });
	assert.deepEqual(trouver(ALL, { fichier: null, duree: null }), { etat: 'introuvable' });
});

test('yt-dlp: a duration in whole seconds, a float, or NA', () => {
	assert.deepEqual(lireInfos('592\nL’IA expliquée en 10 mots\n'), { duree: 592, titre: 'L’IA expliquée en 10 mots' });
	assert.deepEqual(lireInfos('591.42\nTitre'), { duree: 591.42, titre: 'Titre' });
	assert.deepEqual(lireInfos('NA\nTitre'), { duree: null, titre: 'Titre' });
	assert.deepEqual(lireInfos(''), { duree: null, titre: null });
});

test('the motion project: named in refonte.json, else the -motion folder beside it, never written', () => {
	const root = mkdtempSync(join(tmpdir(), 'extraits-'));
	try {
		const yt = join(root, '2026-11-28-ia-youtube');
		const mo = join(root, '2026-11-28-ia-motion');
		mkdirSync(yt);
		writeFileSync(join(yt, 'refonte.json'), '{"nom":"x"}\n');
		assert.equal(projetMotion(yt, {}), null);
		mkdirSync(join(mo, 'videos'), { recursive: true });
		assert.equal(projetMotion(yt, {}), null, 'a folder without theme.css is not a pub-video project');
		writeFileSync(join(mo, 'theme.css'), '');
		assert.equal(projetMotion(yt, {}), mo);
		assert.equal(projetMotion(yt, { motion: { projet: '../ailleurs' } }), join(root, 'ailleurs'));
		assert.equal(projetMotion(join(root, 'sans-suffixe'), {}), null);
		assert.equal(readFileSync(join(yt, 'refonte.json'), 'utf8'), '{"nom":"x"}\n');
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

// Phrases as montage-youtube writes them, with the times of the probe (a published video, music under the voice):
// P004 touches P005, which touches P006.
const mot = (t, a, b) => ({ k: 'mot', t, a, b });
const PHRASES = [
	{ id: 'P001', src: 0, a: 0, b: 2.8, items: [mot('Plus', 0, 0.4), mot('semaine.', 2.2, 2.8)] },
	{ id: 'P002', src: 0, a: 3.26, b: 5.51, items: [mot('Mais', 3.26, 3.5), mot('vraiment?', 5, 5.51)] },
	{ id: 'P003', src: 0, a: 5.98, b: 10.43, items: [mot('Spoiler,', 5.98, 6.5), { k: 'son', t: '(euh?)', a: 8, b: 8.3 }, mot('impressionnant.', 9.6, 10.43)] },
	{ id: 'P004', src: 0, a: 10.79, b: 14.81, items: [mot('Pour', 10.79, 11), mot('internet.', 14, 14.81)] },
	{ id: 'P005', src: 0, a: 14.81, b: 16.83, items: [mot('En', 14.81, 15), mot('comprendre.', 16.2, 16.83)] },
	{ id: 'P006', src: 0, a: 16.83, b: 17.89, items: [mot('Un', 16.83, 17), mot('brique.', 17.4, 17.89)] }
];

test('bornes: a margin before the first word and after the last, kept off the neighbours', () => {
	const b = bornes(PHRASES, 'P002', 'P003', 120);
	assert.deepEqual(b, { debut: 3.16, fin: 10.73, fondu: 0.25, de: 'P002', a: 'P003', premiere: 'Mais vraiment?', derniere: 'Spoiler, impressionnant.' });
	assert.deepEqual(bornes(PHRASES, 'p002', 'p003', 120), b, 'ids in lower case');
});

test('bornes: touching phrases start on the first word and fade over 30 ms only', () => {
	const b = bornes(PHRASES, 'P005', 'P005', 120);
	assert.equal(b.debut, 14.81);
	assert.equal(b.fin, 16.81);
	assert.equal(b.fondu, 0.03);
});

test('bornes: a time takes its phrase, else the next one for the start and the previous one for the end', () => {
	assert.deepEqual(bornes(PHRASES, '0:04', '10,6', 120), bornes(PHRASES, 'P002', 'P003', 120));
	assert.equal(bornes(PHRASES, '5.7', 'P004', 120).de, 'P003');
	assert.equal(bornes(PHRASES, 'P001', '14', 120).a, 'P004');
});

test('bornes: the first phrase starts at 0, the last one stops at the end of the video', () => {
	assert.equal(bornes(PHRASES, 'P001', 'P001', 120).debut, 0);
	const b = bornes(PHRASES, 'P006', 'P006', 18);
	assert.equal(b.fin, 18);
	assert.equal(b.fondu, 0.11);
});

test('bornes: an unknown phrase, a reversed moment or a time past the last phrase are refused', () => {
	assert.throws(() => bornes(PHRASES, 'P099', 'P002', 120), /P099 introuvable/);
	assert.throws(() => bornes(PHRASES, 'P004', 'P002', 120), /après sa fin/);
	assert.throws(() => bornes(PHRASES, '30', '40', 120), /aucune phrase après 30/);
	assert.throws(() => bornes(PHRASES, 'abc', 'P002', 120), /ni une phrase/);
});

test('framing: a column of the cover-scaled picture, or the whole picture on a blurred copy', () => {
	assert.equal(recadre(1080, 1920, 0.3), 'scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920:x=(iw-ow)*0.3:y=(ih-oh)/2,setsar=1');
	const f = flou(1080, 1920);
	assert.match(f, /^split\[fl_a\]\[fl_b\];/);
	assert.match(f, /scale=136:240:force_original_aspect_ratio=increase,crop=136:240,boxblur=10:2,scale=1080:1920/);
	assert.match(f, /\[fl_b\]scale=1080:-2\[fl_fg\];\[fl_bg\]\[fl_fg\]overlay=\(W-w\)\/2:\(H-h\)\/2,setsar=1$/);
});

test('framing: ffmpeg takes both in -vf and writes a 1080×1920 frame', async (t) => {
	if ((await run('ffmpeg', ['-version'])).code) return t.skip('ffmpeg absent');
	for (const vf of [`fps=30,${flou(1080, 1920)}`, recadre(1080, 1920, 0.5)]) {
		const r = await run('ffmpeg', ['-hide_banner', '-nostdin', '-f', 'lavfi', '-i', 'testsrc=s=1920x1080:d=0.2:r=30', '-vf', `${vf},showinfo`, '-frames:v', '1', '-f', 'null', '-']);
		assert.equal(r.code, 0, r.err.split('\n').slice(-4).join('\n'));
		assert.match(r.err, /s:1080x1920/);
	}
});

test('couper: --de or --a given without a value shows the usage, never line 1', async () => {
	const log = console.log;
	const out = [];
	try {
		console.log = (m) => out.push(m);
		await extraits('extraits', { _: ['couper', '1'], de: true, a: '8' });
		await extraits('extraits', { _: ['couper', '1'], de: 'P002', a: true });
	} finally {
		console.log = log;
	}
	assert.equal(out.length, 2);
	for (const m of out) assert.match(m, /^video-verticale extraits new/);
});
