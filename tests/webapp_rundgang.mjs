// Rundgang durch die Offline-App „Latein Satz für Satz“ (GitHub Pages im Repo Latein-satz, ohne Claude) im Handy-Format: leerer Start,
// Lektionen aus der Zwischenablage, Umzug alter Seiten aus localStorage, „Weiter übersetzen“, Entfernen, Betrieb ohne Netz.
// Geprüft wird der Bau artefakt/offline/ (vorher node tools/baue_artefakt.mjs). Der Server bildet GitHub Pages nach: eine Adresse,
// /latein-seneca/ = Seneca-Web-App (dieses Repo), /Latein-satz/ = Offline-App – Speicher und Caches teilen sich die Adresse.
// Aufruf: node tests/webapp_rundgang.mjs [bildordner]   (startet selbst einen lokalen Server)
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { execSync } from 'node:child_process';
import vm from 'node:vm';
import { verschluesseleNode, verschluesseleUmschlagNode } from './paket_node.mjs';

const pw = await import('playwright').catch(() =>
  import(join(execSync('npm root -g').toString().trim(), 'playwright', 'index.js')));
const chromium = pw.chromium || pw.default.chromium;

const wurzel = new URL('..', import.meta.url).pathname;
const ctx = {};
vm.runInNewContext(readFileSync(join(wurzel, 'daten.js'), 'utf8') + '\nthis.TEXTE = TEXTE;', ctx);
const S = JSON.parse(JSON.stringify(ctx.TEXTE[0].saetze));
// Seiten so, wie „Kopieren“ in claude.ai sie liefert: ohne Fotos, Satz-Ids ohne Vorsatz
const seite = (id, titel, saetze) => ({ id, autor: 'Test', titel, untertitel: 'Lektion', auto: true, erstellt: '2026-12-07', saetze });
const lektionA = seite('lektion-a', 'Lektion A', S.slice(0, 3));
const lektionB = seite('lektion-b', 'Lektion B', S.slice(3, 5));
const alteSeite = seite('alt-1', 'Alte Seite', S.slice(5, 7));

const TYPEN = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
// lektionen.enc.json kommt in Latein-satz von Claude Code (tools/lektionen_rueber.mjs); hier aus dem Test, verschlüsselt mit node:crypto
const PW = 'Carthago delenda est 146';
let paketDatei = null;
const ORTE = { '/latein-seneca/': wurzel, '/Latein-satz/': join(wurzel, 'artefakt/offline/') };
const server = createServer(async (req, res) => {
  const weg = decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html');
  if (weg === '/Latein-satz/lektionen.enc.json') {
    if (!paketDatei) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(paketDatei)); return;
  }
  const ort = Object.keys(ORTE).find(o => weg.startsWith(o));
  if (!ort) { res.writeHead(404); res.end(); return; }
  const pfad = join(ORTE[ort], weg.slice(ort.length));
  try { res.writeHead(200, { 'content-type': TYPEN[extname(pfad)] || 'text/plain' }); res.end(await readFile(pfad)); }
  catch { res.writeHead(404); res.end(); }
}).listen(0);
const adresse = `http://localhost:${server.address().port}`;
const wurzelUrl = adresse + '/latein-seneca/';
const url = adresse + '/Latein-satz/';

const fehler = [];
const pruefe = (bed, text) => { if (!bed) fehler.push(text); };
const bilder = process.argv[2];
if (bilder) await mkdir(bilder, { recursive: true });
const browser = await chromium.launch();
const kontext = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await kontext.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: adresse });
const p = await kontext.newPage();
p.on('pageerror', e => fehler.push('JS-Fehler: ' + e.message));
p.on('console', m => { if (m.type() === 'error') fehler.push('Konsole: ' + m.text()); });
const foto = async name => { if (bilder) await p.screenshot({ path: `${bilder}/${name}.png` }); };
const geladen = () => p.waitForFunction(() => !document.querySelector('.lade') && document.getElementById('haupt').children.length > 0);
const karten = () => p.locator('.regal .tkarte');
const ablage = text => p.evaluate(t => navigator.clipboard.writeText(t), text);

