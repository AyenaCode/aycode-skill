// pub-video new --fiche: the skeleton of a vertical sequence (the 9:16 version of a refonte-youtube sequence).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { squelette } from '../lib/new.mjs';
import { SKILL } from '../lib/util.mjs';

const partie = (n, debut, fin, coupeFranche) => ({ n, replique: n, debut, fin, texte: `Phrase ${n}.`, mots: [], motsForts: [], avant: 'avant', apres: 'après', coupeFranche });
const FICHE = {
	nom: 'seq-9x16', fps: 30, largeur: 1080, hauteur: 1920, images: 150, duree: 5, bpm: 120, bars: 3,
	zoneMots: { haut: 1180, bas: 1440 },
	style: { fond: '#0B0C10', accent: '#FFD60A', texte: '#FFFFFF', texte_sur_accent: '#111111', police: 'Montserrat' },
	parties: [partie(1, 0, 58, false), partie(2, 58, 101, true), partie(3, 101, 150, true)]
};

test('a vertical fiche gives a 1080×1920 page, its floor above the subtitle band', () => {
	const page = squelette(readFileSync(join(SKILL, 'template', 'videos', 'sequence.html'), 'utf8'), FICHE);
	assert.match(page, /'1080x1920'/);
	assert.doesNotMatch(page, /'16:9'/);
	assert.match(page, /1180–1440/);
	assert.match(page, /\b1120\b/);
	assert.match(page, /scene\('parties-1-2'/);
	assert.match(page, /scene\('partie-3'/);
});
