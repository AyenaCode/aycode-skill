// refonte-youtube sequence: fiche from a small project, keyword band, cut and measures on a synthetic export.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { motZone } from '../lib/ass.mjs';
import { loadScript } from '../lib/script.mjs';
import { buildTimeline, loadMots } from '../lib/timeline.mjs';
import sequence, { addJob, assetIndex, baseOf, BANDE_SOUS_TITRES, cutAndMeasure, cutArgs, defects, ficheData, ficheText, ficheVerticale, freezes, lockHolder, noteBrief, runQueue, statusLines } from '../lib/sequence.mjs';
import { ffmpeg } from '../lib/util.mjs';

const STYLE = { police: 'Montserrat ExtraBold', accent: '#FFD60A', texte: '#FFFFFF', texte_sur_accent: '#111111', fond: '#0B0C10', majuscules: true, position_mots: 'bas' };
const CFG = { nom: 't', langue: 'fr', source: null, sortie: { largeur: 1920, hauteur: 1080, fps: 30 }, voix: { profil: 'p', tempo: 1, avance: 0.08, pause: 0.35, pause_chapitre: 0.6 }, style: STYLE, bruitages: {} };

// A project with three parts of « seq » (1 → 2 chained, an image, then 3), another sequence after it, and one whose
// name only starts like it. Voice takes and their transcribed words are given, so no estimate is involved.
function project(root = mkdtempSync(join(tmpdir(), 'refonte-seq-'))) {
	mkdirSync(root, { recursive: true });
	const takes = {
		a: ['Un deux trois quatre.', 1.5, [['Un', 0], ['deux', 0.3], ['trois', 0.6], ['quatre.', 0.9]]],
		b: ['Cinq six.', 1.0, [['Cinq', 0], ['six.', 0.4]]],
		c: ['Sept huit.', 1.2, [['Sept', 0], ['huit.', 0.5]]],
		d: ['Neuf.', 0.8, [['Neuf.', 0]]],
		e: ['Dix.', 0.8, [['Dix.', 0]]]
	};
	writeFileSync(join(root, 'refonte.json'), JSON.stringify(CFG));
	writeFileSync(
		join(root, 'script.md'),
		['# Intro', '[carton "Titre" 2s]', '[motion seq-1] Un *deux trois* quatre.', '[motion seq-2] Cinq six.', '[image images/x.png 1s]', '[motion seq-3] Sept *huit*.', '[motion autre-1] Neuf.', '[motion seq-bis-1] Dix.'].join('\n')
	);
	mkdirSync(join(root, 'voix'));
	mkdirSync(join(root, 'work'));
	const voix = { takes: {}, choix: {} };
	const mots = { takes: {} };
	for (const [id, [text, duration, words]] of Object.entries(takes)) {
		voix.takes[id] = { text, file: `voix/${id}.wav`, duration };
		voix.choix[`p|1|${text}`] = id;
		mots.takes[id] = { words: words.map(([t, a]) => ({ t, a })) };
	}
	writeFileSync(join(root, 'voix', 'voix.json'), JSON.stringify(voix));
	writeFileSync(join(root, 'work', 'mots.json'), JSON.stringify(mots));
	return root;
}

async function fiche(root, nom = 'seq') {
	const { lines } = loadScript(root);
	const tl = await buildTimeline(root, CFG, lines, { estimate: true });
	const mots = loadMots(root);
	return ficheData(CFG, tl, nom, (it) => mots.takes[it.voice?.id]?.words ?? []);
}

test('fiche: boundaries, neighbours and coupes franches of the parts', async () => {
	const root = project();
	try {
		const f = await fiche(root);
		// Slots: 0.08 + voice + 0.35 s → 58, 43 and 49 frames at 30 fps.
		assert.deepEqual(f.parties.map((p) => [p.n, p.debut, p.fin]), [[1, 0, 58], [2, 58, 101], [3, 101, 150]]);
		assert.equal(f.images, 150);
		assert.equal(f.duree, 5);
		assert.equal(f.bars, 3);
		assert.deepEqual(f.parties.map((p) => [p.avant, p.apres, p.coupeFranche]), [
			['carton « Titre »', 'seq-2', false],
			['seq-1', 'image images/x.png', true],
			['image images/x.png', 'motion autre-1', true]
		]);
		assert.ok(f.parties.every((p) => !p.estime));
	} finally {
		rmSync(root, { recursive: true });
	}
});

