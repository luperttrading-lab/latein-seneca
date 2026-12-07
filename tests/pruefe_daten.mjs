// Prüft daten.js mit derselben Prüfung, die App und Werkstatt nutzen.  Aufruf: node tests/pruefe_daten.mjs
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const lies = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const ctx = {};
vm.runInNewContext(lies('pruefung.js') + '\n' + lies('daten.js') + '\nthis.TEXTE = TEXTE;', ctx);

const fehler = ctx.TEXTE.flatMap(t => ctx.Pruefung.pruefeText(t).map(f => `${t.id} · ${f}`));
const n = (f) => ctx.TEXTE.reduce((m, t) => m + t.saetze.reduce((k, s) => k + f(s), 0), 0);
// Erklär-Verzeichnis (begriffe.js): Pflichtfelder, Muster gültig, Verweise vorhanden, nur <i> und <b> als Auszeichnung
vm.runInNewContext(lies('begriffe.js') + '\nthis.BEGRIFFE = BEGRIFFE;', ctx);
for (const [k, b] of Object.entries(ctx.BEGRIFFE)) {
  for (const f of ['t', 'e', 'b', 'w']) if (typeof b[f] !== 'string' || !b[f].trim()) fehler.push(`Begriff ${k}: Feld ${f} fehlt`);
  if (!Array.isArray(b.m) || !b.m.length) fehler.push(`Begriff ${k}: keine Muster`);
  for (const m of b.m || []) { try { new RegExp(m, 'u'); if (/\((?!\?)/.test(m.replace(/\\\(/g, ''))) fehler.push(`Begriff ${k}: Muster mit Gruppe: ${m}`); } catch (e) { fehler.push(`Begriff ${k}: Muster ungültig: ${m}`); } }
  for (const v of b.v || []) if (!ctx.BEGRIFFE[v]) fehler.push(`Begriff ${k}: Verweis auf unbekannten Begriff ${v}`);
  for (const f of ['t', 'e', 'b', 'w']) for (const tag of String(b[f]).match(/<\/?([a-z]+)/g) || []) if (!/^<\/?[ib]$/.test(tag)) fehler.push(`Begriff ${k}: Auszeichnung ${tag} in ${f}`);
}
// Vor dem Übersetzen-Schritt keine deutsche Übersetzung von Satzteilen (Regel in pruefung.js)
for (const t of ctx.TEXTE) for (const s of t.saetze) fehler.push(...ctx.Pruefung.vorabUebersetzt(s));
if (fehler.length) { console.log(fehler.join('\n')); process.exit(1); }
console.log(`ok: ${n(() => 1)} Sätze, ${n(s => s.w.filter(x => !x.p).length)} Wörter, ${n(s => s.schritte.length)} Schritte, ${Object.keys(ctx.BEGRIFFE).length} Fachbegriffe`);
