// extraits: Shorts cut from a video already published on YouTube. « new » finds the refonte-youtube project that made
// the video on this computer, or else gets the video ready for montage-youtube's transcription. « couper » writes one
// moment as a 1080×1920 file with its final framing, which enters « video-verticale new » as an edited video.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { projetMotion } from '../../../../shared/atelier.mjs';
import { flou, recadre } from '../../../../shared/cadre.mjs';
import { infos, telecharger } from '../../../../shared/ytdlp.mjs';
import { dur, ffmpeg, fmt, outputRate, probe, rateOf, readJson, run, SKILL, tc, which, writeJson } from './util.mjs';

export const booleans = ['help'];
const HELP = `video-verticale extraits new <dossier> <fichier | lien> [--projet <dossier>] [--projets projets] [--cookies cookies.txt] [--lang fr]
    Crée le dossier des extraits : extraits.json, brief.md (la liste des moments à remplir), coupes/.
    Cherche d'abord le projet refonte-youtube qui a fabriqué la vidéo sur ce PC, dans --projets (par défaut projets/ du
    dossier courant) : la vidéo exportée elle-même, sa copie dans exports/<vidéo>/, ou une durée à 1 s près (à confirmer
    avec l'utilisateur). --projet : ce projet-là, sans chercher ; --projet aucun : la vidéo sans son projet.
    Sans projet, un lien est téléchargé (yt-dlp, 1080p au plus) dans <dossier>/source/ ; un fichier est lu sur place.
video-verticale extraits couper <n> --de <P012 | 1:12.4> --a <P019 | 2:05> [--cadre flou | 0.5]
    Depuis le dossier des extraits. Coupe le moment n° <n> → coupes/<n>.mp4, en 1080×1920, cadrage compris, et sa
    planche (une image toutes les 2 s, avec son temps) → coupes/<n>-planche.png, à ouvrir pour juger le cadrage.
    Vidéo sans projet : --de et --a sont des phrases de montage/montage.md (ou des temps), et la coupe tombe entre deux
    mots. --cadre : flou (l'image entière au centre sur un fond flou, par défaut) ou la position de la colonne gardée,
    de 0 (à gauche) à 1 (à droite). Le son de la vidéo est gardé, avec un fondu bref à chaque bout.
    Projet retrouvé : --de et --a sont des numéros de réplique (refonte-youtube plan). « refonte-youtube vertical »
    refait le passage en 9:16 depuis les fichiers du projet, sans texte ni musique, et écrit la voix seule à côté :
    coupes/<n>_voix.wav.`;

const r3 = (x) => Math.round(x * 1000) / 1000;
// « 1:12.4 », « 72,4 » or « 72.4 » → seconds.
const seconds = (s) => String(s).replace(',', '.').split(':').reduce((acc, x) => acc * 60 + Number(x), 0);
const spoken = (p) => p.items.filter((it) => it.k === 'mot').map((it) => it.t).join(' ');

// Bounds of a moment from montage-youtube's phrases: from the phrase `de` to the phrase `a` (an id, or a time that
// falls in a phrase, else the next phrase for the start and the previous one for the end). Phrases often touch (a word
// ends where the next begins), so the start never passes the first word's onset, the end stops before the next word,
// and the fade-out is no longer than the gap after the last phrase.
export function bornes(phrases, de, a, duree) {
	const ps = [...phrases].sort((x, y) => x.a - y.a);
	const at = (v, end) => {
		if (/^P\d+$/i.test(String(v))) {
			const i = ps.findIndex((p) => p.id === String(v).toUpperCase());
			if (i < 0) throw new Error(`phrase ${v} introuvable dans montage.md.`);
			return i;
		}
		const t = seconds(v);
		if (!Number.isFinite(t)) throw new Error(`« ${v} » n’est ni une phrase (P012) ni un temps (1:12.4).`);
		const inside = ps.findIndex((p) => p.a <= t && t <= p.b);
		if (inside >= 0) return inside;
		const i = end ? ps.findLastIndex((p) => p.b < t) : ps.findIndex((p) => p.a > t);
		if (i < 0) throw new Error(`aucune phrase ${end ? 'avant' : 'après'} ${v}.`);
		return i;
	};
	const i = at(de, false);
	const j = at(a, true);
	if (i > j) throw new Error(`le moment commence (${ps[i].id}) après sa fin (${ps[j].id}).`);
	const [first, last, prev, next] = [ps[i], ps[j], ps[i - 1], ps[j + 1]];
	const debut = r3(Math.min(first.a, Math.max(prev ? prev.b : 0, first.a - 0.1)));
	const fin = r3(Math.min(duree, last.b + 0.3, next ? next.a - 0.02 : Infinity));
	const fondu = r3(Math.min(0.25, Math.max(0.03, fin - last.b)));
	return { debut, fin, fondu, de: first.id, a: last.id, premiere: spoken(first), derniere: spoken(last) };
}

