# Hinweise für Claude

## Antworten

- Am Ende jeder Antwort steht der **aktuelle Link zur App**, an der gerade gearbeitet wird – als letzte
  Zeile vor der Kostenzeile (die Kostenzeile bleibt ganz unten).
  - Latein Satz für Satz (Hauptapp): https://claude.ai/artifact/DbHCWFFm1iCh3JLk5m7Nzz
  - Seneca übersetzen: https://claude.ai/artifact/EM8QYEVRPWn95FFsMkh4tx
  - GitHub Pages (Seneca, offline): https://luperttrading-lab.github.io/latein-seneca/
  - Offline-App Latein Satz für Satz (GitHub Pages, Repo Latein-satz): https://luperttrading-lab.github.io/Latein-satz/

## Veröffentlichen

- Beide claude.ai-Fassungen entstehen mit `node tools/baue_artefakt.mjs` aus denselben Quellen;
  nach jeder Änderung beide neu veröffentlichen und `APP_VERSION` in `index.html` hochzählen.
- Die Offline-App entsteht mit: `node tools/baue_artefakt.mjs` → `artefakt/offline/`; den Inhalt ins Repo
  `luperttrading-lab/Latein-satz` (Wurzel) kopieren und dort auf `main` bringen (GitHub Pages). Die Seneca-Web-App
  (`index.html` hier) bleibt Seneca.
- Lehrbuchtexte und Fotos sind urheberrechtlich geschützt: lesbar nur im privaten Konto-Speicher der
  App, nie ins (öffentliche) Repo. Ausnahme (Entscheidung des Nutzers, 07.12.2026): **verschlüsselt** als
  `lektionen.enc.json` in Latein-satz, damit die Offline-App sie holt. Das Passwort kennt nur der Nutzer.

## „Lektionen rüber“

Sagt der Nutzer „Lektionen rüber“ (oder ähnlich): die verschlüsselten Lektionen aus dem Konto nach Latein-satz bringen.
1. `db_whoami` mit Slug `65f6ef47-a6ef-4ae4-b461-88070fec3487` → Nutzer-Id.
2. `db_list` auf `data/users/<id>/bibliothek/offline` mit `as_file: true`.
3. `node tools/lektionen_rueber.mjs <datei> ../Latein-satz/lektionen.enc.json` – übernimmt nur Salz, IV und Chiffrat.
4. In Latein-satz committen, Zweig und `main` pushen; prüfen, dass die Datei unter Pages ankommt.
Ist die Sammlung leer: Der Nutzer hat in claude.ai noch kein Passwort festgelegt (Bibliothek → „Offline-App“).
Nie entschlüsseln, nie nach dem Passwort fragen.
