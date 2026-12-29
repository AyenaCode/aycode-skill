// new: create a project folder for one product's ads, or add a video to it. With --fiche, the video is the
// skeleton of a refonte-youtube sequence, built from its fiche.
import { existsSync, readFileSync } from 'node:fs';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { SKILL, num } from './util.mjs';
import { exportsOf } from '../../../../shared/esm.mjs';
import { paletteDuTheme, themeDe } from '../../../../shared/palettes.mjs';

export const booleans = ['help'];
const HELP = `pub-video new <dossier> [--video nom] [--format 9:16|1:1|4:5|16:9] [--bars 15] [--lang fr] [--fiche fiches/<nom>.json]
    Crée le projet : theme.css, brief.md, videos/<nom>.html, et les dossiers assets/, captures/, audio/, render/, exports/.
    Relancé dans un projet existant avec --video, ajoute seulement une nouvelle vidéo.
    --fiche : la vidéo est le squelette d'une séquence refonte-youtube (fiche de « refonte-youtube sequence <nom> fiche ») :
    sa durée, la fiche embarquée, une scène par suite de parties enchaînées, les imports de gestes.js et des
    personnages et objets du projet (assets/personnages.js, assets/objets.js). theme.css prend la palette de la vidéo. --video vaut par défaut le nom de la fiche.`;

// Placeholders of a template, filled with a function so that no « $ » of a value is read as a pattern.
const fill = (tpl, values) => Object.entries(values).reduce((s, [k, v]) => s.replaceAll(`__${k}__`, () => String(v)), tpl);

