// Artefakt-Fassung (claude.ai): Foto → Text prüfen → Analyse (Claude nachgebaut) → in die Bibliothek →
// übersetzen → Stand im Konto (db nachgebaut) → Neuladen → Text entfernen.
// Aufruf: node tools/baue_artefakt.mjs && node tests/werkstatt_rundgang.mjs [bildordner]
import { createHmac, pbkdf2Sync } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execSync } from 'node:child_process';
import vm from 'node:vm';
import { entschluesseleNode, oeffneHuelleNode, entschluesseleUmschlagNode } from './paket_node.mjs';

const pw = await import('playwright').catch(() =>
  import(join(execSync('npm root -g').toString().trim(), 'playwright', 'index.js')));
const chromium = pw.chromium || pw.default.chromium;

const wurzel = new URL('..', import.meta.url).pathname;
const FASSUNG = process.env.FASSUNG || 'seneca';      // seneca | latein
const bilder = process.argv[2];
const ctx = {};
vm.runInNewContext(readFileSync(join(wurzel, 'daten.js'), 'utf8') + '\nthis.TEXTE = TEXTE;', ctx);
const SAETZE = JSON.parse(JSON.stringify(ctx.TEXTE[0].saetze.slice(0, 3)));
const einheiten = SAETZE.map(s => ({ ref: s.ref, text: s.w.map(x => x.p ? x.p : ' ' + x.t).join('').trim() }));

// Das Gerüst, in das die Plattform die Seite setzt – hier nachgebildet
const geruest = html => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>[hidden]{display:none!important}body{margin:0}</style></head><body>${html}</body></html>`;
const server = createServer(async (req, res) => {
  try {
    res.writeHead(200, { 'content-type': 'text/html' });
    const html = await readFile(join(wurzel, `artefakt/${FASSUNG}.html`), 'utf8');
    res.end(/^<!DOCTYPE/i.test(html) ? html : geruest(html));
  } catch { res.writeHead(404); res.end(); }
}).listen(0);
const url = `http://localhost:${server.address().port}/`;

const fehler = [];
const pruefe = (bed, text) => { if (!bed) fehler.push(text); };
const browser = await chromium.launch();
const kontext = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
if (bilder) await mkdir(bilder, { recursive: true });
const seite = await kontext.newPage();
seite.on('pageerror', e => fehler.push('JS: ' + e.message));
seite.on('console', m => { if (m.type() === 'error') fehler.push('Konsole: ' + m.text()); });

// window.claude nachgebaut: sample (Claude), db (Speicher in sessionStorage – überlebt Neuladen), user
await seite.addInitScript(({ SAETZE, einheiten }) => {
  const aufrufe = window.__aufrufe = [];
  const fake = async () => ({ text: '', truncated: false });
  fake.limits = async () => ({ maxPromptBytes: 262144, images: { maxCount: 5, maxInputBytes: 2e7, mediaTypes: ['image/jpeg', 'image/png'] } });
  const sok = window.__sok = [];
  const SOK_ANTWORTEN = [
    { urteil: 'fehler', fehler_id: 'volunt-person', stufe: 1, frage: 'Schau dir das Prädikat des Hauptsatzes an – welche Person hat volunt?', woerter: ['volunt'], richtig: 'Das Subjekt omnes hast du richtig erkannt.' },
    { urteil: 'fehler', fehler_id: 'volunt-person', stufe: 1, frage: 'Stimmt. Was heißt das für deine Übersetzung?', woerter: ['volunt'], richtig: 'Deine Antwort ist richtig.' },
    { urteil: 'fehler', fehler_id: 'volunt-person', stufe: 1, frage: 'Noch einmal: Wer will?', woerter: ['volunt'], richtig: '' },
    { urteil: 'gut', fehler_id: '', stufe: 1, frage: 'Wie könntest du die Betonung von Vivere im Deutschen nachbilden?', woerter: [], richtig: 'Satzbau, Bezüge und Formen stimmen.' },
  ];
  fake.json = async (input, opts = {}) => {
    await new Promise(r => setTimeout(r, 30));
    if (input.includes('sokratischen Methode')) { sok.push(input); return SOK_ANTWORTEN[Math.min(sok.length - 1, 3)]; }
    if (opts.images || input.includes('Gib ausschließlich den lateinischen Text wieder')) {
      aufrufe.push({ art: 'erkennen', bilder: opts.images?.length || 0 });
      // Einheit 1 ohne Stellenangabe – so liefert Claude Lehrbuchtexte ohne Abschnittszahlen
      return { autor: '', werk: 'De vita beata', stelle: 'Kapitel 1, Abschnitt 1', einheiten: einheiten.map((e, i) => (i === 0 ? { text: e.text } : e)), unsicher: ['inpellit'] };
    }
    if (window.__haengt) await new Promise(() => {});           // Seite wird mitten in der Analyse geschlossen
    const n = Number(input.match(/Analysiere NUR Einheit (\d+)/)[1]);
    const nachbesserung = input.includes('hatte Fehler:');
    aufrufe.push({ art: 'analyse', n, nachbesserung, cache: opts.cache, stil: input.includes('übersetzt vorab') });
    opts.onText?.({ text: '{"id"', delta: '{"id"' });
    const satz = JSON.parse(JSON.stringify(SAETZE[n - 1]));
    if (n === 2 && !nachbesserung) delete satz.gut;          // erster Versuch absichtlich unvollständig
    // Einheit 3 übersetzt vorab – auch nach der Nachbesserung: das löst eine Nachbesserung aus, lehnt aber nicht ab
    if (n === 3) satz.schritte[0].erk += ' Also: „wenn dieser Weg in die Gegenrichtung führt“.';
    return satz;
  };
  const lade = () => JSON.parse(sessionStorage.getItem('fakedb') || '{}');
  const sichere = d => sessionStorage.setItem('fakedb', JSON.stringify(d));
  const schreibe = window.__schreibe = [];
  const docRef = pfad => ({
    id: pfad.split('/').pop(), path: pfad,
    async get() { const d = lade()[pfad]; return { id: pfad.split('/').pop(), exists: !!d, data: () => d && Object.freeze(JSON.parse(JSON.stringify(d))) }; },
    async set(data) {
      if (JSON.stringify(data).length > 262144) throw { code: 'invalid_argument' };
      const d = lade(); d[pfad] = JSON.parse(JSON.stringify(data));
      // Test: eine früher schon begradigt gespeicherte Seite nachstellen (die App überschreibt den Stand beim Verlassen)
      if (sessionStorage.getItem('fakeGerade') && pfad.endsWith('/werkstatt') && d[pfad].fotos?.length) d[pfad].begradigt = [true];
      // Test: Stand einer Seite, deren Anzeige aus einem abgebrochenen Lauf stehen blieb (nichts läuft mehr)
      if (sessionStorage.getItem('fakeInfo') && pfad.endsWith('/werkstatt') && d[pfad].einheiten?.length) { d[pfad].phase = 3; d[pfad].einheiten.forEach(e => { e.status = 'offen'; e.info = 'Claude denkt nach …'; }); }
      sichere(d); schreibe.push(pfad);
    },
    async delete() { const d = lade(); delete d[pfad]; sichere(d); },
    collection: p => colRef(pfad + '/' + p),
  });
  const colRef = pfad => ({
    path: pfad, doc: id => docRef(pfad + '/' + (id || Math.random().toString(36).slice(2))),
    async get() { const docs = Object.entries(lade()).filter(([k]) => k.startsWith(pfad + '/') && !k.slice(pfad.length + 1).includes('/')).map(([k, v]) => ({ id: k.split('/').pop(), exists: true, data: () => v })); return { docs, size: docs.length, empty: !docs.length }; },
  });
  const db = { doc: p => { if (p.split('/').length % 2) throw new TypeError('Dokumentpfad braucht gerade Segmentzahl: ' + p); return docRef(p); },
    collection: p => { if (p.split('/').length % 2 === 0) throw new TypeError('Sammlungspfad braucht ungerade Segmentzahl: ' + p); return colRef(p); } };
  const user = { id: async () => 'u_test', isOwner: async () => true };
  const hoch = window.__assets = [], weg = window.__geloescht = [];
  const assets = {
    upload: async (blob, o) => {
      const id = 'a' + Math.random().toString(36).slice(2, 12).padEnd(10, 'x'); hoch.push({ id, size: blob.size, type: o?.type });
      // Inhalt aufheben (überlebt Neuladen), damit /_blob/<id> ihn wieder liefert
      const url = await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(blob); });
      const b = JSON.parse(sessionStorage.getItem('fakeblobs') || '{}'); b[id] = url; sessionStorage.setItem('fakeblobs', JSON.stringify(b));
      return { id, url: '/_blob/' + id, sizeBytes: blob.size, contentType: o?.type || blob.type };
    },
    delete: async id => { weg.push(id); return { deleted: true }; },
    list: async () => ({ assets: [], usage: {} }),
  };
  // Claude Code anstoßen (mcp) mitzählen; die geplante Aufgabe steht wie im echten Konto im Dokument „hintergrund“
  const mcpRufe = window.__mcp = [];
  const mcp = { callTool: async (server, tool, input) => { mcpRufe.push({ server, tool, input }); return { content: [], payload: {} }; } };
  { const d = lade(); if (!d['data/users/u_test/hintergrund']) { d['data/users/u_test/hintergrund'] = { trigger: 'trig_test' }; sichere(d); } }
  window.claude = { use: async n => ({ sample: fake, db, user, assets, mcp })[n] || null };
  // /_blob/<id> wie die Plattform: liefert das hochgeladene Bild
  const echtesFetch = window.fetch.bind(window);
  window.__blobGeholt = 0;
  window.fetch = async (u, o) => {
    const m = String(u).match(/\/_blob\/(\w+)/);
    if (!m) return echtesFetch(u, o);
    const d = JSON.parse(sessionStorage.getItem('fakeblobs') || '{}')[m[1]];
    if (!d) return new Response('', { status: 404 });
    window.__blobGeholt++; return echtesFetch(d);
  };
  // Bildschirm wach halten (Wake Lock) mitzählen
  window.__wach = 0; window.__wachFrei = 0;
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => { window.__wach++; const t = new EventTarget(); t.release = async () => { window.__wachFrei++; }; return t; } } });
}, { SAETZE, einheiten });

