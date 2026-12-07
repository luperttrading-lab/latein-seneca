# Übergabe: Übersetzungs-App ↔ Scan-App

Stand 07.12.2026, Version 3.6. Für eine andere Claude-Sitzung, die den Scanner (Begradigen von
Buchfotos) mit der Übersetzungs-App zusammenbringt. Repo: `luperttrading-lab/latein-seneca` (öffentlich).

## 1. Was es gibt

| App | Link | Rolle |
|---|---|---|
| **Latein Satz für Satz** | https://claude.ai/artifact/DbHCWFFm1iCh3JLk5m7Nzz (Slug `65f6ef47-a6ef-4ae4-b461-88070fec3487`) | Hauptapp: Bibliothek, neue Seite per Foto, Übersetzen |
| Seneca übersetzen | https://claude.ai/artifact/EM8QYEVRPWn95FFsMkh4tx (Slug `6c163df2-f56b-4903-abfa-a2cf5a92c521`) | gleiche App, Start im Seneca-Text |
| Seneca-Web-App (GitHub Pages) | https://luperttrading-lab.github.io/latein-seneca/ | offline, ohne Claude, Seneca + Einfügen – bleibt so (Entscheidung des Nutzers, 07.12.2026) |
| Offline-App „Latein Satz für Satz“ (GitHub Pages, Repo `Latein-satz`) | https://luperttrading-lab.github.io/Latein-satz/ | offline, ohne Claude: Lektionen aus „Latein Satz für Satz“ einfügen und übersetzen; kein Seneca; eigener Gerätespeicher. Gebaut hier (`artefakt/offline/`), liegt in der Wurzel von `Latein-satz` |

Beide claude.ai-Apps entstehen aus denselben Quellen (`node tools/baue_artefakt.mjs` →
`artefakt/latein.html`, `artefakt/seneca.html`). Fähigkeiten: `sample` mit Bildern, `db`, `user`, `assets`.

## 2. Zwei harte Randbedingungen

1. **Claude nur in claude.ai-Artefakten.** Texterkennung und Analyse laufen über die Fähigkeit
   `sample` (Nutzung aus dem eigenen Claude-Konto, kein API-Schlüssel). Eine App auf GitHub Pages
   hat das nicht.
2. **Speicher je Artefakt.** `db` und `assets` gehören zu genau einem Artefakt. Eine zweite App
   sieht Bibliothek, Fotos, Vokabeln und Fortschritt der ersten nicht.

Daraus folgt die Empfehlung: **den Scanner in „Latein Satz für Satz“ einbauen**, nicht die
Übersetzung in die Scan-App.

## 3. Scanner: eingebaut seit Version 3.1 (07.12.2026)

`scan.js` (aus `luperttrading-lab/Latein-satz`, dort `tools/baue_scan.mjs`; Hauptzweig) stellt
`Scan.begradige(datei)` bereit: File oder Blob rein, JPEG-Blob der begradigten Seite raus, Rechnung im Web Worker
über eine `blob:`-Adresse, Brennweite aus den Fotodaten, wirft bei zu wenig Text. `werkstatt.js` schickt in
`nimmFotos()` jedes gewählte, aufgenommene oder eingefügte Bild hindurch; „Text erkennen“ ist währenddessen
gesperrt (in Chromium am Rechner etwa 3 s je Foto, am iPhone noch nicht gemessen). Geht es nicht, bleibt das Foto
unverändert. Der Knopf „Original verwenden“ schaltet zwischen begradigtem Foto und Original um.
`tools/baue_artefakt.mjs` bettet `scan.js` vor `werkstatt.js` ein; GitHub Pages lädt es nicht, weil dort keine
Fotos angenommen werden. Test: `tests/werkstatt_rundgang.mjs` mit `tests/buchseite-probe.jpg` (selbst gesetzte
Seite mit sinnfreiem Text, künstlich verbogen).

Kern ändern: im Repo `Latein-satz` ändern, dort `npm test` und `npm run scan`, dann `scan.js` hierher kopieren,
`APP_VERSION` hochzählen, bauen, testen, beide Artefakte veröffentlichen. Messwerte, Grenzen und offene Punkte des
Kerns stehen in der README von `Latein-satz`. Bekannt: Bei eingefügten Bildern fehlen die Fotodaten, das
Seitenverhältnis ist dann bis 2 % ungenau; die Höhe außerhalb großer Textblöcke bis etwa 4 %. Für die
Texterkennung ist beides unerheblich.

### Ursprünglicher Plan (zur Einordnung)

Der Rechenkern existiert (Repo `luperttrading-lab/Latein-satz`, Zweig `claude/sleepy-cannon-fde25u`,
noch nicht auf `main`): `entzerre(bild, { brennweite })` aus `kern/entzerren.js`, `bild = {w, h, data}`
(RGBA wie `ImageData`), Ergebnis `{bild, karte, diag}`; ES-Module ohne fremde Pakete.

Die Übersetzungs-App braucht darum nur eine dünne Hülle:

```js
// Foto (Blob/File, auch PNG aus der Zwischenablage) → begradigtes Seitenbild als JPEG-Blob.
// Darf werfen, wenn keine Seite erkannt wird; dann nimmt die App das Foto unverändert.
async function begradige(datei) {
  // Blob → Canvas → ImageData → entzerre({w,h,data}, {brennweite aus EXIF, falls vorhanden})
  // → ImageData → Canvas → toBlob('image/jpeg', 0.9); Rechnung in einem Web Worker (blob:-URL),
  // damit die Oberfläche nicht einfriert.
}
```

