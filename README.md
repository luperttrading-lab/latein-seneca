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
- **3.17 – Löschen sagt, was es tut; fertige Hintergrund-Lektionen bleiben als Liste stehen (Rückmeldung des Nutzers
  08.12.2026: „Ausblenden“ getippt, Seite samt Foto war weg).** Bis 3.16 löschte „Ausblenden“ beim ersten Tipp den
  Auftrag und das Foto im Konto. Jetzt: Fertige Karten heißen „In der Web App“, stehen hinter den laufenden und
  bleiben, bis der Nutzer sie löscht – sie sind die Liste dessen, was in der Web App liegt. Knopf „Karte löschen“,
  zweiter Tipp „Karte und Foto löschen?“, darunter steht dauerhaft: nur Karte und Foto gehen, die Lektion bleibt in
  der Web App. Bei unfertigen: „Verwerfen“ → „Auftrag und Foto löschen?“, Hinweis „Es entsteht keine Lektion“; damit
  das stimmt, liest die Arbeitssitzung vor dem Packen das Auftragsdokument noch einmal und pusht nichts, wenn es
  fehlt (CLAUDE.md, Schritt 5). Fertige Karten zeigen das Foto („Foto“). Nicht gebaut: eine Lektion aus der Web App
  selbst löschen (aus `lektionen.enc.json`) – das geht weiter nur über Claude Code.
  Fortschritt gemessen (Probelauf 08.12.2026, 5 Seneca-Sätze, von einer zweiten Sitzung am Auftragsdokument
  abgelesen): Start 23:18:00, übernommen 23:18:47, `geschafft` 1 um 23:20:23, 2 um 23:21:15, 3 um 23:22:14, 4 und 5
  bis 23:23:19, „fertig“ 23:23:19 – rund eine Minute je Satz, jeder Satz einzeln gemeldet. Die Zeitfelder der
  Sitzung sind ungenau (`seit` stand auf 23:20:00 statt 23:18:47, `puls` hinkt bis zu einer Minute nach); für die
  Minutenangabe der Karte reicht das, auf die Sekunde ist darauf kein Verlass.
- **3.16 – Fortschritt in jedem Reiter, gleiche Seite ersetzt in der Datei die alte (Rückmeldung des Nutzers
  08.12.2026).** Befund zum Doppel, von der Arbeitssitzung bestätigt: zwei Aufträge (22:10 und 22:34 Uhr), der erste
  im Konto gelöscht; Löschen im Konto nimmt den Eintrag nicht aus `lektionen.enc.json`, und `paket` ersetzte nur
  Einträge mit gleicher Auftragskennung. Neu: Die App gibt jedem Auftrag eine `marke` mit (HMAC über Titel und
  lateinische Buchstaben, Schlüssel per PBKDF2 aus dem Passwort mit eigenem Salz-Vorsatz – ohne Passwort sagt sie
  nichts über den Text); `paket` schreibt sie in den Eintrag und ersetzt ältere Einträge mit derselben Marke.
  Gleich heißt: gleicher Titel, gleiche Buchstaben (Satzzeichen, Leerraum, Groß/Klein egal) – auch in der Web App.
  Einträge von vor 3.16 haben keine Marke und werden nicht ersetzt. Der verwaiste Eintrag des ersten Auftrags ist
  von Hand aus der Datei genommen. Fortschritt: Die Karte hatte seit 3.14 einen Balken, der Nutzer hat ihn aber nie
  laufen sehen (erster Lauf mit alter Anweisung, zweiter übernahm alle Sätze auf einmal). Jetzt: Startzeit im
  Auftrag (`start`), Karte zählt bis dahin herunter („Start um 22:36 Uhr · noch 48 s“), dann „Sitzung startet
  gerade“, „Sitzung arbeitet“, „5 von 14 Sätzen“, „wird verschlüsselt und hochgeladen“; ein Balken über alles;
  Blick ins Konto alle 10 s statt 45 s; eine Leiste unter dem Kopf zeigt dasselbe in allen anderen Reitern (Tipp
  führt zur Karte). Offen: Die Satzzahlen hängen weiter daran, dass die Arbeitssitzung `geschafft` einträgt – ein
  frischer Lauf mit 14 Sätzen ist damit noch nicht beobachtet. Test: `FASSUNG=latein node
  tests/werkstatt_rundgang.mjs` (der Aufruf ohne `FASSUNG` prüft nur die Seneca-Fassung, ohne Hintergrund-Teil).
