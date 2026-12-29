// French numbers, written out in the script for the voice, back in digits for the reader of the subtitles:
// « dix-huit heures cinquante » → 18 h 50, « deux janvier deux mille vingt-sept » → 2 janvier 2027.
// From ten up, always. Below ten, only where a digit is expected (unit, date, version, name): « deux amis » stays.
const NBSP = '\u00a0';
const ONES = 'zéro un deux trois quatre cinq six sept huit neuf dix onze douze treize quatorze quinze seize dix-sept dix-huit dix-neuf'.split(' ');
const TENS = { 20: 'vingt', 30: 'trente', 40: 'quarante', 50: 'cinquante', 60: 'soixante' };

// Every spelling of 0 to 999, without the plural marks.
const NAMES = new Map(ONES.map((w, n) => [w, n]));
for (const [t, w] of Object.entries(TENS)) {
	const last = t === '60' ? 19 : 9;
	NAMES.set(w, +t);
	for (let k = 1; k <= last; k++) NAMES.set(`${w}-${ONES[k]}`, +t + k);
	for (const k of last > 9 ? [1, 11] : [1]) NAMES.set(`${w}-et-${ONES[k]}`, +t + k);
}
for (let k = 0; k <= 19; k++) NAMES.set(k ? `quatre-vingt-${ONES[k]}` : 'quatre-vingt', 80 + k);
for (const [w, n] of [...NAMES].filter(([, n]) => n > 0)) for (let c = 1; c <= 9; c++) NAMES.set(`${c > 1 ? `${ONES[c]}-` : ''}cent-${w}`, 100 * c + n);
for (let c = 1; c <= 9; c++) NAMES.set(`${c > 1 ? `${ONES[c]}-` : ''}cent`, 100 * c);

// The value of a whole expression (« deux mille vingt-sept »), null when it is not one number.
export function valeur(text) {
	const s = text.toLowerCase().replace(/[\s\u00a0]+/g, '-').replace(/\b(cent|vingt)s\b/g, '$1').replace(/(^|-)une$/, '$1un').replace(/^zero$/, 'zéro');
	if (NAMES.has(s)) return NAMES.get(s);
	const m = /^(?:(.+)-)?mille(?:-(.+))?$/.exec(s);
	if (!m) return null;
	const [k, r] = [m[1] ? NAMES.get(m[1]) : 1, m[2] ? NAMES.get(m[2]) : 0];
	return k === undefined || r === undefined || (m[1] && k < 2) || (m[2] && !r) ? null : k * 1000 + r;
}

const MONTHS = /^(janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre)$/i;
const UNITS = /^(heures?|minutes?|secondes?|euros?|dollars?|centimes?|millions?|milliards?|degrés?|kilos?|kilomètres?|mètres?|gigas?|pixels?)$/i;
const LABELS = /^(numéro|version|chapitre|étape|épisode|niveau|page|minute)$/i;
const written = (n) => (n < 10000 ? String(n) : String(n).replace(/\B(?=(\d{3})+$)/g, NBSP));

