// sequence: one animated sequence of the video, made as a page of the motion project (pub-video) and cut into
// parts at the boundaries of its lines ([motion <nom>-1], [motion <nom>-2]… in script.md). « fiche » writes what
// the page needs to follow the voice; « finir » renders the page, cuts it, measures each part and notes it, now or
// through the render queue of the motion project (« finir --fond », « statut »). A sequence named <nom>-9x16 is the
// vertical version of <nom>, for the Shorts that video-verticale cuts from the published video: same parts, same
// times, a 1080×1920 page, parts in motion/<nom>-9x16-<n>.mp4, and nothing written into refonte.json or brief.md.
import { spawn } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { copyFile, mkdir } from 'node:fs/promises';
import { basename, join, relative, resolve } from 'node:path';
import { projetMotion } from '../../../../shared/atelier.mjs';
import { siblingCli } from '../../../../shared/proc.mjs';
import { SR, decode, rmsDb } from '../../../../shared/dsp.mjs';
import { CUT_DB } from '../../../../shared/audio.mjs';
import { exportsOf } from '../../../../shared/esm.mjs';
import { motZone } from './ass.mjs';
import { picture } from './plan.mjs';
import { loadScript } from './script.mjs';
import { buildTimeline, loadMots } from './timeline.mjs';
import { SKILL, ffmpeg, fmt, loadConfig, loudness, projectRoot, readJson, run, saveConfig, writeJson } from './util.mjs';

export const booleans = ['help', 'fond'];
const HELP = `refonte-youtube sequence <nom> fiche [--motion <dossier>]
    Fiche de la séquence animée <nom> (répliques [motion <nom>-1], [motion <nom>-2]… de script.md) → <motion>/fiches/<nom>.json,
    et sa version courte à l'écran : images de chaque partie, mots dits et leur seconde, fenêtres des mots forts et bande
    qu'ils couvrent, coupes franches, style, objets réutilisables du projet motion. Temps en secondes depuis le début de la séquence.
    --motion : le projet pub-video des séquences, gardé dans refonte.json (chemin relatif au projet).
refonte-youtube sequence <nom> finir [--fond]
    pub-video build <nom> dans le projet motion → découpe à l'image près aux frontières de la fiche → motion/<nom>-<n>.mp4 →
    mesures de chaque partie (images, partie muette, crête, son coupé à une coupe franche, image figée) → plan de la séquence →
    une ligne dans « Séquences animées » de brief.md. Affiche « OK <nom> : … », ou une ligne « DÉFAUT … » par défaut (code 1).
    --fond : met la séquence dans la file de rendus du projet motion et rend la main tout de suite ; les rendus passent
    un par un (journal : <motion>/render/file.log).
refonte-youtube sequence statut
    Une ligne par séquence, son dernier rendu : en attente, en cours, fait (avec « OK … » ou ses lignes « DÉFAUT … »), ou ÉCHEC.
refonte-youtube sequence <nom>-9x16 fiche | finir [--fond]
    La version verticale (1080×1920) de la séquence <nom>, pour les Shorts : mêmes parties et mêmes temps, sans mot fort,
    la bande des sous-titres de video-verticale (y 1180–1440) à laisser libre. finir découpe dans motion/<nom>-9x16-<n>.mp4.
    Elle n'écrit ni dans refonte.json ni dans brief.md. Sans --motion, le projet motion est celui de refonte.json, sinon
    le dossier voisin qui finit par -motion.`;

// The vertical version of a sequence: its name ends with this.
const VERTICAL = '-9x16';
// The band video-verticale's subtitles take on a 1080×1920 frame (centre at 0.68 of the height): the page keeps it free.
export const BANDE_SOUS_TITRES = { haut: 1180, bas: 1440 };
// « intro-9x16 » → « intro »; null for a sequence that is not a vertical version.
export const baseOf = (nom) => (nom.endsWith(VERTICAL) && nom.length > VERTICAL.length ? nom.slice(0, -VERTICAL.length) : null);

// The fiche of the vertical version, from the fiche of the sequence: the same parts, frames and words, a 1080×1920
// page, no keyword (the subtitles carry the words), and the subtitle band as the zone to keep free.
export function ficheVerticale(fiche) {
	return { ...fiche, nom: `${fiche.nom}${VERTICAL}`, largeur: 1080, hauteur: 1920, zoneMots: { ...BANDE_SOUS_TITRES }, parties: fiche.parties.map((p) => ({ ...p, motsForts: [] })) };
}