- **3.15 – Dieselbe Seite nur einmal, Entferntes bleibt weg (Bild des Nutzers 08.12.2026: Lektion 18 stand doppelt
  in der Web App).** Ursache: dieselbe Seite zweimal abgeschickt (zwei Aufträge, zwei Kennungen); die Web App
  erkannte Gleiches nur an der Kennung. Jetzt gilt beim Holen: gleicher Titel und gleicher lateinischer Wortlaut =
  dieselbe Lektion, sie wird nicht noch einmal aufgenommen. Liegt das Doppel schon auf dem Gerät, geht beim nächsten
  Holen die Fassung ohne echte Arbeit (bloßes Ansehen zählt nicht), sind beide angefangen, bleiben beide. Zweites
  Loch dabei gefunden: Eine in der Web App entfernte Lektion kam bis 3.14 bei jedem Öffnen zurück, solange sie in
  `lektionen.enc.json` stand. Die Web App merkt sich entfernte Kennungen auf dem Gerät (`latein.entfernt`) und lässt
  sie aus; „Entfernte wieder holen“ erscheint nach einem Holen, das etwas ausgelassen hat. Eine neu abgeschickte
  Seite hat eine neue Kennung und kommt deshalb wieder. Nicht geändert: Die Datei behält doppelte Einträge (je rund
  83 KB), und in claude.ai warnt nichts vor dem zweiten Abschicken. Test: `tests/webapp_rundgang.mjs` Abschnitt 6c.
- **3.14 – Fortschritt im Hintergrund, deutlicher Lösch-Knopf (Rückmeldung des Nutzers 08.12.2026 nach dem ersten
  echten Auftrag):** Die Arbeitssitzung trägt nach jedem geprüften Satz `geschafft` und `puls` (Zeitpunkt) ins
  Auftragsdokument ein – `tools/auftrag.mjs pruefe` nennt die Zahlen. Die Karte zeigt „5 von 14 Sätzen fertig · seit
  6 min“ mit Balken und frischt sich alle 45 Sekunden an Ort und Stelle auf. Hängend gilt ein Lauf mit Lebenszeichen
  nach 15 Minuten Stille, ohne erst nach 10 Minuten + 3 je Satz (vorher starr 25 Minuten – zu kurz für lange Seiten,
  „Nochmal anstoßen“ hätte einen zweiten Lauf gestartet). Knöpfe, die erst beim zweiten Tipp löschen, werden nach dem
  ersten Tipp rot gefüllt; ein Tipp daneben nimmt das zurück (gilt auch in der Werkstatt). Web-App: Die Anleitung bei
  leerer Bibliothek nennt den Hintergrund-Weg statt „Lektionen rüber“, und nach dem Entfernen bleibt keine alte Meldung
  („Alle Lektionen sind schon da.“) stehen. Erster echter Auftrag: Der Knopf in der App startet die Arbeitssitzung
  (14 Sätze, Status „läuft“ nach gut einer Minute).
