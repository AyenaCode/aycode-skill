// refonte-youtube apercu --extrait: the lines it keeps, and the sound effects that come too close to the voice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pourNouvelle } from '../lib/new.mjs';
import { debut } from '../lib/render.mjs';
import { tooNear } from '../lib/audio.mjs';

const LINES = [{ n: 1, chapter: 'Intro' }, { n: 2 }, { n: 3, chapter: 'Le saut' }, { n: 4 }];

test('debut: the first chapter, or lines 1 to n', () => {
	assert.deepEqual(debut(LINES, true).map((l) => l.n), [1, 2]);
	assert.deepEqual(debut(LINES, '3').map((l) => l.n), [1, 2, 3]);
	assert.equal(debut([{ n: 1 }, { n: 2 }], true).length, 2, 'a script without chapters is kept whole');
	assert.throws(() => debut(LINES, '9'), /de 1 à 4/);
});

test('tooNear: a loud effect under the voice is found, a soft one or one in a pause is not', () => {
	const R = 8000;
	const tone = (g, a, z) => Float64Array.from({ length: 6 * R }, (_, i) => (i / R >= a && i / R < z ? g * Math.sin(i * 0.3) : 0));
	const voice = tone(0.3, 0, 4);
	const spoken = [[0, 4]];
	assert.deepEqual(tooNear(voice, tone(0.03, 1, 1.4), R, spoken), []);
	assert.deepEqual(tooNear(voice, tone(0.3, 5, 5.4), R, spoken), []);
	const [hit, ...rest] = tooNear(voice, tone(0.25, 2, 2.5), R, spoken);
	assert.equal(rest.length, 0);
	assert.ok(Math.abs(hit.t - 2) < 0.3 && hit.gap < 4, JSON.stringify(hit));
});

test('pourNouvelle: the brief of a new video never speaks of an old one', () => {
	const out = pourNouvelle(readFileSync(new URL('../../template/brief.md', import.meta.url), 'utf8'), 'Le café');
	assert.doesNotMatch(out, /ancienne|refonte|__SOURCE__|__DUREE__/i);
	assert.match(out, /- Sujet : Le café\n[\s\S]*## Images\n[\s\S]*## Faits vérifiés\n[\s\S]*## Storyboard/);
});
