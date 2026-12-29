// The subtitles of the export: punctuation kept, cues long enough, a punchline never shown before it is said.
import test from 'node:test';
import assert from 'node:assert/strict';
import { morceaux, motsPonctues, sousTitres, srt } from '../lib/srt.mjs';
import { wordsOf } from '../lib/util.mjs';

const texts = (cues) => cues.map((c) => c.text.replace(/\u00a0/g, ' '));

test('motsPonctues: marks set apart stay with their word, and the words keep their count', () => {
	const t = 'Il dit : « Non ! » … Comment ça, non ? — Ben non.';
	const words = motsPonctues(t);
	assert.equal(words.length, wordsOf(t).length);
	assert.equal(words.join(' ').replace(/\u00a0/g, ' ').replace(/ …/, '…'), t.replace(/ …/, '…'));
	assert.deepEqual(morceaux(motsPonctues('Ça marche ? Oui !')).map((c) => c.start), [0, 2]);
});

test('sousTitres: a cue that flashes by joins its neighbour, never across « … »', () => {
	const line = { text: "Non. N'envoie pas ! … Trop tard." };
	const w = (t, a, z) => ({ t, a, z });
	const takes = { v1: { words: [w('Non.', 0, 0.3), w("N'envoie", 0.4, 0.8), w('pas !', 0.8, 1.1), w('Trop', 2.5, 2.7), w('tard.', 2.7, 3)] } };
	const cues = sousTitres([{ line, voice: { id: 'v1', at: 10, dur: 3 } }], takes);
	assert.deepEqual(texts(cues), ["Non. N'envoie pas !…", 'Trop tard.']);
	assert.equal(cues[1].a, 12.5, 'the punchline waits for the voice');
	assert.ok(cues[1].z - cues[1].a >= 1);
});

test('sousTitres: in order, without overlap, two lines of a readable width', () => {
	const items = ['Oui.', 'Une phrase assez longue, avec une virgule au milieu, et encore beaucoup de mots pour dépasser deux lignes entières.', 'Fin !'].map((text, i) => ({ line: { text }, voice: { id: `v${i}`, at: i * 6, dur: [0.4, 5, 0.4][i] } }));
	const cues = sousTitres(items);
	cues.forEach((c, i) => assert.ok(c.z > c.a && c.z <= (cues[i + 1]?.a ?? Infinity) && c.text.length <= 84));
	assert.match(srt(cues), /^1\n00:00:00,000 --> 00:00:01,000\nOui\.\n/);
});