test('fiche: words and keyword windows in seconds of the sequence', async () => {
	const root = project();
	try {
		const [p1, p2, p3] = (await fiche(root)).parties;
		// The voice starts 0.08 s into the part; the last word ends with the take.
		assert.deepEqual(p1.mots, [
			{ t: 'Un', a: 0.08, z: 0.38 },
			{ t: 'deux', a: 0.38, z: 0.68 },
			{ t: 'trois', a: 0.68, z: 0.98 },
			{ t: 'quatre.', a: 0.98, z: 1.58 }
		]);
		assert.equal(p2.mots[0].a, 2.01);
		// « deux trois » is held 0.3 s past its line: cut at the end of part 1, and again in the chained part 2.
		assert.deepEqual(p1.motsForts.map((m) => [m.texte, m.a, m.z]), [['deux trois', 0.38, 1.93]]);
		assert.deepEqual(p2.motsForts.map((m) => [m.texte, m.a, m.z]), [['deux trois', 1.93, 2.23]]);
		// « huit » would run 0.3 s past part 3: cut at its coupe franche.
		assert.deepEqual(p3.motsForts.map((m) => [m.texte, m.a, m.z]), [['huit', 3.95, 5]]);
	} finally {
		rmSync(root, { recursive: true });
	}
});

test('fiche: the short text holds the numbers an agent needs', async () => {
	const root = project();
	try {
		const f = await fiche(root);
		const text = ficheText(f, 'Objets réutilisables : assets/x.js (a)');
		assert.match(text, /150 images \(5\.00 s\) · setup : bpm 120, bars 3/);
		assert.match(text, /Partie 2 \(r3\) · images 58 → 101 · 1\.93 → 3\.37 s · avant : seq-1 · coupe franche, puis image images\/x\.png/);
		assert.match(text, /mots : Un@0\.08 deux@0\.38/);
		assert.match(text, /mot fort « huit » 3\.95 → 5\.00/);
		assert.ok(text.endsWith('Objets réutilisables : assets/x.js (a)'));
	} finally {
		rmSync(root, { recursive: true });
	}
});

test('fiche: an unknown, a misordered or an estimated sequence', async () => {
	const root = project();
	try {
		await assert.rejects(fiche(root, 'rien'), /aucune réplique \[motion rien-1\]/);
		// « seq-bis-1 » is not a part of « seq », but a sequence of its own.
		assert.deepEqual((await fiche(root, 'seq-bis')).parties.map((p) => p.n), [1]);
		writeFileSync(join(root, 'script.md'), '[motion seq-2] Cinq six.\n[motion seq-1] Un deux trois quatre.\n');
		await assert.rejects(fiche(root), /ne se suivent pas.*2, 1/);
		writeFileSync(join(root, 'script.md'), '[motion seq-1] Une phrase sans prise de voix.\n');
		assert.equal((await fiche(root)).parties[0].estime, true);
	} finally {
		rmSync(root, { recursive: true });
	}
});

test('assetIndex: the exports of assets/*.js, objets.js with what each object is', () => {
	const motion = mkdtempSync(join(tmpdir(), 'refonte-assets-'));
	try {
		assert.equal(assetIndex(motion), '');
		mkdirSync(join(motion, 'assets'));
		writeFileSync(join(motion, 'assets', 'personnages.js'), '// Coco au repos.\nexport const coco = 1;\nexport function poser() {}\n');
		writeFileSync(join(motion, 'assets', 'objets.js'), "// La caisse à outils qui s'ouvre.\nexport const caisse = 1;\nexport const table = 2;\n");
		writeFileSync(join(motion, 'assets', 'notes.txt'), 'export const x = 1;\n');
		assert.equal(assetIndex(motion), "Objets réutilisables : assets/objets.js : caisse (La caisse à outils qui s'ouvre.), table · assets/personnages.js : coco, poser");
	} finally {
		rmSync(motion, { recursive: true });
	}
});