// The extracts folder: the one holding extraits.json, from here upwards.
function racine(start = process.cwd()) {
	for (let d = resolve(start); ; d = dirname(d)) {
		if (existsSync(join(d, 'extraits.json'))) return d;
		if (dirname(d) === d) throw new Error('aucun dossier d’extraits ici : crée-le avec « video-verticale extraits new », puis lance la commande depuis ce dossier.');
	}
}

async function couper(a) {
	const n = Number(a._[1]);
	if (!Number.isInteger(n) || n < 1 || a.de === undefined || a.a === undefined) return console.log(HELP);
	const dir = racine();
	const ex = readJson(join(dir, 'extraits.json'));
	if (ex.projet) return couperProjet(dir, ex, n, a);
	const cadre = a.cadre === undefined || a.cadre === 'flou' ? 'flou' : Number(String(a.cadre).replace(',', '.'));
	if (cadre !== 'flou' && !(cadre >= 0 && cadre <= 1)) throw new Error('--cadre vaut flou, ou un nombre de 0 (colonne à gauche) à 1 (à droite).');

	const analyse = join(dir, 'montage', 'work', 'analyse.json');
	if (!existsSync(analyse)) throw new Error(`les phrases de la vidéo manquent (${analyse}) : lance « montage-youtube analyse » dans ${join(dir, 'montage')}.`);
	const src = ex.source.fichier;
	const m = await probe(src);
	const b = bornes(readJson(analyse).phrases.filter((p) => p.src === 0), a.de, a.a, m.duration);
	const rate = outputRate(m.fps);
	const F = rateOf(rate);
	// On the frame grid: the cut starts on a frame (a few ms early at most, under the fade-in) and lasts whole frames,
	// so the file has exactly `frames` images and its sound the same length.
	const debut = Math.floor(b.debut * F + 1e-6) / F;
	const frames = Math.round((b.fin - debut) * F);
	const len = frames / F;
	const out = join(dir, 'coupes', `${n}.mp4`);
	const vf = `fps=${rate},${cadre === 'flou' ? flou(1080, 1920) : recadre(1080, 1920, cadre)}`;
	const sound = m.audio ? ['-af', `afade=t=in:d=0.03,afade=t=out:st=${(len - b.fondu).toFixed(3)}:d=${b.fondu}`, '-c:a', 'aac', '-b:a', '256k', '-ar', '48000'] : ['-an'];
	await ffmpeg(['-ss', debut.toFixed(4), '-i', src, '-t', len.toFixed(4), '-vf', vf, '-frames:v', String(frames), ...sound, '-c:v', 'libx264', '-crf', '16', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out]);
	b.debut = r3(debut);
	b.fin = r3(debut + len);
	const planche = join(dir, 'coupes', `${n}-planche.png`);
	await planche2s(out, len, planche);

	ex.coupes[n] = { de: b.de, a: b.a, debut: b.debut, fin: b.fin, images: frames, cadre, fichier: out };
	writeJson(join(dir, 'extraits.json'), ex);
	const habillage = join(dirname(dir), `${basename(dir).replace(/-extraits$/, '')}-extrait-${n}-vertical`);
	console.log(`Coupe ${n} : ${b.de} → ${b.a}, ${tc(b.debut)} → ${tc(b.fin)} (${fmt(len)} s), ${cadre === 'flou' ? 'image entière sur fond flou' : `colonne centrée à ${fmt(cadre, 2)}`} → ${out}`);
	if (len < 30 || len > 60) console.log(`  attention : ${fmt(len)} s, hors des 30 à 60 s visés.`);
	console.log(`  début : « ${b.premiere} »\n  fin : « ${b.derniere} »`);
	console.log(`  planche → ${planche}`);
	console.log(`Suite : video-verticale new ${habillage} ${out}`);
}

// refonte-youtube next to this skill first (the repository, or the same install), else the one in PATH.
async function refonteYoutube() {
	const near = join(SKILL, '..', 'refonte-youtube', 'cli', 'refonte-youtube.mjs');
	if (existsSync(near)) return [process.execPath, near];
	const found = await which('refonte-youtube');
	if (!found) throw new Error('refonte-youtube introuvable : installe le plugin aycode complet.');
	return [found];
}