// A refonte sequence has no music: its beat grid only counts its length.
const BPM = 120;
// A part whose true peak stays under −50 dB is silent; one over −1 dB clips once mixed (the AAC re-encoding of a
// cut can raise a click over 0 dB). Above CUT_DB in the last 20 ms before a coupe franche, the sound is cut off.
// A run of identical frames of 1.5 s or more reads as a frozen picture.
const SILENCE = -50;
const CRETE = -1;
const GEL = 1.5;

const round2 = (x) => Math.round(x * 100) / 100;
const s2 = (x) => x.toFixed(2);

// The lines of the sequence, in timeline order: { it, i (index in tl.items), n (part number from the file name) }.
export function partsOf(tl, nom) {
	const re = new RegExp(`^motion/${nom.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-(\\d+)\\.mp4$`);
	return tl.items.flatMap((it, i) => {
		const m = it.line.visual.kind === 'motion' && re.exec(it.line.visual.file.replace(/\\/g, '/'));
		return m ? [{ it, i, n: Number(m[1]) }] : [];
	});
}

// The fiche of a sequence, from the timeline of `plan`. `words(it)` gives the transcribed words of a line's take.
// Times are seconds from the start of the sequence (its parts end to end, without what the video puts between).
export function ficheData(cfg, tl, nom, words) {
	const F = tl.F;
	const parts = partsOf(tl, nom);
	if (!parts.length) throw new Error(`aucune réplique [motion ${nom}-1] dans script.md.`);
	if (parts.some((p, k) => p.n !== k + 1)) throw new Error(`les parties de ${nom} ne se suivent pas dans script.md : ${parts.map((p) => p.n).join(', ')} au lieu de 1, 2, 3…`);
	const keywords = tl.items.flatMap((it) => it.keywords);
	const around = (j, part) => (part && part.i === j ? `${nom}-${part.n}` : tl.items[j] ? picture(tl.items[j]) : j < 0 ? 'début de la vidéo' : 'fin de la vidéo');
	let debut = 0;
	const parties = parts.map(({ it, i, n }, k) => {
		const toSeq = (t) => round2(t - it.start + debut / F);
		const ws = words(it);
		const voiceEnd = it.voice ? it.voice.at + it.voice.dur : it.end;
		const p = {
			n,
			replique: it.n,
			debut,
			fin: debut + it.frames,
			texte: it.line.text,
			mots: ws.map((w, j) => ({ t: w.t, a: toSeq(it.voice.at + w.a), z: toSeq(j + 1 < ws.length ? it.voice.at + ws[j + 1].a : voiceEnd) })),
			// Every keyword on screen during the part, its own or one held over from the line before, cut to the part.
			motsForts: keywords
				.filter((kw) => kw.at < it.end && kw.end > it.start)
				.map((kw) => ({ texte: kw.text, a: toSeq(Math.max(kw.at, it.start)), z: toSeq(Math.min(kw.end, it.end)), zone: motZone(cfg, tl.W, tl.H, kw.text), ...(kw.exact ? {} : { estime: true }) })),
			avant: around(i - 1, parts[k - 1]),
			apres: around(i + 1, parts[k + 1]),
			coupeFranche: parts[k + 1]?.i !== i + 1,
			...(it.voice?.estimated ? { estime: true } : {})
		};
		debut = p.fin;
		return p;
	});
	const zones = [motZone(cfg, tl.W, tl.H, 'MOT'), ...parties.flatMap((p) => p.motsForts.map((m) => m.zone))];
	const { palette, fond, accent, texte, texte_sur_accent, police } = cfg.style;
	return {
		nom,
		fps: F,
		largeur: tl.W,
		hauteur: tl.H,
		images: debut,
		duree: round2(debut / F),
		bpm: BPM,
		bars: Math.ceil(debut / F / ((4 * 60) / BPM) - 1e-9),
		zoneMots: { haut: Math.min(...zones.map((z) => z.haut)), bas: Math.max(...zones.map((z) => z.bas)) },
		style: { ...(palette ? { palette } : {}), fond, accent, texte, texte_sur_accent, police },
		parties
	};
}