process.on('uncaughtException', async e => {
  console.log('ABBRUCH:', e.message.split('\n')[0], '|', (e.stack || '').split('\n').find(l => l.includes('werkstatt_rundgang')) || '');
  if (fehler.length) console.log('FEHLER BISHER:\n' + fehler.join('\n'));
  if (bilder) await seite.screenshot({ path: `${bilder}/abbruch.png` }).catch(() => {});
  process.exit(1);
});
process.on('unhandledRejection', e => { console.log('ABBRUCH:', String(e?.message || e).split('\n')[0]); if (fehler.length) console.log('FEHLER BISHER:\n' + fehler.join('\n')); process.exit(1); });
const geladen = () => seite.waitForFunction(() => !document.querySelector('.lade') && document.getElementById('haupt').children.length > 0);
const neueSeite = async () => { await seite.click('[data-tab=bibliothek]'); await seite.click('[data-act=neue-seite]'); await seite.waitForSelector('#ws-s1'); };
await seite.goto(url);
await geladen();
if (FASSUNG === 'latein') {
  // Start in der leeren Bibliothek: kein eingebauter Seneca-Text, App-Name im Kopf
  pruefe((await seite.locator('#autor').innerText()) === 'Latein Satz für Satz', 'Latein: App-Name im Kopf fehlt');
  pruefe(await seite.locator('.regal .tkarte').count() === 0, 'Latein: Bibliothek sollte leer starten');
  pruefe((await seite.locator('.bibleer').innerText()).includes('Fotografiere'), 'Latein: Hinweis bei leerer Bibliothek fehlt');
  await seite.click('[data-tab=text]');
  pruefe(await seite.locator('.bib').count() === 1, 'Latein: Übersetzen ohne Text sollte die Bibliothek zeigen');
  if (bilder) await seite.screenshot({ path: `${bilder}/l0-bibliothek.png` });
  // Für den Rest des Rundgangs liegt der Seneca-Text als eigene Seite im Konto, wie nach einer Übernahme
  const t = JSON.parse(JSON.stringify(ctx.TEXTE[0]));
  t.id = 'seneca-probe'; t.titel = 'Seneca Probe'; t.auto = true;
  t.saetze.forEach(s => { s.id = 'seneca-probe/' + s.id; });
  await seite.evaluate(t => {
    const d = JSON.parse(sessionStorage.getItem('fakedb') || '{}');
    d['data/users/u_test/bibliothek/texte/seneca-probe'] = { id: t.id, json: JSON.stringify(t) };
    sessionStorage.setItem('fakedb', JSON.stringify(d));
  }, t);
  await seite.reload(); await geladen();
  await seite.click('[data-tab=bibliothek]');
  pruefe(await seite.locator('.regal .tkarte').count() === 1, 'Latein: eigene Seite aus dem Konto fehlt');
  await seite.click('.regal [data-act=oeffne]');
}
pruefe((await seite.locator('.mitte').innerText()).includes('von 8'), 'Eingebauter Text nicht aktiv');
await seite.click('[data-act=intro-weg]');

// ───────── Übersetzung prüfen lassen (sokratisch), Satz 1 im Modus „Selbstständig“
await seite.click('[data-act=modus][data-m=selbst]');
await seite.click('[data-act=sokrates]');
pruefe((await seite.locator('.sok-fehler').innerText()).includes('Schreib zuerst'), 'Sokrates: Hinweis bei leerem Feld fehlt');
await seite.fill('#ueb', 'Leben will jeder glücklich, Bruder Gallio, aber sie sehen nicht, was das Leben glücklich macht.');
await seite.click('[data-act=sokrates]');
await seite.waitForFunction(() => document.querySelectorAll('.runde').length === 1);
pruefe((await seite.locator('.runde .stufe').innerText()).includes('1/3'), 'Sokrates: Stufe 1 fehlt');
pruefe(await seite.locator('#latein .wort.frage').count() === 1, 'Sokrates: volunt sollte im Text markiert sein');
const p1 = await seite.evaluate(() => window.__sok[0]);
pruefe(p1.includes('Leben will jeder glücklich') && p1.includes('volunt | velle'), 'Sokrates: Prompt ohne Übersetzung oder Analyse');
await seite.fill('#sok-antwort', '3. Person Plural');
await seite.click('[data-act=sokrates]');
await seite.waitForFunction(() => document.querySelectorAll('.runde').length === 2);
const p2 = await seite.evaluate(() => window.__sok[1]);
pruefe(p2.includes('Antwort auf deine letzte Frage: „3. Person Plural“'), 'Sokrates: Antwort fehlt im Prompt');
pruefe((await seite.locator('.runde').nth(1).locator('.stufe').innerText()).includes('1/3'), 'Sokrates: nach richtiger Antwort sollte die Stufe bleiben');
await seite.click('[data-act=sokrates]');
await seite.waitForFunction(() => document.querySelectorAll('.runde').length === 3);
pruefe(await seite.evaluate(() => window.__sok[2].includes('Stufe 2')), 'Sokrates: Prompt fordert nicht Stufe 2');
pruefe((await seite.locator('.runde').nth(2).locator('.stufe').innerText()).includes('2/3'), 'Sokrates: gleicher Fehler ohne Antwort muss Stufe 2 werden');
await seite.fill('#ueb', 'Glücklich leben wollen alle, Bruder Gallio; doch beim Durchschauen, was ein Leben glücklich macht, tappen sie im Dunkeln.');
await seite.click('[data-act=sokrates]');
await seite.waitForFunction(() => document.querySelectorAll('.runde').length === 4);
pruefe(await seite.locator('.runde .stufe.gut').count() === 1, 'Sokrates: Urteil „stimmt“ fehlt');
pruefe(await seite.locator('#latein .wort.frage').count() === 0, 'Sokrates: Markierung sollte nach „gut“ verschwinden');
if (bilder) await seite.screenshot({ path: `${bilder}/s1-sokrates.png`, fullPage: true });
await seite.waitForFunction(() => { const d = JSON.parse(sessionStorage.getItem('fakedb') || '{}'); const st = Object.entries(d).find(([k]) => k.endsWith('/stand')); return st && Object.entries(st[1].dialog || {}).some(([id, r]) => /(^|\/)s1$/.test(id) && r.length === 4); }, null, { timeout: 5000 })
  .catch(() => fehler.push('Sokrates: Gespräch nicht ins Konto geschrieben'));
