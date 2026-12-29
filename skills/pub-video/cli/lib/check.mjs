// check: everything a machine can verify before a human looks. Reads the source for forbidden APIs,
// then plays the page at 10 samples a second and measures every text the viewer must read.
import { readFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { projectRoot, videoFile, fmt } from './util.mjs';
import { openVideo, launch } from './browser.mjs';
import { serve } from './server.mjs';
import { decodePng } from './png.mjs';
import { FX } from '../../../../shared/sfx.mjs';
import { SR, rmsDb } from '../../../../shared/dsp.mjs';
import { CUT_DB } from '../../../../shared/audio.mjs';

export const booleans = ['help', 'json'];
const HELP = `pub-video check <vidéo> [--json] [--fiche fiches/<vidéo>.json]
    Erreurs (à corriger) et avertissements (à juger) :
      source     API non déterministes, transitions CSS, ressources distantes, animations hors timeline
      structure  trous entre scènes, scènes hors du temps musical, fin vide, repères son
      polices    texte rendu avec une police du système au lieu d'un fichier du projet
      accroche   rien à lire dans la première seconde
      lecture    texte affiché trop peu de temps pour être lu, texte trop petit, trop de mots à la fois
      zones      texte à lire hors de la zone sûre de la plateforme
      collisions deux textes l'un sur l'autre
      visibilité texte caché derrière un élément, ou sans contraste avec son fond
      charge     trois choses ou plus en mouvement à la fois, trop souvent (décor data-deco compris)
      fluide     objet qui change de vitesse d'un coup : saut, arrêt net, départ sans élan
      rendu      la même seconde donne une image différente selon le chemin (non déterministe)
    Séquence d'une vidéo refonte-youtube, quand fiches/<vidéo>.json existe (ou --fiche) :
      mots forts texte lisible pendant un mot fort ; élément dans la bande d'un mot fort (± 0,2 s)
      son        partie sans bruitage ; bruitage dans les 0,4 s avant une coupe franche, ou qui sonne encore à la coupe
      figée      image identique 1,5 s ou plus dans une partie
      synchro    texte qui reprend un mot dit plus de 0,4 s après lui ou plus d'1 s avant (avertissement)
    Un élément décoratif (texte de fond, filigrane) s'exclut avec l'attribut data-deco.
    --json : le détail, avec la seconde de chaque constat. Code de sortie 1 s'il reste des erreurs.`;

// ---- Source lint -------------------------------------------------------------------------------
const BANNED = [
	[/\bMath\.random\s*\(/, 'Math.random() change à chaque chargement : utilise rnd(graine).'],
	[/\bDate\.now\s*\(|\bnew Date\s*\(|\bperformance\.now\s*\(/, 'horloge réelle (Date, performance.now) : le temps vient uniquement de la timeline.'],
	[/\bsetTimeout\s*\(|\bsetInterval\s*\(|\brequestAnimationFrame\s*\(/, 'minuterie (setTimeout, setInterval, requestAnimationFrame) : anime avec la timeline ou frame().'],
	[/\brepeat\s*:\s*-1\b/, 'repeat: -1 : donne un nombre fini de répétitions.'],
	[/(^|[;{\s])transition\s*:|(^|[;{\s])animation\s*:|@keyframes\b/, 'transition ou animation CSS : elles ne sont pas pilotées par la timeline, donc pas rendues.'],
	[/<video\b|<audio\b/, 'balise <video> ou <audio> : non gérée par le rendu.'],
	[/\b(src|href)\s*=\s*["']https?:\/\/|url\(\s*["']?https?:\/\//, 'ressource distante : copie le fichier dans le projet (le rendu doit marcher hors ligne).']
];
const BARE = /(^|[^.\w])gsap\.(to|from|fromTo)\s*\(/;
async function lint(root, name) {
	const out = [];
	for (const rel of [`videos/${name}.html`, 'theme.css']) {
		const file = join(root, rel);
		if (!existsSync(file)) continue;
		const lines = (await readFile(file, 'utf8')).split('\n');
		lines.forEach((line, i) => {
			const code = line.replace(/\/\/.*$/, '').replace(/\/\*.*?\*\//g, '');
			for (const [re, msg] of BANNED) if (re.test(code)) out.push({ level: 'error', kind: 'source', msg: `${rel}:${i + 1} ${msg}` });
			if (BARE.test(code)) out.push({ level: 'error', kind: 'source', msg: `${rel}:${i + 1} gsap.${BARE.exec(code)[2]}() nu : il suit l'horloge réelle. Écris s.${BARE.exec(code)[2]}(…) ou tl.${BARE.exec(code)[2]}(…).` });
		});
	}
	return out;
}

// ---- In-page probe -----------------------------------------------------------------------------
// Runs inside the page. Finds the text blocks once, then reports their state at the current frame.
const PROBE = `(() => {
	const stage = document.getElementById('stage');
	document.head.appendChild(document.createElement('style')).textContent = '[data-pv-off], [data-pv-off] * { visibility: hidden !important; }';
	const skip = (el) => el.closest('[data-deco], .guides, #__pv_label, script, style, svg');
	const blocks = [];
	for (const el of stage.querySelectorAll('*')) {
		if (skip(el) || el.parentElement.closest('[data-pv]')) continue;
		let own = el.dataset.read !== undefined;
		if (!own) for (const n of el.childNodes) if (n.nodeType === 3 && n.textContent.trim()) { own = true; break; }
		if (!own) continue;
		el.dataset.pv = blocks.length;
		const text = (el.dataset.read ?? el.textContent).trim().replace(/\\s+/g, ' ');
		const fam = getComputedStyle(el).fontFamily.split(',')[0].trim().replace(/["']/g, '');
		blocks.push({ el, text, fam, device: !!el.closest('.phone, .browser'), scene: el.closest('.scene')?.dataset.scene ?? '' });
	}
	const loaded = new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/["']/g, '')));
	const alpha = (el) => { let o = 1; for (let n = el; n && n !== stage.parentElement; n = n.parentElement) o *= Number(getComputedStyle(n).opacity); return o; };
	// Elements that draw something: SVG shapes, images, text, boxes with a background or a border. The engine's
	// backdrops (K.glow, K.grain) are background, like data-deco elements.
	const SHAPES = new Set(['path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'image', 'use']);
	const painted = [];
	for (const el of stage.querySelectorAll('*')) {
		if (el.closest('[data-deco], .layer.glow, .layer.grain, .guides, #__pv_label, script, style, defs, clipPath, mask, symbol, marker, pattern, linearGradient, radialGradient')) continue;
		if (el instanceof SVGElement) { if (SHAPES.has(el.tagName.toLowerCase())) painted.push(el); continue; }
		const c = getComputedStyle(el);
		const border = ['Top', 'Right', 'Bottom', 'Left'].some((s) => parseFloat(c['border' + s + 'Width']) > 0 && c['border' + s + 'Style'] !== 'none');
		const text = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
		if (text || border || el.tagName === 'IMG' || el.tagName === 'CANVAS' || c.backgroundImage !== 'none' || !/^(transparent|rgba\\(0, 0, 0, 0\\))$/.test(c.backgroundColor)) painted.push(el);
	}
	// A short name for what an element belongs to: its outermost <svg>, or itself.
	const labels = [];
	const labelIds = new Map();
	const labelOf = (el) => {
		let n = el;
		for (let s = el.closest('svg'); s; s = s.parentElement && s.parentElement.closest('svg')) n = s;
		if (!labelIds.has(n)) {
			const cls = String(n.className.baseVal ?? n.className).trim().split(/\\s+/).filter(Boolean).slice(0, 2).join('.');
			const text = n instanceof SVGElement ? '' : n.textContent.trim().replace(/\\s+/g, ' ').slice(0, 24);
			labelIds.set(n, labels.push(n.tagName.toLowerCase() + (n.id ? '#' + n.id : '') + (cls ? '.' + cls : '') + (text ? ' « ' + text + ' »' : '')) - 1);
		}
		return labelIds.get(n);
	};
	// Everything drawn, decoration included: what the eye sees move, whatever its role (checks « charge » and « fluide »).
	const drawn = [...painted];
	for (const el of stage.querySelectorAll('[data-deco], [data-deco] *')) {
		if (el.closest('.layer.glow, .layer.grain, .guides, #__pv_label, script, style, defs, clipPath, mask, symbol, marker, pattern, linearGradient, radialGradient')) continue;
		if (el instanceof SVGElement ? SHAPES.has(el.tagName.toLowerCase()) : !/^(transparent|rgba\\(0, 0, 0, 0\\))$/.test(getComputedStyle(el).backgroundColor) || getComputedStyle(el).backgroundImage !== 'none' || el.tagName === 'IMG' || el.tagName === 'CANVAS') drawn.push(el);
	}
	// The visible box of each drawn element in the frame, or null. A full-width backdrop does not count.
	const boxes = () => {
		const f = stage.getBoundingClientRect();
		const memo = new Map();
		const shown = (n) => {
			if (!n || n === stage.parentElement) return 1;
			if (!memo.has(n)) memo.set(n, Number(getComputedStyle(n).opacity) * shown(n.parentElement));
			return memo.get(n);
		};
		return drawn.map((el) => {
			const r = el.getBoundingClientRect();
			if ((r.width < 2 && r.height < 2) || r.right <= f.left || r.left >= f.right || r.bottom <= f.top || r.top >= f.bottom) return null;
			if (r.width >= 0.9 * f.width && r.height >= 0.5 * f.height) return null;
			if (getComputedStyle(el).visibility === 'hidden' || shown(el) < 0.05) return null;
			return [r.left - f.left, r.top - f.top, r.right - f.left, r.bottom - f.top];
		});
	};
	const past = [];
	const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
	window.__pv = {
		blocks: () => blocks.map((b, id) => ({ id, text: b.text, device: b.device, scene: b.scene, fam: b.fam, system: !loaded.has(b.fam) })),
		// One row per block: [x, y, w, h, opacity, share of words shown, font size on screen, line boxes].
		// The box is the one of the visible glyphs (words, or text runs), not of a full-width container: a
		// hidden child (a stamp waiting for its entrance) does not count. The line boxes keep a wrapped run
		// from being taken for one big rectangle.
		state() {
			const seen = (n) => { const c = getComputedStyle(n); return c.visibility !== 'hidden' && alpha(n) >= 0.05; };
			return blocks.map(({ el }) => {
				const box = el.getBoundingClientRect();
				if (!box.width || !box.height) return null;
				const cs = getComputedStyle(el);
				const o = cs.visibility === 'hidden' ? 0 : alpha(el);
				const words = [...el.querySelectorAll('.pv-wd')];
				let shown = 1;
				let rs = [];
				let ls = [];
				if (words.length) {
					const on = words.filter((w) => { const c = getComputedStyle(w); return c.visibility !== 'hidden' && Number(c.opacity) >= 0.6; });
					shown = on.length / words.length;
					rs = (on.length ? on : words).map((w) => w.getBoundingClientRect());
				} else {
					const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
					const range = document.createRange();
					const k = el.offsetWidth ? box.width / el.offsetWidth : 1;
					for (let n = walk.nextNode(); n; n = walk.nextNode()) {
						if (!n.textContent.trim() || (n.parentElement !== el && !seen(n.parentElement))) continue;
						range.selectNodeContents(n);
						// A text rect is as tall as the font's ascent and descent, often taller than the line:
						// cut to the line height, so two lines of one paragraph do not overlap.
						const lh = parseFloat(getComputedStyle(n.parentElement).lineHeight) * k;
						for (const q of range.getClientRects()) {
							if (!q.width || !q.height) continue;
							rs.push(q);
							const hh = lh > 0 && lh < q.height ? lh : q.height;
							ls.push({ left: q.left, top: q.top + (q.height - hh) / 2, width: q.width, height: hh });
						}
					}
					if (!rs.length) rs = [box];
				}
				if (!ls.length) ls = rs;
				const [x0, y0] = [Math.min(...rs.map((q) => q.left)), Math.min(...rs.map((q) => q.top))];
				const r = { left: x0, top: y0, width: Math.max(...rs.map((q) => q.right)) - x0, height: Math.max(...rs.map((q) => q.bottom)) - y0 };
				const scale = el.offsetWidth ? box.width / el.offsetWidth : 1;
				const round = (v) => Math.round(v * 100) / 100;
				return [...[r.left, r.top, r.width, r.height, o, shown, parseFloat(cs.fontSize) * scale].map(round), ls.slice(0, 40).map((q) => [q.left, q.top, q.width, q.height].map(round))];
			});
		},
		// Fingerprint of everything drawn at this frame: two renders of the same second must agree.
		// The second, wider one (text, backgrounds, shadows) only tells whether anything changed since the last
		// frame: a highlighter sweep or a glow that pulses moves no box.
		signature() {
			let s = '';
			let m = '';
			for (const el of stage.querySelectorAll('*')) {
				if (el.closest('.guides, #__pv_label')) continue;
				const r = el.getBoundingClientRect();
				if (!r.width && !r.height) continue;
				const c = getComputedStyle(el);
				s += [r.left, r.top, r.width, r.height].map((v) => v.toFixed(1)).join(',') + c.opacity + c.visibility + c.backgroundColor + c.color + c.clipPath + c.filter + '|';
				m += c.transform + c.backgroundSize + c.backgroundPosition + c.boxShadow + c.textShadow + (el.childElementCount ? '' : el.textContent) + '|';
			}
			return [hash(s), hash(s + m)];
		},
		// Painted elements whose visible part (cut by the frame and by every ancestor that clips its overflow) enters
		// the band y0–y1. A full-frame background does not count. Rows: [label index, top, bottom].
		inBand(y0, y1) {
			const f = stage.getBoundingClientRect();
			const out = [];
			for (const el of painted) {
				const r = el.getBoundingClientRect();
				if (!r.width || !r.height || r.bottom - f.top <= y0 || r.top - f.top >= y1) continue;
				if (r.width >= 0.9 * f.width && r.height >= 0.9 * f.height) continue;
				let [top, bottom, left, right] = [r.top, r.bottom, r.left, r.right];
				for (let n = el.parentElement; n && n !== stage; n = n.parentElement) {
					const c = getComputedStyle(n);
					if (c.overflowX === 'visible' && c.overflowY === 'visible') continue;
					const q = n.getBoundingClientRect();
					[top, bottom, left, right] = [Math.max(top, q.top), Math.min(bottom, q.bottom), Math.max(left, q.left), Math.min(right, q.right)];
				}
				top = Math.max(top, f.top) - f.top;
				bottom = Math.min(bottom, f.bottom) - f.top;
				if (bottom - top < 1 || Math.min(right, f.right) - Math.max(left, f.left) < 1 || bottom <= y0 || top >= y1) continue;
				if (getComputedStyle(el).visibility === 'hidden' || alpha(el) < 0.05) continue;
				out.push([labelOf(el), Math.round(top), Math.round(bottom)]);
			}
			return out;
		},
		labels: () => labels,
		// How many separate things moved since two samples ago, and their names. Pieces that touch, or that share one
		// displacement (a camera move, a row that slides), are one thing. Counted with the decoration and without it, the
		// worse of the two kept: a large backdrop that moves touches everything and would hide the rest.
		moving(u) {
			const now = boxes();
			past.push(now);
			if (past.length > 3) past.shift();
			if (past.length < 3) return [0, []];
			const all = [];
			now.forEach((r, i) => {
				const q = past[0][i];
				if (!r || !q) return;
				const [dx, dy] = [(r[0] + r[2] - q[0] - q[2]) / 2, (r[1] + r[3] - q[1] - q[3]) / 2];
				if (Math.hypot(dx, dy) > 6 * u || Math.max(Math.abs(r[2] - r[0] - q[2] + q[0]), Math.abs(r[3] - r[1] - q[3] + q[1])) > 8 * u) all.push({ r, dx, dy, i });
			});
			const [p, q] = [this.things(all.filter((x) => x.i < painted.length), u), this.things(all, u)];
			return p[0] >= q[0] ? p : q;
		},
		things(m, u) {
			const up = m.map((_, i) => i);
			const top = (i) => (up[i] === i ? i : (up[i] = top(up[i])));
			const g = 12 * u;
			for (let i = 0; i < m.length; i++) for (let j = i + 1; j < m.length; j++) {
				if (top(i) === top(j)) continue;
				const [a, b] = [m[i], m[j]];
				const v = Math.hypot(a.dx, a.dy);
				if ((a.r[0] - g < b.r[2] && b.r[0] - g < a.r[2] && a.r[1] - g < b.r[3] && b.r[1] - g < a.r[3]) || (v > 6 * u && Math.hypot(a.dx - b.dx, a.dy - b.dy) < 0.2 * v)) up[top(i)] = top(j);
			}
			const heads = [...new Set(m.map((_, i) => top(i)))];
			return [heads.length, heads.slice(0, 6).map((i) => labelOf(drawn[m[i].i]))];
		},
		// The centre of each drawn element, for the change of speed from one frame to the next.
		centres: () => boxes().map((r) => r && [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2]),
		nameOf: (i) => labels[labelOf(drawn[i])],
		// Share of the block's box whose topmost element belongs to something else (a first, cheap sign of cover).
		covered(id) {
			const el = blocks[id].el;
			const r = el.getBoundingClientRect();
			let n = 0;
			let hit = 0;
			for (let i = 0; i < 7; i++) for (let j = 0; j < 3; j++) {
				const top = document.elementFromPoint(r.left + r.width * (0.06 + 0.147 * i), r.top + r.height * (0.2 + 0.3 * j));
				if (!top) continue;
				n++;
				if (!el.contains(top) && !top.contains(el)) hit++;
			}
			return n ? hit / n : 0;
		},
		// Hide everything that is neither the block, nor inside it, nor around it (and back).
		alone(id, on) {
			for (let n = blocks[id].el; n && n !== stage; n = n.parentElement) for (const sib of n.parentElement.children) if (sib !== n) on ? sib.setAttribute('data-pv-off', '') : sib.removeAttribute('data-pv-off');
		},
		// Make the glyphs of one block transparent (and back), to see what the block adds to the image.
		ink(id, on) {
			const el = blocks[id].el;
			for (const n of [el, ...el.querySelectorAll('*')]) {
				if (on) { n.style.removeProperty('-webkit-text-fill-color'); n.style.removeProperty('text-shadow'); }
				else { n.style.setProperty('-webkit-text-fill-color', 'transparent', 'important'); n.style.setProperty('text-shadow', 'none', 'important'); }
			}
		}
	};
})()`;

const lum = (r, g, b) => {
	const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
	return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
// Compare a region with and without a block's glyphs: how much of it is ink, and how well it stands out.
function inkStats(withText, without) {
	const a = decodePng(withText);
	const z = decodePng(without);
	const ratios = [];
	const n = a.w * a.h;
	for (let i = 0; i < n; i++) {
		const p = i * a.ch;
		const d = Math.max(Math.abs(a.data[p] - z.data[p]), Math.abs(a.data[p + 1] - z.data[p + 1]), Math.abs(a.data[p + 2] - z.data[p + 2]));
		if (d < 12) continue;
		const l1 = lum(a.data[p], a.data[p + 1], a.data[p + 2]);
		const l2 = lum(z.data[p], z.data[p + 1], z.data[p + 2]);
		ratios.push((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05));
	}
	ratios.sort((p, q) => p - q);
	return { ink: ratios.length / n, pixels: ratios.length, contrast: ratios.length ? ratios[Math.floor(ratios.length * 0.85)] : 1 };
}

const words = (t) => t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
const LEAK = /<\/?[a-z][^>]*>|\b(class|style)=|&(lt|gt|amp|nbsp);|\{\{|\bundefined\b|\bNaN\b|\[object /i;

// The fiche of a refonte-youtube sequence (written by « refonte-youtube sequence <nom> fiche »): fiches/<nom>.json
// of the project, or the file given with --fiche. Without one, the refonte rules do not apply.
function loadFiche(root, name, asked) {
	const file = asked && asked !== true ? resolve(String(asked)) : join(root, 'fiches', `${name}.json`);
	if (!existsSync(file)) {
		if (asked) throw new Error(`fiche introuvable : ${file}`);
		return null;
	}
	return JSON.parse(readFileSync(file, 'utf8'));
}

// Plays the page and returns { name, texts, duration, found }; each finding { level, kind, msg, t? (seconds) }.
export async function runCheck(root, name, { fiche = null } = {}) {
	const found = await lint(root, name);
	const add = (level, kind, msg, t) => found.push({ level, kind, msg, ...(t === undefined ? {} : { t: Math.round(t * 100) / 100 }) });

	const server = await serve(root);
	const browser = await launch();
	const v = await openVideo(root, name, { server, browser });
	const { meta } = v;
	for (const e of new Set([...meta.errors, ...v.problems])) add('error', 'source', e);
	for (const w of meta.warnings) add('warn', 'structure', w);
	await v.page.evaluate(PROBE);
	const blocks = await v.page.evaluate(() => window.__pv.blocks());
	const { w: W, h: H, fps, duration } = meta;
	const safe = { x0: meta.margins.left, y0: meta.margins.top, x1: W - meta.margins.right, y1: H - meta.margins.bottom };
	// The keyword band of the fiche, in pixels of the page.
	const k = fiche ? H / fiche.hauteur : 1;
	const band = fiche && [Math.floor(fiche.zoneMots.haut * k), Math.ceil(fiche.zoneMots.bas * k)];

	// ---- Structure
	const beat = 60 / meta.bpm;
	const sc = [...meta.scenes].sort((p, q) => p.start - q.start);
	if (!sc.length) add('error', 'structure', 'aucune scène déclarée.');
	sc.forEach((s, i) => {
		const off = Math.abs(s.start / beat - Math.round(s.start / beat)) * beat;
		if (meta.music && off > 1.5 / fps) add('warn', 'structure', `la scène « ${s.name} » commence à ${fmt(s.start)} s, hors d'un temps de la musique (un temps = ${fmt(beat, 3)} s).`);
		const next = sc[i + 1];
		if (next && next.start - next.pre > s.end + s.post + 1.5 / fps) add('warn', 'structure', `rien à l'écran entre ${fmt(s.end)} s (fin de « ${s.name} ») et ${fmt(next.start)} s (« ${next.name} »).`);
	});
	if (sc.length && sc.at(-1).end < duration - 1.5 / fps) add('warn', 'structure', `la dernière scène finit à ${fmt(sc.at(-1).end)} s, avant la fin de la vidéo (${fmt(duration)} s).`);
	if (sc.length && sc[0].start > 1.5 / fps) add('warn', 'structure', `la première scène commence à ${fmt(sc[0].start)} s : l'image est vide avant.`);
	// A refonte-youtube sequence never has one: the video's plays over it.
	if (!meta.music?.src && !fiche) add('warn', 'structure', 'pas de musique déclarée dans setup({ music }).');
	if (!meta.cues.length) add('warn', 'structure', 'aucun repère son : la vidéo n’aura aucun bruitage.');
	const cueTimes = [0, ...meta.cues.map((c) => c.t), duration];
	for (let i = 1; i < cueTimes.length; i++) if (cueTimes[i] - cueTimes[i - 1] > 3) add('info', 'structure', `aucun bruitage entre ${fmt(cueTimes[i - 1], 1)} et ${fmt(cueTimes[i], 1)} s : y a-t-il une action à l'écran sans son ?`);
	// More than 7 sounds within one second blur into noise (the rule is 5 or 6). Sounds less than 30 ms
	// apart are heard as one.
	const ct = [];
	for (const t of meta.cues.map((c) => c.t).sort((p, q) => p - q)) if (!ct.length || t - ct.at(-1) >= 0.03) ct.push(t);
	for (let i = 0, j = 0, until = -1; i < ct.length; i++) {
		while (ct[i] - ct[j] >= 1) j++;
		if (i - j + 1 > 7 && ct[j] > until) {
			let k = i;
			while (k + 1 < ct.length && ct[k + 1] - ct[j] < 1) k++;
			add('warn', 'structure', `${k - j + 1} bruitages entre ${fmt(ct[j], 1)} et ${fmt(ct[j] + 1, 1)} s : au-delà de 6 par seconde, ils se brouillent. Garde un son sur deux (sfx: false sur les autres) ou baisse leur volume.`);
			until = ct[j] + 1;
		}
	}

	// ---- Fonts and leaked markup
	const sys = new Map();
	for (const b of blocks) {
		if (b.system) sys.set(b.fam, (sys.get(b.fam) ?? 0) + 1);
		if (LEAK.test(b.text)) add('error', 'visibilité', `du balisage ou une valeur vide s'affiche à l'écran : « ${b.text.slice(0, 60)} » (scène ${b.scene}).`);
	}
	for (const [fam, n] of sys) add('error', 'polices', `${n} texte(s) en « ${fam} », qui n'est pas un fichier du projet : le rendu dépend des polices de cette machine. Ajoute la police (pub-video font "…") ou corrige --font-display / --font-text / --font-mono.`);

	// ---- Play the timeline at 10 samples per second
	const step = 0.1;
	const times = [];
	for (let t = 0; t < duration - 1e-6; t += step) times.push(Math.round(t * 1000) / 1000);
	const rows = [];
	const sigs = [];
	const moves = [];
	const inBand = [];
	const busy = [];
	const unit = Math.min(W, H) / 1080;
	// Every frame, on two pages of their own while this one plays at 10 samples a second.
	const half = Math.floor((duration * fps) / 2);
	const smooth = Promise.all([[0, half], [half - 2, Math.floor(duration * fps)]].map(([a, z]) => joltsOf(root, name, { server, browser }, { a: Math.max(0, a), z, fps, unit }))).then((l) => l.flat(), (error) => ({ error }));
	for (const t of times) {
		await v.render(t);
		const [state, [sig, move], zone, moving] = await v.page.evaluate(([band, u]) => [window.__pv.state(), window.__pv.signature(), band && window.__pv.inBand(...band), window.__pv.moving(u)], [band, unit]);
		busy.push(moving);
		rows.push(state);
		sigs.push(sig);
		moves.push(move);
		inBand.push(zone);
	}
	// A block reads when it is opaque, most of its words are in, and it sits (almost) fully in the frame.
	const reads = (s) => {
		if (!s || s[4] < 0.6 || s[5] < 0.75) return false;
		const ix = Math.min(W, s[0] + s[2]) - Math.max(0, s[0]);
		const iy = Math.min(H, s[1] + s[3]) - Math.max(0, s[1]);
		return ix > 0 && iy > 0 && (ix * iy) / (s[2] * s[3]) > 0.85;
	};
	// Only inside the block's own scene: before and after, a transition is moving or covering the scene.
	const window_ = new Map(meta.scenes.map((x) => [x.name, x]));
	const live = (b, i) => {
		const w = window_.get(b.scene);
		return (!w || (times[i] >= w.start - 1e-6 && times[i] < w.end - 1e-6)) && reads(rows[i][b.id]);
	};
	const spans = blocks.map((b) => {
		const list = [];
		let cur = null;
		times.forEach((t, i) => {
			if (live(b, i)) cur ? (cur.z = t + step) : list.push((cur = { a: t, z: t + step, i }));
			else cur = null;
		});
		return list;
	});

	// The hook: something to read within the first second, or the viewer scrolls on.
	const copy = blocks.filter((b) => !b.device && words(b.text));
	const firstRead = Math.min(...copy.map((b) => spans[b.id][0]?.a ?? Infinity));
	if (copy.length && firstRead > 1 + 1e-6) add('warn', 'accroche', `premier texte lisible à ${Number.isFinite(firstRead) ? `${fmt(firstRead, 1)} s` : 'aucun moment'} : l'accroche doit se lire dans la première seconde.`);
	// Too many words at once: the eye does not know where to start.
	let crowd = { n: 0, t: 0 };
	times.forEach((t, i) => {
		const n = copy.reduce((s, b) => s + (live(b, i) ? words(b.text) : 0), 0);
		if (n > crowd.n) crowd = { n, t };
	});
	if (crowd.n > 14) add('warn', 'lecture', `${crowd.n} mots lisibles en même temps à ${fmt(crowd.t, 1)} s : trop pour un écran de téléphone. Vise 7 mots au plus, 14 au maximum.`);

	for (const b of blocks) {
		const sp = spans[b.id];
		const where = `« ${b.text.slice(0, 48)}${b.text.length > 48 ? '…' : ''} » (${b.scene})`;
		if (!sp.length) {
			if (!b.device) add('warn', 'visibilité', `${where} n'est jamais lisible : jamais affiché, ou toujours transparent.`);
			continue;
		}
		if (b.device) continue; // text inside a device mock-up is part of the picture, not copy to read
		const total = sp.reduce((s, x) => s + x.z - x.a, 0);
		const n = words(b.text);
		if (n) {
			if (total < 0.3 + 0.15 * n) add('error', 'lecture', `${where} reste ${fmt(total, 1)} s à l'écran pour ${n} mot(s) : illisible. Il faut au moins ${fmt(0.5 + 0.25 * n, 1)} s.`);
			else if (total < 0.5 + 0.25 * n) add('warn', 'lecture', `${where} reste ${fmt(total, 1)} s pour ${n} mot(s) : juste. Vise ${fmt(0.5 + 0.25 * n, 1)} s.`);
		}
		// Position and size over the time the block reads. A move through the edge during a transition is
		// fine: only an overflow held for 0.4 s counts.
		const over = [];
		let small = Infinity;
		times.forEach((t, i) => {
			if (!live(b, i)) return;
			const s = rows[i][b.id];
			const sides = [['à gauche', safe.x0 - s[0]], ['à droite', s[0] + s[2] - safe.x1], ['en haut', safe.y0 - s[1]], ['en bas', s[1] + s[3] - safe.y1]].sort((p, q) => q[1] - p[1])[0];
			if (sides[1] > 6) over.push({ t, px: sides[1], side: sides[0] });
			small = Math.min(small, s[6]);
		});
		if (over.length * step >= 0.4) {
			const held = [...over].sort((p, q) => q.px - p.px)[3];
			add(held.px > 40 ? 'error' : 'warn', 'zones', `${where} dépasse la zone sûre de ${Math.round(held.px)} px ${held.side} pendant ${fmt(over.length * step, 1)} s, dès ${fmt(over[0].t, 1)} s (zone « ${meta.safe} » : x ${safe.x0}–${safe.x1}, y ${safe.y0}–${safe.y1}).`);
		}
		const minPx = unit * 30;
		if (n && small < minPx) add(small < unit * 22 ? 'error' : 'warn', 'lecture', `${where} fait ${Math.round(small)} px de haut de caractère : trop petit sur un téléphone (minimum ${Math.round(minPx)} px).`);
	}

	// ---- Collisions between two texts
	const hit = new Map();
	times.forEach((t, i) => {
		const on = blocks.filter((b) => !b.device && live(b, i));
		for (let p = 0; p < on.length; p++) {
			for (let q = p + 1; q < on.length; q++) {
				if (on[p].scene !== on[q].scene) continue;
				// Overlap of the line boxes, not of the outer boxes: two runs of one wrapped line touch only at the seam.
				const [s, u] = [rows[i][on[p].id], rows[i][on[q].id]];
				const inter = (m, n) => Math.max(0, Math.min(m[0] + m[2], n[0] + n[2]) - Math.max(m[0], n[0])) * Math.max(0, Math.min(m[1] + m[3], n[1] + n[3]) - Math.max(m[1], n[1]));
				const area = (lines) => lines.reduce((t, m) => t + m[2] * m[3], 0);
				let shared = 0;
				for (const m of s[7]) for (const n of u[7]) shared += inter(m, n);
				if (!shared || shared / Math.min(area(s[7]), area(u[7])) < 0.12) continue;
				const key = `${on[p].id}-${on[q].id}`;
				const e = hit.get(key) ?? { p: on[p], q: on[q], n: 0, at: t };
				e.n++;
				hit.set(key, e);
			}
		}
	});
	for (const e of hit.values()) if (e.n * step >= 0.3) add('error', 'collisions', `« ${e.p.text.slice(0, 32)} » et « ${e.q.text.slice(0, 32)} » se chevauchent pendant ${fmt(e.n * step, 1)} s (dès ${fmt(e.at, 1)} s, scène ${e.p.scene}).`);

	// ---- Visibility and contrast, by removing each block's glyphs at the middle of its longest stay
	for (const b of blocks) {
		if (b.device || !spans[b.id].length) continue;
		const sp = spans[b.id].reduce((p, q) => (q.z - q.a > p.z - p.a ? q : p));
		const t = Math.round((sp.a + 0.5 * (sp.z - sp.a)) * fps) / fps;
		await v.render(t);
		const s = await v.page.evaluate((id) => window.__pv.state()[id], b.id);
		if (!s) continue;
		const region = { x: Math.max(0, Math.floor(s[0])), y: Math.max(0, Math.floor(s[1])) };
		region.width = Math.min(W, Math.ceil(s[0] + s[2])) - region.x;
		region.height = Math.min(H, Math.ceil(s[1] + s[3])) - region.y;
		if (region.width < 4 || region.height < 4) continue;
		const pair = async () => {
			const withText = await v.shot(undefined, region);
			await v.page.evaluate((id) => window.__pv.ink(id, false), b.id);
			const without = await v.shot(undefined, region);
			await v.page.evaluate((id) => window.__pv.ink(id, true), b.id);
			return inkStats(withText, without);
		};
		const st = await pair();
		const where = `« ${b.text.slice(0, 48)} » (${b.scene}, à ${fmt(t, 1)} s)`;
		// Something sits over the block: draw the block alone and count how much of its ink is lost.
		if ((await v.page.evaluate((id) => window.__pv.covered(id), b.id)) > 0) {
			await v.page.evaluate((id) => window.__pv.alone(id, true), b.id);
			const full = await pair();
			await v.page.evaluate((id) => window.__pv.alone(id, false), b.id);
			const lost = full.pixels ? 1 - st.pixels / full.pixels : 0;
			if (lost > 0.15 && st.ink >= 0.004) {
				add(lost > 0.4 ? 'error' : 'warn', 'visibilité', `${where} est caché à ${Math.round(lost * 100)} % par un autre élément.`);
				continue;
			}
		}
		if (st.ink < 0.004) add('error', 'visibilité', `${where} est invisible : caché derrière un autre élément, coupé, ou de la couleur de son fond.`);
		else if (st.contrast < 2) add('error', 'visibilité', `${where} se détache mal de son fond (contraste ${fmt(st.contrast, 1)}:1). Vise 4,5:1, au moins 3:1 pour un gros titre.`);
		else if (st.contrast < 3) add('warn', 'visibilité', `${where} a un contraste faible (${fmt(st.contrast, 1)}:1).`);
	}

	// ---- Too many things moving at once, and moves that jerk
	charge(busy, { times, step, labels: await v.page.evaluate(() => window.__pv.labels()), level: fiche ? 'error' : 'warn', add });
	const jolts = await smooth;
	if (jolts.error) throw jolts.error;
	fluide(jolts, { duration, level: fiche ? 'error' : 'warn', add });

	// ---- Still image for too long
	let run = 0;
	for (let i = 1; i <= moves.length; i++) {
		if (i < moves.length && moves[i] === moves[i - 1]) run++;
		else {
			if (run * step >= 1.5) add('info', 'structure', `image entièrement fixe pendant ${fmt(run * step, 1)} s (de ${fmt(times[i - 1 - run], 1)} à ${fmt(times[i - 1], 1)} s).`);
			run = 0;
		}
	}

	// ---- Sequence of a refonte-youtube video
	if (fiche) refonte(fiche, { meta, times, step, blocks, spans, live, moves, inBand, labels: await v.page.evaluate(() => window.__pv.labels()), k, add });

	// ---- Determinism: jump straight to a few moments in a fresh page and compare with the played pass
	const cold = await openVideo(root, name, { server, browser });
	await cold.page.evaluate(PROBE);
	const picks = [0.13, 0.31, 0.47, 0.62, 0.78, 0.93].map((k) => Math.floor(times.length * k));
	const drift = [];
	for (const i of [...picks].reverse()) {
		await cold.render(times[i]);
		if ((await cold.page.evaluate(() => window.__pv.signature()[0])) !== sigs[i]) drift.push(times[i]);
	}
	await cold.close();
	if (drift.length) add('error', 'rendu', `l'image à ${drift.sort((p, q) => p - q).map((t) => fmt(t, 1)).join(', ')} s dépend du chemin parcouru. Causes habituelles : from() après un to() sur la même propriété (utilise fromTo), état modifié dans un frame() sans être recalculé depuis t.`);

	await v.close();
	await browser.close();
	server.close();
	return { name, texts: blocks.length, duration, found };
}

export default async function (_cmd, a) {
	if (a.help) return console.log(HELP);
	const root = projectRoot();
	const { name } = videoFile(root, a._[0]);
	const fiche = loadFiche(root, name, a.fiche);
	const { texts, duration, found } = await runCheck(root, name, { fiche });
	if (a.json) return console.log(JSON.stringify({ video: name, texts, found }));
	const groups = [['error', 'ERREURS (à corriger)'], ['warn', 'AVERTISSEMENTS (à juger)'], ['info', 'À REGARDER']];
	for (const [level, title] of groups) {
		const list = found.filter((f) => f.level === level);
		if (!list.length) continue;
		console.log(`\n${title}`);
		for (const f of list) console.log(`  [${f.kind}] ${f.msg}`);
	}
	const ne = found.filter((f) => f.level === 'error').length;
	const nw = found.filter((f) => f.level === 'warn').length;
	console.log(`\n${texts} textes contrôlés sur ${fmt(duration, 1)} s${fiche ? ', avec la fiche de la séquence' : ''} : ${ne} erreur(s), ${nw} avertissement(s).${ne + nw ? '' : ' Rien à signaler.'}`);
	if (ne) process.exit(1);
}

// ---- One thing moves at a time -----------------------------------------------------------------
// Share of the time when three separate things or more move at once. Measured on 2026-12-29 on the 14 sequences of one
// video, before and after its author found them overloaded and had them redrawn: 9 to 40 % before (12 of 14 at 18 % or
// more), 5 to 15 % after.
const BUSY = 3;
const BUSY_WARN = 0.12;
const BUSY_ERROR = 0.18;
function charge(busy, { times, step, labels, level, add }) {
	const over = busy.filter(([n]) => n >= BUSY).length / busy.length;
	if (over <= BUSY_WARN) return;
	const runs = [];
	busy.forEach(([n, ids], i) => {
		if (n < BUSY) return;
		const last = runs.at(-1);
		// Two stretches less than 0.3 s apart are one moment to look at.
		const r = last && times[i] - last.z < 0.3 ? last : runs[runs.push({ a: times[i], n: 0, ids: [], k: 0 }) - 1];
		r.z = times[i] + step;
		r.k++;
		if (n > r.n) Object.assign(r, { n, ids });
	});
	const worst = runs.sort((p, q) => q.k * q.n - p.k * p.n).slice(0, 5).sort((p, q) => p.a - q.a);
	const where = worst.map((r) => `${fmt(r.a, 1)}–${fmt(r.z, 1)} s (${r.n} : ${[...new Set(r.ids.map((id) => labels[id]))].slice(0, 3).join(', ')})`).join(' ; ');
	add(over >= BUSY_ERROR ? level : 'warn', 'charge', `trois choses ou plus bougent en même temps pendant ${Math.round(over * 100)} % de la vidéo (vise 12 % au plus) : l'œil ne sait plus où aller. Garde le mouvement dont parle la voix, immobilise, retire ou décale le reste. Les pires moments : ${where}.`, worst[0].a);
}

// A move that jerks: from one frame to the next, a drawn thing changes speed by more than 40 px (on a 1080 px frame) and
// by more than 60 % of its speed. Frames where it appears or leaves do not count; one jolt per 0.3 s. On the same 14
// sequences: 78 to 137 a minute before, 0 to 15 after.
const JOLT_PX = 40;
const JOLT_SHARE = 0.6;
const JOLTS_A_MINUTE = 30;
async function joltsOf(root, name, o, { a: from, z, fps, unit }) {
	const v = await openVideo(root, name, o);
	await v.page.evaluate(PROBE);
	const hits = [];
	let [a, b] = [null, null];
	for (let f = from; f < z; f++) {
		await v.render(f / fps);
		const c = await v.page.evaluate(() => window.__pv.centres());
		if (a) for (const [i, p] of c.entries()) {
			if (!p || !b[i] || !a[i]) continue;
			const px = Math.hypot(p[0] - 2 * b[i][0] + a[i][0], p[1] - 2 * b[i][1] + a[i][1]);
			const speed = Math.max(Math.hypot(p[0] - b[i][0], p[1] - b[i][1]), Math.hypot(b[i][0] - a[i][0], b[i][1] - a[i][1]));
			if (px <= JOLT_PX * unit || px <= JOLT_SHARE * speed) continue;
			const last = hits.at(-1);
			if (last && f / fps - last.t < 0.3) { if (px > last.px) Object.assign(last, { px, i }); }
			else hits.push({ t: f / fps, px, i });
		}
		[a, b] = [b, c];
	}
	for (const h of hits) h.name = await v.page.evaluate((i) => window.__pv.nameOf(i), h.i);
	await v.close();
	return hits;
}
function fluide(hits, { duration, level, add }) {
	if (!hits.length) return;
	const rate = (hits.length * 60) / duration;
	const worst = [...hits].sort((p, q) => q.px - p.px).slice(0, 6).sort((p, q) => p.t - q.t);
	const where = worst.map((h) => `${fmt(h.t)} s (${h.name}, ${Math.round(h.px)} px)`).join(' ; ');
	add(rate > JOLTS_A_MINUTE ? level : 'warn', 'fluide', `${hits.length} à-coup(s), soit ${Math.round(rate)} par minute${rate > JOLTS_A_MINUTE ? ` (${JOLTS_A_MINUTE} au plus)` : ''} : un objet change de vitesse d'une image à l'autre. Allonge le départ ou l'arrivée, ou fais un seul geste au lieu de deux bouts. Les plus forts : ${where}.`, worst[0].t);
}

// ---- Refonte rules -----------------------------------------------------------------------------
// How loud a synthesised sound still is `dt` seconds after it starts: RMS of the 20 ms before, in dB under its own
// peak. A refonte sequence is a sparse mix that the master lifts towards full scale, so this tracks the level then
// measured at the cut, a little above it: on 2026-11-28, exemples-5 −19 dB here / −24 dB measured, boutons-6 −19 / −27,
// mot-suivant-5 −35 / −48. A cut is flagged when even the smallest of these gaps (5 dB) leaves the sound above
// CUT_DB. Each sound is synthesised once per type, pitch and length. (A real recording in audio/sfx/ replaces the
// synthesised sound at build time; it is not read here.)
const TAIL_OVER = 5;
const sounds = new Map();
function tailDb(c, dt) {
	const key = `${c.type}|${c.pitch ?? 1}|${c.d ?? ''}`;
	if (!sounds.has(key)) {
		const x = FX[c.type]?.(c) ?? new Float64Array(0);
		sounds.set(key, { x, peak: x.reduce((m, v) => Math.max(m, Math.abs(v)), 0) });
	}
	const { x, peak } = sounds.get(key);
	const end = Math.round(dt * SR);
	if (!peak || end - 0.02 * SR >= x.length) return -Infinity;
	return rmsDb(x, Math.max(0, end - 0.02 * SR), Math.min(x.length, end)) - 20 * Math.log10(peak);
}

// Words as compared between a text on screen and the voice: lower case, no accents, the elided article cut
// (l'agenda → agenda), French number words as digits, a final s or x dropped. Short and common words do not
// count. « un » and « une » stay words: as articles they are everywhere.
const NUMBERS = { zero: 0, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16, vingt: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60, cent: 100, mille: 1000 };
const COMMON = new Set(['les', 'des', 'une', 'est', 'pas', 'qui', 'que', 'pour', 'dans', 'avec', 'sur', 'son', 'ses', 'mais', 'tout', 'plus', 'aux', 'par', 'ces', 'cet', 'cette', 'elle', 'ils', 'nous', 'vous', 'leur', 'sont', 'ont', 'fait', 'bien', 'comme', 'the', 'and']);
function numberOf(w) {
	const parts = w.split('-').map((p) => NUMBERS[p] ?? NUMBERS[p.replace(/s$/, '')]);
	if (parts.some((v) => v === undefined)) return null;
	// quatre-vingt is a product, deux-cents too; every other compound a sum (dix-sept, vingt-cinq, soixante-dix).
	return parts.reduce((acc, v, i) => (v === 20 && acc === 4 && i === 1 ? 80 : v >= 100 && acc ? acc * v : acc + v), 0);
}
export function spokenForm(text) {
	return String(text)
		.normalize('NFD')
		.replace(/\p{M}/gu, '')
		.toLowerCase()
		.split(/[^\p{L}\p{N}'’-]+/u)
		.flatMap((raw) => {
			const w = raw.replace(/^.*['’]/, '').replace(/^-+|-+$/g, '');
			if (!w) return [];
			const n = numberOf(w);
			if (n !== null) return [String(n)];
			if (/^\d+$/.test(w)) return [w];
			const s = w.replace(/-/g, '');
			if (s.length < 3 || COMMON.has(s)) return [];
			return [s.length > 3 ? s.replace(/[sx]$/, '') : s];
		});
}

// A sequence of a refonte-youtube video, against its fiche. The video writes its keywords over the sequence,
// and cuts the sequence into parts that other pictures may separate (coupes franches).
function refonte(fiche, { meta, times, step, blocks, spans, live, moves, inBand, labels, k, add }) {
	const parts = fiche.parties.map((p) => ({ ...p, t0: p.debut / fiche.fps, t1: p.fin / fiche.fps }));
	const end = fiche.images / fiche.fps;
	if (meta.duration < end - 1e-6) add('error', 'structure', `la page dure ${fmt(meta.duration)} s, moins que les ${fmt(end)} s de la fiche : passe à bars ${fiche.bars}.`);
	// Keyword windows: the pieces of one keyword cut at chained parts are joined again.
	const windows = [];
	for (const m of parts.flatMap((p) => p.motsForts)) {
		const last = windows.at(-1);
		if (last && last.texte === m.texte && Math.abs(last.z - m.a) < 0.02) last.z = m.z;
		else windows.push({ ...m });
	}
	const during = (w, i, pad = 0) => times[i] >= w.a - pad - 1e-6 && times[i] < w.z + pad - 1e-6;
	const said = (w) => `« ${w.texte} » (${fmt(w.a)} → ${fmt(w.z)} s)`;
	const names = (ids) => [...ids].slice(0, 3).map((id) => labels[id]).join(', ') + (ids.size > 3 ? '…' : '');

	// One text at a time: none of the page's texts reads while a keyword shows. One finding per keyword, the
	// same text counted once with its number of copies.
	for (const w of windows) {
		const seen = new Map();
		let first = Infinity;
		for (const b of blocks) {
			if (b.device || !words(b.text)) continue;
			const i = times.findIndex((_, j) => during(w, j) && live(b, j));
			if (i < 0) continue;
			const text = b.text.slice(0, 30);
			seen.set(text, (seen.get(text) ?? 0) + 1);
			first = Math.min(first, times[i]);
		}
		if (!seen.size) continue;
		const list = [...seen].slice(0, 4).map(([text, n]) => `« ${text} »${n > 1 ? ` ×${n}` : ''}`).join(', ') + (seen.size > 4 ? `… (${seen.size} textes)` : '');
		add('error', 'mots forts', `${list} ${seen.size > 1 ? 'se lisent' : 'se lit'} pendant le mot fort ${said(w)}, dès ${fmt(first, 1)} s : un seul texte à la fois. Fais entrer les textes après ${fmt(w.z)} s ou sortir avant ${fmt(w.a)} s.`, first);
	}
	// Nothing in the band a keyword covers while it shows (± 0.2 s); elsewhere in the band, a warning.
	for (const w of windows) {
		const [y0, y1] = [w.zone.haut * k, w.zone.bas * k];
		const ids = new Set();
		let first = null;
		times.forEach((t, i) => {
			if (!during(w, i, 0.2)) return;
			for (const [id, top, bottom] of inBand[i]) {
				if (bottom <= y0 || top >= y1) continue;
				ids.add(id);
				first ??= t;
			}
		});
		if (ids.size) add('error', 'mots forts', `${names(ids)} dans la bande du mot fort ${said(w)} (y ${Math.round(y0)}–${Math.round(y1)}), dès ${fmt(first, 1)} s : la vidéo l'écrit par-dessus. Sors-les de la bande de ${fmt(w.a - 0.2)} à ${fmt(w.z + 0.2)} s.`, first);
	}
	// Outside the windows, the band of a one-line keyword (the usual one; the fiche's band is the widest).
	const usual = windows.map((w) => w.zone).reduce((p, q) => (q.bas - q.haut < p.bas - p.haut ? q : p), fiche.zoneMots);
	const [u0, u1] = [usual.haut * k, usual.bas * k];
	let run = null;
	const flush = () => {
		if (run) add('warn', 'mots forts', `${names(run.ids)} dans la bande des mots forts (y ${Math.round(u0)}–${Math.round(u1)}) de ${fmt(run.a, 1)} à ${fmt(run.z, 1)} s, hors de leurs fenêtres : sans risque aujourd'hui, mais un mot fort recalé sur la voix les couvrirait.`, run.a);
		run = null;
	};
	times.forEach((t, i) => {
		const ids = inBand[i].filter(([, top, bottom]) => bottom > u0 && top < u1).map(([id]) => id);
		if (t >= end || !ids.length || windows.some((w) => during(w, i, 0.2))) return flush();
		run ??= { a: t, ids: new Set() };
		run.z = t + step;
		for (const id of ids) run.ids.add(id);
	});
	flush();

	// Sound: every part is heard, and no sound is cut by a coupe franche. A cue belongs to the frame it is rounded
	// to (cue times are kept to the millisecond, a frame lasts 33 ms).
	const frame = (c) => Math.round(c.t * fiche.fps);
	for (const p of parts) {
		if (!meta.cues.some((c) => frame(c) >= p.debut && frame(c) < p.fin)) add('error', 'son', `partie ${p.n} (${fmt(p.t0)} → ${fmt(p.t1)} s) sans aucun bruitage : elle serait muette.`, p.t0);
		if (!p.coupeFranche) continue;
		for (const c of meta.cues) {
			if (frame(c) >= p.fin) continue;
			if (c.t >= p.t1 - 0.4) add('error', 'son', `bruitage « ${c.type} » à ${fmt(c.t)} s, moins de 0,4 s avant la coupe franche de ${fmt(p.t1)} s (fin de la partie ${p.n}) : il serait coupé net. Avance-le.`, c.t);
			else if (tailDb(c, p.t1 - c.t) - TAIL_OVER > CUT_DB) add('error', 'son', `bruitage « ${c.type} » à ${fmt(c.t)} s : il sonne encore à ${Math.round(tailDb(c, p.t1 - c.t))} dB sous sa crête à la coupe franche de ${fmt(p.t1)} s (fin de la partie ${p.n}). Avance-le ou prends un son plus court.`, c.t);
		}
	}

	// A frozen picture inside a part, its end included: the same frame for 1.5 s or more.
	for (const p of parts) {
		const idx = times.flatMap((t, i) => (t >= p.t0 - 1e-6 && t < p.t1 - 1e-6 ? [i] : []));
		let s = idx[0];
		for (let j = 1; j <= idx.length; j++) {
			if (j < idx.length && moves[idx[j]] === moves[idx[j] - 1]) continue;
			const last = idx[j - 1];
			// A run that reaches the part's last sample holds until the part ends; any other ends at its last sample.
			const end = j === idx.length ? p.t1 : times[last];
			if (end - times[s] >= 1.5 - 1e-6) add('error', 'figée', `image figée ${fmt(end - times[s], 1)} s dans la partie ${p.n} (de ${fmt(times[s], 1)} à ${fmt(end, 1)} s) : fais vivre l'image (un regard, une respiration, un objet qui bouge).`, times[s]);
			s = idx[j];
		}
	}

	// A text that repeats a word of the voice lands with it: from 1 s before the word to 0.4 s after. The text came
	// in between the sample before and this one: the earliest moment counts for « after », the latest for « before ».
	// The same text against the same word is one finding, with its number of copies.
	const off = new Map();
	for (const b of blocks) {
		const sp = spans[b.id][0];
		if (b.device || !sp) continue;
		const p = parts.find((q) => sp.a >= q.t0 - 1e-6 && sp.a < q.t1 - 1e-6);
		const want = new Set(spokenForm(b.text));
		const heard = p ? p.mots.filter((m) => spokenForm(m.t).some((w) => want.has(w))) : [];
		if (!heard.length || heard.some((m) => sp.a - step - m.a <= 0.4 + 1e-6 && sp.a - m.a >= -1 - 1e-6)) continue;
		const m = heard.reduce((x, y) => (Math.abs(sp.a - y.a) < Math.abs(sp.a - x.a) ? y : x));
		const key = `${b.text}|${m.t}|${m.a}`;
		const o = off.get(key) ?? { text: b.text, m, a: sp.a, n: 0 };
		o.a = Math.min(o.a, sp.a);
		o.n++;
		off.set(key, o);
	}
	for (const { text, m, a, n } of off.values()) {
		const d = a - m.a;
		add('warn', 'synchro', `« ${text.slice(0, 40)} »${n > 1 ? ` ×${n}` : ''} arrive ${fmt(Math.abs(d), 1)} s ${d > 0 ? 'après' : 'avant'} « ${m.t} » (dit à ${fmt(m.a)} s) : cale-le entre 1 s avant et 0,4 s après le mot.`, a);
	}
}
