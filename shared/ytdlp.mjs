// yt-dlp for the video skills: download a published video, or read its title and length without downloading it.
import { join, resolve } from 'node:path';
import { run, which } from './proc.mjs';

async function need() {
	if (!(await which('yt-dlp'))) throw new Error('yt-dlp manque pour télécharger le lien. Installe-le (https://github.com/yt-dlp/yt-dlp) ou donne le fichier vidéo.');
}
const cookieArgs = (cookies) => (cookies ? ['--cookies', resolve(String(cookies))] : []);

// The video at 1080p at most, merged into an mp4 in `dir`, named by its id. Returns its path.
export async function telecharger(url, dir, { cookies } = {}) {
	await need();
	const c = cookieArgs(cookies);
	const r = await run('yt-dlp', ['-f', 'bv*[height<=1080]+ba/b[height<=1080]/b', '--merge-output-format', 'mp4', '--no-playlist', ...c, '-o', join(dir, '%(id)s.%(ext)s'), '--print', 'after_move:filepath', '--no-simulate', url]);
	if (r.code) throw new Error(`yt-dlp a échoué : ${r.err.trim().split('\n').pop()}${c.length ? '' : ' (vidéo privée ou réservée ? donne --cookies <fichier>)'}`);
	return r.out.trim().split('\n').pop();
}

// Output of `--print duration --print title` → { duree, titre }. The duration may be whole seconds, or « NA ».
export function lireInfos(out) {
	const [d = '', ...rest] = String(out).trim().split('\n');
	const duree = Number(d);
	return { duree: d.trim() && Number.isFinite(duree) ? duree : null, titre: rest.join(' ').trim() || null };
}

// Title and length of a video, without downloading it (--print implies --simulate).
export async function infos(url, { cookies } = {}) {
	await need();
	const r = await run('yt-dlp', ['--print', 'duration', '--print', 'title', '--no-playlist', ...cookieArgs(cookies), url]);
	if (r.code) throw new Error(`yt-dlp ne lit pas ce lien : ${r.err.trim().split('\n').pop()}`);
	return lireInfos(r.out);
}
