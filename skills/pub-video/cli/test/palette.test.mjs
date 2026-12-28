// The palettes: every text pair reads, the theme and the style take them, and two videos in a row never look alike.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PALETTES, contraste, palette, paletteDuTheme, possibles, recentes, styleDe, themeDe } from '../../../../shared/palettes.mjs';

test('every palette is readable', () => {
	for (const nom of Object.keys(PALETTES)) {
		const p = palette(nom);
		const ok = (a, b, min) => assert.ok(contraste(p[a], p[b]) >= min, `${nom} : ${a} sur ${b} = ${contraste(p[a], p[b]).toFixed(2)}, il faut ${min}`);
		for (const fond of ['bg', 'surface']) ok('ink', fond, 7);
		ok('ink2', 'bg', 4.5);
		ok('ink3', 'bg', 3);
		ok('accent', 'bg', 4.5);
		ok('second', 'bg', 3);
		ok('accentInk', 'accent', 4.5);
		ok('secondInk', 'second', 4.5);
		ok('ink', 'mark', 3);
		ok('ok', 'bg', 3);
		ok('warn', 'bg', 3);
	}
});

test('a theme takes the colours and keeps its fonts and shapes', () => {
	const css = readFileSync(new URL('../../template/theme.css', import.meta.url), 'utf8');
	const out = themeDe(css, 'ciel');
	assert.equal(paletteDuTheme(css), null);
	assert.equal(paletteDuTheme(out), 'ciel');
	assert.match(out, /--bg: #D9ECFF;/);
	assert.match(out, /--ink-2: #3B5170;/);
	assert.match(out, /--accent-ink: #FFFFFF;/);
	assert.match(out, /--r: 44px;/);
	assert.match(out, /--display-weight: 800;/);
	assert.equal(themeDe(out, 'ciel'), out);
	assert.equal((themeDe(out, 'cobalt').match(/--bg:/g) ?? []).length, 1);
	assert.deepEqual(styleDe('cobalt'), { palette: 'cobalt', fond: '#1D3FE0', texte: '#FFFFFF', accent: '#FFD400', texte_sur_accent: '#111111' });
	assert.throws(() => palette('gris'), /palette inconnue/);
});

test('the next video never takes a recent palette nor the last family', () => {
	const old = '| Date | Sujet | Statut |\n|---|---|---|\n| 1 | a | livrée |\n| 2 | b | livrée |\n';
	assert.deepEqual(recentes(old), ['nuit', 'nuit']);
	assert.ok(possibles(recentes(old)).every((k) => PALETTES[k].famille !== 'sombre'));
	const j = '| Date | Palette | Vidéo |\n|---|---|---|\n| 1 | ciel | x |\n| 2 | cobalt | x |\n| 3 | Papier | x |\n';
	assert.deepEqual(recentes(j), ['papier', 'cobalt', 'ciel']);
	const next = possibles(recentes(j));
	assert.ok(!next.includes('cobalt') && next.includes('violet') && next.includes('nuit') && !next.includes('menthe'));
	assert.deepEqual(recentes('| Date | Palette |\n|---|---|\n'), []);
	for (const a of Object.keys(PALETTES)) for (const b of Object.keys(PALETTES)) assert.ok(possibles([a, b]).length >= 4);
});
