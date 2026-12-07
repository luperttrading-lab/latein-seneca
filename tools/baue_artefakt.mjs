// Baut die claude.ai-Fassungen (Artefakte) als je ein vollständiges HTML-Dokument aus denselben Quellen
// wie GitHub Pages: index.html (Gerüst), style.css, pruefung.js, daten.js, werkstatt.js, app.js.
// Dazu scan.js (Begradigen von Buchfotos, erzeugt im Repo luperttrading-lab/Latein-satz) – nur in den Artefakten,
// weil nur sie Fotos annehmen.
//   artefakt/seneca.html  – „Seneca übersetzen“ (Start: Übersetzen, mit dem eingebauten Seneca-Text)
//   artefakt/latein.html  – „Latein Satz für Satz“ (Start: Bibliothek, nur eigene Seiten)
// Dazu die Offline-App „Latein Satz für Satz“ für GitHub Pages im Repo luperttrading-lab/Latein-satz: artefakt/offline/
// mit index.html (alles eingebettet), Manifest und Service Worker (Quellen in offline/) und den Symbolen. Den Ordner
// ins Repo Latein-satz kopieren (siehe README). Die Seneca-Web-App ist index.html selbst.
// daten.js steckt in beiden: werkstatt.js nimmt einen Seneca-Satz als Formatbeispiel für Claude.
// Aufruf: node tools/baue_artefakt.mjs
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';

const lies = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const index = lies('index.html');
const version = index.match(/APP_VERSION = '([^']+)'/)[1];

const FASSUNGEN = [
  { datei: 'seneca.html', konfig: { name: 'Seneca übersetzen', start: 'text', beispiel: false, eingebaut: true,
    artefakt: 'https://claude.ai/artifact/EM8QYEVRPWn95FFsMkh4tx' } },
  { datei: 'latein.html', konfig: { name: 'Latein Satz für Satz', start: 'bibliothek', beispiel: false, eingebaut: false,
    weitergabe: true, artefakt: 'https://claude.ai/artifact/DbHCWFFm1iCh3JLk5m7Nzz' } },
];

// Rumpf aus index.html, ohne die Skript-Verweise – sie werden unten eingebettet
const rumpf = index.match(/<body>([\s\S]*)<\/body>/)[1].replace(/\s*<script src="[^"]+"><\/script>/g, '').trim();
const bette = liste => liste.map(lies).join('\n').replace(/<\/script/gi, '<\\/script');
const skripte = bette(['pruefung.js', 'daten.js', 'begriffe.js', 'formen.js', 'scan.js', 'werkstatt.js', 'app.js']);
const stil = lies('style.css');

mkdirSync(new URL('../artefakt/', import.meta.url), { recursive: true });
for (const { datei, konfig } of FASSUNGEN) {
  // style.css bringt die Sicherheitsabstände (env(safe-area-inset-*)) selbst mit, deshalb viewport-fit=cover
  const html = `<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="claude:viewport-fit-sides" content="cover">
<title>${konfig.name}</title>
<style>
${stil}
</style>
<script>const APP_VERSION = '${version}'; window.APP_KONFIG = ${JSON.stringify(konfig).replace(/</g, '\\u003c')};</script>
</head>
<body>
${rumpf}
<script>
${skripte}
</script>
</body>
</html>
`;
  writeFileSync(new URL('../artefakt/' + datei, import.meta.url), html);
  console.log(`artefakt/${datei}: ${konfig.name}, Version ${version}, ${(html.length / 1024).toFixed(0)} KB`);
}

// ───────── Offline-App „Latein Satz für Satz“ (GitHub Pages im Repo Latein-satz): ein Dokument, alles eingebettet
{
  const konfig = { name: 'Latein Satz für Satz', start: 'bibliothek', beispiel: false, eingebaut: false, speicher: 'latein',
    webapp: true, artefakt: 'https://claude.ai/artifact/DbHCWFFm1iCh3JLk5m7Nzz' };
  const ersetze = (text, alt, neu) => { if (!text.includes(alt)) throw new Error('index.html: nicht gefunden: ' + alt); return text.replace(alt, () => neu); };
  let html = index;
  html = ersetze(html, '<meta name="apple-mobile-web-app-title" content="Seneca">', '<meta name="apple-mobile-web-app-title" content="Latein">');
  html = html.replace(/<meta name="description" content="[^"]*">/, '<meta name="description" content="Latein übersetzen, Satz für Satz mit Methode – eigene Lektionen, auch offline.">');
  html = ersetze(html, '<link rel="stylesheet" href="style.css">', `<style>\n${stil}\n</style>`);
  html = ersetze(html, '<title>Seneca übersetzen</title>', '<title>Latein Satz für Satz</title>');
  html = html.replace(/(const APP_VERSION = '[^']+';[^\n]*\n)/, (_, z) => `${z}window.APP_KONFIG = ${JSON.stringify(konfig).replace(/</g, '\\u003c')};\n`);
  html = ersetze(html, '<span class="autor" id="autor">Seneca</span> <span class="schrift" id="schrift">De vita beata</span>',
    '<span class="autor" id="autor">Latein Satz für Satz</span> <span class="schrift" id="schrift"></span>');
  // Skripte einbetten; scan.js nicht – ohne Claude nimmt die Offline-App keine Fotos an
  const quellen = [...html.matchAll(/<script src="([a-z]+\.js)"><\/script>/g)].map(m => m[1]);
  if (quellen.join() !== 'pruefung.js,daten.js,begriffe.js,formen.js,werkstatt.js,app.js') throw new Error('index.html: Skripte unerwartet: ' + quellen);
  html = html.replace(/\s*<script src="[^"]+"><\/script>/g, '');
  html = ersetze(html, '</body>', `<script>\n${bette(quellen)}\n</script>\n</body>`);
  html = ersetze(html, '<!doctype html>\n', '<!doctype html>\n<!-- Erzeugt von tools/baue_artefakt.mjs im Repo luperttrading-lab/latein-seneca – nicht von Hand ändern. -->\n');
  if (!html.includes('window.APP_KONFIG')) throw new Error('APP_KONFIG nicht eingesetzt');
  const ziel = new URL('../artefakt/offline/', import.meta.url);
  mkdirSync(ziel, { recursive: true });
  writeFileSync(new URL('index.html', ziel), html);
  for (const f of ['offline/manifest.webmanifest', 'offline/sw.js', 'offline/icon-192.png', 'offline/icon-512.png', 'offline/apple-touch-icon.png'])
    copyFileSync(new URL('../' + f, import.meta.url), new URL(f.split('/').pop(), ziel));
  console.log(`artefakt/offline/: Offline-App ${konfig.name}, Version ${version}, ${(html.length / 1024).toFixed(0)} KB`);
}