test('motZone: holds the keyword box libass draws, pop-in included', () => {
	// Boxes measured on libass renders of the Mot style (Montserrat ExtraBold), at 106 % (the pop-in peak).
	const measured = [
		[1080, 'bas', 'WORKFLOW', 886, 1005],
		[1080, 'bas', 'UNE LIMITE TRES LONGUE ICI DEUX LIGNES', 810, 1005],
		[1080, 'haut', 'WORKFLOW', 78, 197],
		[1080, 'haut', 'UNE LIMITE TRES LONGUE ICI DEUX LIGNES', 78, 275],
		[1080, 'centre', 'WORKFLOW', 482, 601],
		[1080, 'centre', 'UNE LIMITE TRES LONGUE ICI DEUX LIGNES', 444, 640],
		[720, 'bas', 'WORKFLOW', 590, 671],
		[720, 'haut', 'UNE LIMITE TRES LONGUE ICI DEUX LIGNES', 52, 185]
	];
	for (const [H, pos, text, top, bottom] of measured) {
		const z = motZone({ ...CFG, style: { ...STYLE, position_mots: pos } }, (H * 16) / 9, H, text);
		assert.ok(z.haut <= top && z.bas >= bottom, `${H} ${pos} ${text}: ${z.haut}–${z.bas} must hold ${top}–${bottom}`);
		assert.ok(top - z.haut <= 20 && z.bas - bottom <= 20, `${H} ${pos} ${text}: ${z.haut}–${z.bas} too wide for ${top}–${bottom}`);
	}
});

test('cutArgs: frames by number, sound on whole AAC frames inside the picture', () => {
	const args = cutArgs('in.mp4', 'out.mp4', 163, 159, 30, 48000).join(' ');
	assert.match(args, /select='between\(n,163,321\)',setpts=N\/30\/TB/);
	// 163 frames = 260 800 samples; 159 frames = 254 400 samples → 248 whole AAC frames = 253 952.
	assert.match(args, /atrim=start_sample=260800:end_sample=514752,asetpts=N\/SR\/TB,afade=t=in:d=0\.004,afade=t=out:st=5\.286667:d=0\.004/);
	assert.match(args, /-frames:v 159 -r 30 /);
});

test('freezes: runs with and without an end line', () => {
	const text = 'frame:1\nlavfi.freezedetect.freeze_start=1.2\nlavfi.freezedetect.freeze_duration=2\nlavfi.freezedetect.freeze_end=3.2\nlavfi.freezedetect.freeze_start=5.5\n';
	assert.deepEqual(freezes(text, 8), [[1.2, 3.2], [5.5, 8]]);
	assert.deepEqual(freezes('', 8), []);
});

test('defects: each measure against its threshold', () => {
	const f = { nom: 's', fps: 30, parties: [{ n: 1, debut: 0, fin: 60, coupeFranche: false }, { n: 2, debut: 60, fin: 150, coupeFranche: true }] };
	const ok = { images: 60, peak: -3, fin: null, gels: [] };
	assert.deepEqual(defects(f, [ok, { ...ok, images: 90, fin: -60 }]), []);
	const found = defects(f, [{ ...ok, images: 59, peak: -Infinity, gels: [[1, 1.4]] }, { images: 90, peak: -0.5, fin: -20, gels: [[3, 5]] }]);
	assert.deepEqual(found.map((d) => [d.partie, d.t, d.cause.split(' ').slice(0, 3).join(' ')]), [
		['s-1', 0, '59 images au'],
		['s-1', 0, 'partie muette (aucun'],
		['s-2', 2, 'crête à -0,5'],
		['s-2', 4.98, 'son coupé à'],
		['s-2', 3, 'image figée 2,0']
	]);
	// A frozen run is counted inside each part: 1 s at the end of part 1 and 0.8 s at the start of part 2 is no defect.
	assert.deepEqual(defects(f, [{ ...ok, gels: [[1, 2.8]] }, { ...ok, images: 90, fin: -60, gels: [[1, 2.8]] }]), []);
});

