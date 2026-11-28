// Deterministic motion engine. One paused GSAP master timeline holds every animation;
// a frame is render(t): seek the timeline to t seconds, then run the per-frame hooks.
// No wall clock anywhere, so any frame can be rendered alone, in any order, in parallel.
import { gsap } from '/vendor/gsap/index.js';
import { SplitText } from '/vendor/gsap/SplitText.js';
import { CustomEase } from '/vendor/gsap/CustomEase.js';
import { DrawSVGPlugin } from '/vendor/gsap/DrawSVGPlugin.js';
import { MotionPathPlugin } from '/vendor/gsap/MotionPathPlugin.js';
import { MorphSVGPlugin } from '/vendor/gsap/MorphSVGPlugin.js';

gsap.registerPlugin(SplitText, CustomEase, DrawSVGPlugin, MotionPathPlugin, MorphSVGPlugin);
// force3D off: 2D transforms are repainted at their exact scale on every frame (sharp, and the same
// pixels whatever the seek order). lazy off: the DOM is fully written when seek() returns.
gsap.config({ force3D: false });
gsap.defaults({ lazy: false, ease: 'power3.out', duration: 0.5 });
gsap.ticker.lagSmoothing(0);

export { gsap, SplitText, CustomEase };

// ---- Eases by role ---------------------------------------------------------------------------
// Damped spring normalised to settle at 1: damping 0.7 overshoots ~5 % (premium), 0.5 ~16 %, 0.4 ~25 %.
export function spring(damping = 0.7) {
	const w = Math.log(500) / damping;
	const wd = w * Math.sqrt(1 - damping * damping);
	const k = damping / Math.sqrt(1 - damping * damping);
	return (p) => (p >= 1 ? 1 : 1 - Math.exp(-damping * w * p) * (Math.cos(wd * p) + k * Math.sin(wd * p)));
}
CustomEase.create('swift', '0.22,1,0.36,1'); // arrival with a long tail
CustomEase.create('glide', '0.65,0,0.35,1'); // camera moves, anything that starts and stops on screen
CustomEase.create('exit', '0.5,0,0.9,0.4'); // leaving: accelerates away
CustomEase.create('drawer', '0.32,0.72,0,1'); // sheet sliding up
gsap.registerEase('spring', spring(0.7));
gsap.registerEase('springy', spring(0.5));
gsap.registerEase('bouncy', spring(0.4));

// ---- Configuration ---------------------------------------------------------------------------
const SIZES = { '9:16': [1080, 1920], '4:5': [1080, 1350], '1:1': [1080, 1080], '16:9': [1920, 1080] };
// Margins [top, right, bottom, left] in px that app interfaces cover on a vertical 1080 × 1920 frame.
// universal: organic posts on TikTok, Reels, Shorts. ads: Meta's official zone for paid Reels (bottom 35 %).
const SAFE_VERTICAL = { universal: [270, 140, 480, 65], ads: [270, 140, 672, 65], none: [96, 54, 96, 54] };
export const C = { w: 1080, h: 1920, fps: 30, bpm: 120, duration: 30, safe: 'universal', music: null };
const notes = { errors: [], warnings: [] };
const scenes = [];
const hooks = [];
const cues = [];
let master;
let stage;

// Beats → seconds, snapped to the frame grid. Each beat is computed from its index, so nothing drifts.
export const b = (n) => Math.round(((n * 60) / C.bpm) * C.fps) / C.fps;
export const bar = (n) => b(n * 4);
export const f = (n) => n / C.fps;