Was die Scan-Sitzung dafür liefern sollte: den Zweig nach `main` bringen, `kern/` frei von DOM und
Node-Abhängigkeiten halten (ist es laut README), Rechenzeit für ein Handyfoto (≈ 1500 × 2000) im
Browser messen und nennen. Die Übersetzungs-App bündelt `kern/*.js` beim Bauen (Module zu einem
Skript zusammenziehen) – im Artefakt gibt es keine Nachlade-Imports.

Einhängepunkt in `werkstatt.js`, Funktion `nimmFotos(dateien)` (Schritt 1 „Foto der Buchseite“):
jedes gewählte, aufgenommene oder eingefügte Bild durch `begradige()` schicken, bevor es in
`fotos` landet. Danach läuft alles unverändert: Vorschau, Texterkennung (`erkennen()` schneidet
das Bild in 3 waagrechte Streifen, `streifen()`), Speichern als Asset (`speichereFotos()` in
`app.js`: 2000 px + 360-px-Vorschau), Bibliothek.

Den Scanner-Code als eigene Datei `scan.js` ins Repo legen, in `tools/baue_artefakt.mjs` in die
Liste `['pruefung.js', 'daten.js', 'werkstatt.js', 'app.js']` vor `werkstatt.js` aufnehmen und in
`index.html` als `<script src="scan.js">` einbinden. Keine externen Bibliotheken außer von den
erlaubten CDNs (cdnjs, jsdelivr/npm, unpkg) – bei OpenCV.js an die Größe (≈ 8 MB) denken.

Übergangslösung, die heute schon geht: Scan-App gibt das begradigte Bild aus → in der Fotos-App
„Kopieren“ → in „Latein Satz für Satz“ unter „Neue Seite“ ins gestrichelte Feld lange drücken →
„Einsetzen“.

## 4. Aufbau der Übersetzungs-App

| Datei | Inhalt |
|---|---|
| `index.html` | Gerüst, `APP_VERSION` (bei jeder Änderung hochzählen) |
| `style.css` | Gestaltung hell/dunkel; Satzgliedfarben nach Schulbuch (Prädikat blau, Subjekt rot …) |
| `begriffe.js` | Erklär-Verzeichnis der Fachbegriffe (seit 3.4), antippbar in Aufgaben, Lösungen, Wortkarte, Methode |
| `daten.js` | eingebauter, von Hand analysierter Text (Seneca, De vita beata 1,1–2) – Datenformat oben in der Datei |
| `pruefung.js` | formale Prüfung der Satzdaten (`Pruefung.pruefeText`, `pruefeSatz`) |
| `werkstatt.js` | „Neue Seite“: Foto → Texterkennung (Claude) → Text prüfen → Analyse je Satz → Übernahme |
| `app.js` | Bibliothek, Übersetzen (geführte Schritte, Satzbild, Wortkarten, sokratische Prüfung), Vokabeln, Methode, Speicher |
| `tools/baue_artefakt.mjs` | baut beide Artefakte; Name/Startansicht über `window.APP_KONFIG` |
| `tests/` | `pruefe_daten.mjs`, `app_rundgang.mjs` (Pages), `werkstatt_rundgang.mjs` (Artefakt, `FASSUNG=latein` für die Hauptapp) – Claude, `db` und `assets` werden nachgebaut |

Speicher im Konto (privat, `data/users/<id>/…`): `stand` (Fortschritt, Position, Gespräche,
zuletzt benutzt), `vokabeln`, `werkstatt` (angefangene Seite inkl. Foto-Ids),
`bibliothek/texte/<textId>` (`{id, json}`; der Text als JSON, mit `fotos: [{id, thumb}]`).
Fotos: Assets, angezeigt über `/_blob/<id>`.

## 5. Regeln

- Lehrbuchtexte und Fotos sind urheberrechtlich geschützt: nur im privaten Konto-Speicher, nie ins
  öffentliche Repo (Testbilder: eigene oder gemeinfreie).
- Nach jeder Änderung: `APP_VERSION` hochzählen, `node tools/baue_artefakt.mjs`, alle Tests,
  dann **beide** Artefakte neu veröffentlichen (`publish_files` mit Slug und `base_version`).
  Neue Fähigkeit: erst `declare_capabilities`, dann veröffentlichen.
- Antworten an den Nutzer: Deutsch, per du, Belege mit [Sicher]/[Wahrscheinlich]/[Vermutung];
  am Ende der aktuelle App-Link, ganz unten die Kostenzeile aus `tools/kosten.py` (siehe `CLAUDE.md`).

## 6. Offen

- Begradigen am iPhone ungeprüft: Rechenzeit, Speicher bei großen Fotos, Worker in der Claude-App. Probe ohne
  Claude: https://luperttrading-lab.github.io/Latein-satz/zeit.html
- Der echte Weg mit Claude (Texterkennung, Analyse, sokratische Prüfung) ist am iPhone noch nicht
  erprobt; die Tests bauen Claude nach.
- iOS-Dateiwähler in der Claude-App: ob „Foto auswählen“ die Mediathek anbietet, ist ungeprüft;
  Einfügen aus der Zwischenablage ist der sichere Weg.
- Lektion 18 („Darf ein Tempel zerstört werden?“) wartet als erster echter Lehrbuchtext.
- Verschlüsselte Weitergabe (seit 3.6, siehe README und CLAUDE.md „Lektionen rüber“): am iPhone noch nicht
  durchgespielt – Passwort festlegen in der Claude-App, Holen in der installierten Web-App.
- Weitergabe an die Web-App (seit 3.2): Kopieren aus dem Artefakt (`navigator.clipboard.writeText`, sonst
  markiertes Feld) und Lesen der Zwischenablage in der installierten Web-App am iPhone ungeprüft; Rückweg ist
  das Feld zum Einfügen von Hand. Seiten in IndexedDB: löscht Safari die Website-Daten, sind sie weg
  (`navigator.storage.persist()` wird angefragt).