await seite.reload();
await seite.waitForFunction(() => !document.querySelector('.lade') && document.getElementById('haupt').children.length > 0);
pruefe(await seite.locator('.runde').count() === 4, 'Sokrates: Gespräch nach Neuladen verloren');
await seite.click('[data-act=sokrates-neu]');
pruefe(await seite.locator('.runde').count() === 0, 'Sokrates: Gespräch leeren geht nicht');
await seite.click('[data-act=modus][data-m=gefuehrt]');
await seite.click('[data-act=vor]');                          // Fortschritt im eingebauten Text: Satz 2
await seite.waitForFunction(() => window.__schreibe.some(p => p.endsWith('/stand')), null, { timeout: 5000 }).catch(() => fehler.push('Stand wurde nicht ins Konto geschrieben'));

// Neue Seite: erst Einfügen aus der Zwischenablage, dann Foto → erkennen
await neueSeite();
await seite.evaluate(async () => {
  const blob = await (await fetch('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==')).blob();
  const dt = new DataTransfer(); dt.items.add(new File([blob], 'kopie.png', { type: 'image/png' }));
  document.getElementById('ws-einfuegen').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
});
const fertig = () => seite.waitForFunction(() => /begradigt\.|unverändert\./.test(document.getElementById('ws-s1-status').textContent), null, { timeout: 60000 }).catch(() => fehler.push('Begradigen: wird nicht fertig'));
await fertig();
pruefe((await seite.locator('#ws-s1-status').innerText()).includes('Foto bereit'), 'Einfügen: eingefügtes Foto nicht angenommen');
pruefe(await seite.locator('#ws-vorschau img').count() === 1, 'Einfügen: Vorschau fehlt');
pruefe(await seite.locator('#ws-original').isHidden(), 'Begradigen: Umschalter ohne begradigtes Foto sichtbar');
// Begradigen: eine schräg fotografierte, gewölbte Probeseite (selbst gesetzt, sinnfreier Text) kommt gerade heraus,
// gerechnet im Worker; das Original bleibt wählbar
await seite.setInputFiles('#ws-foto', join(wurzel, 'tests/buchseite-probe.jpg'));
pruefe(await seite.locator('#ws-erkennen').isDisabled(), 'Begradigen: „Text erkennen“ sollte währenddessen gesperrt sein');
await fertig();
pruefe((await seite.locator('#ws-s1-status').innerText()).includes('Seite begradigt'), 'Begradigen: Probeseite nicht begradigt');
pruefe(await seite.evaluate(() => Scan.letzte && Scan.letzte.diag.zeilen >= 25 && Scan.letzte.imWorker), 'Begradigen: zu wenig Zeilen oder nicht im Worker');
const breiten = async () => seite.evaluate(() => new Promise(r => { const i = document.querySelector('#ws-vorschau img'); const f = () => r(i.naturalWidth + '×' + i.naturalHeight); i.complete && i.naturalWidth ? f() : (i.onload = f); }));
const geradeGroesse = await breiten();
pruefe(geradeGroesse !== '1512×2016', 'Begradigen: Vorschau zeigt noch das Original');
await seite.click('#ws-original');
pruefe(await breiten() === '1512×2016', 'Begradigen: „Original verwenden“ wechselt nicht');
await seite.click('#ws-original');
pruefe(await breiten() === geradeGroesse, 'Begradigen: zurück zum begradigten Foto geht nicht');
if (bilder) await seite.screenshot({ path: `${bilder}/n0-begradigt.png` });
// ein Bild ohne Text lässt sich nicht begradigen und bleibt unverändert
await seite.setInputFiles('#ws-foto', join(wurzel, 'icon-512.png'));
await fertig();
pruefe((await seite.locator('#ws-s1-status').innerText()).includes('unverändert'), 'Begradigen: Bild ohne Text sollte unverändert bleiben');
await seite.click('#ws-erkennen');
await seite.waitForSelector('#ws-einheiten .einheit');
pruefe(await seite.locator('#ws-einheiten .einheit').count() === 3, 'Werkstatt: 3 Einheiten erwartet');
pruefe(await seite.evaluate(() => window.__aufrufe[0]?.bilder) === 3, 'Werkstatt: Foto sollte in 3 Streifen gehen');
pruefe((await seite.locator('#ws-unsicher').innerText()).includes('inpellit'), 'Werkstatt: Unsicher-Hinweis fehlt');
pruefe(await seite.evaluate(() => window.__assets.length) === 2, 'Fotos: Bild und Vorschaubild sollten gespeichert sein');
const werkstattStand = () => seite.evaluate(() => Object.entries(JSON.parse(sessionStorage.getItem('fakedb') || '{}')).find(([k]) => k.endsWith('/werkstatt'))?.[1]);
await seite.waitForFunction(() => Object.entries(JSON.parse(sessionStorage.getItem('fakedb') || '{}')).some(([k, v]) => k.endsWith('/werkstatt') && v.fotos?.length), null, { timeout: 5000 }).catch(() => {});
pruefe(JSON.stringify((await werkstattStand())?.begradigt) === '[false]', 'Fotos: Kennzeichen „nicht begradigt“ fehlt im Stand');

