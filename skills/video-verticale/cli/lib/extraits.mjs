// extraits: Shorts cut from a video already published on YouTube. « new » finds the refonte-youtube project that made
// the video on this computer, or else gets the video ready for montage-youtube's transcription.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { projetMotion } from '../../../../shared/atelier.mjs';
import { infos, telecharger } from '../../../../shared/ytdlp.mjs';
import { dur, probe, readJson, SKILL, writeJson } from './util.mjs';

export const booleans = ['help'];
const HELP = `video-verticale extraits new <dossier> <fichier | lien> [--projet <dossier>] [--projets projets] [--cookies cookies.txt] [--lang fr]
    Crée le dossier des extraits : extraits.json, brief.md (la liste des moments à remplir), coupes/.
    Cherche d'abord le projet refonte-youtube qui a fabriqué la vidéo sur ce PC, dans --projets (par défaut projets/ du
    dossier courant) : la vidéo exportée elle-même, sa copie dans exports/<vidéo>/, ou une durée à 1 s près (à confirmer
    avec l'utilisateur). --projet : ce projet-là, sans chercher.
    Sans projet, un lien est téléchargé (yt-dlp, 1080p au plus) dans <dossier>/source/ ; un fichier est lu sur place.`;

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

	const res = a.projet && a.projet !== true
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
	throw new Error(`« extraits ${action} » : l’action est new.`);
}
