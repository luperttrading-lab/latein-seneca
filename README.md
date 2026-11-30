# Seneca übersetzen

Übersetzungshilfe für lateinische Texte – Satz für Satz, nach einer festen Methode:
Gliedern → Prädikat → Subjekt → Ergänzungen → Bezüge (KNG) → Konstruktionen → Übersetzen.
Eingebaut: Seneca, *De vita beata* 1,1–2 (von Hand analysiert). Weitere Seiten kommen per Foto dazu.

- **Geführt:** Jeder Satz in Lernschritten mit Rückmeldung, Tipp und Lösung. Falsche Antworten werden begründet.
- **Selbstständig:** Nur die Checkliste – die Methode ohne Stützräder.
- **Wort antippen:** Wörterbuchform und Bedeutung; Form und Funktion erst auf Wunsch.
- **Vokabeln:** Jedes nachgeschlagene Wort landet in einer Liste mit Abfrage.
- **Satzbild:** Haupt- und Gliedsätze eingerückt (Einrückmethode).
- **Neue Seite:** Foto einer Buchseite → Claude liest den lateinischen Text → du prüfst ihn → Claude
  analysiert Satz für Satz → die Seite liegt in deiner Bibliothek. Solche Seiten sind als
  „automatisch erstellt“ gekennzeichnet: formal geprüft, inhaltlich nicht.

## Zwei Fassungen aus denselben Dateien

| | claude.ai (Artefakt) | GitHub Pages |
|---|---|---|
| Link | https://claude.ai/artifact/EM8QYEVRPWn95FFsMkh4tx | https://luperttrading-lab.github.io/latein-seneca/ |
| Stand | im Claude-Konto, auf jedem Gerät gleich (`db`, privat unter `data/users/<id>/`) | im Browser des Geräts (localStorage) |
| Neue Seiten | per Foto, in der App (Claude über das eigene Konto) | nur per Einfügen einer fertigen Seite |
| Offline | nein | ja (Service Worker) |

Die Artefakt-Fassung ist die Hauptfassung. `node tools/baue_artefakt.mjs` baut sie als eine Datei
(`artefakt/seneca.html`) aus `index.html`, `style.css`, `pruefung.js`, `daten.js`, `werkstatt.js`
und `app.js`; veröffentlicht wird sie mit den Fähigkeiten `sample` (mit Bildern), `db` und `user`.

## Vokabeln zum Anhören (`hoeren/`)

Eigene kleine App im Unterordner: https://luperttrading-lab.github.io/latein-seneca/hoeren/ – der Wortschatz einer
Lektion, gesprochen (ElevenLabs, Stimme Helmut Stieglbauer), mit mitlaufender Liste, Tempo, Denkpause und wählbarer
Zahl der Bedeutungen. Auf dem iPhone über „Teilen → Zum Home-Bildschirm“ als eigene App ablegbar.

- Eigener Service Worker (`hoeren/sw.js`, Speicher `latein-hoeren`) und eigene Versionsmarke (`APP_VERSION` in
  `hoeren/index.html`); der Tipp auf die Versionsnummer oben rechts prüft auf Updates.
- Der Ordner wird **gebaut, nicht von Hand geändert**: Quelle, Wortliste und Bauanleitung liegen im privaten Repo
  `fragen-allgemein`, Ordner `latein/` (`spuren.sh`, `app.py`; dort `VERSION` hochzählen).
- Die sechs MP3 (zusammen rund 40 MB) sind die Tonspuren der Lektion; jede neue Fassung legt sie neu ins Git.

## Aufbau

| Datei | Inhalt |
|---|---|
| `daten.js` | eingebauter Text: Wortanalysen, Teilsätze, Lernschritte, Übersetzungen |
| `pruefung.js` | formale Prüfung der Satzdaten – gemeinsam für App, Werkstatt, Tests |
| `werkstatt.js` | Neue Seite per Foto: Erkennen, Prüfen, Analyse, Übernahme |
| `app.js` | Logik, Darstellung, Speicher (Konto oder Gerät) |
| `style.css` | Gestaltung, hell und dunkel |
| `sw.js` | Service Worker „Netz zuerst“ (nur Pages), damit Updates ankommen |
| `index.html` | Gerüst und `APP_VERSION` – **bei jeder Änderung hochzählen** |
| `tools/baue_artefakt.mjs` | baut die Artefakt-Fassung |

## Prüfen

```
node tests/pruefe_daten.mjs          # alle Verweise und Pflichtfelder in daten.js
node tests/app_rundgang.mjs          # Pages-Fassung: Klick-Rundgang im Handy-Format (Playwright)
node tools/baue_artefakt.mjs && node tests/werkstatt_rundgang.mjs   # Artefakt: Foto → Analyse → Bibliothek → Konto
```

Die Tests bauen Claude und den Konto-Speicher nach; der echte Weg mit Claude wird nur am Gerät geprüft.
Die Analysen und Übersetzungen wurden mit Claude erstellt.
