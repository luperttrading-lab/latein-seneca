// Baut die claude.ai-Fassungen (Artefakte) als je ein vollständiges HTML-Dokument aus denselben Quellen
// wie GitHub Pages: index.html (Gerüst), style.css, pruefung.js, daten.js, werkstatt.js, app.js.
// Dazu scan.js (Begradigen von Buchfotos, erzeugt im Repo luperttrading-lab/Latein-satz) – nur in den Artefakten,
// weil nur sie Fotos annehmen.
//   artefakt/seneca.html  – „Seneca übersetzen“ (Start: Übersetzen, mit dem eingebauten Seneca-Text)
//   artefakt/latein.html  – „Latein Satz für Satz“ (Start: Bibliothek, nur eigene Seiten)
// daten.js steckt in beiden: werkstatt.js nimmt einen Seneca-Satz als Formatbeispiel für Claude.
// Aufruf: node tools/baue_artefakt.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const lies = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const index = lies('index.html');
const version = index.match(/APP_VERSION = '([^']+)'/)[1];

const FASSUNGEN = [
  { datei: 'seneca.html', konfig: { name: 'Seneca übersetzen', start: 'text', beispiel: false, eingebaut: true } },
  { datei: 'latein.html', konfig: { name: 'Latein Satz für Satz', start: 'bibliothek', beispiel: false, eingebaut: false } },
];

// Rumpf aus index.html, ohne die Skript-Verweise – sie werden unten eingebettet
const rumpf = index.match(/<body>([\s\S]*)<\/body>/)[1].replace(/\s*<script src="[^"]+"><\/script>/g, '').trim();
const skripte = ['pruefung.js', 'daten.js', 'scan.js', 'werkstatt.js', 'app.js'].map(lies).join('\n').replace(/<\/script/gi, '<\\/script');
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
