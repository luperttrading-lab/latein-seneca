// „Lektionen rüber“: kopiert die verschlüsselten Lektionen aus dem Konto-Speicher von „Latein Satz für Satz“ (claude.ai)
// als lektionen.enc.json ins öffentliche Repo Latein-satz. Entschlüsselt wird nichts; ohne Passwort ist die Datei Datensalat.
// Ablauf in einer Claude-Code-Sitzung:
//   1. db_whoami (Slug 65f6ef47-a6ef-4ae4-b461-88070fec3487) → Nutzer-Id
//   2. db_list collection data/users/<id>/bibliothek/offline, as_file: true → Datei
//   3. node tools/lektionen_rueber.mjs <datei> ../Latein-satz/lektionen.enc.json
//   4. in Latein-satz committen, Zweig und main pushen
import { readFileSync, writeFileSync } from 'node:fs';

const [quelle, ziel] = process.argv.slice(2);
if (!quelle || !ziel) { console.error('Aufruf: node tools/lektionen_rueber.mjs <db_list-datei> <ziel/lektionen.enc.json>'); process.exit(2); }
const B64 = /^[A-Za-z0-9+/]+={0,2}$/;
const eintraege = [];
for (const zeile of readFileSync(quelle, 'utf8').split('\n')) {
  const i = zeile.indexOf('{');
  if (i < 0) continue;
  let d;
  try { d = JSON.parse(zeile.slice(i)); } catch (_) { continue; }
  const e = d.data;
  // nur die drei verschlüsselten Felder; alles andere (auch Klartext, falls je einer dort stünde) bleibt draußen
  if (!e || ![e.salz, e.iv, e.daten].every(x => typeof x === 'string' && B64.test(x))) { console.error('übersprungen: ' + d.id); continue; }
  if (e.daten.length < 40) { console.error('übersprungen (leer): ' + d.id); continue; }
  eintraege.push({ stand: Number(e.stand) || 0, salz: e.salz, iv: e.iv, daten: e.daten });
}
eintraege.sort((a, b) => a.stand - b.stand);
const paket = { v: 1, verfahren: 'PBKDF2-SHA-256 600000 → AES-GCM-256', eintraege: eintraege.map(({ salz, iv, daten }) => ({ salz, iv, daten })) };
writeFileSync(ziel, JSON.stringify(paket) + '\n');
console.log(`${eintraege.length} verschlüsselte Lektionen → ${ziel} (${(JSON.stringify(paket).length / 1024).toFixed(0)} KB)`);