// A word as { lead, core, tail }: opening marks and elision, the word, the marks after it.
function split(word) {
	const [, lead, core, tail] = /^([^\p{L}\p{N}]*(?:(?:[cdjlmnst]|qu|jusqu|lorsqu|puisqu)['’](?=\p{L}))?)(.*?)([^\p{L}\p{N}]*)$/isu.exec(word);
	return { lead, core, tail };
}

// words: those of a line, with their marks. Returns [{ text, n }], n the number of words each text stands for.
export function enChiffres(words) {
	const W = words.map(split);
	// Words i to j - 1 as one expression: no mark inside it.
	const joined = (i, j) => {
		for (let k = i; k < j; k++) if (!W[k]?.core || (k > i && W[k].lead) || (k < j - 1 && W[k].tail)) return null;
		return W.slice(i, j).map((w) => w.core).join(' ');
	};
	// The longest number starting at i: { n, j }.
	const number = (i) => {
		for (let j = Math.min(W.length, i + 9); j > i; j--) {
			const text = joined(i, j);
			const n = text === null ? null : valeur(text);
			if (n !== null) return { n, j };
		}
		return null;
	};
	// The word at j when it carries on from the one before it, without a mark between them.
	const after = (j) => (j < W.length && !W[j - 1].tail && !W[j].lead ? W[j].core : '');
	// A name before it: « Pro deux cents », « Jean deux », « GPT cinq ». A capital opening a sentence is not one;
	// « à Codex une ville » and « un PC neuf » are no numbers.
	const named = (i, n) => {
		const p = i > 0 && !W[i - 1].tail && !W[i].lead ? W[i - 1].core : '';
		if (LABELS.test(p)) return true;
		if (n === 1 || n === 9) return false;
		if (/\p{L}\p{Lu}/u.test(p)) return true;
		return /^\p{Lu}/u.test(p) && !W[i - 1].lead && i > 1 && !/[.!?…:]/.test(W[i - 2].tail);
	};

	const out = [];
	for (let i = 0; i < W.length; ) {
		const plain = { text: words[i], n: 1, small: null };
		if (/^premier$/i.test(W[i].core) && MONTHS.test(after(i + 1))) {
			out.push({ text: `${W[i].lead}1er${NBSP}${W[i + 1].core}${W[i + 1].tail}`, n: 2 });
			i += 2;
			continue;
		}
		const found = number(i);
		if (!found) {
			out.push(plain);
			i++;
			continue;
		}
		let { n, j } = found;
		let text = written(n);
		let sure = n >= 10 && !(n === 1000 && j === i + 1);
		// « cinq point six », « trois virgule zéro cinq »
		for (let sep; (sep = { virgule: ',', point: '.' }[after(j).toLowerCase()]) && after(j + 1); ) {
			let zeros = '';
			let k = j + 1;
			while (/^zéro$/i.test(after(k)) && number(k + 1) && after(k + 1)) (zeros += '0'), k++;
			const dec = number(k);
			if (!dec) break;
			[text, j, sure] = [`${text}${sep}${zeros}${dec.n}`, dec.j, true];
		}
		const next = after(j);
		if (/^heures?$/i.test(next) && n <= 24) {
			const min = after(j + 1) ? number(j + 1) : null;
			if (min && min.n > 1 && min.n < 60) [text, j, sure] = [`${n}${NBSP}h${NBSP}${String(min.n).padStart(2, '0')}`, min.j, true];
			else if (n > 1) sure = true;
		} else if (/^pour$/i.test(next) && /^cent$/i.test(after(j + 1))) [text, j, sure] = [`${text}${NBSP}%`, j + 2, true];
		else if (next === 'D' && n < 10) [text, j, sure] = [`${text}D`, j + 1, true];
		else if (MONTHS.test(next) || (n > 1 && UNITS.test(next)) || named(i, n)) sure = true;
		// A unit stays on the line of its number.
		if (sure && j === found.j && (MONTHS.test(next) || UNITS.test(next))) [text, j] = [`${text}${NBSP}${next}`, j + 1];
		if (sure) out.push({ text: `${W[i].lead}${text}${W[j - 1].tail}`, n: j - i });
		else if (j === i + 1) out.push({ ...plain, small: n > 1 ? `${W[i].lead}${text}${W[i].tail}` : null });
		else for (let k = i; k < j; k++) out.push({ text: words[k], n: 1 });
		i = j;
	}
	// « cinq à dix minutes »: both ends of a range are written the same way.
	const digit = (t) => t && /^\P{L}*\d/u.test(t.text);
	out.forEach((t, i) => {
		const range = (k) => /^(à|ou|sur)$/i.test(out[k]?.text ?? '');
		if (t.small && ((range(i + 1) && digit(out[i + 2])) || (range(i - 1) && digit(out[i - 2])))) t.text = t.small;
	});
	return out.map(({ text, n }) => ({ text, n }));
}