// A moment of a found project: its lines rendered again in 9:16 by refonte-youtube, from the project's own files, with
// the voice alone beside the video. The project is only read: refonte-youtube writes in its work/ folders only.
async function couperProjet(dir, ex, n, a) {
	const [de, fin] = [Number(a.de), Number(a.a)];
	if (!Number.isInteger(de) || !Number.isInteger(fin)) throw new Error('projet retrouvé : --de et --a sont des numéros de réplique, ceux de « refonte-youtube plan ».');
	if (a.cadre !== undefined) console.log('  --cadre ne sert pas ici : chaque plan est refait en 9:16 depuis son fichier.');
	const out = join(dir, 'coupes', `${n}.mp4`);
	const cmd = await refonteYoutube();
	const r = await run(cmd[0], [...cmd.slice(1), 'vertical', '--de', String(de), '--a', String(fin), '--sortie', out], { cwd: ex.projet.dossier, inherit: true });
	if (r.code) throw new Error('refonte-youtube vertical a échoué (son message est au-dessus).');
	const voix = out.replace(/\.mp4$/, '_voix.wav');
	const len = (await probe(out)).duration;
	const planche = join(dir, 'coupes', `${n}-planche.png`);
	await planche2s(out, len, planche);
	ex.coupes[n] = { de, a: fin, duree: len, fichier: out, voix };
	writeJson(join(dir, 'extraits.json'), ex);
	const habillage = join(dirname(dir), `${basename(dir).replace(/-extraits$/, '')}-extrait-${n}-vertical`);
	console.log(`Coupe ${n} : répliques ${de} à ${fin} (${fmt(len)} s) → ${out}\n  planche → ${planche}`);
	console.log(`Suite : video-verticale new ${habillage} ${out} --voix ${voix}`);
}

// One frame every 2 s of a cut, with its time, six per row: enough to judge the framing of a 30 to 60 s moment.
async function planche2s(video, len, out) {
	const n = Math.max(1, Math.ceil(len / 2));
	await ffmpeg(['-i', video, '-vf', `fps=1/2:start_time=0:round=up,scale=270:480,drawtext=text='%{pts\\:hms}':x=6:y=6:fontsize=20:fontcolor=white:box=1:boxcolor=black@0.7:boxborderw=4,tile=${Math.min(6, n)}x${Math.ceil(n / 6)}:padding=4:color=white`, '-frames:v', '1', '-update', '1', out]);
}

// The refonte-youtube projects of an atelier that have their final export: { dossier, nom, export, duree, cfg }.
async function listerProjets(dir) {
	if (!existsSync(dir)) return [];
	const out = [];
	for (const d of readdirSync(dir).sort()) {
		const dossier = join(dir, d);
		if (!existsSync(join(dossier, 'refonte.json'))) continue;
		const cfg = readJson(join(dossier, 'refonte.json'));
		const exp = join(dossier, 'exports', `${cfg.nom}.mp4`);
		if (existsSync(exp)) out.push({ dossier, nom: cfg.nom, export: exp, duree: (await probe(exp)).duration, cfg });
	}
	return out;
}

// Which project made the video: its export given as the file, the copy of it in exports/<vidéo>/, or a length within
// 1 s. A length alone is no proof (yt-dlp may give whole seconds): that match is « à confirmer » with the user.
export function trouver(candidats, { fichier = null, duree = null } = {}) {
	if (fichier) {
		const exact = candidats.find((c) => c.export === fichier);
		if (exact) return { etat: 'trouvé', projet: exact };
		const copie = /\/exports\/([^/]+)\/[^/]+$/.exec(fichier)?.[1];
		const named = copie ? candidats.filter((c) => [`${copie}-youtube`, `${copie}-refonte`].includes(basename(c.dossier))) : [];
		if (named.length === 1) return { etat: 'trouvé', projet: named[0] };
	}
	if (Number.isFinite(duree)) {
		const proches = candidats.filter((c) => Math.abs(c.duree - duree) <= 1);
		if (proches.length === 1) return { etat: 'à confirmer', projet: proches[0] };
		if (proches.length > 1) return { etat: 'ambigu', projets: proches };
	}
	return { etat: 'introuvable' };
}

async function forced(asked) {
	const dossier = resolve(String(asked));
	const f = join(dossier, 'refonte.json');
	if (!existsSync(f)) throw new Error(`${dossier} n’est pas un projet refonte-youtube (pas de refonte.json).`);
	const cfg = readJson(f);
	const exp = join(dossier, 'exports', `${cfg.nom}.mp4`);
	if (!existsSync(exp)) throw new Error(`${dossier} n’a pas d’export final (exports/${cfg.nom}.mp4) : lance « refonte-youtube build » dans ce projet.`);
	return { dossier, nom: cfg.nom, export: exp, duree: (await probe(exp)).duration, cfg };
}

