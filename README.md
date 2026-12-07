# Latein Satz für Satz

Übersetzungshilfe für lateinische Texte – Satz für Satz, nach einer festen Methode:
Gliedern → Prädikat → Subjekt → Ergänzungen → Bezüge (KNG) → Konstruktionen → Übersetzen.
Eigene Seiten kommen per Foto dazu (claude.ai). Von Hand analysiert und eingebaut ist Seneca, *De vita beata* 1,1–2 –
nur in der Fassung „Seneca übersetzen“.

- **Geführt:** Jeder Satz in Lernschritten mit Rückmeldung, Tipp und Lösung. Falsche Antworten werden begründet.
- **Selbstständig:** Nur die Checkliste – die Methode ohne Stützräder.
- **Wort antippen:** Wörterbuchform und Bedeutung; Form und Funktion erst auf Wunsch.
- **Vokabeln:** Jedes nachgeschlagene Wort landet in einer Liste mit Abfrage.
- **Satzbild:** Haupt- und Gliedsätze eingerückt (Einrückmethode).
- **Neue Seite:** Foto einer Buchseite → die Seite wird auf dem Gerät begradigt und gleichmäßig ausgeleuchtet
  (auch schräg, gewölbt, im Schatten; das Original bleibt wählbar) → Claude liest den lateinischen Text → du prüfst ihn → Claude
  analysiert Satz für Satz → die Seite liegt in deiner Bibliothek. Solche Seiten sind als
  „automatisch erstellt“ gekennzeichnet: formal geprüft, inhaltlich nicht.
- **Offline üben (seit 3.2):** In „Latein Satz für Satz“ (claude.ai) an einer Seite „Offline-App“ → „Kopieren“, in der
  Offline-App „Lektion einfügen“. Übertragen wird der analysierte Text (etwa 7 kB je Satz), keine Fotos, kein Fortschritt; mehrere
  Seiten auf einmal gehen über „Alle … eigenen Seiten kopieren“. Schon vorhandene Seiten werden übersprungen.

## Vier Fassungen aus denselben Dateien

| | **Latein Satz für Satz** (claude.ai) | Seneca übersetzen (claude.ai) | Seneca-Web-App (GitHub Pages) | Offline-App „Latein Satz für Satz“ (GitHub Pages) |
|---|---|---|---|---|
| Link | https://claude.ai/artifact/DbHCWFFm1iCh3JLk5m7Nzz | https://claude.ai/artifact/EM8QYEVRPWn95FFsMkh4tx | https://luperttrading-lab.github.io/latein-seneca/ | https://luperttrading-lab.github.io/latein-seneca/latein/ |
| Start | Bibliothek, nur eigene Seiten | Übersetzen, mit eingebautem Seneca | Übersetzen, mit eingebautem Seneca | „Weiter übersetzen“ und Lektionen, ohne Seneca |
| Fotos | gespeichert (`assets`), in der Bibliothek als Vorschau, groß ansehbar | ebenso | – | – |
| Stand | im Claude-Konto, privat (`db`, `data/users/<id>/`) | ebenso, eigener Speicher | im Gerät: `seneca.*` (localStorage), Seiten in IndexedDB `seneca-seiten` | im Gerät: `latein.*`, IndexedDB `latein-seiten` – getrennt von Seneca |
| Neue Seiten | Foto auswählen, aufnehmen oder einfügen; Claude über das eigene Konto; Knopf „Offline-App“ | ebenso, ohne „Offline-App“ | Einfügen einer fertigen Seite | Einfügen aus der Zwischenablage (eine oder mehrere) |
| Offline | nein | nein | ja (`sw.js`) | ja (`latein/sw.js`) |

`node tools/baue_artefakt.mjs` baut beide claude.ai-Fassungen als je ein vollständiges HTML-Dokument
(`artefakt/latein.html`, `artefakt/seneca.html`) aus `index.html`, `style.css`, `pruefung.js`,
`daten.js`, `werkstatt.js` und `app.js`; Name, Startansicht und ob Seneca eingebaut ist (`eingebaut`) setzt
`window.APP_KONFIG`. Ohne `APP_KONFIG` gilt die Seneca-Web-App (`index.html`). Dasselbe Skript erzeugt
`latein/index.html` für die Offline-App (lädt die gemeinsamen Dateien eine Ebene höher; Manifest und Service Worker
liegen von Hand in `latein/`).
`daten.js` steckt trotzdem in allen Fassungen: `werkstatt.js` nimmt einen Seneca-Satz als Formatbeispiel für Claude.
Fähigkeiten: `sample` (mit Bildern), `db`, `user`, `assets`. Lehrbuchtexte und Fotos liegen nur
im privaten Konto-Speicher, nie im (öffentlichen) Repo.

## Vokabeln zum Anhören

Liegt als eigene App im Repo `luperttrading-lab/vokabeln`: https://luperttrading-lab.github.io/vokabeln/

## Aufbau

| Datei | Inhalt |
|---|---|
| `daten.js` | eingebauter Text: Wortanalysen, Teilsätze, Lernschritte, Übersetzungen |
| `pruefung.js` | formale Prüfung der Satzdaten – gemeinsam für App, Werkstatt, Tests |
| `werkstatt.js` | Neue Seite per Foto: Begradigen, Erkennen, Prüfen, Analyse, Übernahme |
| `scan.js` | Begradigt und beleuchtet Buchfotos gleichmäßig (`Scan.begradige`). **Erzeugte Datei** aus dem Repo `luperttrading-lab/Latein-satz` (`node tools/baue_scan.mjs` dort), hier nur kopiert – nicht von Hand ändern. Nur in den Artefakten eingebunden. |
| `app.js` | Logik, Darstellung, Speicher (Konto oder Gerät) |
| `style.css` | Gestaltung, hell und dunkel |
| `sw.js` | Service Worker „Netz zuerst“ (nur Pages), damit Updates ankommen |
| `index.html` | Gerüst und `APP_VERSION` – **bei jeder Änderung hochzählen** |
| `tools/baue_artefakt.mjs` | baut die Artefakt-Fassung |

## Prüfen

```
node tests/pruefe_daten.mjs          # alle Verweise und Pflichtfelder in daten.js
node tests/app_rundgang.mjs          # Seneca-Web-App: Klick-Rundgang im Handy-Format (Playwright)
node tests/webapp_rundgang.mjs       # Offline-App latein/: leerer Start, Einfügen, Umzug, Weiter übersetzen, offline, getrennt von Seneca
node tools/baue_artefakt.mjs && node tests/werkstatt_rundgang.mjs                 # Seneca-Fassung
FASSUNG=latein node tests/werkstatt_rundgang.mjs                                  # Latein Satz für Satz
```

Die Tests bauen Claude und den Konto-Speicher nach; der echte Weg mit Claude wird nur am Gerät geprüft.
Die Analysen und Übersetzungen wurden mit Claude erstellt.
