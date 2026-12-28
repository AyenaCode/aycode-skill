// palette: the colours of a video without a product brand. Lists what the next video may take, or applies one.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { PALETTES, palette, possibles, recentes, styleDe, themeDe } from '../../../../shared/palettes.mjs';

export const booleans = ['help'];
const HELP = `pub-video palette [--journal <journal.md>]
    Liste les palettes. Avec --journal, seulement celles que la prochaine vidéo peut prendre : aucune des 3 dernières
    (colonne « Palette » du journal), ni la famille (clair, vif, sombre) de la dernière.
pub-video palette <nom>
    Applique la palette au projet du dossier courant : les couleurs de theme.css (projet pub-video) et le style de
    refonte.json (projet refonte-youtube). Polices et formes ne changent pas.`;

export default async function (_cmd, a) {
	if (a.help) return console.log(HELP);
	const nom = a._[0];
	if (!nom) {
		if (a.journal === true) throw new Error('donne le journal : --journal publish/journal.md.');
		const vues = a.journal ? recentes(readFileSync(resolve(String(a.journal)), 'utf8')) : [];
		if (vues.length) console.log(`Dernières vidéos : ${vues.join(', ')}. La prochaine prend une de celles-ci :`);
		for (const k of vues.length ? possibles(vues) : Object.keys(PALETTES)) {
			const p = PALETTES[k];
			console.log(`  ${k.padEnd(9)} ${p.famille.padEnd(7)} fond ${p.bg} · forte ${p.accent} · seconde ${p.second} · ${p.pour}`);
		}
		return;
	}
	const p = palette(String(nom));
	const faits = [];
	const theme = join(process.cwd(), 'theme.css');
	if (existsSync(theme)) {
		writeFileSync(theme, themeDe(readFileSync(theme, 'utf8'), nom));
		faits.push('theme.css');
	}
	const refonte = join(process.cwd(), 'refonte.json');
	if (existsSync(refonte)) {
		const cfg = JSON.parse(readFileSync(refonte, 'utf8'));
		cfg.style = { ...cfg.style, ...styleDe(nom) };
		writeFileSync(refonte, `${JSON.stringify(cfg, null, '\t')}\n`);
		faits.push('refonte.json');
	}
	if (!faits.length) throw new Error('ni theme.css ni refonte.json ici : lance la commande depuis le dossier du projet.');
	console.log(`  palette ${nom} (${p.famille}) → ${faits.join(' et ')} : fond ${p.bg}, texte ${p.ink}, couleur forte ${p.accent}, seconde ${p.second}.`);
}