// App geschlossen und wieder geöffnet: das gespeicherte Foto lässt sich neu erkennen – erst begradigen, dann lesen
await seite.reload(); await geladen();
await seite.click('[data-tab=bibliothek]'); await seite.click('.tkarte.arbeit'); await seite.waitForSelector('#ws-erkennen');
pruefe((await seite.locator('#ws-s1-status').innerText()).includes('nicht begradigt'), 'Neu erkennen: Hinweis „nicht begradigt“ fehlt');
if (bilder) { await seite.evaluate(() => document.getElementById('ws-erkennen').scrollIntoView({ block: 'center' })); await seite.screenshot({ path: `${bilder}/n1b-gespeichert.png` }); }
pruefe(!(await seite.locator('#ws-erkennen').isDisabled()) && (await seite.locator('#ws-erkennen').innerText()) === 'Text neu erkennen', 'Neu erkennen: Knopf gesperrt oder falsch beschriftet');
pruefe(await seite.locator('#ws-neu1').isVisible() && await seite.locator('#ws-neu').isVisible(), 'Verwerfen: Knöpfe fehlen bei angefangener Seite');
await seite.evaluate(() => { const o = Scan.begradige; window.__begradigt = 0; Scan.begradige = (...a) => { window.__begradigt++; return o(...a); }; });
await seite.click('#ws-erkennen');
pruefe((await seite.locator('#ws-s1-status').innerText()).includes('Erneut tippen'), 'Neu erkennen: ersetzt ohne Rückfrage');
pruefe(await seite.evaluate(() => window.__aufrufe.length) === 0, 'Neu erkennen: Claude schon beim ersten Tippen gefragt');
await seite.click('#ws-erkennen');
await seite.waitForFunction(() => /Einheiten erkannt\.$/.test(document.getElementById('ws-s1-status').textContent), null, { timeout: 60000 }).catch(() => fehler.push('Neu erkennen: wird nicht fertig'));
pruefe(await seite.evaluate(() => window.__blobGeholt) === 1, 'Neu erkennen: gespeichertes Foto nicht geladen');
pruefe(await seite.evaluate(() => window.__begradigt) === 1, 'Neu erkennen: nicht begradigtes Foto wurde nicht erst begradigt');
pruefe(await seite.evaluate(() => window.__aufrufe.filter(a => a.art === 'erkennen').length) === 1, 'Neu erkennen: Claude nicht gefragt');
pruefe(await seite.evaluate(() => window.__geloescht.length === 2 && window.__assets.length === 2), 'Neu erkennen: altes Foto nicht ersetzt');
pruefe((await seite.locator('#ws-erkennen').innerText()) === 'Text neu erkennen', 'Neu erkennen: Rückfrage bleibt stehen');
// Schon begradigt gespeichert: neu erkennen begradigt nicht noch einmal
await seite.waitForFunction(() => Object.entries(JSON.parse(sessionStorage.getItem('fakedb') || '{}')).some(([k, v]) => k.endsWith('/werkstatt') && v.fotos?.length && v.begradigt), null, { timeout: 5000 }).catch(() => {});
await seite.evaluate(() => { sessionStorage.setItem('fakeGerade', '1'); const d = JSON.parse(sessionStorage.getItem('fakedb')); const k = Object.keys(d).find(x => x.endsWith('/werkstatt')); d[k].begradigt = [true]; sessionStorage.setItem('fakedb', JSON.stringify(d)); });
await seite.reload(); await geladen();
await seite.evaluate(() => sessionStorage.removeItem('fakeGerade'));
await seite.click('[data-tab=bibliothek]'); await seite.click('.tkarte.arbeit'); await seite.waitForSelector('#ws-erkennen');
pruefe((await seite.locator('#ws-s1-status').innerText()) === 'Gespeichertes Foto, begradigt.', 'Neu erkennen: Hinweis „begradigt“ fehlt');
await seite.evaluate(() => { const o = Scan.begradige; window.__begradigt = 0; Scan.begradige = (...a) => { window.__begradigt++; return o(...a); }; });
await seite.click('#ws-erkennen'); await seite.click('#ws-erkennen');
await seite.waitForFunction(() => /Einheiten erkannt\.$/.test(document.getElementById('ws-s1-status').textContent), null, { timeout: 60000 }).catch(() => fehler.push('Neu erkennen (begradigt): wird nicht fertig'));
pruefe(await seite.evaluate(() => window.__begradigt) === 0, 'Neu erkennen: schon begradigtes Foto noch einmal begradigt');
pruefe(await seite.locator('#ws-original').isHidden(), 'Neu erkennen: Umschalter ohne Original sichtbar');
pruefe(JSON.stringify((await werkstattStand())?.begradigt) === '[true]', 'Neu erkennen: Kennzeichen „begradigt“ verloren');
if (bilder) await seite.screenshot({ path: `${bilder}/n1-pruefen.png` });
// Angefangene Seite steht als Karte in der Bibliothek
await seite.click('[data-tab=bibliothek]');
pruefe(await seite.locator('.tkarte.arbeit').count() === 1, 'Bibliothek: angefangene Seite fehlt');
pruefe((await seite.locator('.tkarte.arbeit img').getAttribute('src') || '').startsWith('/_blob/'), 'Bibliothek: Vorschaubild der angefangenen Seite fehlt');
await seite.click('.tkarte.arbeit');
await seite.waitForSelector('#ws-analysieren');

// Fortschritt statt Inhalt: Prefixe eines echten Satzes aus daten.js, erwartete Werte aus dem Datenmodell gezählt
{
  const s = SAETZE[0], voll = JSON.stringify(s), nW = s.w.filter(x => x.t).length;
  const vorW = '{"id":"s1","ref":"1","thema":"x","w":[';
  const fall = [
    ['{"id":"s1","ref":"1","thema":"x"', 'beginnt'],
    [vorW + s.w.slice(0, 4).map(x => JSON.stringify(x)).join(','), `Wörter ${s.w.slice(0, 4).filter(x => x.t).length} von ${nW}`],
    [voll.slice(0, voll.indexOf('"schritte"')), 'Gliederung'],
    [voll.slice(0, voll.indexOf('"merke"')), 'Lernschritt ' + s.schritte.length],
    [voll.slice(0, voll.indexOf('"woertlich"')), 'Merkregeln'],
    [voll, 'Übersetzung'],
  ];
  for (const [text, soll] of fall) {
    const ist = await seite.evaluate(([t, n]) => Werkstatt.fortschritt(t, n), [text, nW]);
    pruefe(ist === soll, `Fortschritt: „${soll}“ erwartet, „${ist}“ bekommen`);
    pruefe(!/[a-z]{4,}/.test(ist.replace(/^(Wörter|von|beginnt|Gliederung|Lernschritt|Merkregeln|Übersetzung)\b|\b(Wörter|von)\b/g, '')), 'Fortschritt: verrät Inhalt: ' + ist);
  }
}

// Analyse mit einer Nachbesserung; Bildschirm bleibt währenddessen an
await seite.evaluate(() => { window.__wachHinweis = ''; new MutationObserver(() => { const h = document.getElementById('ws-wach'); if (h && !h.hidden) window.__wachHinweis = h.textContent; }).observe(document.body, { subtree: true, attributes: true, childList: true }); });
await seite.click('#ws-analysieren');
await seite.waitForFunction(() => !document.getElementById('ws-s4').classList.contains('zu'), null, { timeout: 20000 });
const aufrufe = await seite.evaluate(() => window.__aufrufe);
pruefe(aufrufe.some(a => a.n === 2 && a.nachbesserung && a.cache === false), 'Werkstatt: Nachbesserung für Einheit 2 fehlt');
pruefe(aufrufe.some(a => a.n === 3 && a.nachbesserung && a.stil), 'Werkstatt: Vorab-Übersetzung in Einheit 3 löst keine Nachbesserung aus');
pruefe(aufrufe.filter(a => a.art === 'analyse').length === 5, 'Werkstatt: 3 Analysen + 2 Nachbesserungen erwartet');
pruefe((await seite.locator('#ws-ergebnis').innerText()).includes('3 Sätze'), 'Werkstatt: Ergebnis nicht bereit');
pruefe(await seite.evaluate(() => window.__wach === 1 && window.__wachFrei === 1), 'Wach halten: Sperre nicht angefordert oder nicht freigegeben');
pruefe((await seite.evaluate(() => window.__wachHinweis)).includes('Bildschirm bleibt an'), 'Wach halten: Hinweis fehlt');
pruefe(await seite.locator('#ws-wach').isHidden(), 'Wach halten: Hinweis bleibt nach der Analyse stehen');
if (bilder) await seite.screenshot({ path: `${bilder}/n2-fertig.png`, fullPage: true });

// Werkstatt-Stand überlebt Neuladen (Konto) – erst warten, bis der Stand geschrieben ist
await seite.waitForFunction(() => { const d = JSON.parse(sessionStorage.getItem('fakedb') || '{}'); const w = Object.entries(d).find(([k]) => k.endsWith('/werkstatt')); return !!w && w[1].phase === 4; }, null, { timeout: 5000 })
  .catch(() => fehler.push('Werkstatt-Stand (Phase 4) wurde nicht ins Konto geschrieben'));
await seite.reload();
await geladen();
pruefe(await seite.locator('#tabs button.an').innerText() === 'Bibliothek', 'Reiter nach Neuladen nicht gemerkt');
await seite.waitForSelector('#ws-uebernehmen');
pruefe(!(await seite.locator('#ws-uebernehmen').isDisabled()), 'Werkstatt: Stand nach Neuladen verloren');

// Übernehmen → Text aktiv
await seite.click('#ws-uebernehmen');
await seite.waitForFunction(() => document.getElementById('schrift').textContent === 'De vita beata' && document.querySelector('.mitte')?.textContent.includes('von 3'));
pruefe(await seite.locator('.auto').count() === 1, 'App: Hinweis „automatisch erstellt“ fehlt');
pruefe((await seite.locator('.update').innerText()).includes('Neu in der Bibliothek'), 'App: Meldung nach Übernahme fehlt');
await seite.locator('#latein .wort').first().click();
await seite.click('[data-act=loesung]');
pruefe(await seite.locator('.lehrer').count() === 1, 'App: Schritt im neuen Text nicht lösbar');
if (bilder) await seite.screenshot({ path: `${bilder}/n3-uebernommen.png` });

