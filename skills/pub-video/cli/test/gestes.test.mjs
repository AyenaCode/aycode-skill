// gestes.js runs in the page: a fixture page calls every object and gesture, the test reads the result in Chromium.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { openVideo } from '../lib/browser.mjs';
import { squelette } from '../lib/new.mjs';
import { exportsOf } from '../../../../shared/esm.mjs';

const ROOT = fileURLToPath(new URL('./fixtures', import.meta.url));

test('gestes.js in a page: words, objects, a character on its feet, gestures from the known value', async () => {
	const v = await openVideo(ROOT, 'gestes');
	try {
		assert.deepEqual(v.problems, []);
		const e = await v.page.evaluate(() => window.ESSAI);
		assert.deepEqual(e.P, [0, 1.5, 3]);
		assert.equal(e.couleurs.accent, '#FFD60A');
		// mot(): the nth time, several words in a row, written as the fiche shows them.
		assert.deepEqual(e.mots, [0.8, 2.2, 2.2, 0.2]);
		assert.match(e.absent, /« absent » n'est pas dans les mots de la fiche/);
		assert.equal(e.halo, 'layer glow');
		assert.equal(e.sol, '1');
		assert.deepEqual(e.texte, [960, 92]);
		// The feet stay where they are put, turned to the left or not; the other foot is mirrored.
		assert.deepEqual(e.pieds, [[500, 820], [1400, 820], [1320, 820]]);
		assert.deepEqual(e.coche, [false, true]);
		assert.deepEqual(e.bulle, ['1', 1]);
		assert.deepEqual(e.fleche, [true, true]);
		const at = async (t) => {
			await v.render(t);
			return v.page.evaluate(() => {
				const st = (el) => getComputedStyle(el).transform;
				return { o: st(window.CIBLES.o), q: st(window.CIBLES.q) };
			});
		};
		const rot = (m) => (m === 'none' ? 0 : Math.round((Math.atan2(...m.slice(7, -1).split(',').slice(0, 2).map(Number).reverse()) * 180) / Math.PI));
		const sy = (m) => (m === 'none' ? 1 : Math.round(Number(m.slice(7, -1).split(',')[3]) * 100) / 100);
		// oscille: out to 12° at 0.1 s, back at 0.2, out again at 0.3, back at 0.4.
		const angles = [];
		for (const t of [1.1, 1.2, 1.3, 1.4]) angles.push(rot((await at(t)).o));
		assert.deepEqual(angles, [12, 0, 12, 0]);
		// tasse: squashed to 0.8 at 0.1 s, back to 1 after the spring; a later move starts from the known scale.
		assert.equal(sy((await at(2.1)).q), 0.8);
		assert.equal(sy((await at(2.6)).q), 1);
		assert.equal(sy((await at(3.3)).q), 1);
	} finally {
		await v.close();
	}
});

const FICHE = {
	nom: 'seq',
	fps: 30,
	largeur: 1920,
	hauteur: 1080,
	images: 150,
	bars: 3,
	zoneMots: { haut: 880, bas: 1013 },
	style: {},
	parties: [
		{ n: 1, debut: 0, fin: 60, texte: 'Un </script> deux $& trois.', motsForts: [{ texte: 'deux', a: 0.4, z: 1.2, zone: { haut: 880, bas: 1013 } }], avant: 'carton « A »', apres: 'seq-2', coupeFranche: false },
		{ n: 2, debut: 60, fin: 100, texte: 'Quatre.', motsForts: [], avant: 'seq-1', apres: 'image x.png', coupeFranche: true },
		{ n: 3, debut: 100, fin: 150, texte: 'Cinq.', motsForts: [], avant: 'image x.png', apres: 'fin de la vidéo', coupeFranche: true }
	]
};
const TPL = readFileSync(fileURLToPath(new URL('../../template/videos/sequence.html', import.meta.url)), 'utf8');

test('squelette: setup at the fiche length, one scene per run of chained parts, fiche embedded', () => {
	const page = squelette(TPL, FICHE, { assets: { 'personnages.js': ['coco', 'COCO'], 'objets.js': [] } });
	assert.doesNotMatch(page, /__[A-Z]+__/);
	assert.match(page, /format: '16:9',\n\tfps: 30,/);
	assert.match(page, /bars: 3,/);
	assert.match(page, /const SOL = 820;/);
	assert.match(page, /import \{ coco, COCO \} from '\.\.\/assets\/personnages\.js';/);
	assert.doesNotMatch(page, /objets\.js/);
	// Parts 1 and 2 are chained: one scene; part 3 comes after a coupe franche and ends with the video.
	assert.match(page, /scene\('parties-1-2', P\[0\], P\[2\], /);
	assert.match(page, /scene\('partie-3', P\[2\], DURATION, /);
	// A « </script> » in a line's text is escaped in its comment, so the page's <script> stays whole.
	assert.match(page, /\/\/ 1 · 0\.00 → 2\.00 s · « Un <\\\/script> deux \$& trois\. » · mot fort « deux » 0\.40 → 1\.20/);
	assert.equal(page.match(/<\/script>/g).length, 2);
	// The embedded fiche reads back whole, and nothing in it closes its <script>.
	const json = /<script type="application\/json" id="fiche">(.*)<\/script>/.exec(page)[1];
	assert.doesNotMatch(json, /<\/script>/);
	assert.deepEqual(JSON.parse(json), FICHE);
});

test('squelette: keywords at the top of the frame put the floor at three quarters of the height', () => {
	const top = { ...FICHE, zoneMots: { haut: 58, bas: 282 }, parties: FICHE.parties.map((p) => ({ ...p, motsForts: p.motsForts.map((m) => ({ ...m, zone: { haut: 58, bas: 191 } })) })) };
	assert.match(squelette(TPL, top), /const SOL = 821;/);
});

test('exportsOf: names and the comment line above each', () => {
	const src = "// La caisse à outils qui s'ouvre.\nexport const caisse = 1;\nexport function ouvrir() {}\n/* bloc */\nexport class Boite {}\nconst a = 1, b = 2;\nexport { a, b as bb };\n";
	assert.deepEqual(exportsOf(src), [
		{ name: 'caisse', comment: "La caisse à outils qui s'ouvre." },
		{ name: 'ouvrir', comment: '' },
		{ name: 'Boite', comment: '' },
		{ name: 'a', comment: '' },
		{ name: 'bb', comment: '' }
	]);
	assert.deepEqual(exportsOf(''), []);
});
