// Formentabellen (formen.js): handgetippte Muster aus der Schulgrammatik (nicht aus dem Code abgeleitet)
// und Markierung: Jedes flektierte Wort im Seneca-Text muss seine Form in der Tabelle wiederfinden.
import { readFileSync } from 'node:fs';
const wurzel = new URL('../', import.meta.url);
const lade = (datei, name) => new Function(readFileSync(new URL(datei, wurzel), 'utf8') + `;return ${name}`)();
const FORMEN = lade('formen.js', 'FORMEN'), TEXTE = lade('daten.js', 'TEXTE');
const fehler = [];
const pruefe = (ok, text) => { if (!ok) fehler.push(text); };

// Alle Zellen einer Tabelle als Liste [Seite, Genus, Titel, Zeile, Spalte, Form]
const zellen = e => e.seiten.flatMap(s => s.tabellen.flatMap(t => t.zeilen.flatMap(z => z.z.map((c, i) => c && [s.gruppe, s.genus, t.titel || '', z.l, t.spalten[i], c.f]).filter(Boolean))));
const finde = (e, gruppe, genus, titel, zeile, spalte) => zellen(e).find(x => x[0] === gruppe && x[1] === genus && x[2] === titel && x[3] === zeile && x[4] === spalte)?.[5];

// 1) Muster (Schulgrammatik): [Lemma, Seite, Genus, Tabellentitel, Zeile, Spalte, erwartete Form]
const MUSTER = [
  ['murus, muri m.', '', '', '', 'Abl.', 'Plural', 'muris'], ['murus, muri m.', '', '', '', 'Vok.', 'Singular', 'mure'],
  ['puer, pueri m.', '', '', '', 'Akk.', 'Plural', 'pueros'], ['ager, agri m.', '', '', '', 'Gen.', 'Singular', 'agri'],
  ['filius, filii m.', '', '', '', 'Vok.', 'Singular', 'fili'], ['donum, doni n.', '', '', '', 'Nom.', 'Plural', 'dona'],
  ['mens, mentis f.', '', '', '', 'Gen.', 'Plural', 'mentium'], ['nox, noctis f.', '', '', '', 'Gen.', 'Plural', 'noctium'],
  ['civis, civis m.', '', '', '', 'Gen.', 'Plural', 'civium'], ['pater, patris m.', '', '', '', 'Gen.', 'Plural', 'patrum'],
  ['consul, consulis m.', '', '', '', 'Akk.', 'Singular', 'consulem'], ['mare, maris n.', '', '', '', 'Abl.', 'Singular', 'mari'],
  ['mare, maris n.', '', '', '', 'Nom.', 'Plural', 'maria'], ['corpus, corporis n.', '', '', '', 'Akk.', 'Plural', 'corpora'],
  ['iter, itineris n.', '', '', '', 'Abl.', 'Singular', 'itinere'], ['manus, manus f.', '', '', '', 'Dat.', 'Singular', 'manui'],
  ['manus, manus f.', '', '', '', 'Gen.', 'Plural', 'manuum'], ['res, rei f.', '', '', '', 'Dat.', 'Plural', 'rebus'],
  ['rosa, rosae f.', '', '', '', 'Dat.', 'Plural', 'rosis'],
  ['bonus, bona, bonum', '', '', 'Plural', 'Gen.', 'f.', 'bonarum'], ['pulcher, pulchra, pulchrum', '', '', 'Singular', 'Akk.', 'm.', 'pulchrum'],
  ['acer, acris, acre', '', '', 'Singular', 'Abl.', 'm.', 'acri'], ['omnis, omne', '', '', 'Plural', 'Nom.', 'n.', 'omnia'],
  ['felix, felicis', '', '', 'Singular', 'Akk.', 'n.', 'felix'], ['vetus, veteris', '', '', 'Plural', 'Gen.', 'm.', 'veterum'],
  ['maior, maius', '', '', 'Singular', 'Akk.', 'n.', 'maius'], ['maior, maius', '', '', 'Plural', 'Nom.', 'n.', 'maiora'],
  ['solus, sola, solum', '', '', 'Singular', 'Gen.', 'f.', 'solius'],
  ['hic, haec, hoc', '', '', 'Plural', 'Nom.', 'n.', 'haec'], ['is, ea, id', '', '', 'Singular', 'Gen.', 'f.', 'eius'],
  ['qui, quae, quod', '', '', 'Plural', 'Dat.', 'm.', 'quibus'], ['ille, illa, illud', '', '', 'Singular', 'Dat.', 'f.', 'illi'],
  ['laudare, laudo, laudavi, laudatum', 'Imperfekt', 'Passiv', '', '3. Pl.', 'Konjunktiv', 'laudarentur'],
  ['laudare, laudo, laudavi, laudatum', 'Futur I', 'Aktiv', '', '2. Sg.', 'Indikativ', 'laudabis'],
  ['laudare, laudo, laudavi, laudatum', 'Perfekt', 'Passiv', '', '3. Pl.', 'Konjunktiv', 'laudati sint'],
  ['monere, moneo, monui, monitum', 'Präsens', 'Aktiv', '', '1. Sg.', 'Konjunktiv', 'moneam'],
  ['regere, rego, rexi, rectum', 'Futur I', 'Passiv', '', '2. Sg.', 'Indikativ', 'regeris'],
  ['regere, rego, rexi, rectum', 'Präsens', 'Passiv', '', '2. Sg.', 'Indikativ', 'regeris'],
  ['capere, capio, cepi, captum', 'Präsens', 'Aktiv', '', '3. Pl.', 'Indikativ', 'capiunt'],
  ['capere, capio, cepi, captum', 'Imperfekt', 'Aktiv', '', '1. Sg.', 'Konjunktiv', 'caperem'],
  ['audire, audio, audivi, auditum', 'Futur I', 'Aktiv', '', '3. Sg.', 'Indikativ', 'audiet'],
  ['munire, munio, munivi, munitum', 'Plusquamperfekt', 'Aktiv', '', '3. Pl.', 'Indikativ', 'muniverant'],
  ['munire, munio, munivi, munitum', 'Futur II', 'Aktiv', '', '1. Sg.', 'Indikativ', 'munivero'],
  ['ducere, duco, duxi, ductum', 'Präsens', 'Aktiv', 'Imperativ', '2. Sg.', 'Form', 'duc'],
  ['ferre, fero, tuli, latum', 'Präsens', 'Aktiv', '', '3. Sg.', 'Indikativ', 'fert'],
  ['ferre, fero, tuli, latum', 'Imperfekt', 'Aktiv', '', '3. Sg.', 'Konjunktiv', 'ferret'],
  ['esse, sum, fui', 'Imperfekt', '', '', '3. Sg.', 'Konjunktiv', 'esset'], ['posse, possum, potui', 'Präsens', '', '', '2. Pl.', 'Indikativ', 'potestis'],
  ['prodesse, prosum, profui', 'Präsens', '', '', '3. Sg.', 'Indikativ', 'prodest'], ['velle, volo, volui', 'Präsens', '', '', '3. Sg.', 'Indikativ', 'vult'],
  ['ire, eo, ii, itum', 'Präsens', '', '', '3. Pl.', 'Indikativ', 'eunt'], ['redire, redeo, redii, reditum', 'Perfekt', '', '', '2. Sg.', 'Indikativ', 'redisti'],
  ['fieri, fio, factus sum', 'Präsens', '', '', '3. Pl.', 'Indikativ', 'fiunt'],
  ['hortari, hortor, hortatus sum (Deponens)', 'Präsens', '', 'Imperativ', '2. Sg.', 'Form', 'hortare'],
  ['sequi, sequor, secutus sum (Deponens)', 'Präsens', '', '', '2. Sg.', 'Indikativ', 'sequeris'],
  ['pati, patior, passus sum (Deponens)', 'Präsens', '', '', '3. Pl.', 'Indikativ', 'patiuntur'],
  ['laudare, laudo, laudavi, laudatum', 'Nominalformen', '', 'Infinitive', 'Perfekt', 'Passiv', 'laudatum esse'],
  ['laudare, laudo, laudavi, laudatum', 'Nominalformen', '', 'Gerundium', 'Gen.', 'Form', 'laudandi'],
];
for (const [l, ...rest] of MUSTER) {
  const soll = rest.pop();
  const e = FORMEN.baue(l, '');
  const ist = e && finde(e, ...rest);
  pruefe(ist === soll, `Muster ${l} ${rest.filter(Boolean).join(' ')}: erwartet ${soll}, ist ${ist}`);
}

