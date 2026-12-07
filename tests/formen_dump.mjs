// Gibt alle Formentabellen als JSON aus – für tests/formen_collatinus.py (Prüfung gegen Collatinus).
// Wörter: alle Wörterbuchzeilen aus daten.js und eine Liste typischer Schulwörter je Klasse.
import { readFileSync } from 'node:fs';
const wurzel = new URL('../', import.meta.url);
const lade = (datei, name) => new Function(readFileSync(new URL(datei, wurzel), 'utf8') + `;return ${name}`)();
const FORMEN = lade('formen.js', 'FORMEN'), TEXTE = lade('daten.js', 'TEXTE');
const SCHULE = [
  'rosa, rosae f.', 'incola, incolae m.', 'murus, muri m.', 'puer, pueri m.', 'ager, agri m.', 'filius, filii m.', 'donum, doni n.',
  'consul, consulis m.', 'corpus, corporis n.', 'nomen, nominis n.', 'mare, maris n.', 'animal, animalis n.', 'civis, civis m.',
  'urbs, urbis f.', 'nox, noctis f.', 'mens, mentis f.', 'pater, patris m.', 'canis, canis m.', 'homo, hominis m.', 'tempus, temporis n.',
  'manus, manus f.', 'cornu, cornus n.', 'res, rei f.', 'dies, diei m.', 'iter, itineris n.', 'rex, regis m.', 'virtus, virtutis f.',
  'castra, castrorum n.', 'divitiae, divitiarum f.',
  'bonus, bona, bonum', 'miser, misera, miserum', 'pulcher, pulchra, pulchrum', 'acer, acris, acre', 'omnis, omne', 'felix, felicis',
  'ingens, ingentis', 'vetus, veteris', 'melior, melius (Komparativ zu bonus)', 'solus, sola, solum', 'totus, tota, totum',
  'laudare, laudo, laudavi, laudatum', 'monere, moneo, monui, monitum', 'regere, rego, rexi, rectum', 'capere, capio, cepi, captum',
  'audire, audio, audivi, auditum', 'munire, munio, munivi, munitum', 'restituere, restituo, restitui, restitutum', 'ducere, duco, duxi, ductum',
  'dare, do, dedi, datum', 'hortari, hortor, hortatus sum (Deponens)', 'vereri, vereor, veritus sum (Deponens)', 'loqui, loquor, locutus sum (Deponens)',
  'pati, patior, passus sum (Deponens)', 'largiri, largior, largitus sum (Deponens)', 'ire, eo, ii, itum', 'redire, redeo, redii, reditum',
  'prodesse, prosum, profui', 'abesse, absum, afui', 'nolle, nolo, nolui', 'malle, malo, malui', 'auferre, aufero, abstuli, ablatum',
  'hic, haec, hoc', 'ille, illa, illud', 'ego', 'tu', 'se',
];
const lemmata = [...new Map([...TEXTE.flatMap(t => t.saetze.flatMap(s => s.w.filter(w => w.l).map(w => [w.l, w.f]))), ...SCHULE.map(l => [l, ''])]).entries()];
const aus = [];
for (const [l, f] of lemmata) {
  const e = FORMEN.baue(l, f);
  if (e) aus.push({ l, teile: FORMEN.zerlege(l).teile, art: e.art, zellen: e.seiten.flatMap(s => s.tabellen.flatMap(t => t.zeilen.flatMap(z => z.z.filter(Boolean).map(c => ({ f: c.f, m: c.m }))))) });
  else aus.push({ l, ohne: true });
}
process.stdout.write(JSON.stringify(aus));