// The exports of the motion project's assets/*.js, on one line: what a page can import instead of redrawing. The
// objects of assets/objets.js (one per export) come with their one-line comment, so no page needs reading.
export function assetIndex(motion) {
	const dir = join(motion, 'assets');
	if (!existsSync(dir)) return '';
	const files = readdirSync(dir)
		.filter((f) => f.endsWith('.js'))
		.sort()
		.map((f) => {
			const names = exportsOf(readFileSync(join(dir, f), 'utf8')).map((e) => (f === 'objets.js' && e.comment ? `${e.name} (${e.comment})` : e.name));
			return names.length ? `assets/${f} : ${names.join(', ')}` : null;
		})
		.filter(Boolean);
	return files.length ? `Objets réutilisables : ${files.join(' · ')}` : '';
}

// The short version of a fiche, printed for the agent that writes the page.
export function ficheText(fiche, assets) {
	const st = fiche.style;
	const out = [
		`${fiche.fps} i/s · ${fiche.images} images (${s2(fiche.duree)} s) · setup : bpm ${fiche.bpm}, bars ${fiche.bars} · pendant un mot fort, rien dans sa bande (y ${fiche.zoneMots.haut}–${fiche.zoneMots.bas} au plus, sur ${fiche.hauteur} px)`,
		`Style : ${st.palette ? `palette ${st.palette} · ` : ''}fond ${st.fond} · accent ${st.accent} · texte ${st.texte} · texte sur accent ${st.texte_sur_accent} · ${st.police}`
	];
	for (const p of fiche.parties) {
		const next = p.coupeFranche ? `coupe franche, puis ${p.apres}` : `enchaîne sur ${p.apres}`;
		out.push(`Partie ${p.n} (r${p.replique}) · images ${p.debut} → ${p.fin} · ${s2(p.debut / fiche.fps)} → ${s2(p.fin / fiche.fps)} s · avant : ${p.avant} · ${next}${p.estime ? ' · VOIX ESTIMÉE' : ''}`);
		if (p.texte) out.push(`  « ${p.texte} »`);
		if (p.mots.length) out.push(`  mots : ${p.mots.map((m) => `${m.t}@${s2(m.a)}`).join(' ')}`);
		for (const m of p.motsForts) out.push(`  mot fort « ${m.texte} » ${s2(m.a)} → ${s2(m.z)} (y ${m.zone.haut}–${m.zone.bas})${m.estime ? ' estimé' : ''}`);
	}
	if (assets) out.push(assets);
	return out.join('\n');
}

// The motion project: given once with --motion, then read from refonte.json (kept relative, so a copied pair of
// projects still points at its own motion project), else the -motion folder beside the project. `save: false` leaves
// refonte.json as it is: a published video's project is only read by its vertical versions.
function motionProject(root, cfg, asked, { save = true } = {}) {
	if (asked && asked !== true) {
		const dir = resolve(String(asked));
		// A folder not there yet, empty, or holding only what « fiche » wrote becomes the project: « pub-video new . --fiche »
		// fills it. Any other folder is someone else's.
		const there = existsSync(dir) ? readdirSync(dir).filter((f) => !['fiches', 'assets'].includes(f)) : [];
		if (there.length && (!existsSync(join(dir, 'videos')) || !existsSync(join(dir, 'theme.css')))) throw new Error(`${dir} n'est pas un projet pub-video (il lui faut videos/ et theme.css). Donne ce projet, ou un dossier vide ou nouveau.`);
		const rel = relative(root, dir);
		if (save && cfg.motion?.projet !== rel) {
			cfg.motion = { ...cfg.motion, projet: rel };
			saveConfig(root, cfg);
		}
		return dir;
	}
	const dir = projetMotion(root, cfg);
	if (!dir) throw new Error(`donne le projet pub-video des séquences : --motion <dossier>${save ? ' (gardé ensuite dans refonte.json)' : ''}.`);
	if (!existsSync(dir)) throw new Error(`le projet motion ${dir} (refonte.json, motion.projet) n'existe pas : redonne-le avec --motion <dossier>.`);
	return dir;
}

async function currentFiche(root, cfg, nom) {
	const { lines, errors } = loadScript(root);
	if (errors.length) throw new Error(`script.md à corriger d'abord :\n  ${errors.join('\n  ')}`);
	const tl = await buildTimeline(root, cfg, lines, { estimate: true });
	const mots = loadMots(root);
	return { tl, fiche: ficheData(cfg, tl, nom, (it) => mots.takes[it.voice?.id]?.words ?? []) };
}