// The page of a refonte-youtube sequence, from its fiche: the setup at its length, the fiche embedded, one scene per
// run of chained parts (a coupe franche is where the decor may change), the floor above the keyword band, and the
// imports of the project's assets: { 'personnages.js': [names], 'objets.js': [names] }.
export function squelette(tpl, fiche, { lang = 'fr', assets = {} } = {}) {
	const format = Math.abs(fiche.largeur / fiche.hauteur - 16 / 9) < 0.01 ? '16:9' : `${fiche.largeur}x${fiche.hauteur}`;
	const k = (format === '16:9' ? 1080 : fiche.hauteur) / fiche.hauteur;
	// The floor stands 60 px above a one-line keyword at the bottom (the usual band); with the keywords at the top
	// or in the middle, at three quarters of the height.
	const keywords = fiche.parties.flatMap((p) => p.motsForts);
	const top = keywords.length ? Math.max(...keywords.map((m) => m.zone.haut)) : fiche.zoneMots.haut;
	const floor = top > fiche.hauteur / 2 ? top - 60 : 0.76 * fiche.hauteur;
	const s2 = (x) => x.toFixed(2);
	// The comments sit inside <script>: a « </ » in a line's text would close it.
	const safe = (text) => String(text).replace(/<\//g, '<\\/');
	const runs = [];
	for (const p of fiche.parties) {
		if (!runs.length || runs.at(-1).at(-1).coupeFranche) runs.push([]);
		runs.at(-1).push(p);
	}
	const scenes = runs.map((run, r) => {
		const [a, z] = [run[0], run.at(-1)];
		const [ia, iz] = [fiche.parties.indexOf(a), fiche.parties.indexOf(z) + 1];
		const what = run.length > 1 ? `Parts ${a.n} → ${z.n}, chained` : `Part ${a.n}`;
		return [
			safe(`// ${what} (${s2(a.debut / fiche.fps)} → ${s2(z.fin / fiche.fps)} s). Before: ${a.avant}. After, a coupe franche: ${z.apres}.`),
			`scene('${run.length > 1 ? `parties-${a.n}-${z.n}` : `partie-${a.n}`}', P[${ia}], ${r === runs.length - 1 ? 'DURATION' : `P[${iz}]`}, (el, s) => {`,
			`\tconst { va, pose0, oscille, tasse, jaillit, part, bat, trace } = animateur(s, P[${ia}]);`,
			'\thalo(el);',
			'\tsol(el, SOL);',
			...run.map((p) => safe(`\t// ${p.n} · ${s2(p.debut / fiche.fps)} → ${s2(p.fin / fiche.fps)} s · « ${p.texte} »${p.motsForts.map((m) => ` · mot fort « ${m.texte} » ${s2(m.a)} → ${s2(m.z)}`).join('')}`)),
			'});',
			''
		].join('\n');
	});
	const imports = Object.entries(assets)
		.filter(([, names]) => names.length)
		.map(([file, names]) => `import { ${names.join(', ')} } from '../assets/${file}';`)
		.join('\n');
	return fill(tpl, {
		LANG: lang,
		TITLE: `${fiche.nom} · séquence`,
		NOM: fiche.nom,
		ZONE: `${Math.round(fiche.zoneMots.haut * k)}–${Math.round(fiche.zoneMots.bas * k)}`,
		// < as <: no « </script> » in the fiche can close its tag.
		FICHE: JSON.stringify(fiche).replace(/</g, '\\u003c'),
		IMPORTS: imports,
		FORMAT: format,
		FPS: fiche.fps,
		BARS: fiche.bars,
		SOL: Math.round(floor * k),
		SCENES: scenes.join('\n')
	});
}

export default async function (_cmd, a) {
	if (a.help || !a._[0]) return console.log(HELP);
	const root = resolve(a._[0]);
	if (a.fiche === true) throw new Error('donne le fichier de la fiche : --fiche fiches/<nom>.json.');
	const fiche = a.fiche ? JSON.parse(readFileSync(resolve(String(a.fiche)), 'utf8')) : null;
	const video = String(a.video ?? fiche?.nom ?? 'pub');
	for (const d of ['videos', 'assets/fonts', 'assets/img', 'captures', 'audio/music', 'audio/sfx', 'audio/voix', 'render', 'exports']) await mkdir(join(root, d), { recursive: true });
	for (const f of ['theme.css', 'brief.md']) if (!existsSync(join(root, f))) await cp(join(SKILL, 'template', f), join(root, f));
	// The sequences wear the palette of their video; a theme already in it keeps its own adjustments.
	const pal = fiche?.style?.palette;
	if (pal) {
		const css = await readFile(join(root, 'theme.css'), 'utf8');
		if (paletteDuTheme(css) !== pal) await writeFile(join(root, 'theme.css'), themeDe(css, pal));
	}
	// And its font, copied by « refonte-youtube sequence <nom> fiche », as long as the theme names none.
	const { police, fichier_police: fonte } = fiche?.style ?? {};
	if (police && fonte && existsSync(join(root, fonte))) {
		const css = await readFile(join(root, 'theme.css'), 'utf8');
		const own = css.replace(/(--font-(?:display|text):\s*)system-ui;/g, (_, k) => `${k}'${police}';`);
		if (own !== css) await writeFile(join(root, 'theme.css'), `@font-face { font-family: '${police}'; src: url('${fonte}'); font-weight: 100 900; }\n${own}`);
	}
	if (!existsSync(join(root, '.gitignore'))) await writeFile(join(root, '.gitignore'), 'render/\n');
	const file = join(root, 'videos', `${video}.html`);
	if (existsSync(file)) console.log(`  videos/${video}.html existe déjà : laissée telle quelle.`);
	else if (fiche) {
		const tpl = await readFile(join(SKILL, 'template', 'videos', 'sequence.html'), 'utf8');
		const assets = {};
		for (const f of ['personnages.js', 'objets.js']) if (existsSync(join(root, 'assets', f))) assets[f] = exportsOf(readFileSync(join(root, 'assets', f), 'utf8')).map((e) => e.name);
		await writeFile(file, squelette(tpl, fiche, { lang: String(a.lang ?? 'fr'), assets }));
	} else {
		const tpl = await readFile(join(SKILL, 'template', 'videos', 'video.html'), 'utf8');
		await writeFile(file, fill(tpl, { LANG: a.lang ?? 'fr', TITLE: `${video} · pub`, FORMAT: a.format ?? '9:16', BARS: num(a.bars, 15) }));
	}
	console.log(`  projet prêt : ${root}\n  vidéo : videos/${video}.html\n  Lance les commandes pub-video depuis ce dossier.`);
}