async function creer(a) {
	const [, dossier, given] = a._;
	if (!dossier || !given) return console.log(HELP);
	const dir = resolve(dossier);
	if (existsSync(join(dir, 'extraits.json'))) throw new Error(`${dir} contient déjà des extraits.`);
	const lien = /^https?:\/\//i.test(given) ? given : null;
	const cookies = a.cookies && a.cookies !== true ? a.cookies : null;
	let cible;
	if (lien) cible = { fichier: null, ...(await infos(lien, { cookies })) };
	else {
		const fichier = resolve(given);
		if (!existsSync(fichier)) throw new Error(`vidéo introuvable : ${given}`);
		cible = { fichier, duree: (await probe(fichier)).duration, titre: basename(fichier) };
	}

	const res = a.projet === 'aucun'
		? { etat: 'introuvable' }
		: a.projet && a.projet !== true
			? { etat: 'trouvé', projet: await forced(a.projet) }
			: trouver(await listerProjets(resolve(a.projets && a.projets !== true ? String(a.projets) : 'projets')), cible);
	if (res.etat === 'ambigu') throw new Error(`plusieurs projets ont la durée de cette vidéo (${dur(cible.duree)}) : ${res.projets.map((p) => p.dossier).join(', ')}. Redonne la commande avec --projet <dossier>.`);

	mkdirSync(join(dir, 'coupes'), { recursive: true });
	const p = res.projet ?? null;
	let fichier = cible.fichier;
	if (p) fichier = p.export;
	else if (lien) {
		console.log('Téléchargement de la vidéo (yt-dlp)…');
		fichier = await telecharger(lien, join(dir, 'source'), { cookies });
	}
	const motion = p ? projetMotion(p.dossier, p.cfg) : null;
	const projet = p ? { dossier: p.dossier, nom: p.nom, motion, etat: res.etat } : null;
	writeJson(join(dir, 'extraits.json'), { source: { fichier, lien, titre: cible.titre ?? null, duree: cible.duree }, projet, coupes: {} });
	const fill = (s) => s
		.replaceAll('__SOURCE__', lien ? `${lien} → ${fichier}` : fichier)
		.replaceAll('__TITRE__', cible.titre ?? '—')
		.replaceAll('__DUREE__', Number.isFinite(cible.duree) ? dur(cible.duree) : '—')
		.replaceAll('__PROJET__', projet ? `${projet.dossier}${res.etat === 'à confirmer' ? ' (retrouvé par la durée : à confirmer)' : ''}` : 'aucun : la vidéo sera recadrée')
		.replaceAll('__MOTION__', motion ?? '—');
	writeFileSync(join(dir, 'brief.md'), fill(readFileSync(join(SKILL, 'template', 'extraits.md'), 'utf8')));

	console.log(`Dossier des extraits : ${dir}`);
	console.log(`  vidéo : ${fichier} (${Number.isFinite(cible.duree) ? dur(cible.duree) : 'durée inconnue'})`);
	if (projet) {
		console.log(`  Projet retrouvé : ${projet.dossier}${res.etat === 'à confirmer' ? ` — À CONFIRMER : seule la durée correspond. Demande à l’utilisateur si « ${cible.titre ?? given} » est bien la vidéo du projet « ${projet.nom} ».` : ''}`);
		console.log(`  séquences animées : ${motion ?? 'projet motion introuvable (elles seront reprises sur fond flou)'}`);
		console.log(`Suite : « refonte-youtube plan » dans ${projet.dossier} donne les répliques et leurs temps ; choisis les moments par numéros de réplique.`);
	} else {
		console.log('  Projet introuvable sur ce PC : la vidéo sera transcrite, puis chaque moment recadré.');
		console.log(`Suite :\n  montage-youtube new ${join(dir, 'montage')} ${fichier} --lang ${a.lang && a.lang !== true ? a.lang : 'auto'} --mode auto\n  puis « montage-youtube analyse » dans ${join(dir, 'montage')}`);
	}
}

export default async function (_cmd, a) {
	const action = a._[0];
	if (a.help || !action) return console.log(HELP);
	if (action === 'new') return creer(a);
	if (action === 'couper') return couper(a);
	throw new Error(`« extraits ${action} » : l’action est new ou couper.`);
}