test('noteBrief: one line per sequence in « Séquences animées »', () => {
	const brief = '# Brief\n\n## Séquences animées\n\nTexte.\n\n### Séquences faites\n\n**accroche** …\n\n## Contrôles\n\nx\n';
	const once = noteBrief(brief, 'agent', '- **agent** — finie le 2026-11-29 : OK');
	assert.match(once, /\*\*accroche\*\* …\n- \*\*agent\*\* — finie le 2026-11-29 : OK\n\n## Contrôles/);
	const twice = noteBrief(once, 'agent', '- **agent** — finie le 2026-11-30 : 1 défaut(s)');
	assert.equal(twice.match(/\*\*agent\*\*/g).length, 1);
	assert.match(twice, /2026-11-30 : 1 défaut/);
	assert.equal(noteBrief('# Brief\n', 'x', '- **x** — finie'), '# Brief\n\n## Séquences animées\n\n- **x** — finie\n');
});

test('cutAndMeasure: frame-exact parts, silent part, sound cut at a coupe franche, frozen end', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'refonte-cut-'));
	try {
		// 4 s at 30 fps: moving for 2 s, then one frame held; silent until 1.7 s, then a tone to the end.
		const src = join(dir, 'export.mp4');
		await ffmpeg([
			'-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=30:d=4',
			'-f', 'lavfi', '-i', "aevalsrc='if(gt(t,1.7),0.3*sin(2*PI*440*t),0)':s=48000:d=4",
			'-filter_complex', '[0:v]trim=end_frame=60,setpts=N/30/TB[m];[0:v]trim=start_frame=60:end_frame=61,loop=loop=59:size=1,setpts=N/30/TB[s];[m][s]concat=n=2:v=1[v]',
			'-map', '[v]', '-map', '1:a', '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', '-c:a', 'aac', src
		]);
		const f = { nom: 's', fps: 30, images: 120, bars: 2, parties: [{ n: 1, debut: 0, fin: 50, coupeFranche: false }, { n: 2, debut: 50, fin: 120, coupeFranche: true }] };
		const m = await cutAndMeasure(f, src, dir);
		assert.deepEqual(m.map((x) => x.images), [50, 70]);
		assert.deepEqual(defects(f, m).map((d) => [d.partie, d.cause.split(' ')[0] + ' ' + d.cause.split(' ')[1]]), [
			['s-1', 'partie muette'],
			['s-2', 'son coupé'],
			['s-2', 'image figée']
		]);
		await assert.rejects(cutAndMeasure({ ...f, images: 121 }, src, dir), /fait 120 images, moins que les 121/);
	} finally {
		rmSync(dir, { recursive: true });
	}
});

test('render queue: jobs one at a time in order, results kept, a job queued meanwhile, a failure', async () => {
	const dir = join(mkdtempSync(join(tmpdir(), 'refonte-file-')), 'file');
	try {
		assert.deepEqual(statusLines(dir), ['Aucun rendu dans la file.']);
		// Queued in the same millisecond, they still run in the order they came: zèbre before agent.
		addJob(dir, 'zebre', '/p');
		addJob(dir, 'agent', '/p');
		const order = [];
		let running = 0;
		await runQueue(dir, async (job) => {
			assert.equal(running++, 0, 'one job at a time');
			assert.equal(lockHolder(dir), process.pid);
			order.push(job.nom);
			if (job.nom === 'zebre') addJob(dir, 'boutons', '/p');
			await new Promise((r) => setImmediate(r));
			running--;
			if (job.nom === 'boutons') throw new Error('pub-video build boutons a échoué :\ndétail');
			return [`OK ${job.nom} : 4 parties, 19,97 s`];
		});
		assert.deepEqual(order, ['zebre', 'agent', 'boutons']);
		assert.equal(existsSync(join(dir, 'verrou')), false);
		const lines = statusLines(dir);
		assert.equal(lines.length, 3);
		assert.match(lines[0], /^zebre : fait à \d\d:\d\d : OK zebre : 4 parties, 19,97 s$/);
		assert.match(lines[1], /^agent : fait à /);
		assert.match(lines[2], /^boutons : ÉCHEC à \d\d:\d\d : pub-video build boutons a échoué :$/);
	} finally {
		rmSync(dirname(dir), { recursive: true });
	}
});

