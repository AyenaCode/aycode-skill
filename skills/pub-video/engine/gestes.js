// Gestures and objects shared by hand-written pages, first the sequences of a refonte-youtube video: an animator whose
// tweens start from the last known value of each property, a character placed by its feet, the times of the fiche by
// word, its palette, and the objects seen in two sequences or more. Nothing here assumes a format: the same calls work
// on a 16:9 sequence and on a 9:16 video.
import { gsap, rnd, h, C } from './engine.js';
import * as K from './kit.js';

// Values a property has before any tween touched it.
const DEF = { scale: 1, scaleX: 1, scaleY: 1, autoAlpha: 1, opacity: 1 };

// Every gesture is a fromTo from the last value written for each property, so any frame renders the same whatever
// the order the frames are drawn in. Times are absolute seconds; `decal` is the start of the scene `s`.
export function animateur(s, decal = 0) {
	const etat = new Map();
	const depuis = (cible, to) => {
		const prev = etat.get(cible) ?? {};
		const from = {};
		for (const k of Object.keys(to)) from[k] = k in prev ? prev[k] : DEF[k] ?? 0;
		return from;
	};
	const va = (cible, to, at, dur = 0.3, ease = 'power3.out') => {
		s.fromTo(cible, depuis(cible, to), { ...to, duration: dur, ease }, at - decal);
		etat.set(cible, { ...(etat.get(cible) ?? {}), ...to });
	};
	// From the known value to `to` and back, `fois` times: a nod, a wiggle, a pulse.
	const oscille = (cible, to, at, { dur = 0.1, fois = 2, ease = 'sine.inOut' } = {}) =>
		s.fromTo(cible, depuis(cible, to), { ...to, duration: dur, ease, yoyo: true, repeat: 2 * fois - 1 }, at - decal);
	// Squashes on landing and springs back: scaleY down to `k` (scaleX up to `l`), then back to 1. `origine`: the
	// point it squashes on, '50% 100%' for its base.
	const tasse = (cible, at, { k = 0.86, l = 1, dur = 0.07, retour = 0.35, ease = 'spring', origine } = {}) => {
		if (origine) gsap.set(cible, { transformOrigin: origine });
		va(cible, l === 1 ? { scaleY: k } : { scaleY: k, scaleX: l }, at, dur, 'power2.out');
		va(cible, l === 1 ? { scaleY: 1 } : { scaleY: 1, scaleX: 1 }, at + dur, retour, ease);
	};
	const pose0 = (cible, v) => {
		gsap.set(cible, v);
		etat.set(cible, { ...(etat.get(cible) ?? {}), ...v });
	};
	const vaut = (cible, k) => (etat.get(cible) ?? {})[k];
	// A shake that dies out around the known place.
	const secoue = (cible, at, { amp = 10, dur = 0.3, n = 6, seed = 11 } = {}) => {
		const r = rnd(seed);
		const x0 = vaut(cible, 'x') ?? 0;
		const y0 = vaut(cible, 'y') ?? 0;
		const pas = dur / (n + 1);
		for (let i = 0; i <= n; i++) {
			const k = i < n ? (1 - i / n) ** 2 * amp : 0;
			const dx = i < n ? (i % 2 ? -1 : 1) * k * r.range(0.6, 1) : 0;
			const dy = i < n ? r.range(-0.5, 0.5) * k : 0;
			va(cible, { x: x0 + dx, y: y0 + dy }, at + i * pas, pas, 'none');
		}
	};
	// Pops in (opacity at once, scale on a spring); `part` is the short way out.
	const jaillit = (cible, at, { de = 0.4, dur = 0.34, ease = 'back.out(2.2)' } = {}) => {
		pose0(cible, { autoAlpha: 0, scale: de });
		va(cible, { autoAlpha: 1 }, at, 0.04, 'none');
		va(cible, { scale: 1 }, at, dur, ease);
	};
	const part = (cible, at, to = {}, dur = 0.22) => va(cible, { autoAlpha: 0, ...to }, at, dur, 'power3.in');
	// Slams in from large to its size: the instant of an impact. Returns the time it lands.
	const ecrase = (cible, at, { de = 1.7, dur = 0.2 } = {}) => {
		pose0(cible, { autoAlpha: 0, scale: de });
		va(cible, { autoAlpha: 1 }, at, 0.05, 'none');
		va(cible, { scale: 1 }, at, dur, 'power4.in');
		return at + dur;
	};
	// One beat of scale, out and back.
	const bat = (cible, at, { k = 1.12, dur = 0.24 } = {}) => {
		const s0 = vaut(cible, 'scale') ?? 1;
		va(cible, { scale: s0 * k }, at, dur / 2, 'power2.out');
		va(cible, { scale: s0 }, at + dur / 2, dur / 2, 'power2.in');
	};
	// A rotation that swings and dies out around 0.
	const balance = (cible, at, { amp = 6, n = 5, pas = 0.24 } = {}) => {
		for (let i = 0; i < n; i++) va(cible, { rotation: (i % 2 ? -1 : 1) * amp * (1 - i / n) }, at + i * pas, pas, 'sine.inOut');
		va(cible, { rotation: 0 }, at + n * pas, pas, 'sine.inOut');
	};
	// Flies in an arc from `de` to `a` (centres on the page); `repos` is the object's centre before any transform.
	const vole = (cible, repos, de, a, at, dur, haut = 140) => {
		va(cible, { x: a[0] - repos[0] }, at, dur, 'power1.inOut');
		const ym = Math.min(de[1], a[1]) - haut;
		va(cible, { y: ym - repos[1] }, at, dur * 0.5, 'power2.out');
		va(cible, { y: a[1] - repos[1] }, at + dur * 0.5, dur * 0.5, 'power2.in');
	};
	// SVG strokes drawn from 0 to 100 %.
	const trace = (paths, at, dur = 0.3, ease = 'power2.inOut', each = 0) => K.draw(s, paths, at - decal, { dur, ease, each, sfx: false });
	return { va, pose0, vaut, oscille, tasse, secoue, jaillit, part, ecrase, bat, balance, vole, trace };
}