try {
  // 0) Die Seneca-Web-App unter derselben Adresse hat schon eine eigene Seite – die darf hier nicht auftauchen
  await p.goto(wurzelUrl); await p.waitForSelector('#latein .wort');
  pruefe((await p.locator('#schrift').innerText()) === 'De vita beata', 'Seneca-Web-App: startet nicht mit Seneca');
  await p.evaluate(roh => localStorage.setItem('seneca.importe', JSON.stringify([roh])), JSON.stringify(seite('seneca-eigen', 'Nur Seneca', S.slice(0, 1))));
  // 1) Leerer Start: kein Seneca, Willkommen mit Anleitung, Übersetzen zeigt dasselbe
  await p.goto(url); await geladen();
  pruefe((await p.locator('#autor').innerText()) === 'Latein Satz für Satz', 'Kopf: App-Name fehlt');
  pruefe(await p.locator('.willkommen').count() === 1, 'Leer: Willkommen fehlt');
  pruefe(!(await p.locator('#haupt').innerText()).includes('De vita beata'), 'Leer: Seneca sollte nicht vorkommen');
  await foto('w1-leer');
  await p.click('[data-tab=text]');
  pruefe(await p.locator('.willkommen').count() === 1, 'Leer: Übersetzen ohne Lektion sollte die Anleitung zeigen');
  // Knöpfe der Anleitung müssen ohne geladenen Satz funktionieren (Fehler bis 3.6: Klick lief ins Leere)
  await p.click('.willkommen [data-act=passwort]');
  await p.waitForSelector('.blatt.an #passwort-feld', { timeout: 3000 });
  await p.click('.blatt.an [data-act=schliessen]');
  await p.waitForFunction(() => !document.querySelector('.blatt.an'));

  // 2) Umzug: eine Seite im alten Speicher (bis Version 3.1) landet in IndexedDB und bleibt sichtbar
  await p.evaluate(roh => {
    const t = JSON.parse(roh); t.saetze.forEach(s => { s.id = t.id + '/' + s.id; });
    localStorage.setItem('latein.importe', JSON.stringify([JSON.stringify(t)]));
  }, JSON.stringify(alteSeite));
  await p.reload(); await geladen();
  await p.click('[data-tab=bibliothek]');
  pruefe(await karten().count() === 1, 'Umzug: alte Seite fehlt');
  pruefe(await p.evaluate(() => localStorage.getItem('latein.importe')) === null, 'Umzug: alter Speicher nicht geräumt');

  // 3) Zwei Lektionen auf einmal aus der Zwischenablage
  await ablage(JSON.stringify([lektionA, lektionB]));
  await p.click('[data-act=lektion-einfuegen]');
  await p.waitForFunction(() => document.querySelectorAll('.regal .tkarte').length === 3);
  pruefe((await p.locator('#update-text').innerText()).includes('2 Seiten neu'), 'Einfügen: Meldung fehlt');
  // dasselbe noch einmal: nichts doppelt
  await p.click('[data-act=lektion-einfuegen]');
  await p.waitForFunction(() => document.getElementById('update-text').textContent.includes('schon vorhanden'));
  pruefe(await karten().count() === 3, 'Einfügen: Lektionen doppelt übernommen');
  // Kaputtes in der Zwischenablage → Seite mit Feld und Meldung
  await ablage('Hallo');
  await p.click('[data-act=lektion-einfuegen]');
  await p.waitForSelector('#import-meldung:not([hidden])');
  pruefe((await p.locator('#import-meldung').innerText()).includes('keine vollständige Seite'), 'Einfügen: Meldung bei kaputtem Text fehlt');

  // 4) Übersetzen anfangen, weiterblättern, „Weiter übersetzen“ führt zurück an dieselbe Stelle
  await p.click('[data-tab=bibliothek]');
  await karten().filter({ hasText: 'Lektion A' }).locator('[data-act=oeffne]').click();
  await p.waitForSelector('#latein .wort');
  pruefe((await p.locator('.mitte').innerText()).includes('Satz 1 von 3'), 'Übersetzen: Lektion A nicht offen');
  pruefe(await p.locator('.auto').count() === 1, 'Übersetzen: Hinweis „automatisch erstellt“ fehlt');
  await p.click('[data-act=vor]');
  await p.click('[data-tab=bibliothek]');
  const weiter = p.locator('.weiter');
  pruefe(await weiter.count() === 1 && (await weiter.innerText()).includes('Lektion A') && (await weiter.innerText()).includes('Satz 2 von 3'), 'Weiter übersetzen: Knopf fehlt oder falsch');
  pruefe(await p.locator('.regal [data-act=fotos], .regal [data-act=weitergeben]').count() === 0, 'Bibliothek: Knöpfe der claude.ai-Fassung sichtbar');
  await foto('w2-bibliothek');
  await weiter.click();
  pruefe((await p.locator('.mitte').innerText()).includes('Satz 2 von 3'), 'Weiter übersetzen: falsche Stelle');

  // 5) Neuladen hält alles; Entfernen wirkt auch nach Neuladen
  await p.reload(); await geladen();
  await p.click('[data-tab=bibliothek]');
  pruefe(await karten().count() === 3, 'Neuladen: Lektionen verloren');
  pruefe(await p.locator('.regal [data-act=text-weg]').count() === 0, 'Bibliothek: Entfernen sollte erst nach „Lektionen entfernen“ erscheinen');
  await p.click('[data-act=bearbeiten]');
  const alt = karten().filter({ hasText: 'Alte Seite' });
  await alt.locator('[data-act=text-weg]').click();
  await alt.locator('[data-act=text-weg]').click();
  pruefe(await karten().count() === 2, 'Entfernen: Karte noch da');
  // Gelöscht wird im Hintergrund (IndexedDB); erst danach neu laden, sonst bricht das Neuladen den Vorgang ab
  await p.waitForFunction(() => new Promise(ok => { const a = indexedDB.open('latein-seiten'); a.onsuccess = () => { const q = a.result.transaction('texte').objectStore('texte').count(); q.onsuccess = () => { a.result.close(); ok(q.result === 2); }; }; }));
  await p.reload(); await geladen();
  await p.click('[data-tab=bibliothek]');
  pruefe(await karten().count() === 2, 'Entfernen: Seite nach Neuladen wieder da');

  // 5b) Lektionen von selbst holen: verschlüsselte Datei, Passwort einmal eingeben; falsches Passwort wird abgewiesen
  paketDatei = { v: 1, eintraege: [verschluesseleNode(JSON.stringify(seite('lektion-c', 'Lektion C', S.slice(0, 2))), PW)] };
  await p.click('[data-act=holen]');
  await p.waitForSelector('.blatt.an #passwort-feld');
  await p.fill('#passwort-feld', 'falsches Passwort 1');
  await p.click('[data-act=passwort-speichern]');
  await p.waitForFunction(() => document.getElementById('hol-status')?.textContent.includes('passt nicht'), null, { timeout: 15000 });
  pruefe(await p.evaluate(() => localStorage.getItem('latein.passwort')) === null, 'Holen: falsches Passwort bleibt gespeichert');
  pruefe(await karten().count() === 2, 'Holen: mit falschem Passwort trotzdem Lektion übernommen');
  await p.click('[data-act=holen]');
  await p.waitForSelector('.blatt.an #passwort-feld');
  await p.fill('#passwort-feld', PW);
  await p.click('[data-act=passwort-speichern]');
  await p.waitForFunction(() => document.querySelectorAll('.regal .tkarte').length === 3, null, { timeout: 15000 });
  pruefe((await p.locator('#hol-status').innerText()).includes('1 Lektion neu'), 'Holen: Meldung fehlt');
  await foto('w3-geholt');
  // Neue Lektion in der Datei: beim nächsten Öffnen von selbst da, ohne Zutun; nichts doppelt
  // … diese kommt aus einem Hintergrund-Auftrag: mit Umschlag (Zufallsschlüssel, der mit dem Passwort verschlüsselt ist)
  paketDatei.eintraege.push({ ...verschluesseleUmschlagNode(JSON.stringify(seite('lektion-d', 'Lektion D', S.slice(2, 4))), PW), auftrag: 'lektion-d' });
  await p.reload(); await geladen();
  await p.click('[data-tab=bibliothek]');
  await p.waitForFunction(() => document.querySelectorAll('.regal .tkarte').length === 4, null, { timeout: 15000 });
  await p.reload(); await geladen();
  await p.click('[data-tab=bibliothek]');
  await p.waitForTimeout(2500);
  pruefe(await karten().count() === 4, 'Holen: Lektionen doppelt oder verloren: ' + await karten().count());

  // 6) Ohne Netz: der Service Worker liefert die App, IndexedDB die Lektionen
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.reload(); await geladen();            // jetzt unter Kontrolle des Service Workers, Dateien im Cache
  await kontext.setOffline(true);
  await p.reload(); await geladen();
  await p.click('[data-tab=bibliothek]');
  pruefe(await karten().count() === 4, 'Offline: Lektionen fehlen');
  await karten().filter({ hasText: 'Lektion B' }).locator('[data-act=oeffne]').click();
  pruefe((await p.locator('.mitte').innerText()).includes('Satz 1 von 2'), 'Offline: Übersetzen geht nicht');
  await kontext.setOffline(false);

  // 6b) Alles entfernt: die Anleitung nennt den Hintergrund-Weg, und keine alte Meldung („… sind schon da“) bleibt stehen
  await p.click('[data-tab=bibliothek]');
  await p.click('[data-act=holen]');
  await p.waitForFunction(() => document.getElementById('hol-status')?.textContent.includes('schon da'), null, { timeout: 15000 });
  await p.click('[data-act=bearbeiten]');
  for (let i = 0; i < 4; i++) { const k = karten().first().locator('[data-act=text-weg]'); await k.click(); await k.click(); }
  await p.waitForSelector('.willkommen');
  const leerText = await p.locator('.willkommen').innerText();
  pruefe(await p.locator('#hol-status').count() === 0, 'Leer nach Entfernen: alte Meldung steht noch da: ' + (await p.locator('#hol-status').innerText().catch(() => '')));
  pruefe(leerText.includes('Ohne Kontrolle starten') && !leerText.includes('Lektionen rüber'), 'Leer: Anleitung nennt den Hintergrund-Weg nicht');
  await foto('w6-leer');

  // 6c) Entferntes kommt beim Öffnen nicht zurück (bis 3.14 holte jedes Öffnen alles wieder)
  await p.reload(); await geladen();
  await p.click('[data-tab=bibliothek]');
  await p.waitForTimeout(2500);
  pruefe(await karten().count() === 0, 'Entfernt: Lektionen kommen beim Öffnen zurück: ' + await karten().count());
  // Dieselbe Seite zweimal abgeschickt (zwei Aufträge, zwei Kennungen, gleicher Wortlaut): nur eine Lektion
  for (const id of ['lektion-e1', 'lektion-e2']) paketDatei.eintraege.push({ ...verschluesseleUmschlagNode(JSON.stringify(seite(id, 'Lektion E', S.slice(1, 3))), PW), auftrag: id });
  await p.reload(); await geladen();
  await p.click('[data-tab=bibliothek]');
  await p.waitForFunction(() => document.querySelectorAll('.regal .tkarte').length >= 1, null, { timeout: 15000 });
  await p.waitForTimeout(1500);
  pruefe(await karten().count() === 1, 'Doppelt abgeschickt: nicht genau eine Lektion: ' + await karten().count());
  // Liegt das Doppel schon auf dem Gerät (Stand 3.14): die unberührte Fassung geht, die angefangene bleibt
  await ablage(JSON.stringify([seite('lektion-f1', 'Lektion F', S.slice(0, 1)), seite('lektion-f2', 'Lektion F', S.slice(0, 1))]));
  await p.click('[data-act=lektion-einfuegen]');
  await p.waitForFunction(() => document.querySelectorAll('.regal .tkarte').length === 3);
  await karten().filter({ hasText: 'Lektion F' }).last().locator('[data-act=oeffne]').click();
  await p.waitForSelector('#latein .wort');
  await p.click('[data-act=modus][data-m=selbst]');
  await p.fill('#ueb', 'Meine Arbeit');
  await p.click('[data-tab=bibliothek]');
  await p.click('[data-act=holen]');
  await p.waitForFunction(() => document.getElementById('hol-status')?.textContent.includes('doppelte entfernt'), null, { timeout: 15000 });
  pruefe(await karten().count() === 2, 'Doppel auf dem Gerät: nicht aufgeräumt: ' + await karten().count());
  pruefe((await p.locator('#hol-status').innerText()).includes('entfernte bleiben weg'), 'Holen: Hinweis auf Entferntes fehlt: ' + await p.locator('#hol-status').innerText());
  await karten().filter({ hasText: 'Lektion F' }).locator('[data-act=oeffne]').click();
  await p.waitForSelector('#ueb');
  pruefe(await p.inputValue('#ueb') === 'Meine Arbeit', 'Doppel auf dem Gerät: die angefangene Fassung ist weg');
  await p.click('[data-tab=bibliothek]');
  await foto('w7-doppel');
  // „Entfernte wieder holen“ bringt C und D zurück, aber kein zweites E und kein zweites F
  await p.click('[data-act=holen-entfernte]');
  await p.waitForFunction(() => document.querySelectorAll('.regal .tkarte').length === 4, null, { timeout: 15000 });
  await p.waitForTimeout(1000);
  pruefe(await karten().count() === 4 && await p.locator('[data-act=holen-entfernte]').count() === 0, 'Entfernte wieder holen: falsche Zahl ' + await karten().count());

  // 7) Die Seneca-Web-App sieht nur ihre eigene Seite, nichts von den Lektionen
  await p.goto(wurzelUrl); await p.waitForSelector('#latein .wort');
  await p.click('[data-tab=bibliothek]');
  const titel = await p.locator('.regal .ttitel').allInnerTexts();
  pruefe(titel.length === 2 && titel.includes('Nur Seneca') && titel.includes('De vita beata'), 'Seneca-Web-App: falsche Bibliothek: ' + titel.join(', '));
} catch (e) {
  fehler.push('ABBRUCH: ' + String(e.message || e).split('\n')[0]);
  await foto('abbruch').catch(() => {});
}
await browser.close(); server.close();
if (fehler.length) { console.log('FEHLER:\n' + fehler.join('\n')); process.exit(1); }
console.log('ok: Web-App – leerer Start, Einfügen, Umzug, Weiter übersetzen, Entfernen, verschlüsselt holen, offline');