// 2) Keine Tabelle für unflektierte Wörter
for (const l of ['sed', 'ad (Präp. + Akk.)', 'hic (Adverb)', 'beate (Adverb zu beatus)', 'quo (Frageadverb)', 'non'])
  pruefe(FORMEN.baue(l, '') === null, `Tabelle für unflektiertes ${l}`);

// 3) Markierung: jedes Wort mit Tabelle findet seine Form, passend zur Bestimmung
let mitTabelle = 0;
for (const t of TEXTE) for (const s of t.saetze) for (const w of s.w) {
  if (!w.l) continue;
  const e = FORMEN.baue(w.l, w.f);
  if (!e) continue;
  mitTabelle++;
  const seite = FORMEN.markiere(e, w.t, w.f);
  const treffer = e.seiten.flatMap(x => x.tabellen.flatMap(tb => tb.zeilen.flatMap(z => z.z.filter(c => c && c.mark === 'treffer'))));
  pruefe(seite >= 0 && treffer.length >= 1, `Markierung fehlt: ${w.t} (${w.l} | ${w.f})`);
}
// murus: Abl. Pl. ist Treffer, Dat. Pl. nur gleich lautend
{
  const e = FORMEN.baue('murus, muri m.', 'Abl. Pl.'); FORMEN.markiere(e, 'muris', 'Abl. Pl.');
  const z = e.seiten[0].tabellen[0].zeilen;
  pruefe(z[4].z[1].mark === 'treffer' && z[2].z[1].mark === 'gleich', 'murus: Abl./Dat. Pl. falsch markiert');
}

if (fehler.length) { console.log(fehler.join('\n')); process.exit(1); }
console.log(`ok: Formentabellen – ${MUSTER.length} Muster, ${mitTabelle} Wörter im Text markiert`);