// Deterministic pseudo-random numbers (Math.random would change on every page load).
export function rnd(seed = 1) {
	let s = seed >>> 0 || 1;
	const r = () => {
		s = (s + 0x6d2b79f5) >>> 0;
		let t = Math.imul(s ^ (s >>> 15), 1 | s);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
	r.range = (a, z) => a + (z - a) * r();
	r.pick = (list) => list[Math.floor(r() * list.length)];
	return r;
}

// Create an element inside a parent: h(parent, 'card', '<b>hi</b>', { left: '90px' }).
export function h(parent, cls = '', html = '', style = {}) {
	const el = document.createElement('div');
	if (cls) el.className = cls;
	if (html) el.innerHTML = html;
	Object.assign(el.style, style);
	parent.appendChild(el);
	return el;
}

// Sound cue at an absolute time. opts: v (volume, 1 = normal), pitch, pan (-1 left … 1 right), d (length).
export function cue(t, type, opts = {}) {
	cues.push({ t: Math.round(t * 1000) / 1000, type, ...opts });
}
// Stereo position of an element from where it sits on the stage.
export function panOf(el) {
	const r = el.getBoundingClientRect();
	const s = stage.getBoundingClientRect();
	const x = (r.left + r.width / 2 - s.left) / (s.width || 1);
	return Math.round(Math.max(-1, Math.min(1, (x - 0.5) * 1.4)) * 100) / 100;
}

// Run fn(t) on every frame, after the timeline: counters, typed text, anything procedural.
export const frame = (fn) => hooks.push(fn);

// ---- Setup -----------------------------------------------------------------------------------
// setup({ format: '9:16', fps: 30, bpm: 120, bars: 15 | duration: 30, safe: 'universal', music: {...} })
export async function setup(o = {}) {
	const q = new URLSearchParams(location.search);
	const size = SIZES[o.format ?? '9:16'] ?? String(o.format).split('x').map(Number);
	C.w = o.w ?? size[0];
	C.h = o.h ?? size[1];
	C.fps = o.fps ?? 30;
	C.bpm = Number(q.get('bpm') ?? o.bpm ?? 120);
	C.duration = o.duration ?? (o.bars ? bar(o.bars) : 30);
	C.safe = o.safe ?? 'universal';
	C.music = o.music ?? null;

	stage = document.getElementById('stage') ?? document.body.appendChild(Object.assign(document.createElement('div'), { id: 'stage' }));
	stage.classList.add('stage');
	const root = document.documentElement;
	root.style.setProperty('--w', `${C.w}px`);
	root.style.setProperty('--h', `${C.h}px`);
	// Vertical story formats get the platform margins; feed and landscape formats a plain 5 %.
	const m = C.h / C.w > 1.6 ? (SAFE_VERTICAL[C.safe] ?? SAFE_VERTICAL.universal).map((v) => Math.round((v * C.w) / 1080)) : [C.h, C.w, C.h, C.w].map((v) => Math.round(v * 0.05));
	C.margins = { top: m[0], right: m[1], bottom: m[2], left: m[3] };
	for (const [k, v] of Object.entries({ t: m[0], r: m[1], b: m[2], l: m[3] })) root.style.setProperty(`--safe-${k}`, `${v}px`);
	if (q.has('guides')) stage.appendChild(Object.assign(document.createElement('div'), { className: 'guides' })).dataset.deco = '1';

	// Load every declared font face before any text is measured or split.
	await Promise.all([...document.fonts].map((face) => face.load().catch(() => notes.errors.push(`police introuvable : ${face.family} ${face.weight}`))));
	await document.fonts.ready;

	master = gsap.timeline({ paused: true, id: 'master' });
	master.cue = cue;
	return { gsap, tl: master, stage, b, bar, f, scene, cue, frame, rnd, h, done, W: C.w, H: C.h, FPS: C.fps, BPM: C.bpm, DURATION: C.duration };
}

// ---- Scenes ----------------------------------------------------------------------------------
// scene('hook', b(0), b(6), (el, s) => { ... }) : el is the scene's layer, s its own timeline whose
// time 0 is the scene start. s.cue(t, type) and s.frame(fn) are the scene-local cue() and frame().
export function scene(name, start, end, build, o = {}) {
	const el = h(stage, 'scene');
	el.dataset.scene = name;
	if (o.z !== undefined) el.style.zIndex = o.z;
	const s = gsap.timeline({ id: name });
	const sc = { name, start, end, el, tl: s, pre: o.pre ?? 0, post: o.post ?? 0, hooks: [], on: true };
	s.el = el;
	s.start = start;
	s.end = end;
	s.dur = end - start;
	s.cue = (t, type, opts) => cue(start + t, type, opts);
	s.frame = (fn) => sc.hooks.push(fn);
	build(el, s, sc);
	master.add(s, start);
	scenes.push(sc);
	return sc;
}
// Keep a scene on screen before its start or after its end (overlapping transitions).
export function extend(sc, { pre = 0, post = 0 } = {}) {
	sc.pre = Math.max(sc.pre, pre);
	sc.post = Math.max(sc.post, post);
}

function render(t) {
	for (const sc of scenes) {
		const on = t >= sc.start - sc.pre - 1e-6 && (t < sc.end + sc.post - 1e-6 || sc.end >= C.duration - 1e-6);
		if (on !== sc.on) {
			sc.el.style.display = on ? 'block' : 'none';
			sc.on = on;
		}
	}
	master.seek(Math.max(0, t), true);
	for (const fn of hooks) fn(t);
	for (const sc of scenes) if (sc.on) for (const fn of sc.hooks) fn(t - sc.start, t);
}

// ---- Change probe (read by the renderer) ------------------------------------------------------
// For each frame the renderer asks two things, so it draws only what is needed: is this frame the
// same as the previous one (then it is reused), and how far does anything travel while the shutter
// is open (no motion: one capture; fast motion: more sub-frames for the motion blur).
// What changed is read from the DOM itself, so tweens, frame() hooks and plugins are all seen.
const touched = new Map(); // element → { attrs: Set of attribute names, content: its children changed }
let watcher = null;
let lastSig = null;
// Pixels a canvas, video or frame draws change without touching the DOM: never call such a page still.
let blind = false;
function note(records) {
	for (const r of records) {
		const el = r.type === 'characterData' ? r.target.parentElement : r.target;
		if (!el) continue;
		let e = touched.get(el);
		if (!e) touched.set(el, (e = { attrs: new Set(), content: false }));
		if (r.type === 'attributes') e.attrs.add(r.attributeName);
		else e.content = true;
	}
}
// Everything that ever changed, as it stands now. Two equal signatures mean two identical frames.
function signature() {
	note(watcher.takeRecords());
	const parts = [];
	for (const [el, e] of touched) {
		if (!el.isConnected) continue;
		for (const a of e.attrs) parts.push(el.getAttribute(a));
		if (e.content) parts.push(el.innerHTML);
	}
	return parts.join('\u0001');
}
// Boxes of every element on screen, to measure how far things move, and the shapes that cut or draw
// elements without moving their box (a circle or wipe reveal, a line being drawn).
function boxes() {
	const els = [];
	const rects = [];
	// Scenes on screen, and what sits on the stage outside any scene (the panels of a wipe transition).
	const hidden = new Set(scenes.filter((s) => !s.on).map((s) => s.el));
	for (const top of stage.children) {
		if (hidden.has(top)) continue;
		for (const el of [top, ...top.getElementsByTagName('*')]) {
			els.push(el);
			rects.push(el.getBoundingClientRect());
		}
	}
	const shapes = new Map();
	for (const el of touched.keys()) {
		if (!el.isConnected) continue;
		const cs = getComputedStyle(el);
		if (cs.display === 'none') continue;
		const clip = cs.clipPath;
		const dash = cs.strokeDashoffset;
		if ((clip && clip !== 'none') || (dash && dash !== '0px')) {
			const r = el.getBoundingClientRect();
			shapes.set(el, { text: `${clip} ${dash}`, size: Math.max(r.width, r.height) });
		}
	}
	return { els, rects, shapes, on: scenes.map((s) => (s.on ? 1 : 0)).join('') };
}
// Numbers of a CSS value, percentages turned into pixels of the element's larger side.
const lengths = (text, size) => [...text.matchAll(/(-?\d*\.?\d+)(%?)/g)].map((m) => (m[2] ? (Number(m[1]) * size) / 100 : Number(m[1])));
// Largest move, in CSS pixels, of an element's edges (or of a shape's edge) between two sets of boxes.
function travel(a, z) {
	if (a.on !== z.on) return Infinity; // a cut inside the shutter: blend it like before
	let px = 0;
	const n = Math.min(a.els.length, z.els.length);
	for (let i = 0; i < n; i++) {
		if (a.els[i] !== z.els[i]) continue;
		const p = a.rects[i];
		const q = z.rects[i];
		// An element that appears or disappears is not a motion.
		if (!p.width || !p.height || !q.width || !q.height) continue;
		px = Math.max(px, Math.abs(p.left - q.left), Math.abs(p.top - q.top), Math.abs(p.right - q.right), Math.abs(p.bottom - q.bottom));
	}
	for (const [el, p] of a.shapes) {
		const q = z.shapes.get(el);
		if (!q || p.text === q.text) continue;
		const u = lengths(p.text, p.size);
		const v = lengths(q.text, q.size);
		if (u.length !== v.length) return Infinity;
		for (let i = 0; i < u.length; i++) px = Math.max(px, Math.abs(u[i] - v[i]));
	}
	return px;
}
// t0: the frame's first sub-frame, t1: its last. Call once per frame, in order.
// same: the frame at t0 is identical to the one at the previous call's t0.
// still: nothing changes between t0 and t1. px: the largest move between t0 and t1 (CSS pixels).
function probe(t0, t1) {
	render(t0);
	const sig0 = signature();
	const same = !blind && sig0 === lastSig;
	lastSig = sig0;
	if (t1 <= t0) return { same, still: !blind, px: 0 };
	const a = boxes();
	render(t1);
	const still = !blind && signature() === sig0;
	return { same, still, px: still ? 0 : travel(a, boxes()) };
}

// ---- Finish ----------------------------------------------------------------------------------
async function loadImages() {
	const urls = new Set();
	for (const el of stage.querySelectorAll('*')) {
		const bg = getComputedStyle(el).backgroundImage;
		for (const m of bg.matchAll(/url\("?([^")]+)"?\)/g)) urls.add(m[1]);
	}
	const imgs = [...stage.querySelectorAll('img')];
	const bad = (src) => notes.errors.push(`image introuvable : ${src.replace(location.origin, '')}`);
	await Promise.all([
		...imgs.map((i) => i.decode().catch(() => bad(i.src))),
		...[...urls].map((u) => {
			const i = new Image();
			i.src = u;
			return i.decode().catch(() => bad(u));
		})
	]);
}

// Call once, after every scene is declared. Exposes render(t) and the metadata the tools read.
export async function done() {
	await loadImages();
	// Initialise every tween once, in timeline order, while every scene is laid out: start values
	// are then fixed for good, and a later seek to any time gives the same frame.
	for (const sc of scenes) sc.el.style.display = 'block';
	master.seek(master.duration(), true);
	master.seek(0, true);

	const stray = gsap.globalTimeline.getChildren(false, true, true).filter((c) => c !== master && c.duration() > 0);
	if (stray.length) notes.errors.push(`${stray.length} animation(s) hors de la timeline maître (gsap.to() nu) : elles suivent l'horloge réelle. Ajoute-les à tl ou à la timeline de la scène.`);
	for (const c of master.getChildren(true, true, true)) if (c.repeat() === -1) notes.errors.push('repeat: -1 trouvé : donne un nombre fini de répétitions.');
	if (master.duration() > C.duration + 1 / C.fps) notes.warnings.push(`des animations finissent à ${master.duration().toFixed(2)} s, après la fin de la vidéo (${C.duration} s).`);
	for (const c of cues) if (c.t >= C.duration || c.t < 0) notes.warnings.push(`repère son « ${c.type} » à ${c.t} s, hors de la vidéo.`);

	window.render = render;
	window.probe = probe;
	blind = !!stage.querySelector('canvas, video, iframe');
	watcher = new MutationObserver(note);
	watcher.observe(stage, { subtree: true, attributes: true, childList: true, characterData: true });
	window.META = {
		engine: 2, w: C.w, h: C.h, fps: C.fps, bpm: C.bpm, duration: C.duration, safe: C.safe, margins: C.margins, music: C.music,
		scenes: scenes.map((s) => ({ name: s.name, start: s.start, end: s.end, pre: s.pre, post: s.post })),
		cues: cues.slice().sort((a, z) => a.t - z.t),
		errors: notes.errors, warnings: notes.warnings
	};
	for (const sc of scenes) sc.on = true;
	render(0);
	window.ready = true;
}
