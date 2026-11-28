// police: the caption font, fetched as TTF by the shared font module, recorded in verticale.json and checked.
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { download, facesPicked } from '../../../../shared/police.mjs';
import { sampleAss } from './ass.mjs';
import { loadConfig, num, projectRoot, saveConfig } from './util.mjs';

export { download };

export const booleans = ['help'];
const HELP = `video-verticale police "<famille>" [--graisse 900]
    Télécharge la police depuis Google Fonts (licences libres) en TTF dans fonts/, lit son nom interne,
    l'inscrit dans verticale.json (sous_titres.police) et vérifie que le rendu l'utilise vraiment.
    Une graisse épaisse (800 ou 900) se lit le mieux sur un téléphone.`;

// Render one frame of every caption style and read which face libass picked. A face from outside
// fonts/ means the font was not found and libass fell back on a system font: an error, not a detail.
export async function checkFont(root, cfg) {
	const st = cfg.sous_titres;
	if (!st.police || !st.fichier_police || !existsSync(join(root, st.fichier_police))) return { ok: false, why: 'aucune police dans fonts/ : lance « video-verticale police "Montserrat" --graisse 900 ».' };
	const ass = join(root, 'work', 'police-test.ass');
	await mkdir(join(root, 'work'), { recursive: true });
	await writeFile(ass, sampleAss(cfg));
	const { failed, picked, wrong } = await facesPicked(root, 'work/police-test.ass', cfg.sortie.width, cfg.sortie.height);
	if (failed) return { ok: false, why: `le rendu d'essai a échoué : ${failed}` };
	if (!picked.length) return { ok: false, why: 'libass n’a choisi aucune police (journal vide).' };
	if (wrong.length) return { ok: false, why: `libass a remplacé « ${wrong[0].asked} » par ${wrong[0].file} : le nom ne correspond pas au fichier ${st.fichier_police}.` };
	return { ok: true, picked };
}

export default async function (_cmd, a) {
	if (a.help || !a._[0]) return console.log(HELP);
	const root = projectRoot();
	const cfg = loadConfig(root);
	const f = await download(root, a._[0], num(a.graisse, 900));
	cfg.sous_titres.police = f.name;
	cfg.sous_titres.fichier_police = f.file;
	cfg.sous_titres.licence_police = f.licence;
	saveConfig(root, cfg);
	const c = await checkFont(root, cfg);
	console.log(`${c.ok ? 'OK' : 'PROBLÈME'} police « ${f.name} » (graisse ${f.weight}${f.weight < num(a.graisse, 900) ? ', la plus épaisse de cette famille' : ''}) → ${f.file}`);
	console.log(`  licence : ${f.licence}`);
	if (!c.ok) throw new Error(c.why);
}