test('render queue: a live runner keeps the lock, a dead one loses it', async () => {
	const dir = join(mkdtempSync(join(tmpdir(), 'refonte-file-')), 'file');
	try {
		addJob(dir, 'agent', '/p');
		// The lock of a live process (this one): another runner leaves the queue alone.
		writeFileSync(join(dir, 'verrou'), String(process.pid));
		await runQueue(dir, async () => assert.fail('the queue belongs to the live runner'));
		assert.match(statusLines(dir)[0], /^agent : en attente$/);
		// A pid above Linux's highest: its runner is gone, the lock is taken over.
		writeFileSync(join(dir, 'verrou'), String(2 ** 22 + 7));
		assert.equal(lockHolder(dir), null);
		await runQueue(dir, async () => ['OK agent']);
		assert.match(statusLines(dir)[0], /^agent : fait à /);
		assert.deepEqual(readdirSync(dir).filter((f) => !f.endsWith('.json')), []);
		// An empty lock is a runner writing its pid: held for 10 s, then taken as left by a dead runner.
		addJob(dir, 'fin', '/p');
		writeFileSync(join(dir, 'verrou'), '');
		assert.equal(lockHolder(dir), -1);
		await runQueue(dir, async () => assert.fail('the lock is being written'));
		utimesSync(join(dir, 'verrou'), new Date(Date.now() - 60000), new Date(Date.now() - 60000));
		assert.equal(lockHolder(dir), null);
		await runQueue(dir, async () => ['OK fin']);
		assert.match(statusLines(dir)[1], /^fin : fait à /);
	} finally {
		rmSync(dirname(dir), { recursive: true });
	}
});

test('render queue: statut shows the latest job of each sequence only', async () => {
	const dir = join(mkdtempSync(join(tmpdir(), 'refonte-file-')), 'file');
	try {
		addJob(dir, 'agent', '/p');
		addJob(dir, 'fin', '/p');
		await runQueue(dir, async (job) => (job.nom === 'agent' ? ['DÉFAUT 19,11 s (agent-3) : son coupé'] : ['OK fin']));
		addJob(dir, 'agent', '/p');
		// Queued again after a fix: its old DÉFAUT line gives way to the new job.
		const waiting = statusLines(dir);
		assert.equal(waiting.length, 2);
		assert.match(waiting[0], /^fin : fait à /);
		assert.equal(waiting[1], 'agent : en attente');
		await runQueue(dir, async () => ['OK agent : 4 parties, 19,97 s']);
		const lines = statusLines(dir);
		assert.equal(lines.length, 2);
		assert.match(lines[0], /^fin : fait à .* : OK fin$/);
		assert.match(lines[1], /^agent : fait à .* : OK agent : 4 parties, 19,97 s$/);
		assert.ok(lines.every((l) => !l.includes('DÉFAUT')));
	} finally {
		rmSync(dirname(dir), { recursive: true });
	}
});

test('vertical version: the name says it, the fiche keeps the parts on a 1080×1920 page', async () => {
	assert.equal(baseOf('seq-9x16'), 'seq');
	assert.equal(baseOf('seq'), null);
	assert.equal(baseOf('-9x16'), null);
	const root = project();
	try {
		const f = await fiche(root);
		const v = ficheVerticale(f);
		assert.equal(v.nom, 'seq-9x16');
		assert.deepEqual([v.largeur, v.hauteur], [1080, 1920]);
		assert.deepEqual(v.parties.map((p) => [p.n, p.debut, p.fin, p.texte, p.coupeFranche]), f.parties.map((p) => [p.n, p.debut, p.fin, p.texte, p.coupeFranche]));
		assert.deepEqual(v.parties.map((p) => p.mots), f.parties.map((p) => p.mots));
		assert.ok(f.parties.some((p) => p.motsForts.length), 'the 16:9 fiche has keywords');
		assert.ok(v.parties.every((p) => !p.motsForts.length));
		assert.deepEqual(v.zoneMots, BANDE_SOUS_TITRES);
		assert.deepEqual([v.images, v.duree, v.bars, v.fps], [f.images, f.duree, f.bars, f.fps]);
	} finally {
		rmSync(root, { recursive: true });
	}
});

