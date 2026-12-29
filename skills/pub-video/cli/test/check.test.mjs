// pub-video check with the fiche of a refonte-youtube sequence: each fixture page reproduces a defect logged on
// 2026-11-28 and must report it at its second. Pages without a fiche keep the general rules only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runCheck, spokenForm } from '../lib/check.mjs';

const ROOT = fileURLToPath(new URL('./fixtures', import.meta.url));
const REFONTE = ['mots forts', 'son', 'figée', 'synchro'];
const fiche = (name) => JSON.parse(readFileSync(join(ROOT, 'fiches', `${name}.json`), 'utf8'));
// The refonte findings of a page: [level, kind, second].
async function findings(name) {
	const { found } = await runCheck(ROOT, name, { fiche: fiche(name) });
	return found.filter((f) => REFONTE.includes(f.kind)).map((f) => [f.level, f.kind, f.t]);
}
const near = (t, want, tol = 0.11) => Math.abs(t - want) <= tol;

test('a card in the keyword band, 4 frames during the keyword; a box in the band outside any keyword', async () => {
	const f = await findings('zone');
	assert.equal(f.length, 2, JSON.stringify(f));
	assert.deepEqual(f[0].slice(0, 2), ['error', 'mots forts']);
	assert.ok(near(f[0][2], 2.4), `at ${f[0][2]} s`);
	assert.deepEqual(f[1].slice(0, 2), ['warn', 'mots forts']);
	assert.ok(near(f[1][2], 5), `at ${f[1][2]} s`);
});

test('a part whose end holds still: 1.8 s, and exactly 1.5 s', async () => {
	for (const [name, at, held] of [['fige', 4.2, '1.8'], ['fige15', 4.5, '1.5']]) {
		const { found } = await runCheck(ROOT, name, { fiche: fiche(name) });
		const f = found.filter((x) => REFONTE.includes(x.kind));
		assert.equal(f.length, 1, `${name}: ${JSON.stringify(f)}`);
		assert.deepEqual([f[0].level, f[0].kind], ['error', 'figée']);
		assert.ok(near(f[0].t, at), `${name} at ${f[0].t} s`);
		assert.match(f[0].msg, new RegExp(`image figée ${held.replace('.', '\\.')} s dans la partie 2 \\(de ${at} à 6\\.0 s\\)`));
	}
});

test('sounds cut by a coupe franche, and a part without sound', async () => {
	const f = await findings('son');
	assert.deepEqual(f.map((x) => x.slice(0, 2)), [['error', 'son'], ['error', 'son'], ['error', 'son']]);
	// The impact at 4.4 s still rings at the cut at 5 s; the pop at 4.8 s is 0.2 s before it; part 2 is silent.
	// The whoosh on the first frame of part 3 is no defect.
	assert.deepEqual(f.map((x) => x[2]).sort((a, z) => a - z), [4.4, 4.8, 5]);
});

test('a text written during a keyword', async () => {
	for (const [name, at] of [['role', 3], ['comportement', 5]]) {
		const f = await findings(name);
		assert.equal(f.length, 1, `${name}: ${JSON.stringify(f)}`);
		assert.deepEqual(f[0].slice(0, 2), ['error', 'mots forts']);
		assert.ok(near(f[0][2], at), `${name} at ${f[0][2]} s`);
	}
});

test('a text 0.8 s after the word it repeats, another 1.5 s before: warnings, not errors', async () => {
	const { found } = await runCheck(ROOT, 'dix', { fiche: fiche('dix') });
	const f = found.filter((x) => REFONTE.includes(x.kind)).sort((a, z) => a.t - z.t);
	assert.deepEqual(f.map((x) => [x.level, x.kind]), [['warn', 'synchro'], ['warn', 'synchro']], JSON.stringify(f));
	assert.ok(near(f[0].t, 2.8) && /après « dix »/.test(f[0].msg), f[0].msg);
	assert.ok(near(f[1].t, 3) && /1\.5 s avant « réponse »/.test(f[1].msg), f[1].msg);
});

test('things that move all at once, decoration included, and moves that jerk', async () => {
	const { found } = await runCheck(ROOT, 'charge', { fiche: fiche('charge') });
	const of = (kind) => found.filter((x) => x.kind === kind);
	assert.deepEqual(of('charge').map((x) => x.level), ['error'], JSON.stringify(found));
	assert.match(of('charge')[0].msg, /\((4|5) : /, 'the data-deco squares count');
	assert.deepEqual(of('fluide').map((x) => x.level), ['error']);
});

test('one soft move at a time: a strip of shots, a path, a camera', async () => {
	const { found } = await runCheck(ROOT, 'calme', { fiche: fiche('calme') });
	assert.deepEqual(found.filter((x) => ['charge', 'fluide', 'rendu', 'source'].includes(x.kind)), []);
	assert.ok(!found.some((x) => /pas de musique/.test(x.msg)), 'a refonte sequence has no music of its own');
});

test('a page shorter than its fiche', async () => {
	const { found } = await runCheck(ROOT, 'fige', { fiche: { ...fiche('fige'), images: 200, bars: 4 } });
	assert.ok(found.some((x) => x.level === 'error' && x.kind === 'structure' && /dure 6\.00 s, moins que les 6\.67 s de la fiche : passe à bars 4/.test(x.msg)), JSON.stringify(found.map((x) => x.msg)));
});

test('without a fiche, no refonte rule applies', async () => {
	const { found } = await runCheck(ROOT, 'zone');
	assert.deepEqual(found.filter((f) => REFONTE.includes(f.kind)), []);
	assert.ok(found.every((f) => f.t === undefined || ['charge', 'fluide'].includes(f.kind)));
});

test('spokenForm: the words a text and the voice share', () => {
	assert.deepEqual(spokenForm('10/10'), ['10', '10']);
	assert.deepEqual(spokenForm('dix'), ['10']);
	assert.deepEqual(spokenForm('dix-sept quatre-vingt-dix deux-cents'), ['17', '90', '200']);
	assert.deepEqual(spokenForm("l'agenda, les AGENDAS !"), ['agenda', 'agenda']);
	// Articles, short and common words do not count; « un » stays a word, not 1.
	assert.deepEqual(spokenForm('un de la des pour Coco'), ['coco']);
	assert.deepEqual(spokenForm('Rôle'), ['role']);
	assert.deepEqual(spokenForm(''), []);
});
