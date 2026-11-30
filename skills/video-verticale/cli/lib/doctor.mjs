// doctor: check every tool the skill relies on and say how to install what is missing.
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { findWhisper } from '../../../../shared/whisper.mjs';
import { run, SKILL, which } from './util.mjs';

export const booleans = ['help'];
const HELP = `video-verticale doctor
    Vérifie Node, FFmpeg (libass, zoompan…), whisper.cpp, et les commandes montage-youtube (dérushage) et
    pub-video (motion design, musique, bruitages). yt-dlp (marqué -- s'il manque) sert seulement aux extraits
    d'une vidéo donnée par un lien.`;

export default async function (_cmd, a) {
	if (a.help) return console.log(HELP);
	const rows = [];
	let missing = 0;
	const add = (ok, name, detail, fix, optional = false) => {
		rows.push([ok ? 'ok ' : optional ? '-- ' : 'KO ', name, ok ? detail : `${detail ? detail + '. ' : ''}${fix}`]);
		if (!ok && !optional) missing++;
	};
	const major = Number(process.versions.node.split('.')[0]);
	add(major >= 20, 'Node.js', `v${process.versions.node}`, 'Installe Node 20 ou plus (https://nodejs.org).');
	const ff = await run('ffmpeg', ['-hide_banner', '-version']);
	add(!ff.code, 'FFmpeg', /ffmpeg version (\S+)/.exec(ff.out)?.[1], 'Installe-le : « sudo apt install -y ffmpeg » (Linux) ou « brew install ffmpeg » (macOS).');
	if (!ff.code) {
		const enc = (await run('ffmpeg', ['-hide_banner', '-encoders'])).out;
		const fil = (await run('ffmpeg', ['-hide_banner', '-filters'])).out;
		const need = [['libx264', enc], ['aac', enc], ['ass', fil], ['zoompan', fil], ['bbox', fil], ['drawtext', fil], ['tile', fil], ['ebur128', fil], ['alimiter', fil]];
		const lacking = need.filter(([n, src]) => !new RegExp(`\\s${n}\\s`).test(src)).map(([n]) => n);
		add(!lacking.length, 'FFmpeg : codecs et filtres', 'libx264, aac, ass (libass), zoompan, bbox, drawtext', `Il manque ${lacking.join(', ')} : installe un FFmpeg complet (avec libass et libfreetype).`);
	}
	add(!(await run('ffprobe', ['-version'])).code, 'ffprobe', '', 'Il est fourni avec FFmpeg.');

	const wh = await findWhisper();
	add(!!wh, 'whisper.cpp (transcription)', wh ? `${wh.bin} · ${wh.model.split('/').pop()}` : '', 'Lance « montage-youtube doctor » : il dit comment l’installer.');
	for (const s of ['montage-youtube', 'pub-video']) add(!!(await which(s)), `commande ${s}`, 'dans le PATH', `Lance : bash ${join(SKILL, '..', s, 'install.sh')} (plugin aycode complet).`);
	add(!!(await which('video-verticale')), 'commande video-verticale', 'dans le PATH', `Lance : bash ${join(SKILL, 'install.sh')}`);
	// Needed only for Shorts cut from a published video: one made on this computer, or one given by its link.
	add(!!(await which('refonte-youtube')), 'commande refonte-youtube (extraits d’une vidéo faite sur ce PC)', 'dans le PATH', `Lance : bash ${join(SKILL, 'install.sh')} (plugin aycode complet).`, true);
	add(!!(await which('yt-dlp')), 'yt-dlp (vidéo donnée par un lien)', 'installé', 'Pour un lien : https://github.com/yt-dlp/yt-dlp (sinon, donne le fichier vidéo).', true);

	const w = Math.max(...rows.map((r) => r[1].length));
	for (const [s, n, d] of rows) console.log(`${s} ${n.padEnd(w)}  ${d ?? ''}`);
	console.log(`\nDossier du skill      : ${SKILL}`);
	// The next steps read their references: say where they are.
	for (const s of ['montage-youtube', 'pub-video', 'refonte-youtube']) {
		const dir = resolve(SKILL, '..', s);
		if (existsSync(join(dir, 'SKILL.md'))) console.log(`Skill ${s.padEnd(16)}: ${dir}${s === 'pub-video' ? ' (branche sujet : lance aussi « pub-video doctor »)' : ''}`);
	}
	console.log(missing ? `\n${missing} élément(s) à installer.` : '\nTout le nécessaire est installé.');
	if (missing) process.exitCode = 1;
}