test('vertical version: fiche found in the -motion folder beside the project, refonte.json left as it is', async () => {
	const parent = mkdtempSync(join(tmpdir(), 'refonte-9x16-'));
	const cwd = process.cwd();
	const log = console.log;
	try {
		const root = project(join(parent, 'demo-youtube'));
		const motion = join(parent, 'demo-motion');
		const other = join(parent, 'autre-motion');
		for (const m of [motion, other]) {
			mkdirSync(join(m, 'videos'), { recursive: true });
			writeFileSync(join(m, 'theme.css'), '');
		}
		const before = readFileSync(join(root, 'refonte.json'), 'utf8');
		process.chdir(root);
		console.log = () => {};
		await sequence('sequence', { _: ['seq-9x16', 'fiche'] });
		const v = JSON.parse(readFileSync(join(motion, 'fiches', 'seq-9x16.json'), 'utf8'));
		assert.equal(v.nom, 'seq-9x16');
		assert.deepEqual(v.parties.map((p) => p.fin), [58, 101, 150]);
		// --motion for a vertical version is used, not kept.
		await sequence('sequence', { _: ['seq-9x16', 'fiche'], motion: other });
		assert.ok(existsSync(join(other, 'fiches', 'seq-9x16.json')));
		assert.equal(readFileSync(join(root, 'refonte.json'), 'utf8'), before);
		// The sequence itself still keeps its --motion in refonte.json, as before.
		await sequence('sequence', { _: ['seq', 'fiche'], motion: other });
		assert.equal(JSON.parse(readFileSync(join(root, 'refonte.json'), 'utf8')).motion.projet, '../autre-motion');
	} finally {
		console.log = log;
		process.chdir(cwd);
		rmSync(parent, { recursive: true });
	}
});

test('vertical version: the queue runner finds a motion project given with --motion, never kept in refonte.json', async () => {
	const parent = mkdtempSync(join(tmpdir(), 'refonte-file-'));
	const cwd = process.cwd();
	const log = console.log;
	try {
		const root = join(parent, 'demo-youtube');
		const other = join(parent, 'ailleurs');
		mkdirSync(root, { recursive: true });
		writeFileSync(join(root, 'refonte.json'), JSON.stringify({ nom: 'demo' }));
		mkdirSync(join(other, 'videos'), { recursive: true });
		writeFileSync(join(other, 'theme.css'), '');
		const q = join(other, 'render', 'file');
		addJob(q, 'seq-9x16', root);
		process.chdir(root);
		console.log = () => {};
		await sequence('sequence', { _: ['file'], motion: other });
		const [job] = readdirSync(q).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(q, f), 'utf8')));
		// The job reaches finir, which asks for the fiche: the motion project was found.
		assert.equal(job.etat, 'échec');
		assert.match(job.erreur, /pas de fiche pour seq-9x16/);
		assert.equal(readFileSync(join(root, 'refonte.json'), 'utf8'), JSON.stringify({ nom: 'demo' }));
	} finally {
		console.log = log;
		process.chdir(cwd);
		rmSync(parent, { recursive: true });
	}
});

test('render queue: statut with --motion reads that queue and leaves refonte.json as it is', async () => {
	const parent = mkdtempSync(join(tmpdir(), 'refonte-statut-'));
	const cwd = process.cwd();
	const log = console.log;
	const out = [];
	try {
		const root = join(parent, 'demo-youtube');
		const other = join(parent, 'ailleurs');
		mkdirSync(root, { recursive: true });
		writeFileSync(join(root, 'refonte.json'), JSON.stringify({ nom: 'demo' }));
		mkdirSync(join(other, 'videos'), { recursive: true });
		writeFileSync(join(other, 'theme.css'), '');
		addJob(join(other, 'render', 'file'), 'seq-9x16', root);
		process.chdir(root);
		console.log = (m) => out.push(m);
		await sequence('sequence', { _: ['statut'], motion: other });
		assert.match(out.join('\n'), /seq-9x16/);
		assert.equal(readFileSync(join(root, 'refonte.json'), 'utf8'), JSON.stringify({ nom: 'demo' }));
	} finally {
		console.log = log;
		process.chdir(cwd);
		rmSync(parent, { recursive: true });
	}
});