// Alles im Konto: Neuladen hält Text, Position und Werkstatt (leer)
await seite.waitForFunction(() => window.__schreibe.some(p => p.includes('/bibliothek/texte/')), null, { timeout: 5000 }).catch(() => fehler.push('Text wurde nicht ins Konto geschrieben'));
await seite.reload();
await geladen();
pruefe((await seite.locator('.mitte').innerText()).includes('von 3'), 'App: neuer Text nach Neuladen nicht aktiv');
await seite.click('[data-tab=bibliothek]');
pruefe(await seite.locator('.regal .tkarte').count() === 2, 'Bibliothek: 2 Texte erwartet');
pruefe(await seite.locator('.regal .tkarte').first().locator('.ttitel').innerText() === 'De vita beata', 'Bibliothek: zuletzt benutzter Text sollte oben stehen');
pruefe((await seite.locator('.regal .tkarte').first().locator('img').getAttribute('src') || '').startsWith('/_blob/'), 'Bibliothek: Vorschaubild fehlt');
pruefe((await seite.locator('.regal .tkarte').first().innerText()).toLowerCase().includes('automatisch erstellt'), 'Bibliothek: Marke fehlt');
if (bilder) await seite.screenshot({ path: `${bilder}/n4-bibliothek.png` });
await seite.locator('.regal [data-act=fotos]').first().click();
await seite.waitForSelector('.blatt.an .foto');
pruefe((await seite.locator('.blatt .foto').getAttribute('src') || '').startsWith('/_blob/'), 'Foto: Großansicht fehlt');
await seite.click('.blatt [data-act=schliessen]');
await seite.waitForTimeout(350);
await seite.locator('.regal [data-act=oeffne]').nth(1).click();
pruefe((await seite.locator('.mitte').innerText()).includes('Satz 2 von 8'), 'App: Position im eingebauten Text verloren');
await neueSeite();
pruefe(await seite.locator('#ws-s2.zu').count() === 1, 'Werkstatt: nach Übernahme nicht zurückgesetzt');