// ---- finir ----

// ffmpeg arguments that cut frames [a, a + n) of src into out, frame-exact: libx264 CRF 16, yuv420p, bt709; the
// sound cut on whole AAC frames (1024 samples), never longer than the picture, with a 4 ms fade at each edge
// (no click, and no peak over 0 dB at the re-encoding).
export function cutArgs(src, out, a, n, fps, sr) {
	const s0 = Math.floor((a * sr) / fps);
	const len = Math.floor((n * sr) / fps / 1024) * 1024;
	return [
		'-i', src,
		'-filter_complex', `[0:v]select='between(n,${a},${a + n - 1})',setpts=N/${fps}/TB[v];[0:a]atrim=start_sample=${s0}:end_sample=${s0 + len},asetpts=N/SR/TB,afade=t=in:d=0.004,afade=t=out:st=${(len / sr - 0.004).toFixed(6)}:d=0.004[a]`,
		'-map', '[v]', '-map', '[a]', '-frames:v', String(n), '-r', String(fps),
		'-c:v', 'libx264', '-crf', '16', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
		'-c:a', 'aac', '-b:a', '256k', '-ar', String(sr), '-movflags', '+faststart', out
	];
}

// Frozen runs [start, end] of a video from ffmpeg's freezedetect metadata; a run still going at the end of the
// video has no end line, so it ends at `end`.
export function freezes(text, end) {
	const out = [];
	for (const m of text.matchAll(/freeze_(start|end)=([\d.]+)/g)) {
		if (m[1] === 'start') out.push([Number(m[2]), end]);
		else if (out.length) out.at(-1)[1] = Number(m[2]);
	}
	return out;
}

const probeOne = async (file, entries, stream) => (await run('ffprobe', ['-v', 'error', ...(stream === 'v' ? ['-count_frames'] : []), '-select_streams', `${stream}:0`, '-show_entries', entries, '-of', 'csv=p=0', file])).out.trim();

// Cut the export into its parts (into `dir`, as <nom>-<n>.mp4) and measure each one: frames, true peak, level
// of the last 20 ms before a coupe franche (on the export, before any fade), frozen runs (seconds of the sequence).
export async function cutAndMeasure(fiche, src, dir) {
	const sr = Number(await probeOne(src, 'stream=sample_rate', 'a'));
	const total = Number(await probeOne(src, 'stream=nb_read_frames', 'v'));
	if (total < fiche.images) throw new Error(`la page rendue fait ${total} images, moins que les ${fiche.images} de la fiche : allonge-la (bars ${fiche.bars}).`);
	const { L } = await decode(src, { mono: true });
	const gels = freezes((await ffmpeg(['-i', src, '-an', '-vf', `freezedetect=d=${GEL},metadata=mode=print:file=-`, '-f', 'null', '-'])).out, total / fiche.fps);
	const out = [];
	for (const p of fiche.parties) {
		const file = join(dir, `${fiche.nom}-${p.n}.mp4`);
		await ffmpeg(cutArgs(src, file, p.debut, p.fin - p.debut, fiche.fps, sr));
		const end = Math.round((p.fin / fiche.fps) * SR);
		out.push({
			file,
			images: Number(await probeOne(file, 'stream=nb_read_frames', 'v')),
			peak: (await loudness(file)).peak,
			fin: p.coupeFranche ? rmsDb(L, Math.max(0, end - 0.02 * SR), Math.min(L.length, end)) : null,
			gels
		});
	}
	return out;
}

// The defects of the measured parts: [{ t (seconds of the sequence), partie, cause }].
export function defects(fiche, mesures) {
	const list = [];
	fiche.parties.forEach((p, k) => {
		const m = mesures[k];
		const [t0, t1] = [p.debut / fiche.fps, p.fin / fiche.fps];
		const add = (t, cause) => list.push({ t: round2(t), partie: `${fiche.nom}-${p.n}`, cause });
		if (m.images !== p.fin - p.debut) add(t0, `${m.images} images au lieu de ${p.fin - p.debut}`);
		if (!(m.peak > SILENCE)) add(t0, 'partie muette (aucun bruitage)');
		else if (m.peak > CRETE) add(t0, `crête à ${fmt(m.peak)} dB, au-dessus de ${CRETE} dB`);
		if (m.fin !== null && m.fin > CUT_DB) add(t1 - 0.02, `son coupé à la coupe franche (${fmt(m.fin, 0)} dB dans les 20 dernières ms) : finis le son avant, ou déplace le repère`);
		for (const [s, e] of m.gels) {
			const [a, z] = [Math.max(s, t0), Math.min(e, t1)];
			if (z - a >= GEL - 1e-6) add(a, `image figée ${fmt(z - a)} s`);
		}
	});
	return list;
}

