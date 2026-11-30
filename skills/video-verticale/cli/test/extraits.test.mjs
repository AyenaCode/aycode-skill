// video-verticale extraits: which local project made a published video, and reading yt-dlp's answer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { projetMotion } from '../../../../shared/atelier.mjs';
import { lireInfos } from '../../../../shared/ytdlp.mjs';
import { trouver } from '../lib/extraits.mjs';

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