- **3.12 – Analyse im Hintergrund (Wunsch des Nutzers 08.12.2026: „Bild einscannen, auf Start drücken, fertig“):**
  In „Latein Satz für Satz“ (claude.ai) gibt es zwei neue Knöpfe: „Ohne Kontrolle starten“ (Schritt 1: Text erkennen und
  sofort abschicken) und „Im Hintergrund fertig machen“ (Schritt 2: nach dem Prüfen abschicken). Die App legt die Seite
  als Auftrag im Konto ab (`data/users/<id>/bibliothek/auftraege/<auftrag>`) und stößt über die Seitenfähigkeit `mcp`
  (Server „Claude Code Remote“, Werkzeug `update_trigger`: Einmal-Start auf die übernächste Minute) die geplante
  Aufgabe „Latein: Hintergrund-Aufträge (Arbeitssitzung)“ an; deren Kennung steht im Kontodokument
  `data/users/<id>/hintergrund`. Die feste Arbeitssitzung (Quelle Latein-satz, darf dorthin pushen) analysiert die Sätze
  (Ablauf: CLAUDE.md „Hintergrund-Aufträge“, Werkzeug `tools/auftrag.mjs` mit denselben Anweisungen und derselben Prüfung
  wie die App), verschlüsselt die Lektion und pusht sie nach Latein-satz; die Web-App holt sie von selbst. In der
  Bibliothek von claude.ai erscheint nur eine Karte „Im Hintergrund“ (wartet / läuft / fertig / Fehler, „Nochmal
  anstoßen“, „Verwerfen“), nicht die Lektion.
  - Verschlüsselung ohne Passwort in der Sitzung: Die App erzeugt je Auftrag einen Zufallsschlüssel `ck` und legt ihn,
    mit dem Passwortschlüssel verschlüsselt, als `huelle` bei. Die Sitzung verschlüsselt nur mit `ck`; im Paket steht
    `{salz, iv, daten, kiv, k, auftrag}`. Die Web-App öffnet: Passwort → `k` → `ck` → Lektion.
  - Messung (Probe mit drei Seneca-Sätzen, frische Sitzung, 08.12.): alle drei Sätze bestehen die Prüfung im ersten
    Anlauf, etwa 2 Minuten, 3,36 $ API-Gegenwert (rund 1,5 $ Grundlast der Sitzung plus 0,6 $ je Satz; die Sätze laufen
    in Unteragenten nebeneinander).
  - Sackgasse: frische Sitzung je Anstoß (`fire_trigger`, auch bei gebundener Aufgabe). Sie analysiert und schreibt
    ins Konto, darf aber nicht pushen (Git-Proxy 403, „not in this session's authorized repository set“). Nur der
    zeitgesteuerte Einmal-Start landet in der gebundenen Arbeitssitzung.
  - Grenzen: Das Erkennen des Textes läuft weiter in der App (rund eine Minute offen lassen), erst die Analyse im
    Hintergrund; der Start dauert ein bis zwei Minuten. Die Arbeitssitzung hat die Werkzeuge `mcp__claude-artifacts__*` nicht und nimmt das eingebaute
    Werkzeug für Artefakt-Daten. Sammlungspfade brauchen dort eine ungerade Zahl von Abschnitten, Dokumente eine gerade
    (deshalb `bibliothek/auftraege`). Zwei Sitzungen gleichzeitig: `plan` lässt laufende Aufträge liegen (erst nach
    25 Minuten gelten sie als hängend), der Statuswechsel prüft die Version.
  - Tests in `tests/werkstatt_rundgang.mjs`: Auftrag im Konto, Hülle unabhängig mit node:crypto geöffnet, Anstoß über
    `mcp`, das echte Werkzeug `plan` → `pruefe` → `paket`, Paket mit Passwort geöffnet, falsches Passwort scheitert;
    `tests/webapp_rundgang.mjs` holt eine Lektion mit Umschlag.
- **3.11 – Analyse macht von selbst weiter (Entscheidung des Nutzers 08.12.2026):** Wird die Seite geschlossen, während
  Sätze laufen (in der Claude-App: Ansicht zu, zurück in den Chat), beendet die Plattform die Seite samt Analyse –
  Hintergrundarbeit gibt es dort nicht. Laufende Sätze stehen deshalb als „läuft“ im Konto; beim nächsten Öffnen der App
  startet die Analyse der offenen Sätze ohne Knopfdruck. „Anhalten“ und fertige Läufe hinterlassen kein „läuft“ und
  starten nichts. Die Karte „In Arbeit“ in der Bibliothek zählt mit („läuft gerade“). Behoben: Nach einem Abbruch blieb
  „Claude denkt nach …“ an den Sätzen stehen, obwohl nichts lief (die Anzeige `info` wurde mitgespeichert) – jetzt
  „wartet“. Test in `tests/werkstatt_rundgang.mjs` (Neuladen mitten im Lauf; ohne die Änderung schlägt er an).
- **3.10 – Werkstatt (Entscheidung des Nutzers 08.12.2026):**
  - *Begradigt-Kennzeichen:* Mit dem Foto wird gespeichert, ob es begradigt ist (`st.begradigt`, je Foto true/false).
    Öffnet man eine angefangene Seite wieder, sagt Schritt 1 „Gespeichertes Foto, begradigt“ bzw. „nicht begradigt“
    (Seiten von vor 3.10: „unbekannt“).
  - *Text neu erkennen mit dem gespeicherten Foto:* Ohne neues Foto holt der Knopf das gespeicherte Foto (2000 px,
    `/_blob/<id>`), begradigt es erst, wenn es noch nicht begradigt ist, und liest es dann. Ersetzt er schon erkannten Text
    und analysierte Sätze, fragt er erst („Wirklich neu erkennen?“, zweites Tippen).
  - *Seite verwerfen:* früher „Neue Seite beginnen“ ganz unten; jetzt auch in Schritt 1, nur sichtbar, wenn es etwas zu
    verwerfen gibt, mit Rückfrage. Löscht Text, Analyse und Foto.
  - *Bildschirm bleibt an* während der Analyse (Wake Lock, nach Rückkehr in die App neu angefordert). Echte
    Hintergrundarbeit geht nicht: iOS hält die Seite an, sobald das Handy sperrt oder die App wechselt; fertige Sätze
    bleiben. Erlaubt der Browser die Sperre nicht, steht der Hinweis auf „Automatische Sperre → Nie“ da.
  - *Fortschritt statt Zeichenzahl:* „schreibt · Wörter 7 von 18 / Gliederung / Lernschritt 3 / Merkregeln /
    Übersetzung“ (`Werkstatt.fortschritt`), erkannt an den Feldnamen im Datenstrom. Den Inhalt zeigt die App bewusst
    nicht: Er wäre die Lösung des Satzes.
  - Tests: `tests/werkstatt_rundgang.mjs` (Neuladen → gespeichertes Foto neu erkennen, mit und ohne Begradigen; Rückfrage;
    Verwerfen; Wake Lock; Fortschritt an einem echten Satz aus daten.js mit Erwartungen aus dem Datenmodell).
- **Keine Vorab-Übersetzung (seit 3.9, Entscheidung des Nutzers 07.12.2026):** Bis zum Schritt „Übersetzen“ übersetzen
  Fragen, Tipps, Optionen und Erklärungen nichts aus dem Satz ins Deutsche; gefragt wird grammatisch und mit den
  lateinischen Wörtern. Erlaubt: Muster mit Auslassung („so …, dass“) und kurze Wortbedeutungen. Vokabeln schlägt man
  selbst nach (lange drücken bzw. in Wahl-Schritten antippen – die Karte sagt das jetzt dazu). Die acht Seneca-Sätze
  sind umgeschrieben; `Pruefung.vorabUebersetzt` (pruefung.js) findet Zitate über drei Wörter ohne „…“ –
  `tests/pruefe_daten.mjs` prüft damit die eingebauten Sätze (vorher 34 Funde), die Werkstatt lässt Claude bei einem
  Fund einmal nachbessern, lehnt die Einheit aber nicht ab. Ältere eigene Lektionen bleiben, wie sie sind.
- **Formentabellen (seit 3.8):** In der Wortkarte ist die Wörterbuchzeile antippbar („Formen ›“). Es öffnet sich die
  ganze Deklination (Substantive Sg./Pl., Adjektive und Pronomen m./f./n.) oder Konjugation: oben Knöpfe für die
  Zeitformen, Aktiv/Passiv-Umschalter, Indikativ und Konjunktiv nebeneinander, dazu Imperativ und „Nominalformen“
  (Infinitive, Partizipien, Gerundium, Gerundivum; ein Partizip aus dem Satz wird zusätzlich durchdekliniert).
  Die Form aus dem Satz ist markiert, gleich lautende Formen hell – aber erst, wenn Form & Funktion aufgedeckt sind.
  Berechnet werden die Tabellen in `formen.js` nach Regeln aus der Wörterbuchzeile, offline und für jede Lektion;
  unregelmäßige Verben (esse und Komposita, posse, velle/nolle/malle, ferre, ire, fieri) und Pronomen sind fest hinterlegt.
  Prüfung: `tests/formen_collatinus.py` vergleicht jede Einzelwortform mit dem unabhängigen Lateinprogramm Collatinus
  (6 498 Formen, 172 Lemmata, alle stimmen; Einrichtung im Kopf der Datei). Bekannte Lücken von Collatinus (ferris,
  eorundem, aliqua …) stehen dort einzeln mit Begründung. `tests/formen_test.mjs` prüft 58 handgetippte Muster aus der
  Schulgrammatik und dass jedes flektierte Wort im Seneca-Text seine Form findet. Schwachstelle: 3. Deklination
  (-um/-ium) folgt einer Regel mit Ausnahmen – das Fenster sagt das dazu.
- **3.7 – Fehler behoben:** In der leeren Offline-App (noch keine Lektion) taten die Knöpfe der Anleitung nichts, auch
  „Passwort eingeben und Lektionen holen“: Der Klick-Handler las vor der Auswahl der Aktion den aktuellen Satz, den es
  ohne Lektion nicht gibt. `tests/webapp_rundgang.mjs` drückt den Knopf jetzt im leeren Zustand.
- **Lektionen von selbst in die Offline-App (seit 3.6):** In claude.ai (Bibliothek → „Offline-App“) einmal ein
  Passwort festlegen; jede eigene Seite wird damit verschlüsselt (PBKDF2-SHA-256, 600 000 Runden → AES-GCM-256) und
  privat im Konto abgelegt. Auf „Lektionen rüber“ kopiert Claude Code nur die Chiffrate als `lektionen.enc.json`
  nach Latein-satz (`tools/lektionen_rueber.mjs`). Die Offline-App holt die Datei beim Öffnen und entschlüsselt mit
  demselben Passwort (einmal eingegeben, bleibt im Gerät). Der Kopier-Knopf an den Karten ist weg – in der
  Claude-App am iPhone ging Kopieren nicht; Einfügen aus der Zwischenablage bleibt in der Offline-App als Rückweg.
  Test: Entschlüsselt wird unabhängig mit `node:crypto` (`tests/paket_node.mjs`).
- **Fachbegriffe erklärt (seit 3.4):** „finite Verbform“, „Prädikat“, „Ablativus absolutus“ … sind in Aufgaben, Tipps,
  Lösungen, Checkliste, Satzbild, Wortkarte und auf der Methodenseite gepunktet unterstrichen. Antippen öffnet ein Blatt
  mit Erklärung, Beispiel, „Woran erkennst du es?“ und verwandten Begriffen; das ganze Verzeichnis steht unter „Methode“.
  Quelle: `begriffe.js`.

## Vier Fassungen aus denselben Dateien

| | **Latein Satz für Satz** (claude.ai) | Seneca übersetzen (claude.ai) | Seneca-Web-App (GitHub Pages) | Offline-App „Latein Satz für Satz“ (GitHub Pages) |
|---|---|---|---|---|
| Link | https://claude.ai/artifact/DbHCWFFm1iCh3JLk5m7Nzz | https://claude.ai/artifact/EM8QYEVRPWn95FFsMkh4tx | https://luperttrading-lab.github.io/latein-seneca/ | https://luperttrading-lab.github.io/Latein-satz/ (Repo `Latein-satz`) |
| Start | Bibliothek, nur eigene Seiten | Übersetzen, mit eingebautem Seneca | Übersetzen, mit eingebautem Seneca | „Weiter übersetzen“ und Lektionen, ohne Seneca |
| Fotos | gespeichert (`assets`), in der Bibliothek als Vorschau, groß ansehbar | ebenso | – | – |
| Stand | im Claude-Konto, privat (`db`, `data/users/<id>/`) | ebenso, eigener Speicher | im Gerät: `seneca.*` (localStorage), Seiten in IndexedDB `seneca-seiten` | im Gerät: `latein.*`, IndexedDB `latein-seiten` – getrennt von Seneca |
| Neue Seiten | Foto auswählen, aufnehmen oder einfügen; Claude über das eigene Konto; Knopf „Offline-App“ | ebenso, ohne „Offline-App“ | Einfügen einer fertigen Seite | Einfügen aus der Zwischenablage (eine oder mehrere) |
| Offline | nein | nein | ja (`sw.js`) | ja (`offline/sw.js`) |

`node tools/baue_artefakt.mjs` baut beide claude.ai-Fassungen als je ein vollständiges HTML-Dokument
(`artefakt/latein.html`, `artefakt/seneca.html`) aus `index.html`, `style.css`, `pruefung.js`,
`daten.js`, `werkstatt.js` und `app.js`; Name, Startansicht und ob Seneca eingebaut ist (`eingebaut`) setzt
`window.APP_KONFIG`. Ohne `APP_KONFIG` gilt die Seneca-Web-App (`index.html`). Dasselbe Skript erzeugt
`artefakt/offline/` für die Offline-App: `index.html` mit allem eingebettet, Manifest, Service Worker und eigene Symbole
(blau mit gelbem L, Quellen in `offline/`). Diesen Ordner in die Wurzel des Repos `luperttrading-lab/Latein-satz` kopieren und dort auf
`main` bringen. Alle Pages des Kontos teilen sich eine Adresse: Gerätespeicher getrennt über `seneca.*`/`latein.*`,
jeder Service Worker räumt nur eigene Caches.
`daten.js` steckt trotzdem in allen Fassungen: `werkstatt.js` nimmt einen Seneca-Satz als Formatbeispiel für Claude.
Fähigkeiten: `sample` (mit Bildern), `db`, `user`, `assets`. Lehrbuchtexte und Fotos liegen nur
im privaten Konto-Speicher, nie im (öffentlichen) Repo.

## Vokabeln zum Anhören

Liegt als eigene App im Repo `luperttrading-lab/vokabeln`: https://luperttrading-lab.github.io/vokabeln/

## Aufbau

| Datei | Inhalt |
|---|---|
| `daten.js` | eingebauter Text: Wortanalysen, Teilsätze, Lernschritte, Übersetzungen |
| `begriffe.js` | Erklär-Verzeichnis: Fachbegriffe mit Erkennungsmustern, Erklärung, Beispiel, Erkennungszeichen |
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
node tests/pruefe_daten.mjs          # alle Verweise und Pflichtfelder in daten.js, Verzeichnis begriffe.js
node tests/app_rundgang.mjs          # Seneca-Web-App: Klick-Rundgang im Handy-Format (Playwright)
node tests/webapp_rundgang.mjs       # Offline-App (Bau artefakt/offline/): leerer Start, Einfügen, Umzug, Weiter übersetzen, offline, getrennt von Seneca
node tools/baue_artefakt.mjs && node tests/werkstatt_rundgang.mjs                 # Seneca-Fassung
FASSUNG=latein node tests/werkstatt_rundgang.mjs                                  # Latein Satz für Satz
```

Die Tests bauen Claude und den Konto-Speicher nach; der echte Weg mit Claude wird nur am Gerät geprüft.
Die Analysen und Übersetzungen wurden mit Claude erstellt.
