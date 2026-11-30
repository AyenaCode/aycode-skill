// vertical: a passage of the video, lines n to m, rendered again in 9:16 for a Short (video-verticale, branch
// extraits). Each piece comes from its own file: the sequences in their 9:16 version when it exists, the rest whole on a
// blurred copy, tall captures scrolled. No text is burned in: the Short gets its own subtitles. The sound is the voice
// and the sequences' own sounds, without music; the voice alone is written beside the video for the transcription.
import { existsSync } from 'node:fs';
import { copyFile, mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { mixAll } from './audio.mjs';
import { encodeArgs, renderClips, verifyExport } from './render.mjs';
import { loadScript } from './script.mjs';
import { buildTimeline } from './timeline.mjs';
import { dur, ffmpeg, fmt, loadConfig, projectRoot } from './util.mjs';

export const booleans = ['help'];
const HELP = `refonte-youtube vertical --de <n> --a <m> --sortie <fichier.mp4>
    Les répliques n à m (numéros de « plan »), rendues de nouveau en 1080×1920 pour un Short. Chaque plan vient de son
    fichier : les séquences animées dans leur version 9:16 (motion/<nom>-9x16-<k>.mp4) quand elle existe, le reste entier
    sur un fond flou, les captures hautes en défilement, les cartons sur leur fond uni. Aucun texte n'est incrusté.
    Le son : la voix et les bruitages des séquences, sans musique, à -14 LUFS. Écrit aussi <fichier>_voix.wav, la voix seule.
    N'écrit dans le projet que work/plans/vertical/ et work/vertical/.`;

const SEQUENCE = /^motion\/(.+)-(\d+)\.mp4$/;

// Lines n to m with their sequence parts swapped for the 9:16 version when `existe(file)` says it is there. Returns the
// lines and the sequences of the range that have no 9:16 version yet (they stay 16:9, whole on a blurred copy).
export function versionsVerticales(lines, existe, de, a) {
	const manquantes = new Set();
	const out = lines.map((l) => {
		const m = l.n >= de && l.n <= a && l.visual.kind === 'motion' && SEQUENCE.exec(l.visual.file.replace(/\\/g, '/'));
		if (!m) return l;
		const file = `motion/${m[1]}-9x16-${m[2]}.mp4`;
		if (existe(file)) return { ...l, visual: { ...l.visual, file } };
		manquantes.add(m[1]);
		return l;
	});
	return { lines: out, manquantes: [...manquantes] };
}

// The timeline of lines n to m alone, starting at 0: what the renderer and mixAll read (items, sfx, frames, duration).
// Keywords and chapters go: the Short has its own subtitles and no chapter.
export function fenetre(tl, de, a) {
	const i = tl.items.findIndex((it) => it.n === de);
	const j = tl.items.findIndex((it) => it.n === a);
	if (i < 0 || j < 0) throw new Error(`réplique ${i < 0 ? de : a} introuvable : les numéros sont ceux de « refonte-youtube plan » (1 à ${tl.items.at(-1)?.n ?? 0}).`);
	if (i > j) throw new Error(`--de ${de} vient après --a ${a}.`);
	const t0 = tl.items[i].start;
	const shift = (t) => Math.round((t - t0) * 1e6) / 1e6;
	const items = tl.items.slice(i, j + 1).map((it) => ({
		...it,
		start: shift(it.start),
		end: shift(it.end),
		voice: it.voice ? { ...it.voice, at: shift(it.voice.at) } : it.voice,
		sons: it.sons.map((s) => ({ ...s, t: shift(s.t) })),
		keywords: []
	}));
	const frames = items.reduce((s, it) => s + it.frames, 0);
	return { ...tl, items, sfx: items.flatMap((it) => it.sons), frames, duration: frames / tl.F, chapters: [], errors: [], warnings: [] };
}

export default async function (_cmd, a) {
	if (a.help || a.de === undefined || a.a === undefined || !a.sortie || a.sortie === true) return console.log(HELP);
	const [de, fin] = [Number(a.de), Number(a.a)];
	if (!Number.isInteger(de) || !Number.isInteger(fin)) throw new Error('--de et --a sont des numéros de réplique, ceux de « refonte-youtube plan ».');
	const t0 = Date.now();
	const root = projectRoot();
	const cfg = loadConfig(root);
	const { lines, errors } = loadScript(root);
	if (errors.length) throw new Error(`script.md à corriger :\n  ${errors.join('\n  ')}`);
	const v = versionsVerticales(lines, (f) => existsSync(resolve(root, f)), de, fin);
	// The same slots as the video (they hang on the takes, not on the frame), on a vertical frame, without music, and with
	// only the sequences' sounds: the keyword, chapter and carton sounds belong to texts the Short does not show.
	const cfgV = { ...cfg, sortie: { ...cfg.sortie, largeur: 1080, hauteur: 1920 }, musique: [], bruitages: { sequences: cfg.bruitages?.sequences ?? 0.45, volume: cfg.bruitages?.volume ?? 1 } };
	const tl = await buildTimeline(root, cfgV, v.lines);
	if (tl.errors.length) throw new Error(`la timeline a des erreurs (détail : « refonte-youtube plan ») :\n  ${tl.errors.join('\n  ')}`);
	const win = fenetre(tl, de, fin);
	const F = win.F;

	const work = join(root, 'work', 'vertical');
	const pieces = win.items.flatMap((it) => it.pieces);
	const o = { w: 1080, h: 1920, F, final: true, fond: cfg.style.fond, flou: true };
	const list = await renderClips(pieces, o, join(root, 'work', 'plans', 'vertical'), work, (todo) => console.log(`Répliques ${de} à ${fin} en 9:16 : ${pieces.length} plans (${todo} à rendre, ${pieces.length - todo} en cache), ${dur(win.duration)}…`));
	const sound = await mixAll(root, win, cfgV, work);

	const out = resolve(String(a.sortie));
	await mkdir(dirname(out), { recursive: true });
	await ffmpeg(['-f', 'concat', '-safe', '0', '-i', list, '-i', sound.file, '-map', '0:v:0', '-map', '1:a:0', '-c:a', 'copy', '-vf', 'format=yuv420p', ...encodeArgs(true, F), '-r', String(F), '-t', win.duration.toFixed(3), '-movflags', '+faststart', out]);
	const voix = `${out.replace(/\.mp4$/i, '')}_voix.wav`;
	await copyFile(join(work, 'voix.wav'), voix);

	const { v: st, frames, gap, lv, ok } = await verifyExport(out, win.frames, F);
	const db = (x) => (Number.isFinite(x) ? fmt(x) : '-∞');
	const used = [...new Set(win.items.filter((it) => /-9x16-\d+\.mp4$/.test(it.line.visual.file ?? '')).map((it) => it.line.visual.file.replace(/^motion\/(.+)-9x16-\d+\.mp4$/, '$1')))];
	console.log(`\n${ok ? 'OK' : 'PROBLÈME'} ${out}`);
	console.log(`  ${dur(Number(st.duration))}, ${frames} images (attendu ${win.frames}), écart image/son ${fmt(gap * 1000, 0)} ms, ${st.width}×${st.height}`);
	console.log(`  son : ${db(lv?.lufs)} LUFS, crête ${db(lv?.peak)} dB, ${sound.sfx} bruitage(s) des séquences · voix seule → ${voix}`);
	console.log(`  début : « ${win.items[0].line.text} »\n  fin : « ${win.items.at(-1).line.text} »`);
	if (used.length) console.log(`  séquences en 9:16 : ${used.join(', ')}`);
	if (v.manquantes.length) console.log(`  sans version 9:16, sur fond flou : ${v.manquantes.join(', ')}. Pour la faire : « refonte-youtube sequence ${v.manquantes[0]}-9x16 fiche » (references/motion.md, section 4).`);
	if (win.duration < 30 || win.duration > 60) console.log(`  attention : ${fmt(win.duration)} s, hors des 30 à 60 s visés.`);
	console.log(`  rendu en ${dur((Date.now() - t0) / 1000)}`);
	if (!ok) throw new Error('le fichier exporté ne correspond pas à la timeline (nombre d’images ou synchronisation).');
}