// One line per sequence in « Séquences animées » of brief.md, replaced when the sequence is finished again.
export function noteBrief(text, nom, line) {
	const lines = text.split('\n');
	const old = lines.findIndex((l) => l.startsWith(`- **${nom}** — finie`));
	if (old >= 0) {
		lines[old] = line;
		return lines.join('\n');
	}
	const h = lines.findIndex((l) => /^##\s+Séquences animées\s*$/.test(l));
	if (h < 0) return `${text.replace(/\n*$/, '')}\n\n## Séquences animées\n\n${line}\n`;
	let end = lines.findIndex((l, i) => i > h && /^##\s/.test(l));
	if (end < 0) end = lines.length;
	while (end > h + 1 && !lines[end - 1].trim()) end--;
	lines.splice(end, 0, line);
	return lines.join('\n');
}

// The fiche `finir` cuts on: it exists and no boundary comes from an estimated voice.
function readFiche(motion, nom) {
	const file = join(motion, 'fiches', `${nom}.json`);
	if (!existsSync(file)) throw new Error(`pas de fiche pour ${nom} : lance d'abord « refonte-youtube sequence ${nom} fiche ».`);
	const fiche = readJson(file);
	if (fiche.parties.some((p) => p.estime)) throw new Error(`la fiche de ${nom} repose sur des voix estimées : lance « refonte-youtube voix », puis « refonte-youtube sequence ${nom} fiche ».`);
	return fiche;
}

async function finir(root, cfg, nom, motion) {
	// A vertical version follows the lines of its sequence: the timeline is read under the base name.
	const base = baseOf(nom) ?? nom;
	const fiche = readFiche(motion, nom);
	const bornes = (f) => [0, ...f.parties.map((p) => p.fin)].join(' ');
	const before = (await currentFiche(root, cfg, base)).fiche;
	if (bornes(before) !== bornes(fiche)) throw new Error(`la fiche de ${nom} ne suit plus script.md (images ${bornes(fiche)} → ${bornes(before)}) : relance « refonte-youtube sequence ${nom} fiche » et recale la page.`);

	const pv = await siblingCli(SKILL, 'pub-video', 'pubvideo.mjs');
	if (process.stdout.isTTY) console.log(`Rendu de ${nom}…`);
	const r = await run(pv[0], [...pv.slice(1), 'build', nom], { cwd: motion });
	if (r.code) throw new Error(`pub-video build ${nom} a échoué :\n${(r.err.trim() || r.out.trim()).split('\n').slice(-6).join('\n')}`);
	// The export is the line that is only an arrow and a path (the frames line has text before its arrow).
	const src = /^\s*→ (.+\.mp4)\s*$/m.exec(r.out)?.[1];
	if (!src) throw new Error(`pub-video build ${nom} n'a pas donné de fichier exporté.`);

	await mkdir(join(root, 'motion'), { recursive: true });
	const list = defects(fiche, await cutAndMeasure(fiche, src, join(root, 'motion')));
	// The parts as `plan` now places them: same lengths as the fiche, and no alert on their lines.
	const { tl } = await currentFiche(root, cfg, base);
	for (const { it, n } of partsOf(tl, base)) {
		const p = fiche.parties.find((q) => q.n === n);
		const t = p.debut / fiche.fps;
		if (it.frames !== p.fin - p.debut) list.push({ t, partie: `${nom}-${n}`, cause: `plan lui donne ${it.frames} images, la fiche ${p.fin - p.debut}` });
		for (const note of it.notes) list.push({ t, partie: `${nom}-${n}`, cause: `plan : ${note}` });
	}

	// The published video's brief.md stays as it is: the extracts brief takes the vertical version's result line.
	const brief = join(root, 'brief.md');
	if (existsSync(brief) && base === nom) {
		const sizes = fiche.parties.map((p) => p.fin - p.debut).join(' · ');
		const verdict = list.length ? `${list.length} défaut(s) : ${list.map((d) => `${d.cause} (${d.partie})`).join(' ; ')}` : 'OK';
		const line = `- **${nom}** — finie le ${new Date().toISOString().slice(0, 10)} : ${fiche.parties.length} parties (${sizes} images), ${fmt(fiche.duree, 2)} s, motion/${nom}-1…${fiche.parties.length}.mp4 ; ${verdict}`;
		writeFileSync(brief, noteBrief(readFileSync(brief, 'utf8'), nom, line));
	}
	return list.length ? list.map((d) => `DÉFAUT ${fmt(d.t, 2)} s (${d.partie}) : ${d.cause}`) : [`OK ${nom} : ${fiche.parties.length} parties, ${fmt(fiche.duree, 2)} s`];
}

// ---- Render queue ----
// One JSON per job in <motion>/render/file/, named by its time of creation so they run in order. One runner at a time:
// render/file/verrou holds its pid. It takes the waiting jobs one by one, writes each result in its job, and logs to
// render/file.log. After letting the lock go it looks once more, for a job queued meanwhile.
const queueDir = (motion) => join(motion, 'render', 'file');
const hour = (iso) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

export function addJob(dir, nom, projet) {
	mkdirSync(dir, { recursive: true });
	// A millisecond of its own, so that two jobs queued at once keep their order.
	const taken = new Set(readdirSync(dir).map((f) => f.split('-')[0]));
	let t = Date.now();
	while (taken.has(String(t))) t++;
	const id = `${t}-${nom}`;
	writeJson(join(dir, `${id}.json`), { nom, projet, etat: 'attente', cree: new Date().toISOString() });
	return id;
}
const jobs = (dir) => (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => ({ file: join(dir, f), job: readJson(join(dir, f)) })) : []);

// The pid of the live runner, or null (no lock, or its process is gone). A lock still empty is a runner writing its
// pid: held, unless it stayed empty for 10 s (that runner died before writing).
export function lockHolder(dir) {
	const lock = join(dir, 'verrou');
	let pid;
	try {
		pid = Number(readFileSync(lock, 'utf8'));
		if (!Number.isInteger(pid) || pid <= 0) return Date.now() - statSync(lock).mtimeMs < 10000 ? -1 : null;
		process.kill(pid, 0);
		return pid;
	} catch (e) {
		return e.code === 'EPERM' ? pid : null;
	}
}
function takeLock(dir) {
	const lock = join(dir, 'verrou');
	for (let i = 0; i < 2; i++) {
		try {
			writeFileSync(lock, String(process.pid), { flag: 'wx' });
			return true;
		} catch {
			if (lockHolder(dir)) return false;
			rmSync(lock, { force: true });
		}
	}
	return false;
}

// Runs the waiting jobs of `dir` with work(job) → result lines, unless another runner holds the lock.
export async function runQueue(dir, work) {
	while (takeLock(dir)) {
		try {
			for (let next; (next = jobs(dir).find((j) => j.job.etat === 'attente')); ) {
				const { file, job } = next;
				const debut = new Date().toISOString();
				writeJson(file, { ...job, etat: 'en cours', debut });
				try {
					const lignes = await work(job);
					writeJson(file, { ...job, etat: 'fait', debut, fin: new Date().toISOString(), lignes });
					console.log(`${new Date().toISOString()} ${job.nom} : ${lignes.join(' ; ')}`);
				} catch (e) {
					writeJson(file, { ...job, etat: 'échec', debut, fin: new Date().toISOString(), erreur: e.message });
					console.log(`${new Date().toISOString()} ${job.nom} : ÉCHEC ${e.message}`);
				}
			}
		} finally {
			rmSync(join(dir, 'verrou'), { force: true });
		}
		if (!jobs(dir).some((j) => j.job.etat === 'attente')) return;
	}
}

// One line per sequence: its latest job (a sequence fixed and queued again shows its new result only).
export function statusLines(dir) {
	const latest = new Map();
	for (const { job } of jobs(dir)) {
		latest.delete(job.nom);
		latest.set(job.nom, job);
	}
	if (!latest.size) return ['Aucun rendu dans la file.'];
	const alive = lockHolder(dir);
	return [...latest.values()].map((j) => {
		if (j.etat === 'attente') return `${j.nom} : en attente`;
		if (j.etat === 'en cours') return `${j.nom} : en cours depuis ${hour(j.debut)}${alive ? '' : ` (le rendu s'est arrêté : relance « refonte-youtube sequence ${j.nom} finir --fond »)`}`;
		if (j.etat === 'échec') return `${j.nom} : ÉCHEC à ${hour(j.fin)} : ${j.erreur.split('\n')[0]}`;
		return `${j.nom} : fait à ${hour(j.fin)} : ${j.lignes.join(' ; ')}`;
	});
}

// A runner detached from the calling shell, its output appended to render/file.log.
function startRunner(root, motion) {
	const log = openSync(join(motion, 'render', 'file.log'), 'a');
	spawn(process.execPath, [join(SKILL, 'cli', 'refonte-youtube.mjs'), 'sequence', 'file', '--motion', motion], { cwd: root, detached: true, stdio: ['ignore', log, log] }).unref();
	closeSync(log);
}

export default async function (_cmd, a) {
	const [nom, action] = a._;
	if (a.help || !nom) return console.log(HELP);
	const root = projectRoot();
	const cfg = loadConfig(root);
	// « statut » and the runner started by « finir --fond » only read where the queue is: « fiche » already kept the
	// motion project.
	if (nom === 'statut') return console.log(statusLines(queueDir(motionProject(root, cfg, a.motion, { save: false }))).join('\n'));
	// Every job of a queue belongs to the motion project that holds it: the runner passes that one, so a vertical version
	// whose motion project refonte.json does not name still finds it.
	if (nom === 'file') {
		const motion = motionProject(root, cfg, a.motion, { save: false });
		return runQueue(queueDir(motion), (job) => finir(job.projet, loadConfig(job.projet), job.nom, motion));
	}
	if (!/^[\p{L}\p{N}_-]+$/u.test(nom)) throw new Error(`nom de séquence « ${nom} » : lettres, chiffres, - et _ seulement.`);
	const base = baseOf(nom);
	if (action === 'fiche') {
		const motion = motionProject(root, cfg, a.motion, { save: !base });
		const { fiche: own } = await currentFiche(root, cfg, base ?? nom);
		const fiche = base ? ficheVerticale(own) : own;
		await mkdir(join(motion, 'fiches'), { recursive: true });
		// The video's font goes with the fiche: the skeleton declares it in theme.css.
		const police = cfg.style.fichier_police && resolve(root, cfg.style.fichier_police);
		if (police && existsSync(police)) {
			const file = join('assets', 'fonts', basename(police));
			await mkdir(join(motion, 'assets', 'fonts'), { recursive: true });
			if (!existsSync(join(motion, file))) await copyFile(police, join(motion, file));
			fiche.style.fichier_police = file;
		}
		writeJson(join(motion, 'fiches', `${nom}.json`), fiche);
		const band = base ? `\nVersion 9:16 : laisse libre de tout texte la bande des sous-titres, y ${BANDE_SOUS_TITRES.haut}–${BANDE_SOUS_TITRES.bas}.` : '';
		console.log(`Fiche ${nom} → ${relative(process.cwd(), join(motion, 'fiches', `${nom}.json`))}\n${ficheText(fiche, assetIndex(motion))}${band}`);
		return;
	}
	if (action === 'finir' && a.fond) {
		const motion = motionProject(root, cfg, a.motion, { save: !base });
		readFiche(motion, nom);
		const dir = queueDir(motion);
		addJob(dir, nom, root);
		if (!lockHolder(dir)) startRunner(root, motion);
		const waiting = jobs(dir).filter((j) => j.job.etat !== 'fait' && j.job.etat !== 'échec').length;
		console.log(`${nom} : dans la file de rendus (${waiting} en cours ou en attente). Suis-la avec « refonte-youtube sequence statut ».`);
		return;
	}
	if (action === 'finir') {
		const lines = await finir(root, cfg, nom, motionProject(root, cfg, a.motion, { save: !base }));
		console.log(lines.join('\n'));
		if (lines[0].startsWith('DÉFAUT')) process.exitCode = 1;
		return;
	}
	throw new Error(`« sequence ${nom} ${action ?? ''} » : l'action est fiche ou finir.`);
}
