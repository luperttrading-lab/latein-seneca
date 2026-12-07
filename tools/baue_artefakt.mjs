// Baut artefakt/seneca.html: die ganze App als eine Seite für claude.ai (Artefakt).
// Quelle sind dieselben Dateien wie für GitHub Pages: index.html (Gerüst), style.css, pruefung.js,
// daten.js, werkstatt.js, app.js.  Aufruf: node tools/baue_artefakt.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const lies = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const index = lies('index.html');
const version = index.match(/APP_VERSION = '([^']+)'/)[1];

// Rumpf aus index.html, ohne die Skript-Verweise – sie werden unten eingebettet
let rumpf = index.match(/<body>([\s\S]*)<\/body>/)[1].replace(/\s*<script src="[^"]+"><\/script>/g, '');

// Vollständiges Dokument: style.css bringt die Sicherheitsabstände (env(safe-area-inset-*)) selbst mit,
// deshalb viewport-fit=cover wie in der Pages-Fassung.
const skripte = ['pruefung.js', 'daten.js', 'werkstatt.js', 'app.js'].map(lies).join('\n');
const html = `<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="claude:viewport-fit-sides" content="cover">
<title>Seneca übersetzen</title>
<style>
${lies('style.css')}
</style>
<script>const APP_VERSION = '${version}';</script>
</head>
<body>
${rumpf.trim()}
<script>
${skripte.replace(/<\/script/gi, '<\\/script')}
</script>
</body>
</html>
`;
mkdirSync(new URL('../artefakt/', import.meta.url), { recursive: true });
writeFileSync(new URL('../artefakt/seneca.html', import.meta.url), html);
console.log(`artefakt/seneca.html: Version ${version}, ${(html.length / 1024).toFixed(0)} KB`);
