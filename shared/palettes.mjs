// The palettes of the videos made without a product brand: one per video, never the family of the previous one.
// Every pair that carries text is checked in skills/pub-video/cli/test/palette.test.mjs: change a colour, run it.
export const PALETTES = {
	papier: { famille: 'clair', pour: 'tuto, conseils, vie quotidienne', bg: '#FFF1D6', surface: '#FFFFFF', ink: '#1A1408', ink2: '#5C5238', ink3: '#7F7458', line: '#E6D3A8', accent: '#C2301A', second: '#1D4ED8' },
	ciel: { famille: 'clair', pour: 'applications, téléphone, explications calmes', bg: '#D9ECFF', surface: '#FFFFFF', ink: '#0A1B33', ink2: '#3B5170', ink3: '#5C7292', line: '#AFCDEC', accent: '#1D4ED8', second: '#C2301A' },
	menthe: { famille: 'clair', pour: 'astuces, économies, bonnes nouvelles', bg: '#CFF5DF', surface: '#FFFFFF', ink: '#06231A', ink2: '#2F5546', ink3: '#4F7565', line: '#9EDDBC', accent: '#0A6244', second: '#B53A0A' },
	rose: { famille: 'clair', pour: 'photos, créativité, réseaux sociaux', bg: '#FFDCE7', surface: '#FFFFFF', ink: '#2E0A18', ink2: '#6B3448', ink3: '#8F566B', line: '#F2B3C7', accent: '#B4124A', second: '#5524C7' },
	cobalt: { famille: 'vif', pour: 'outils, développement, annonces', bg: '#1D3FE0', surface: '#1630AD', ink: '#FFFFFF', ink2: '#DCE3FF', ink3: '#B4C1FF', line: '#5570F2', accent: '#FFD400', second: '#8FF0FF' },
	violet: { famille: 'vif', pour: 'intelligence artificielle, idées, comparaisons', bg: '#5524C7', surface: '#401895', ink: '#FFFFFF', ink2: '#E6DBFF', ink3: '#C6B1F7', line: '#7E55E3', accent: '#7CF5C4', second: '#FFD400' },
	corail: { famille: 'vif', pour: 'erreurs, coups de gueule, alertes', bg: '#FF7F5E', surface: '#FFE9E1', ink: '#260A03', ink2: '#451708', ink3: '#5E2312', line: '#D65A39', accent: '#1B1464', second: '#7A0C3E' },
	emeraude: { famille: 'vif', pour: 'argent, sécurité, performance', bg: '#0B5D45', surface: '#084634', ink: '#FFFFFF', ink2: '#D2EEE1', ink3: '#9BD0B9', line: '#2F8569', accent: '#FFB38A', second: '#FFE27A' },
	nuit: { famille: 'sombre', pour: 'terminal, code, sujets nocturnes', bg: '#0E0E10', surface: '#1B1B20', ink: '#FFFFFF', ink2: '#B4B8C4', ink3: '#7D8291', line: '#2A2D37', accent: '#FFD400', second: '#7FD3FF' },
	ocean: { famille: 'sombre', pour: 'réseau, données, fonctionnement interne', bg: '#06283D', surface: '#0B3A56', ink: '#FFFFFF', ink2: '#BFDDEE', ink3: '#83AFC8', line: '#1B5273', accent: '#47D7FF', second: '#FFD400' },
	prune: { famille: 'sombre', pour: 'enquêtes, arnaques, secrets', bg: '#2B0B33', surface: '#3F1649', ink: '#FFFFFF', ink2: '#E3C8EA', ink3: '#B58FC0', line: '#5C2A69', accent: '#FF8AC2', second: '#FFD400' }
};

const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const hex = (v) => `#${v.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
const lum = (c) => rgb(c).map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
// WCAG contrast of two #RRGGBB colours.
export function contraste(a, b) {
	const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
	return (x + 0.05) / (y + 0.05);
}
// The first colour that reads on `fond` (contrast of `min`), else the best of them.
export const lisible = (fond, choix, min = 3) => choix.find((c) => contraste(c, fond) >= min) ?? [...choix].sort((a, b) => contraste(b, fond) - contraste(a, fond))[0];
const mix = (a, b, k) => hex(rgb(a).map((v, i) => v * k + rgb(b)[i] * (1 - k)));

export function palette(nom) {
	const p = PALETTES[nom];
	if (!p) throw new Error(`palette inconnue « ${nom} » : ${Object.keys(PALETTES).join(', ')}.`);
	const sur = (c) => lisible(c, ['#111111', '#FFFFFF'], 4.5);
	return { nom, ...p, accentInk: sur(p.accent), secondInk: sur(p.second), mark: mix(p.accent, p.bg, 0.4), ok: lisible(p.bg, ['#3DDC84', '#0A6B3C', '#07402B']), warn: lisible(p.bg, ['#FF6B5E', '#B3201A', '#FFC2BC', '#6B0014']) };
}

// The colours of refonte.json > style.
export function styleDe(nom) {
	const p = palette(nom);
	return { palette: nom, fond: p.bg, texte: p.ink, accent: p.accent, texte_sur_accent: p.accentInk };
}

// A theme.css with the palette's colours: only the colour variables of its :root change.
export function themeDe(css, nom) {
	const p = palette(nom);
	const vars = { palette: nom, bg: p.bg, surface: p.surface, ink: p.ink, 'ink-2': p.ink2, 'ink-3': p.ink3, line: p.line, brand: p.second, 'brand-ink': p.secondInk, accent: p.accent, 'accent-ink': p.accentInk, mark: p.mark, ok: p.ok, warn: p.warn };
	let out = css;
	for (const [k, v] of Object.entries(vars)) {
		const re = new RegExp(`(^|[\\s;{])--${k}:[^;}]*`);
		if (re.test(out)) out = out.replace(re, (_, avant) => `${avant}--${k}: ${v}`);
		else if (/:root\s*\{/.test(out)) out = out.replace(/:root\s*\{/, (m) => `${m}\n\t--${k}: ${v};`);
		else out += `\n:root {\n\t--${k}: ${v};\n}\n`;
	}
	return out;
}
export const paletteDuTheme = (css) => /(?:^|[\s;{])--palette:\s*([a-z]+)/.exec(css)?.[1] ?? null;

// The palettes of the last videos, newest first, from the « Palette » column of a journal. A video noted before the
// column existed was dark: it counts as « nuit ».
export function recentes(journal, n = 3) {
	const rows = journal.split('\n').filter((l) => l.trim().startsWith('|')).map((l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()));
	if (rows.length < 3) return [];
	const col = rows[0].findIndex((c) => c.toLowerCase() === 'palette');
	return rows.slice(2).reverse().slice(0, n).map((r) => (PALETTES[r[col]?.toLowerCase()] ? r[col].toLowerCase() : 'nuit'));
}
// What the next video may take: none of the recent palettes, nor the family of the last one.
export const possibles = (vues) => Object.keys(PALETTES).filter((k) => !vues.includes(k) && PALETTES[k].famille !== PALETTES[vues[0]]?.famille);
