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
- Lehrbuchtexte und Fotos sind urheberrechtlich geschützt: nur im privaten Konto-Speicher der
  App, nie ins (öffentliche) Repo.