// ---- One continuous take ----------------------------------------------------------------------------------------
// Positions worked out from the time alone: any frame can be drawn first, and every move leaves and lands softly.
const borne = (u) => Math.max(0, Math.min(1, u));
const eases = new Map();
// Progress 0 → 1 of a move that starts at `a` and lasts `d`, seen at t.
export const douceur = (t, a, d, ease = 'glide') => {
	if (!eases.has(ease)) eases.set(ease, gsap.parseEase(ease));
	return eases.get(ease)(borne((t - a) / d));
};

// Shots on one strip: the strip slides from one to the next, so two shots never cut nor cross-fade. `s` is the scene's
// timeline. plan() adds a layer to draw in; glisse(avant, apres, at) slides from one to the other (absolute seconds).
// A shot off the frame is not displayed. `haut`: height of the strip, to keep a floor or a keyword band still under it.
export function film(parent, s, { haut = C.h, dur = 0.8 } = {}) {
	const shots = [];
	const DIR = { gauche: [-1, 0], droite: [1, 0], haut: [0, -1], bas: [0, 1] };
	const plan = () => {
		const cadre = h(parent, 'abs', '', { left: '0px', top: '0px', width: `${C.w}px`, height: `${haut}px`, overflow: 'hidden', display: 'none' });
		// The strip moves `bande`, the page moves `el`: a camera on a shot does not fight its slide.
		const bande = h(cadre, 'abs', '', { left: '0px', top: '0px', width: `${C.w}px`, height: `${haut}px` });
		const el = h(bande, 'abs', '', { left: '0px', top: '0px', width: `${C.w}px`, height: `${haut}px` });
		shots.push({ el, bande, cadre, entre: null, sort: null });
		return el;
	};
	const of = (el) => shots.find((q) => q.el === el);
	const glisse = (avant, apres, at, { vers = 'gauche', d = dur, ease = 'glide' } = {}) => {
		of(avant).sort = of(apres).entre = { at, d, dir: DIR[vers], ease };
	};
	s.frame((_, t) => {
		for (const { bande, cadre, entre, sort } of shots) {
			const on = (!entre || t > entre.at) && (!sort || t < sort.at + sort.d);
			cadre.style.display = on ? 'block' : 'none';
			if (!on) continue;
			const [i, o] = [entre ? douceur(t, entre.at, entre.d, entre.ease) - 1 : 0, sort ? douceur(t, sort.at, sort.d, sort.ease) : 0];
			const [x, y] = [0, 1].map((k) => (i * (entre?.dir[k] ?? 0) + o * (sort?.dir[k] ?? 0)) * (k ? haut : C.w));
			bande.style.transform = `translate(${x}px, ${y}px)`;
		}
	});
	return { plan, glisse };
}

// A soft path: trajet(x, y, [[at, dur, x, y, haut], …]) returns t → [x, y]. `haut` lifts the move into an arc.
export const trajet = (x0, y0, etapes) => (t) => {
	let [x, y, px, py] = [x0, y0, x0, y0];
	for (const [at, d, nx, ny, haut = 0, ease = 'glide'] of etapes) {
		const u = douceur(t, at, d, ease);
		x += (nx - px) * u;
		y += (ny - py) * u - haut * Math.sin(Math.PI * u);
		[px, py] = [nx, ny];
	}
	return [x, y];
};