// Weitergabe an die Offline-App: Passwort festlegen → jede eigene Seite verschlüsselt im Konto (bibliothek/offline/<id>).
// Entschlüsselt wird hier unabhängig mit node:crypto (tests/paket_node.mjs), nicht mit dem Code der App.
await seite.click('[data-tab=bibliothek]');
const neueKarte = () => seite.locator('.regal .tkarte').filter({ has: seite.locator('.ttitel', { hasText: /^De vita beata$/ }) });
const pakete = () => seite.evaluate(() => Object.entries(JSON.parse(sessionStorage.getItem('fakedb') || '{}')).filter(([k]) => k.includes('/bibliothek/offline/')));
const PW = 'Carthago delenda est 146';
pruefe(await seite.locator('.regal [data-act=weitergeben]').count() === 0, 'Bibliothek: alter Kopier-Knopf „Offline-App“ sollte fehlen');
if (FASSUNG === 'latein') {
// Hintergrund ohne Passwort: geht nicht, sagt warum
await neueSeite();
await seite.locator('#ws-s1 details summary').click();
await seite.fill('#ws-rohtext', 'Vivere, Gallio frater, omnes beate volunt.');
await seite.click('#ws-auto');
pruefe((await seite.locator('#ws-s1-status').innerText()).includes('Passwort'), 'Hintergrund: ohne Passwort fehlt der Hinweis');
pruefe(await seite.evaluate(() => window.__mcp.length) === 0, 'Hintergrund: ohne Passwort angestoßen');
await seite.click('[data-tab=bibliothek]');
await seite.click('.offlinekarte [data-act=zugang]');
await seite.fill('#zugang-feld', 'zu kurz');
await seite.click('[data-act=zugang-speichern]');
pruefe((await seite.locator('#zugang-meldung').innerText()).includes('Zu kurz'), 'Passwort: zu kurzes wird nicht abgelehnt');
await seite.fill('#zugang-feld', PW);
await seite.click('[data-act=zugang-speichern]');
await seite.waitForFunction(() => document.querySelector('.offlinekarte')?.textContent.includes('verschlüsselt bereit'), null, { timeout: 15000 });
if (bilder) await seite.screenshot({ path: `${bilder}/n5-offline-karte.png` });
const liste = await pakete();
pruefe(liste.length === 2, `Pakete: ${liste.length} statt 2 (je eigene Seite eins)`);
const klar = liste.map(([k, e]) => { try { return JSON.parse(entschluesseleNode(e, PW)); } catch (err) { fehler.push('Paket ' + k + ' lässt sich nicht entschlüsseln: ' + err.message); return null; } }).filter(Boolean);
const dvb = klar.find(t => t.titel === 'De vita beata');
pruefe(dvb && !('fotos' in dvb) && dvb.saetze.length === 3 && !dvb.saetze.some(s => s.id.includes('/')), 'Paket: Inhalt falsch');
pruefe(dvb && await seite.evaluate(k => Pruefung.pruefeText(k).length === 0, dvb), 'Paket: Seite besteht die Prüfung nicht');
pruefe(!liste.some(([, e]) => JSON.stringify(e).includes('vita')), 'Paket: Klartext im Paket');
let falschesPw = false; try { entschluesseleNode(liste[0][1], PW + 'x'); } catch (_) { falschesPw = true; }
pruefe(falschesPw, 'Paket: falsches Passwort entschlüsselt');
// Neu laden: Zugang bleibt, keine doppelten Pakete
await seite.reload(); await seite.waitForSelector('.offlinekarte');
pruefe((await seite.locator('.offlinekarte').innerText()).includes('2 verschlüsselt bereit'), 'Pakete: Zahl nach Neuladen falsch');

// Hintergrund-Auftrag mit Kontrolle: Text erkennen, prüfen, „Im Hintergrund fertig machen“
const auftragsDoks = () => seite.evaluate(() => Object.entries(JSON.parse(sessionStorage.getItem('fakedb') || '{}')).filter(([k]) => k.includes('/bibliothek/auftraege/')));
await neueSeite();
await seite.locator('#ws-s1 details summary').click();
await seite.fill('#ws-rohtext', 'Vivere, Gallio frater, omnes beate volunt.');
await seite.click('#ws-erkennen');
await seite.waitForSelector('#ws-einheiten .einheit');
if (bilder) { await seite.locator('#ws-hintergrund').scrollIntoViewIfNeeded(); await seite.screenshot({ path: `${bilder}/h0-schritt2.png` }); }
await seite.click('#ws-hintergrund');
await seite.waitForSelector('.hgkarte', { timeout: 15000 }).catch(() => fehler.push('Hintergrund: Karte in der Bibliothek fehlt'));
if (bilder) await seite.screenshot({ path: `${bilder}/h1-auftrag.png` });
let doks = await auftragsDoks();
pruefe(doks.length === 1 && doks[0][1].status === 'wartet' && doks[0][1].einheiten.length === 3, 'Hintergrund: Auftrag nicht im Konto');
const [auftragPfad, auftrag] = doks[0], auftragId = auftragPfad.split('/').pop();
pruefe(auftragPfad.split('/').length === 6, 'Hintergrund: Pfad des Auftrags hat keine gerade Segmentzahl');
const ruf = await seite.evaluate(() => window.__mcp[0]);
// Anstoß = Einmal-Start der gebundenen Aufgabe auf eine volle Minute, 70 bis 130 Sekunden voraus
const voraus = ruf ? Date.parse(ruf.input.run_once_at) - Date.now() : 0;
pruefe(ruf && ruf.server === 'Claude Code Remote' && ruf.tool === 'update_trigger' && ruf.input.trigger_id === 'trig_test' && Object.keys(ruf.input).length === 2
  && /^\d{4}-\d\d-\d\dT\d\d:\d\d:00Z$/.test(ruf.input.run_once_at) && voraus > 50000 && voraus < 135000, 'Hintergrund: Claude Code nicht (richtig) angestoßen');
pruefe(await seite.locator('.tkarte.arbeit:not(.hgkarte)').count() === 0, 'Hintergrund: Werkstatt nicht geleert');
// Die Karte nennt die Startzeit und zählt herunter; der Auftrag trägt dieselbe Startzeit wie der Anstoß
pruefe(/Start um \d\d:\d\d Uhr · noch \d+ (s|min)/.test(await seite.locator('.hgkarte .tstand').innerText()), 'Hintergrund: Karte ohne Startzeit: ' + await seite.locator('.hgkarte .tstand').innerText());
pruefe(ruf && auftrag.start === Date.parse(ruf.input.run_once_at), 'Hintergrund: Startzeit im Auftrag passt nicht zum Anstoß');
{ const t1 = await seite.locator('.hgkarte .tstand').innerText(); await seite.waitForTimeout(2200);
  pruefe(t1 !== await seite.locator('.hgkarte .tstand').innerText() || / min$/.test(t1), 'Hintergrund: Sekunden bis zum Start zählen nicht herunter'); }
// Marke der Seite: unabhängig nachgerechnet (node:crypto) – PBKDF2 mit eigenem Salz-Vorsatz, HMAC über die Buchstaben
{
  const buchst = [auftrag.werk, ...auftrag.einheiten.map(e => e.text)].join(' ').toLowerCase().normalize('NFD').split('').filter(z => z >= 'a' && z <= 'z').join('');
  const soll = createHmac('sha256', pbkdf2Sync(PW, 'marke|' + auftrag.huelle.salz, 600000, 32, 'sha256')).update(buchst).digest().subarray(0, 12).toString('base64');
  pruefe(auftrag.marke === soll, 'Hintergrund: Marke der Seite fehlt oder falsch');
}
// Leiste: In jedem anderen Reiter steht der Auftrag unter dem Kopf; ein Tipp führt zur Karte
await seite.click('[data-tab=methode]');
pruefe(await seite.locator('#hgleiste').isVisible() && /Im Hintergrund: De vita beata · Start um/.test(await seite.locator('#hgleiste').innerText()), 'Leiste: fehlt außerhalb der Bibliothek: ' + await seite.locator('#hgleiste').innerText().catch(() => '–'));
if (bilder) await seite.screenshot({ path: `${bilder}/h1a-leiste.png` });
await seite.click('#hgleiste');
pruefe(await seite.locator('.hgkarte').count() === 1 && !(await seite.locator('#hgleiste').isVisible()), 'Leiste: Tipp führt nicht zur Karte (oder Leiste bleibt in der Bibliothek stehen)');
// Der Zufallsschlüssel des Auftrags steckt, mit dem Passwort verschlüsselt, in der Hülle (unabhängig mit node:crypto geöffnet)
pruefe(Buffer.from(auftrag.ck, 'base64').length === 32 && oeffneHuelleNode(auftrag.huelle, PW).equals(Buffer.from(auftrag.ck, 'base64')), 'Hintergrund: Hülle passt nicht zum Schlüssel');
pruefe(!JSON.stringify(auftrag).includes(PW), 'Hintergrund: Passwort steht im Auftrag');
// Verwerfen: Der erste Tipp macht den Knopf deutlich (rot gefüllt); ein Tipp daneben nimmt das zurück, der Auftrag bleibt
{
  const kn = seite.locator('.hgkarte [data-act=auftrag-weg]');
  await kn.click();
  pruefe(await kn.innerText() === 'Auftrag und Foto löschen?' && await kn.evaluate(k => k.classList.contains('scharf') && getComputedStyle(k).backgroundColor === 'rgb(179, 38, 30)'), 'Verwerfen: zweiter Tipp nicht deutlich');
  await seite.click('.bibkopf h2');
  pruefe(await kn.innerText() === 'Verwerfen' && await kn.evaluate(k => !k.classList.contains('scharf') && !k.dataset.sicher), 'Verwerfen: Tipp daneben nimmt die Frage nicht zurück');
  await kn.click(); await seite.click('.hgkarte .ttitel'); await kn.click();   // scharf – daneben – wieder nur scharf
  pruefe((await auftragsDoks()).length === 1 && await kn.innerText() === 'Auftrag und Foto löschen?', 'Verwerfen: nach Tipp daneben reicht ein Tipp zum Löschen');
  await seite.click('.bibkopf h2');
}
// Fortschritt: Die Sitzung meldet „läuft“ und geprüfte Sätze; die Karte zeigt es beim nächsten Blick, ohne neu zu zeichnen
{
  const setze = f => seite.evaluate(([p, f]) => { const d = JSON.parse(sessionStorage.getItem('fakedb')); Object.assign(d[p], f); sessionStorage.setItem('fakedb', JSON.stringify(d)); }, [auftragPfad, f]);
  const blick = async () => { await seite.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await seite.waitForTimeout(500); };
  const lage = () => seite.locator('.hgkarte .tstand').innerText();
  await setze({ status: 'laeuft', seit: Date.now() - 6 * 60000 }); await blick();
  pruefe((await lage()) === '3 Sätze · Sitzung arbeitet · seit 6 min' && await seite.locator('.hgkarte .tbalken i').evaluate(b => b.style.width === '10%'), 'Fortschritt: laufender Auftrag ohne Dauer: ' + await lage());
  await seite.evaluate(() => { window.__marke = document.querySelector('.hgkarte'); });
  await setze({ geschafft: 2, puls: Date.now() - 30000 }); await blick();
  pruefe((await lage()) === '2 von 3 Sätzen fertig · seit 6 min', 'Fortschritt: Zahl fehlt: ' + await lage());
  pruefe(await seite.evaluate(() => window.__marke === document.querySelector('.hgkarte') && document.querySelector('.hgkarte .tbalken i').style.width === '67%' && !document.querySelector('.hgkarte .tbalken').hidden), 'Fortschritt: Balken falsch oder Karte neu gezeichnet');
  if (bilder) await seite.screenshot({ path: `${bilder}/h1b-fortschritt.png` });
  await seite.click('[data-tab=methode]');
  pruefe(/2 von 3 Sätzen fertig/.test(await seite.locator('#hgleiste').innerText()) && await seite.locator('#hgleiste .tbalken i').evaluate(b => b.style.width === '67%'), 'Leiste: Fortschritt fehlt: ' + await seite.locator('#hgleiste').innerText());
  await seite.click('[data-tab=bibliothek]');
  await setze({ geschafft: 3, puls: Date.now() - 5000 }); await blick();
  pruefe((await lage()) === '3 von 3 Sätzen fertig · wird verschlüsselt und hochgeladen', 'Fortschritt: letzter Abschnitt fehlt: ' + await lage());
  await setze({ geschafft: 2, puls: Date.now() - 30000 }); await blick();
  pruefe(await seite.locator('.hgkarte [data-act=auftrag-anstossen]').count() === 0, 'Fortschritt: laufender Auftrag bietet „Nochmal anstoßen“');
  // hängend: mit Lebenszeichen nach 15 Minuten Stille; ohne Lebenszeichen erst nach 10 Minuten + 3 je Satz (hier 19)
  await setze({ seit: Date.now() - 30 * 60000, puls: Date.now() - 16 * 60000 }); await blick();
  pruefe((await lage()).includes('seit 16 min kein Lebenszeichen') && await seite.locator('.hgkarte [data-act=auftrag-anstossen]').count() === 1, 'Fortschritt: Stille nach Lebenszeichen nicht erkannt: ' + await lage());
  await setze({ puls: 0, geschafft: 0, seit: Date.now() - 18 * 60000 }); await blick();
  pruefe(!(await lage()).includes('Lebenszeichen') && await seite.locator('.hgkarte [data-act=auftrag-anstossen]').count() === 0, 'Fortschritt: Lauf ohne Lebenszeichen zu früh als hängend gemeldet');
  await setze({ seit: Date.now() - 20 * 60000 }); await blick();
  pruefe((await lage()).includes('kein Lebenszeichen'), 'Fortschritt: Lauf ohne Lebenszeichen nie als hängend gemeldet');
  await setze({ status: 'wartet', seit: 0, puls: 0, geschafft: 0 }); await blick();
}
// Die Claude-Code-Sitzung nachgestellt, mit dem echten Werkzeug: plan → Sätze → pruefe → paket
{
  const ordner = mkdtempSync(join(tmpdir(), 'auftrag-')), liste = join(ordner, 'liste.json'), ziel = join(ordner, 'lektionen.enc.json');
  writeFileSync(liste, JSON.stringify([{ id: auftragId, data: auftrag, version: 1 }]));
  const lauf = b => { try { return execSync(`node ${join(wurzel, 'tools/auftrag.mjs')} ${b}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { return 'EXIT ' + e.status + ' ' + e.stdout; } };
  pruefe(lauf(`plan ${liste} ${ordner}`).includes('3 Sätze'), 'Werkzeug: plan findet den Auftrag nicht');
  const dir = join(ordner, auftragId);
  pruefe(readFileSync(join(dir, 'prompt-2.txt'), 'utf8').includes('Analysiere NUR Einheit 2'), 'Werkzeug: Anweisung fehlt');
  const halb = JSON.parse(JSON.stringify(SAETZE[1])); delete halb.gut;
  writeFileSync(join(dir, 'satz-2.json'), JSON.stringify(halb));
  pruefe(lauf(`pruefe ${dir} 2`).startsWith('EXIT 1') && readFileSync(join(dir, 'korrektur-2.txt'), 'utf8').includes('hatte Fehler:'), 'Werkzeug: unvollständiger Satz nicht abgelehnt');
  pruefe(lauf(`paket ${dir} ${ziel}`).includes('NICHT FERTIG'), 'Werkzeug: Paket trotz fehlender Sätze');
  // Fortschritt zählt nur Sätze, die geprüft vorliegen: Satz 1 gut, Satz 2 noch unvollständig → 1 von 3
  writeFileSync(join(dir, 'satz-1.json'), JSON.stringify(SAETZE[0]));
  const aus1 = lauf(`pruefe ${dir} 1`);
  pruefe(aus1.startsWith('ok') && aus1.includes('Fortschritt 1 von 3') && /\{"geschafft": 1, "puls": \d{13}\}/.test(aus1), 'Werkzeug: Fortschritt nach dem ersten Satz fehlt: ' + aus1.slice(0, 160));
  SAETZE.forEach((s, i) => writeFileSync(join(dir, `satz-${i + 1}.json`), JSON.stringify(s)));
  for (const n of [1, 2, 3]) pruefe(lauf(`pruefe ${dir} ${n}`).startsWith('ok'), `Werkzeug: Satz ${n} besteht die Prüfung nicht`);
  writeFileSync(ziel, JSON.stringify({ v: 1, eintraege: [{ salz: 'AAAA', iv: 'AAAA', daten: 'x'.repeat(50) }] }));   // vorhandene Lektion bleibt
  pruefe(lauf(`paket ${dir} ${ziel}`).startsWith('ok'), 'Werkzeug: Paket nicht gebaut');
  const datei = readFileSync(ziel, 'utf8'), paket = JSON.parse(datei), e = paket.eintraege.find(x => x.auftrag === auftragId);
  pruefe(paket.eintraege.length === 2 && !!e, 'Werkzeug: Eintrag fehlt oder vorhandene Lektion verloren');
  pruefe(!datei.includes('Gallio') && !datei.includes(auftrag.ck), 'Werkzeug: Klartext oder Schlüssel im Paket');
  let klar = null; try { klar = JSON.parse(entschluesseleUmschlagNode(e, PW)); } catch (err) { fehler.push('Werkzeug: Paket lässt sich mit dem Passwort nicht öffnen: ' + err.message); }
  pruefe(klar && klar.id === auftragId && klar.saetze.length === 3 && klar.titel === 'De vita beata', 'Werkzeug: Inhalt des Pakets falsch');
  pruefe(klar && await seite.evaluate(k => Pruefung.pruefeText(k).length === 0, klar), 'Werkzeug: Lektion besteht die Prüfung der App nicht');
  let falsch = false; try { entschluesseleUmschlagNode(e, PW + 'x'); } catch (_) { falsch = true; }
  pruefe(falsch, 'Werkzeug: falsches Passwort öffnet das Paket');
  lauf(`paket ${dir} ${ziel}`);
  pruefe(JSON.parse(readFileSync(ziel, 'utf8')).eintraege.length === 2, 'Werkzeug: zweiter Lauf legt die Lektion doppelt ab');
  // Dieselbe Seite noch einmal abgeschickt (neue Kennung, gleiche Marke): ersetzt den alten Eintrag; andere Marke kommt dazu
  const nochmal = (id, marke) => {
    writeFileSync(liste, JSON.stringify([{ id, data: { ...auftrag, id, marke }, version: 1 }]));
    lauf(`plan ${liste} ${ordner}`);
    SAETZE.forEach((s, i) => writeFileSync(join(ordner, id, `satz-${i + 1}.json`), JSON.stringify(s)));
    return lauf(`paket ${join(ordner, id)} ${ziel}`);
  };
  const aus2 = nochmal('zweiter-auftrag', auftrag.marke), p2 = JSON.parse(readFileSync(ziel, 'utf8'));
  pruefe(aus2.includes('ersetzt') && p2.eintraege.length === 2 && p2.eintraege.some(x => x.auftrag === 'zweiter-auftrag' && x.marke === auftrag.marke) && !p2.eintraege.some(x => x.auftrag === auftragId), 'Werkzeug: gleiche Seite ersetzt den alten Eintrag nicht: ' + aus2.slice(0, 200));
  nochmal('dritter-auftrag', 'QUJDREVGR0hJSktM');
  pruefe(JSON.parse(readFileSync(ziel, 'utf8')).eintraege.length === 3, 'Werkzeug: andere Seite hat einen Eintrag verdrängt');
}
// Auftrag läuft in einer anderen Sitzung: plan lässt ihn liegen; hängt er (über 25 Minuten), nimmt plan ihn wieder
{
  const ordner = mkdtempSync(join(tmpdir(), 'auftrag-')), liste = join(ordner, 'liste.json');
  const plan = a => { writeFileSync(liste, JSON.stringify([{ id: auftragId, data: a, version: 2 }])); return execSync(`node ${join(wurzel, 'tools/auftrag.mjs')} plan ${liste} ${ordner}`, { encoding: 'utf8' }); };
  pruefe(plan({ ...auftrag, status: 'laeuft', seit: Date.now() - 60000 }).includes('Kein wartender Auftrag'), 'Werkzeug: laufender Auftrag wird doppelt geplant');
  pruefe(plan({ ...auftrag, status: 'laeuft', seit: Date.now() - 1800000 }).includes('3 Sätze'), 'Werkzeug: hängender Auftrag bleibt liegen');
  pruefe(plan({ ...auftrag, status: 'fehler', fehler: 'x' }).includes('Kein wartender Auftrag'), 'Werkzeug: gescheiterter Auftrag startet ungefragt neu');
}
// Gescheitert: Karte sagt warum, „Nochmal anstoßen“ stellt auf „wartet“ zurück und stößt Claude Code wieder an
await seite.evaluate(p => { const d = JSON.parse(sessionStorage.getItem('fakedb')); Object.assign(d[p], { status: 'fehler', fehler: 'Push abgelehnt' }); sessionStorage.setItem('fakedb', JSON.stringify(d)); }, auftragPfad);
await seite.reload(); await geladen();
await seite.click('[data-tab=bibliothek]');
await seite.waitForSelector('.hgkarte [data-act=auftrag-anstossen]', { timeout: 10000 }).catch(() => fehler.push('Hintergrund: „Nochmal anstoßen“ fehlt nach Fehler'));
pruefe((await seite.locator('.hgkarte').innerText()).includes('Push abgelehnt'), 'Hintergrund: Karte nennt den Fehler nicht');
await seite.click('.hgkarte [data-act=auftrag-anstossen]');
await seite.waitForFunction(() => window.__mcp.length === 1, null, { timeout: 10000 }).catch(() => fehler.push('Hintergrund: „Nochmal anstoßen“ stößt nicht an'));
doks = await auftragsDoks();
pruefe(doks.length === 1 && doks[0][1].status === 'wartet' && !doks[0][1].fehler && doks[0][1].ck === auftrag.ck && doks[0][1].einheiten.length === 3, 'Hintergrund: Auftrag nach „Nochmal anstoßen“ nicht wieder wartend (oder beschädigt)');
// Die Sitzung meldet „fertig“: Karte zeigt es, „Ausblenden“ räumt auf
await seite.evaluate(p => { const d = JSON.parse(sessionStorage.getItem('fakedb')); d[p].status = 'fertig'; sessionStorage.setItem('fakedb', JSON.stringify(d)); }, auftragPfad);
await seite.reload(); await geladen();
await seite.click('[data-tab=bibliothek]');
await seite.waitForSelector('.hgkarte.fertig', { timeout: 10000 }).catch(() => fehler.push('Hintergrund: fertiger Auftrag wird nicht angezeigt'));
pruefe((await seite.locator('.hgkarte').innerText()).includes('liegt in der Web App'), 'Hintergrund: Karte sagt nicht, wo die Lektion liegt');
if (bilder) await seite.screenshot({ path: `${bilder}/h2-fertig.png` });
// Die fertige Karte bleibt als Liste „In der Web App“ stehen. Löschen braucht zwei Tipps und sagt, was geht und was bleibt
{
  const karte = seite.locator('.hgkarte'), kn = karte.locator('[data-act=auftrag-weg]');
  pruefe((await karte.locator('.tmarke').innerText()).toLowerCase() === 'in der web app' && await kn.innerText() === 'Karte löschen', 'Fertig: Karte nicht als „In der Web App“ beschriftet: ' + await kn.innerText());
  pruefe((await karte.locator('.hgwas').innerText()).includes('Die Lektion bleibt in der Web App'), 'Fertig: Hinweis fehlt, was Löschen bewirkt');
  await kn.click();
  pruefe(await kn.innerText() === 'Karte und Foto löschen?' && (await auftragsDoks()).length === 1, 'Fertig: erster Tipp löscht schon (oder fragt nicht deutlich)');
  await kn.click();
}
await seite.waitForFunction(() => !document.querySelector('.hgkarte'));
pruefe((await auftragsDoks()).length === 0, 'Hintergrund: Auftrag nach „Karte löschen“ noch im Konto');
// Ohne Kontrolle: ein Knopf – erkennen und gleich abschicken
await neueSeite();
await seite.locator('#ws-s1 details summary').click();
await seite.fill('#ws-rohtext', 'Vivere, Gallio frater, omnes beate volunt.');
if (bilder) { await seite.locator('#ws-auto').scrollIntoViewIfNeeded(); await seite.screenshot({ path: `${bilder}/h3-schritt1.png` }); }
await seite.click('#ws-auto');
await seite.waitForSelector('.hgkarte', { timeout: 15000 }).catch(() => fehler.push('Ohne Kontrolle: Auftrag nicht abgeschickt'));
doks = await auftragsDoks();
pruefe(doks.length === 1 && doks[0][1].einheiten.length === 3 && await seite.evaluate(() => window.__mcp.length) === 1, 'Ohne Kontrolle: Auftrag oder Anstoß fehlt');
await seite.click('.hgkarte [data-act=auftrag-weg]'); await seite.click('.hgkarte [data-act=auftrag-weg]');
await seite.waitForFunction(() => !document.querySelector('.hgkarte'));
pruefe((await auftragsDoks()).length === 0, 'Hintergrund: Verwerfen löscht den Auftrag nicht');
} else pruefe(await seite.locator('.offlinekarte').count() === 0, 'Seneca: Karte „Offline-App“ sollte fehlen');

// Text entfernen (zweistufig) – mit seinen Fotos
await neueKarte().locator('[data-act=text-weg]').click();
await neueKarte().locator('[data-act=text-weg]').click();
pruefe(await seite.locator('.regal .tkarte').count() === 1, 'App: Text nicht entfernt');
pruefe(await seite.evaluate(() => window.__geloescht.length) === 2, 'App: Fotos des Textes nicht gelöscht');
pruefe(await seite.evaluate(() => !Object.keys(JSON.parse(sessionStorage.getItem('fakedb'))).some(k => k.includes('/texte/') && !k.endsWith('/seneca-probe'))), 'App: Textdokument nicht aus dem Konto gelöscht');
if (FASSUNG === 'latein') { await seite.waitForTimeout(200); pruefe((await pakete()).length === 1, 'Pakete: beim Entfernen nicht gelöscht'); }

// Seite verwerfen (Knopf oben in Schritt 1): erst Rückfrage, dann ist alles weg
await neueSeite();
pruefe(await seite.locator('#ws-erkennen').count() === 1, 'Verwerfen: Werkstatt nicht offen');
pruefe(await seite.locator('#ws-neu1').isHidden() && await seite.locator('#ws-neu').isHidden(), 'Verwerfen: Knöpfe bei leerer Seite sichtbar');
await seite.locator('#ws-s1 details summary').click();
await seite.fill('#ws-rohtext', 'Vivere, Gallio frater, omnes beate volunt.');
await seite.click('#ws-erkennen');
await seite.waitForSelector('#ws-einheiten .einheit');
await seite.click('#ws-neu1');
pruefe((await seite.locator('#ws-s1-status').innerText()).includes('Erneut tippen'), 'Verwerfen: keine Rückfrage');
pruefe(await seite.locator('#ws-einheiten .einheit').count() === 3, 'Verwerfen: schon beim ersten Tippen verworfen');
await seite.click('#ws-neu1');
await seite.waitForFunction(() => !document.querySelector('#ws-einheiten .einheit'));
await seite.click('[data-tab=bibliothek]');
pruefe(await seite.locator('.tkarte.arbeit').count() === 0, 'Verwerfen: Seite steht noch in der Bibliothek');

// Geschlossen während der Analyse: beim Öffnen geht es von selbst weiter; stehengebliebene Anzeigen verschwinden
await neueSeite();
await seite.locator('#ws-s1 details summary').click();
await seite.fill('#ws-rohtext', 'Vivere, Gallio frater, omnes beate volunt.');
await seite.click('#ws-erkennen');
await seite.waitForSelector('#ws-einheiten .einheit');
await seite.evaluate(() => sessionStorage.setItem('fakeInfo', '1'));
await seite.waitForTimeout(800);
await seite.reload(); await geladen();
await seite.evaluate(() => sessionStorage.removeItem('fakeInfo'));
await neueSeite();
await seite.waitForTimeout(300);
const liste = await seite.locator('#ws-fortschritt').innerText();
pruefe(!liste.includes('denkt nach') && (liste.match(/wartet/g) || []).length === 3, 'Weiter: alte Anzeige „Claude denkt nach“ bleibt stehen: ' + liste.replace(/\s+/g, ' '));
pruefe(await seite.evaluate(() => window.__aufrufe.length) === 0, 'Weiter: ohne unterbrochenen Lauf von selbst analysiert');
pruefe(await seite.locator('#ws-weiter').isVisible(), 'Weiter: Knopf „Fehlende analysieren“ fehlt');
await seite.evaluate(() => { window.__haengt = true; });
await seite.click('#ws-weiter');
await seite.waitForFunction(() => Object.entries(JSON.parse(sessionStorage.getItem('fakedb') || '{}')).some(([k, v]) => k.endsWith('/werkstatt') && v.einheiten?.filter(e => e.status === 'laeuft').length === 2), null, { timeout: 5000 })
  .catch(() => fehler.push('Weiter: laufende Sätze nicht als „läuft“ gespeichert'));
await seite.click('[data-tab=bibliothek]');
await seite.reload(); await geladen();
await seite.waitForFunction(() => window.__aufrufe.filter(a => a.art === 'analyse').length >= 3, null, { timeout: 10000 }).catch(() => fehler.push('Weiter: Analyse geht nach dem Öffnen nicht von selbst weiter'));
await seite.waitForFunction(() => document.querySelector('.tkarte.arbeit .tstand')?.textContent.includes('3 von 3'), null, { timeout: 10000 })
  .catch(async () => fehler.push('Weiter: Karte in der Bibliothek zählt nicht mit: ' + await seite.locator('.tkarte.arbeit').innerText().catch(() => '–')));
await seite.click('[data-act=neue-seite]');
await seite.locator('#ws-neu').click(); await seite.locator('#ws-neu').click();

// Dunkelmodus
await seite.emulateMedia({ colorScheme: 'dark' });
await neueSeite();
if (bilder) await seite.screenshot({ path: `${bilder}/n5-dunkel.png` });

await browser.close(); server.close();
if (fehler.length) { console.log('FEHLER:\n' + fehler.join('\n')); process.exit(1); }
console.log(`ok: Artefakt ${FASSUNG} – Werkstatt, Bibliothek, Fotos und Konto ohne Fehler`);
