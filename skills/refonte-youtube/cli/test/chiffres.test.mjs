// The numbers of the subtitles: digits where a reader expects them, letters elsewhere.
import test from 'node:test';
import assert from 'node:assert/strict';
import { enChiffres, valeur } from '../lib/chiffres.mjs';
import { motsPonctues, sousTitres } from '../lib/srt.mjs';
import { wordsOf } from '../lib/util.mjs';

const lu = (t) => {
	const out = enChiffres(motsPonctues(t));
	assert.equal(out.reduce((s, x) => s + x.n, 0), wordsOf(t).length, `every word of « ${t} » counted once`);
	return out.map((x) => x.text).join(' ').replace(/\u00a0/g, ' ');
};

test('valeur: whole numbers only', () => {
	const cases = { 'vingt et un': 21, 'soixante et onze': 71, 'quatre-vingts': 80, 'quatre-vingt-dix-neuf': 99, 'deux cents': 200, 'trois cent mille': 300000, 'deux mille vingt-sept': 2027, 'mille neuf cent quatre-vingt-quatre': 1984 };
	for (const [t, n] of Object.entries(cases)) assert.equal(valeur(t), n, t);
	for (const t of ['vingt et deux', 'dix vingt', 'un mille', 'vingtième', 'chat']) assert.equal(valeur(t), null, t);
});

test('enChiffres: hours, dates, versions, names, units', () => {
	const cases = {
		'Dix-huit heures cinquante. La pizzeria ouvre dans dix minutes.': '18 h 50. La pizzeria ouvre dans 10 minutes.',
		'Réunion lundi, sept heures du matin.': 'Réunion lundi, 7 heures du matin.',
		'Neuf heures cinq !': '9 h 05 !',
		"Jusqu'au deux janvier deux mille vingt-sept.": "Jusqu'au 2 janvier 2027.",
		'Le premier mai, et le premier essai.': 'Le 1er mai, et le premier essai.',
		'Avec Pro cent ou Pro deux cents, sur macOS vingt-six.': 'Avec Pro 100 ou Pro 200, sur macOS 26.',
		'Opus cinq point six, version deux point un point deux.': 'Opus 5.6, version 2.1.2.',
		'Trois virgule zéro cinq pour cent, en trois D.': '3,05 %, en 3D.',
		'Il crée Jean deux, le numéro un.': 'Il crée Jean 2, le numéro 1.',
		"Moins d'onze euros ? Trois cent mille tokens.": "Moins d'11 euros ? 300 000 tokens.",
		'Compte cinq à dix minutes.': 'Compte 5 à 10 minutes.'
	};
	for (const [t, want] of Object.entries(cases)) assert.equal(lu(t), want);
});

test('enChiffres: small counts, idioms and articles stay in letters', () => {
	for (const t of ['Quatre missions, deux catastrophes, zéro pizza.', 'Une heure plus tôt, un robot.', 'Coupe-le en deux.', "T'as deux clics.", 'Mille fois par jour.', 'Un PC neuf.', 'Demande à Codex une ville.', 'Trois, vraiment.']) assert.equal(lu(t), t);
});

test('sousTitres: a number is timed on its words, and other languages are left alone', () => {
	const w = (t, a, z) => ({ t, a, z });
	const takes = { v: { words: [w('À', 0, 0.1), w('dix-huit', 0.1, 0.6), w('heures', 0.6, 0.9), w('cinquante.', 0.9, 1.5), w('Rien', 4, 4.4), w('du', 4.4, 4.5), w('tout.', 4.5, 5.2)] } };
	const cues = sousTitres([{ line: { text: 'À dix-huit heures cinquante. Rien du tout.' }, voice: { id: 'v', at: 0, dur: 5.2 } }], takes);
	assert.deepEqual(cues.map((c) => [c.a, c.text.replace(/\u00a0/g, ' ')]), [[0, 'À 18 h 50.'], [4, 'Rien du tout.']]);
	assert.equal(sousTitres([{ line: { text: 'It costs six cents.' }, voice: { id: 'x', at: 0, dur: 2 } }], {}, 'en')[0].text, 'It costs six cents.');
});