// A camera on `el` (a layer the size of the frame): camera(el, [x, y, zoom], [[at, dur, x, y, zoom], …]) returns the
// function to call at each frame. (x, y) is the point of the layer held at `centre` on screen; pan and zoom are joined
// into one straight move, without the swerve of two separate tweens.
export function camera(el, [x0, y0, k0], etapes, { centre = [C.w / 2, C.h / 2] } = {}) {
	el.style.transformOrigin = '0 0';
	return (t) => {
		let [x, y, k] = [x0, y0, k0];
		for (const [at, d, nx, ny, nk, ease = 'glide'] of etapes) {
			const u = douceur(t, at, d, ease);
			if (!u) continue;
			const kk = k * (nk / k) ** u;
			const p = Math.abs(nk / k - 1) < 0.01 ? u : (1 / k - 1 / kk) / (1 / k - 1 / nk);
			[x, y, k] = [x + (nx - x) * p, y + (ny - y) * p, kk];
		}
		el.style.transform = `translate(${centre[0] - x * k}px, ${centre[1] - y * k}px) scale(${k})`;
	};
}

// ---- Objects ----------------------------------------------------------------------------------------------------

// A text block centred on cx, its top at y: texte(el, 'sticker', 'RETIENS', 960, 92).
export function texte(parent, cls, html, cx, y, style = {}) {
	const el = h(parent, `abs ${cls}`.trim(), html, { top: `${y}px`, ...style });
	el.style.left = `${cx - el.offsetWidth / 2}px`;
	return el;
}

// The floor line the characters stand on, at y, across its parent. Decoration for the checks.
export function sol(parent, y, { couleur = 'var(--line, #2A2D37)', ep = 6 } = {}) {
	const el = h(parent, 'abs', '', { left: '0px', top: `${y}px`, width: '100%', height: `${ep}px`, borderRadius: `${ep / 2}px`, background: couleur });
	el.dataset.deco = '1';
	return el;
}

// A soft light of the brand accent (theme.css --accent) behind a scene, centred at (x %, y %) of the frame.
export const halo = (parent, { x = 50, y = 44, taille = 1300, alpha = 0.05, blur = 170 } = {}) =>
	K.glow(parent, [[x, y, `color-mix(in srgb, var(--accent) ${alpha * 100}%, transparent)`, taille]], { blur });

// A check mark of size d: a stroke of colour `trait`, on a disc of colour `fond` when given.
export function coche(d = 64, { trait = '#111111', fond = null, ep } = {}) {
	const path = (dd, w) => `<path d="${dd}" fill="none" stroke="${trait}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
	return fond
		? `<svg viewBox="0 0 64 64" width="${d}" height="${d}"><circle cx="32" cy="32" r="30" fill="${fond}"/>${path('M18 33l10 10 18-20', ep ?? 7)}</svg>`
		: `<svg viewBox="0 0 24 24" width="${d}" height="${d}" overflow="visible">${path('M5 12.5l4.5 4.5L19 7.5', ep ?? 3.6)}</svg>`;
}

// A speech bubble w × hh with corner radius r and its tails: pointes = [[base1, base2, tip], …], points in the
// bubble's own pixels. `stroke` outlines it, `dash` dashes the outline (a thought).
export const bulleSVG = (w, hh, pointes, { fill = '#FFFFFF', r = 30, stroke = null, dash = null } = {}) => {
	const line = (width) => `${stroke ? ` stroke="${stroke}" stroke-width="${width}"` : ''}${dash ? ` stroke-dasharray="${dash}"` : ''}`;
	const tails = pointes.map((p, i) => `<path class="pointe p${i}" d="M${p[0][0]} ${p[0][1]}L${p[2][0]} ${p[2][1]}L${p[1][0]} ${p[1][1]}Z" fill="${fill}" stroke="${stroke ?? fill}" stroke-width="4" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`);
	return `<svg viewBox="0 0 ${w} ${hh}" width="${w}" height="${hh}" overflow="visible" style="position:absolute;left:0;top:0">${tails.join('')}<rect x="0" y="0" width="${w}" height="${hh}" rx="${r}" fill="${fill}"${line(6)}/></svg>`;
};
// The bubble placed at (x, y): `out` to move, `dans` its drawing (decoration for the checks; texts go in `out`).
export function bulle(parent, x, y, w, hh, pointes, o = {}) {
	const size = { width: `${w}px`, height: `${hh}px` };
	const out = h(parent, 'abs', '', { left: `${x}px`, top: `${y}px`, ...size });
	const dans = h(out, 'abs', bulleSVG(w, hh, pointes, o), { left: '0px', top: '0px', ...size });
	dans.dataset.deco = '1';
	return { out, dans };
}

// A curved arrow from `de` to `a` (points of the frame), bent by `courbe` (share of its length, to the left of its
// way when positive). Both strokes start hidden: draw them with trace([corps], t) then trace([pointe], t + dur).
export function fleche(parent, de, a, { courbe = 0.2, couleur = 'var(--ink, #FFFFFF)', ep = 9, pointe = 34 } = {}) {
	const [dx, dy] = [a[0] - de[0], a[1] - de[1]];
	const c = [de[0] + dx / 2 + dy * courbe, de[1] + dy / 2 - dx * courbe];
	const ang = Math.atan2(a[1] - c[1], a[0] - c[0]);
	const pt = (q) => [a[0] - pointe * Math.cos(ang + q), a[1] - pointe * Math.sin(ang + q)].map((v) => v.toFixed(1)).join(' ');
	const xy = (p) => p.map((v) => v.toFixed(1)).join(' ');
	const el = h(parent, 'abs', `<svg viewBox="0 0 ${C.w} ${C.h}" width="${C.w}" height="${C.h}" fill="none" stroke="${couleur}" stroke-width="${ep}" stroke-linecap="round" stroke-linejoin="round"><path class="corps" d="M${xy(de)}Q${xy(c)} ${xy(a)}"/><path class="pointe" d="M${pt(0.5)}L${xy(a)}L${pt(-0.5)}"/></svg>`, { left: '0px', top: '0px', width: `${C.w}px`, height: `${C.h}px` });
	el.dataset.deco = '1';
	const [corps, bout] = [el.querySelector('.corps'), el.querySelector('.pointe')];
	gsap.set([corps, bout], { drawSVG: '0%' });
	return { el, corps, pointe: bout };
}

// A character standing on its feet at (fx, fy), at scale k; `gauche`: turned to the left. `perso` is its drawing:
// { svg, w, h, pieds: [x, y] (in its viewBox), membres(el, gsap) → its limbs }. The character turns around its
// feet, which stay put. Returns { oiseau (the box to move), dedans, c (limbs), k, fx, fy, pt(vx, vy) → page point }.
export function placer(parent, perso, [fx, fy], k, gauche = false) {
	const [PX, PY] = [perso.pieds[0] * k, perso.pieds[1] * k];
	const size = { width: `${perso.w * k}px`, height: `${perso.h * k}px` };
	const oiseau = h(parent, 'abs', '', { left: `${fx - PX}px`, top: `${fy - PY}px`, ...size });
	const dedans = h(oiseau, 'abs', perso.svg, { left: '0px', top: '0px', ...size });
	gsap.set(dedans, { transformOrigin: `${PX}px ${PY}px`, scaleX: gauche ? -1 : 1 });
	const c = perso.membres(dedans, gsap);
	gsap.set(oiseau, { transformOrigin: `${PX}px ${PY}px` });
	const pt = (vx, vy) => [fx + (gauche ? -1 : 1) * (vx - perso.pieds[0]) * k, fy - (perso.pieds[1] - vy) * k];
	return { oiseau, dedans, c, k, fx, fy, pt };
}

// The fiche of the sequence, embedded in the page as <script type="application/json" id="fiche">…</script>.
// Returns { fiche, P (part boundaries, seconds), mot(texte, n), couleurs }. mot('mangue mur') is the second where
// the voice starts these words, written as the fiche shows them (its transcription); n: the nth time they are said.
export function sequence(id = 'fiche') {
	const fiche = JSON.parse(document.getElementById(id).textContent);
	const bare = (w) => w.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
	const mots = fiche.parties.flatMap((p) => p.mots).map((m) => ({ ...m, b: bare(m.t) }));
	const mot = (texte, n = 1) => {
		const want = texte.split(/\s+/).map(bare).filter(Boolean);
		let seen = 0;
		for (let i = 0; i + want.length <= mots.length; i++) if (want.every((w, j) => mots[i + j].b === w) && ++seen === n) return mots[i].a;
		throw new Error(`« ${texte} »${n > 1 ? ` (fois ${n})` : ''} n'est pas dans les mots de la fiche.`);
	};
	const st = fiche.style;
	return {
		fiche,
		P: [0, ...fiche.parties.map((p) => p.fin)].map((i) => i / fiche.fps),
		mot,
		couleurs: { accent: st.accent, texte: st.texte, surAccent: st.texte_sur_accent, fond: st.fond }
	};
}
