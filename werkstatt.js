'use strict';
/* Neue Seite per Foto: Text erkennen → prüfen → Satz für Satz analysieren → in die Bibliothek übernehmen.
   Braucht Claude (claude.ai-Artefakt). app.js ruft init() mit den Fähigkeiten auf und render() für den Reiter. */
window.Werkstatt = (() => {
  // Fertiger Beispielsatz für die Anweisung an Claude – vor bereite() in app.js festhalten, damit keine Laufzeitfelder hineingeraten
  const BEISPIEL = JSON.stringify(TEXTE[0].saetze[1]);
  const MAX_JSON = 230000;   // ein Dokument im Konto fasst 256 KiB; darüber muss die Seite geteilt werden

  let api = null;            // { sample, grenzen, laden, speichern, uebernehmen, melde, esc, $ }
  let st = leer(), fotos = [], vorschau = [], analyseLaeuft = false;
  // Begradigen (scan.js): originale = die gewählten Fotos, gerade = dieselben begradigt (leer, wenn es nicht ging)
  let originale = [], gerade = [], geradeOk = [], begradigeLauf = 0, begradigeLaeuft = false;
  let autoStart = false;     // „Ohne Kontrolle“: nach dem Erkennen gleich als Hintergrund-Auftrag abschicken
  let wach = null;           // Wake Lock: Bildschirm bleibt an, solange die Analyse läuft
  const laufend = new Set();  // AbortController der laufenden Aufrufe

  function leer() { return { autor: '', werk: '', stelle: '', unsicher: [], einheiten: [], fotos: [], phase: 1 }; }
  const str = x => (typeof x === 'string' ? x.trim() : '');
  // Texte ohne Kapitel- und Abschnittszahlen (z. B. Lehrbuchtexte): laufende Nummer als Stelle
  const stelle = (e, i) => str(e.ref) || String(i + 1);
  const nurBuchstaben = t => t.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '');
  const sichere = () => api.speichern(st);

  // ───────── Texterkennung
  function promptErkennen(teile, nFotos, rohtext) {
    const bildInfo = rohtext ? 'Der Text steht unten (eingefügt, nicht als Bild).'
      : teile > 1
        ? `Die ${nFotos * teile} Bilder zeigen ${nFotos === 1 ? 'eine Buchseite' : nFotos + ' Buchseiten'}, jede in ${teile} waagrechte Streifen von oben nach unten geschnitten, die sich leicht überlappen. Doppelt sichtbare Zeilen nur einmal übernehmen.`
        : `Die Bilder zeigen ${nFotos === 1 ? 'eine Buchseite' : nFotos + ' Buchseiten'} in Reihenfolge.`;
    return `Du hilfst beim Erstellen von Lernmaterial für eine Latein-Übersetzungs-App. ${bildInfo}

Aufgabe: Gib ausschließlich den lateinischen Text wieder. Übernimm nichts anderes – keine deutsche oder sonstige moderne Übersetzung, keine Einleitung, keine Anmerkungen, keine Vokabelangaben, keine Seitenzahlen, keine Kolumnentitel. Steht auf der Seite kein lateinischer Text, gib leere "einheiten" und einen "hinweis" zurück.

Regeln:
- Schreibweise der Ausgabe genau beibehalten (z. B. adpetamus, inpellit, Satzzeichen, Großschreibung).
- Silbentrennungen am Zeilenende zusammenfügen (quis- | que → quisque).
- Kapitel- und Abschnittszahlen wie „1 (1)“ oder „(2)“ nicht in den Text übernehmen, sondern als Stellenangabe "ref" im Format "1,1", "1,2" den Einheiten zuordnen. Hat der Text keine solchen Zahlen, "ref" leer lassen.
- Zeilennummern am Rand (3, 6, 9 …) und hochgestellte Fußnoten- oder Verweisziffern (Hierosolymorum¹, Iudaei³) gehören nicht zum Text: weglassen, das Wort selbst bleibt.
- Text, der am Bildrand abgeschnitten ist oder von einer Nachbarseite stammt, nicht übernehmen.
- Längenzeichen und Betonungshilfen der Ausgabe (curā, ā, ē) als einfache Buchstaben schreiben (cura).
- Zerlege den Text in Lerneinheiten: in der Regel ein Satz bis zum Punkt. Sehr lange Perioden an Strichpunkt oder Doppelpunkt teilen, wenn jeder Teil für sich übersetzbar bleibt (Richtwert höchstens 30 Wörter).
- Bei unsicheren Lesungen das wahrscheinlichste Wort einsetzen und es in "unsicher" nennen.
- "autor" und "werk" nur angeben, wenn sie auf der Seite stehen oder der Text eindeutig erkennbar ist; sonst leer lassen. Bei einer Lehrbuchseite: "werk" = Überschrift des lateinischen Textes, "stelle" = Lektion oder Kapitel, wenn sichtbar (z. B. "Lektion 18"), "autor" leer.

Antworte nur mit JSON in dieser Form:
{"autor": "Seneca", "werk": "De vita beata", "stelle": "Kapitel 1, Abschnitt 1–2", "einheiten": [{"ref": "1,1", "text": "Vivere, Gallio frater, omnes beate volunt, …"}], "unsicher": [], "hinweis": ""}${rohtext ? '\n\nText:\n' + rohtext : ''}`;
  }

  // Fotos in waagrechte Streifen schneiden: die Plattform verkleinert jedes Bild auf etwa 1,2 Megapixel,
  // Streifen behalten so mehr Auflösung für die Schrift.
  async function streifen(datei, teile) {
    const url = URL.createObjectURL(datei);
    try {
      const bild = await new Promise((ok, nein) => { const i = new Image(); i.onload = () => ok(i); i.onerror = nein; i.src = url; });
      const b = bild.naturalWidth, h = bild.naturalHeight, ueber = Math.round(h * 0.06);
      const skal = Math.min(1, 2400 / Math.max(b, h / teile));
      const ergebnis = [];
      for (let k = 0; k < teile; k++) {
        const y0 = Math.max(0, Math.round(k * h / teile) - ueber), y1 = Math.min(h, Math.round((k + 1) * h / teile) + ueber);
        const c = document.createElement('canvas');
        c.width = Math.round(b * skal); c.height = Math.round((y1 - y0) * skal);
        c.getContext('2d').drawImage(bild, 0, y0, b, y1 - y0, 0, 0, c.width, c.height);
        ergebnis.push(await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.9)));
      }
      return ergebnis;
    } finally { URL.revokeObjectURL(url); }
  }

  const MELDUNG = {
    not_granted: 'Du hast Claude für diese Seite nicht freigegeben. Lade die Seite neu, um wieder gefragt zu werden.',
    sampling_disabled: 'Claude ist für dieses Konto nicht verfügbar.',
    rate_limited: 'Nutzungslimit erreicht. Fertige Sätze sind gespeichert – später hier weitermachen.',
    session_expired: 'Bitte in claude.ai neu anmelden.',
    image_rejected: 'Das Foto wurde nicht angenommen. Bitte ein anderes (JPEG oder PNG) wählen.',
    images_unavailable: 'In dieser Ansicht gehen keine Fotos. Füge den Text stattdessen ein.',
    refused: 'Claude hat diese Anfrage abgelehnt.',
    invalid_json: 'Die Antwort war unvollständig.',
    prompt_too_large: 'Zu viel Text auf einmal. Bitte weniger Einheiten.',
    cancelled: 'Angehalten.',
  };
  const meldung = e => MELDUNG[e?.code] || 'Verbindungsfehler. Bitte noch einmal versuchen.';
  const endgueltig = c => ['not_granted', 'sampling_disabled', 'rate_limited', 'session_expired', 'not_declared', 'capability_disabled', 'capability_removed'].includes(c);

  // Vorhandenen Text ersetzen nur nach zweitem Tippen
  function erstBestaetigen(knopf) {
    if (!st.einheiten.length || knopf?.dataset.sicher === '1') return false;
    if (knopf) { knopf.dataset.alt = knopf.textContent; knopf.dataset.sicher = '1'; knopf.textContent = 'Wirklich neu erkennen?'; knopf.classList.add('scharf'); }
    status('ws-s1-status', 'Erneut tippen: Der erkannte Text dieser Seite und alle analysierten Sätze werden ersetzt.');
    return true;
  }

  // Gespeichertes Foto einer angefangenen Seite holen (2000 px, aus dem Konto)
  async function holeBlob(id) {
    try { const r = await fetch('/_blob/' + id); if (r.ok) { const b = await r.blob(); if (/^image\//.test(b.type)) return b; } } catch (_) { /* weiter über das Bild */ }
    return new Promise((ok, nein) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
        c.getContext('2d').drawImage(img, 0, 0);
        c.toBlob(b => (b ? ok(b) : nein(new Error('leer'))), 'image/jpeg', 0.92);
      };
      img.onerror = () => nein(new Error('laden'));
      img.src = '/_blob/' + id;
    });
  }

  async function erkennen() {
    const roh = (api.$('ws-rohtext')?.value || '').trim();
    const gespeichert = !fotos.length && !roh && !begradigeLaeuft && st.fotos?.length;
    if (!fotos.length && !roh && !gespeichert) return;
    if (erstBestaetigen(api.$('ws-erkennen'))) return;
    delete api.$('ws-erkennen')?.dataset.sicher;
    if (gespeichert) {
      status('ws-s1-status', 'Gespeichertes Foto wird geladen …');
      let blobs;
      try { blobs = await Promise.all(st.fotos.map(f => holeBlob(f.id))); } catch (_) {
        zeige(); return status('ws-s1-status', 'Das gespeicherte Foto ließ sich nicht laden. Bitte das Foto neu wählen.');
      }
      await nimmFotos(blobs, st.begradigt);        // schon begradigte Fotos nicht noch einmal
      if (!fotos.length) return;
    }
    const knopf = api.$('ws-erkennen'); if (knopf) knopf.disabled = true;
    status('ws-s1-status', 'Claude liest den Text …');
    const ctl = new AbortController(); laufend.add(ctl);
    try {
      let bilder = [], teile = 1;
      if (fotos.length && !roh) {
        const max = api.grenzen?.images?.maxCount || 1;
        teile = Math.max(1, Math.min(3, Math.floor(max / fotos.length)));
        for (const f of fotos) bilder.push(...await streifen(f, teile));
      }
      const opts = { modelTier: 'complex', signal: ctl.signal, onText: ({ text }) => status('ws-s1-status', `Claude schreibt … ${text.length} Zeichen`) };
      if (bilder.length) opts.images = bilder;
      const a = await api.sample.json(promptErkennen(teile, fotos.length, roh || ''), opts);
      const einheiten = Array.isArray(a?.einheiten) ? a.einheiten.filter(e => e && typeof e.text === 'string' && e.text.trim()) : [];
      if (!einheiten.length) { status('ws-s1-status', a?.hinweis || 'Kein lateinischer Text erkannt. Bitte ein schärferes Foto wählen.'); return; }
      const alteFotos = st.fotos || [];
      st = { ...leer(), autor: str(a.autor), werk: str(a.werk), stelle: str(a.stelle),
        unsicher: Array.isArray(a.unsicher) ? a.unsicher.map(String).slice(0, 20) : [],
        einheiten: einheiten.map((e, k) => ({ ref: str(e.ref) || String(k + 1), text: e.text.trim(), status: 'offen', satz: null, fehler: [] })), phase: 2 };
      if (fotos.length && !roh) {
        status('ws-s1-status', `${st.einheiten.length} Einheiten erkannt. Foto wird gespeichert …`);
        api.loescheFotos(alteFotos);
        st.begradigt = fotos.map((f, k) => fotos === gerade && !!geradeOk[k]);
        st.fotos = await api.speichereFotos(fotos);
      }
      sichere(); zeige();
      status('ws-s1-status', `${st.einheiten.length} Einheiten erkannt.`);
      if (autoStart) { autoStart = false; laufend.delete(ctl); return await starteHintergrund('ws-s1-status'); }
      api.$('ws-s2')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) {
      status('ws-s1-status', meldung(e));
    } finally { autoStart = false; laufend.delete(ctl); zeige(); }
  }

  // ───────── Hintergrund: Die Seite geht als Auftrag ins Konto, eine Claude-Code-Sitzung analysiert sie und schickt
  // die Lektion verschlüsselt an die Web-App (app.js: sendeAuftrag; Ablauf in CLAUDE.md, „Hintergrund-Aufträge“).
  // Die App muss dafür nicht offen bleiben.
  let sendet = false;
  async function starteHintergrund(statusId) {
    const h = api.hintergrund;
    if (!h || sendet || analyseLaeuft || !st.einheiten.length) return;
    const grund = h.grund();
    if (grund) return status(statusId, grund);
    const auftrag = { id: neueId(), autor: st.autor, werk: st.werk, stelle: st.stelle,
      einheiten: st.einheiten.map(e => ({ ref: str(e.ref), text: e.text.trim() })).filter(e => e.text),
      fotos: st.fotos || [], begradigt: st.begradigt || [] };
    if (!auftrag.einheiten.length) return status(statusId, 'Es gibt keinen Text zum Analysieren.');
    sendet = true; zeige();
    status(statusId, 'Auftrag wird abgeschickt …');
    let hinweis;
    try { hinweis = await h.sende(auftrag); }
    catch (e) { sendet = false; zeige(); return status(statusId, 'Abschicken ging nicht' + (e?.message ? ': ' + e.message : '.') + ' Die Seite bleibt hier.'); }
    sendet = false;
    st = leer(); vergissFotos(); sichere();     // die Seite gehört jetzt dem Auftrag; Platz für die nächste
    api.zurBibliothek(hinweis);
  }
  function neueId() {
    const slug = (st.werk || 'Neuer Text').toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'text';
    return `${slug}-${Date.now().toString(36)}`;
  }

  // Fortschritt aus dem Datenstrom – nur wo Claude gerade ist, nie der Inhalt (der nähme die Lösung vorweg).
  // Reihenfolge der Felder wie im Beispiel: w → teile → schritte → merke → woertlich/gut
  function fortschritt(text, nWoerter) {
    const nach = k => { const m = new RegExp('"' + k + '"\\s*:').exec(text); return m ? m.index : -1; };
    const zaehle = (k, ab) => (text.slice(ab).match(new RegExp('"' + k + '"\\s*:', 'g')) || []).length;
    if (nach('woertlich') >= 0 || nach('gut') >= 0) return 'Übersetzung';
    if (nach('merke') >= 0) return 'Merkregeln';
    const sch = nach('schritte');
    if (sch >= 0) return 'Lernschritt ' + Math.max(1, zaehle('ph', sch));
    if (nach('teile') >= 0) return 'Gliederung';
    const w = nach('w');
    if (w >= 0) return `Wörter ${Math.min(nWoerter, zaehle('t', w))} von ${nWoerter}`;
    return 'beginnt';
  }
  const woerterIn = t => t.split(/\s+/).filter(x => /\p{L}/u.test(x)).length;

  // ───────── Analyse je Einheit
  function promptAnalyse(i, vorige) {
    const e = st.einheiten[i];
    const kontext = st.einheiten.map((x, k) => `${k + 1}. [${stelle(x, k)}] ${x.text}`).join('\n');
    let p = `Du bist ein erfahrener Lateinlehrer und erstellst Lernmaterial für eine Übersetzungs-App. Sie bringt Lernenden eine feste Methode bei: Gliedern → Prädikat → Subjekt → Ergänzungen → Bezüge (KNG) → Konstruktionen → Übersetzen. Ziel: Wer die App benutzt, lernt das Vorgehen und kann es später ohne App anwenden.

Werk: ${[st.autor, st.werk].filter(Boolean).join(', ') || 'unbekannt'}${st.stelle ? ' (' + st.stelle + ')' : ''}
Die ganze Seite, damit du den Zusammenhang kennst:
${kontext}

Analysiere NUR Einheit ${i + 1} [${stelle(e, i)}]:
${e.text}

Gib genau ein JSON-Objekt zurück, aufgebaut wie dieses fertige Beispiel aus Seneca, De vita beata:
${BEISPIEL}

Feldregeln:
- "id": "s${i + 1}", "ref": "${stelle(e, i)}".
- "thema": ein Satz Orientierung, ohne die Übersetzung vorwegzunehmen.
- "w": alle Tokens in Textreihenfolge. Jedes Wort genau in der Schreibung der Einheit als {"t","l","b","f","fn","r","c"}, jedes Satzzeichen als {"p": ","}. Mehrteilige Subjunktionen wie "quam diu" oder "etiam si" dürfen ein Token sein; angehängtes -que bleibt am Wort.
- "l": Wörterbuchform ohne Längenzeichen – Verben mit allen Stammformen (Deponentien mit „(Deponens)“), Substantive mit Genitiv und Genus, Adjektive mit allen Endungen.
- "b": deutsche Bedeutungen, die hier passende zuerst.
- "f": Bestimmung mit den Abkürzungen des Beispiels, z. B. "3. Sg. Ind. Präs. Akt.", "Akk. Sg. f.", "Inf. Präs. Akt.", "Part. Perf. (Deponens), Nom. Pl. m.", "PPP Nom. Pl. m.", "Part. Präs. Akt. (PPA), Gen. Pl.", "Part. Fut. Akt. (PFA), Nom. Pl. m.", "Gerundium, Akk.", "Gerundivum, Nom. Sg. n.", "Adverb", "Präposition + Akk.", "Subjunktion", "Konjunktion", "Negation".
- "fn": Funktion im Satz, kurz, mit Bezugswort. Jedes Wort, das einen Gliedsatz einleitet, enthält in "fn" die Wendung „leitet … ein“.
- "r": P Prädikat (auch Prädikatsnomen und Teile zusammengesetzter Prädikate), S Subjekt, O Objekt/Ergänzung, A Adverbiale (auch Präpositionen), T Attribut, K Konnektor/Subjunktion, V Anrede. Relativ- und Fragewörter, die einen Gliedsatz einleiten, bekommen ihre Satzgliedrolle plus "*" ("S*", "O*", "A*").
- "c": Nummer des Teilsatzes. "teile": für jede verwendete Nummer {"lvl": Einrücktiefe (0 = Hauptsatz), "name": wie im Beispiel ("HS", "GS 1° · Relativsatz", "PC · Partizip Perfekt"), "info": kurze Erklärung}.
- "schritte": 5 bis 9 Lernschritte in der Reihenfolge der Methode. Zuerst "gliedern" (Typ "tippen", "ziel" = alle Einleitewörter; gibt es keinen Gliedsatz, Typ "wahl" zur Satzstruktur). Dann "verb" (Typ "tippen", "ziel" = alle finiten Verbformen, "auch" = übrige Teile zusammengesetzter Prädikate). Dann je nach Satz "subjekt", "ergaenzung", "bezug" (Typ "bezug" mit "fokus"), "konstr", "falle" (Typ "wahl"). Zuletzt immer {"ph": "uebersetzen", "typ": "text", "frage": …}.
  Verweise in "ziel", "auch", "fokus" und die Schlüssel von "falsch" nennen ein Wort genau wie in "t"; beim zweiten Vorkommen derselben Form "wort#2".
  "wahl": 2–3 Optionen, "ok" = Index der richtigen, "warum" so lang wie "opts", an der Stelle "ok" null, sonst kurz, warum die Option falsch ist.
  "falsch": typische Fehlgriffe mit Begründung. "tipp": Hilfe, die die Lösung nicht verrät. "erk": Erklärung nach dem Lösen, mit übertragbarer Regel.
  Bis zum Schritt "uebersetzen" übersetzt du nichts aus diesem Satz ins Deutsche – weder in "frage", "tipp", "falsch", "opts", "warum" noch in "erk", auch keine Satzteile in Anführungszeichen. Die Lernenden haben den Satz noch nicht übersetzt und schlagen Vokabeln selbst nach (Wort lange drücken). Frag grammatisch und mit den lateinischen Wörtern („Tippe das Objekt zu muniverant an“), nicht nach dem Inhalt („Was hatten die Juden befestigt?“). Erlaubt sind feste Muster mit Auslassung („so …, dass“, „muss … werden“) und die Bedeutung eines Funktionsworts oder des einen Wortes, nach dem gefragt ist. Sinnprüfungen formulierst du mit den lateinischen Wörtern („Passt via als Subjekt zu recedat? Schlag beide nach.“). Übersetzungshilfen gehören in die "frage" des Schritts "uebersetzen".
  Setze die Schwerpunkte dort, wo Lernende typischerweise scheitern: mehrdeutige Endungen, Konjunktive, Konstruktionen, Pronomenbezüge, Ellipsen, getrennt Stehendes.
- "merke": 1–3 übertragbare Regeln. "woertlich" und "gut": deine eigenen Übersetzungen ins Deutsche, nah am Satzbau bzw. in gutem Deutsch.
Prüfe jede Form im Zusammenhang der ganzen Seite. Antworte nur mit dem JSON-Objekt.`;
    if (vorige) {
      p += `\n\nDeine vorige Antwort auf genau diese Aufgabe hatte Fehler:\n- ${vorige.fehler.join('\n- ')}\n\nVorige Antwort:\n${JSON.stringify(vorige.satz)}\n\nGib das vollständige, korrigierte JSON-Objekt zurück.`;
    }
    return p;
  }

  function pruefeEinheit(i, s) {
    const e = st.einheiten[i];
    if (!s || typeof s !== 'object' || Array.isArray(s)) return ['Antwort ist kein JSON-Objekt'];
    s.id = 's' + (i + 1); s.ref = stelle(e, i);   // setzt die Seite selbst, nie Claudes Fehler
    const fehler = Pruefung.pruefeSatz(s, 'Einheit ' + (i + 1));
    if (Array.isArray(s.w)) {
      const woerter = nurBuchstaben(s.w.filter(x => x && typeof x.t === 'string').map(x => x.t).join(''));
      if (woerter !== nurBuchstaben(e.text)) fehler.push(`Einheit ${i + 1}: Die Wörter in "w" weichen vom Text der Einheit ab – jedes Wort genau so übernehmen, wie es im Text steht.`);
    }
    return fehler;
  }

  async function analysiereEinheit(i, frisch) {
    const e = st.einheiten[i], nWoerter = woerterIn(e.text);
    e.status = 'laeuft'; e.fehler = []; e.info = 'Claude denkt nach …'; zeigeListe();
    sichere();                                   // „läuft“ im Konto: wird die Seite geschlossen, geht es beim Öffnen von selbst weiter
    const ctl = new AbortController(); laufend.add(ctl);
    const opts = (rund) => {
      const o = { modelTier: 'complex', signal: ctl.signal,
        onText: ({ text }) => { e.info = `${rund ? 'korrigiert' : 'schreibt'} · ${fortschritt(text, nWoerter)}`; zeigeListe(); } };
      if (frisch || rund > 0) o.cache = false;   // „Nochmal“ und Nachbesserung sollen wirklich neu fragen
      return o;
    };
    try {
      let satz = await api.sample.json(promptAnalyse(i), opts(0));
      let fehler = pruefeEinheit(i, satz);
      const stil = satz && typeof satz === 'object' ? Pruefung.vorabUebersetzt(satz, 'Einheit ' + (i + 1)) : [];
      if (fehler.length || stil.length) {        // eine gezielte Nachbesserung, nicht mehr; Stil allein lehnt nicht ab
        e.info = fehler.length ? 'Formfehler gefunden, Claude bessert nach …' : 'Vorab-Übersetzung gefunden, Claude bessert nach …'; zeigeListe();
        satz = await api.sample.json(promptAnalyse(i, { fehler: [...fehler, ...stil].slice(0, 15), satz }), opts(1));
        fehler = pruefeEinheit(i, satz);
      }
      if (fehler.length) { e.status = 'fehler'; e.fehler = fehler.slice(0, 4); e.satz = null; e.roh = satz; }
      else { e.status = 'fertig'; e.satz = satz; delete e.roh; }
    } catch (err) {
      e.status = err?.code === 'cancelled' ? 'offen' : 'fehler';
      e.fehler = err?.code === 'cancelled' ? [] : [meldung(err)];
      if (endgueltig(err?.code)) throw err;
    } finally {
      laufend.delete(ctl); e.info = ''; sichere(); zeigeListe(); zeigeKarte();
    }
  }

  // Karte „In Arbeit“ in der Bibliothek mitzählen lassen, falls sie gerade zu sehen ist
  function zeigeKarte() {
    const k = document.querySelector('.tkarte.arbeit .tstand'), a = inArbeit();
    if (k && a) k.textContent = standText(a);
  }
  const standText = a => `${a.fertig} von ${a.n} Sätzen analysiert – ${a.laeuft ? 'läuft gerade' : 'weitermachen'}`;

  async function analysiereAlle(nur) {
    if (analyseLaeuft) return;
    analyseLaeuft = true; st.phase = Math.max(st.phase, 3); sichere(); zeige(); zeigeKarte();
    await halteWach();
    const offen = st.einheiten.map((e, i) => i).filter(i => (nur ? i === nur.i : st.einheiten[i].status !== 'fertig'));
    let abbruch = null;
    const arbeiter = async () => {             // zwei Sätze gleichzeitig; die Plattform reiht weitere ein
      while (offen.length && !abbruch) {
        const i = offen.shift();
        try { await analysiereEinheit(i, !!nur); } catch (err) { abbruch = err; }
      }
    };
    await Promise.all([arbeiter(), arbeiter()]);
    analyseLaeuft = false;
    lasseSchlafen();
    if (st.einheiten.length && st.einheiten.every(e => e.status === 'fertig')) st.phase = 4;
    sichere(); zeige(); zeigeKarte();
    if (abbruch) status('ws-s4-status', meldung(abbruch));
    else if (st.phase === 4) api.$('ws-s4')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // Bildschirm an lassen, solange analysiert wird: Sperrt sich das Handy, hält iOS die Seite und damit die Analyse an.
  // Erlaubt der Browser das nicht, steht ein Hinweis da, wie man die automatische Sperre abschaltet.
  async function halteWach() {
    let ok = false;
    try { if (!wach && navigator.wakeLock) { wach = await navigator.wakeLock.request('screen'); wach.addEventListener?.('release', () => { wach = null; }); } ok = !!wach; } catch (_) { wach = null; }
    const h = api.$('ws-wach');
    if (h) {
      h.hidden = false;
      h.textContent = ok ? 'Der Bildschirm bleibt an, solange die Analyse läuft. Das Handy kann einfach liegen bleiben, nur nicht sperren oder die App wechseln.'
        : 'Sperrt sich das Handy oder wechselst du die App, hält die Analyse an (fertige Sätze bleiben). Zum Liegenlassen solange Einstellungen → Anzeige & Helligkeit → Automatische Sperre auf „Nie“ stellen.';
    }
  }
  function lasseSchlafen() {
    const w = wach; wach = null; w?.release?.().catch(() => {});
    const h = api?.$('ws-wach'); if (h) h.hidden = true;
  }
  // Nach Rückkehr in die App gibt iOS die Sperre frei: neu anfordern, solange noch analysiert wird
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && analyseLaeuft && api) halteWach(); });

  // ───────── Ergebnis
  function textObjekt() {
    const titel = st.werk || 'Neuer Text';
    return {
      id: neueId(), autor: st.autor, titel, untertitel: st.stelle,
      auto: true, erstellt: new Date().toISOString().slice(0, 10),
      fotos: st.fotos || [],
      saetze: st.einheiten.map(e => e.satz),
    };
  }

  // ───────── Darstellung
  const STATUS = { offen: 'wartet', laeuft: 'läuft', fertig: 'fertig ✓', fehler: 'Fehler' };
  function status(id, text) { const el = api.$(id); if (el) el.textContent = text; }
  function hoehe(t) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 4 + 'px'; }

  function html() {
    const esc = api.esc, foto = !!api.grenzen?.images, hg = !!api.hintergrund;
    return `<div class="ws">
    <button class="btn2 klein" data-tab="bibliothek" type="button">‹ Zur Bibliothek</button>
    <h2>Neue Seite</h2>
    <p class="leise">Aus dem Foto einer Buchseite wird eine neue Seite in deiner Bibliothek: Claude liest den lateinischen Text, du prüfst ihn, Claude analysiert Satz für Satz. Das kostet Claude-Nutzung aus deinem Konto, etwa eine Chat-Nachricht je Satz.</p>

    <section class="schritt" id="ws-s1">
      <h3><span class="nr">1</span>Foto der Buchseite</h3>
      <p class="leise">Die ganze Seite im Bild, möglichst scharf. Schräge, gewölbte und ungleich beleuchtete Seiten werden begradigt. Bis zu zwei Seiten auf einmal. Übernommen wird nur der lateinische Text.</p>
      ${foto ? `<div class="fotowahl">
        <label class="btn datei">Foto auswählen<input type="file" id="ws-foto" class="unsichtbar" accept="image/*" multiple></label>
        <label class="btn2 datei">Foto aufnehmen<input type="file" id="ws-kamera" class="unsichtbar" accept="image/*" capture="environment"></label>
      </div>
      <div class="einfuegen" id="ws-einfuegen" contenteditable="true" role="textbox" aria-label="Foto hier einfügen" spellcheck="false">
        <b>Oder einfügen:</b> Foto in der Fotos-App über „Teilen → Kopieren“ kopieren, dann hier lange drücken → „Einsetzen“.</div>
      <div class="vorschau" id="ws-vorschau"></div>
      <div class="knoepfe"><button class="btn2 klein" data-w="foto-original" id="ws-original" type="button" hidden>Original verwenden</button></div>` : ''}
      <details ${foto ? '' : 'open'}><summary class="leise">${foto ? 'Ohne Foto: lateinischen Text einfügen' : 'Lateinischen Text einfügen'}</summary>
        <textarea id="ws-rohtext" class="latein" rows="5" placeholder="Vivere, Gallio frater, omnes beate volunt …"></textarea></details>
      ${hg ? `<p class="leise hgwahl"><b>Mit Kontrolle:</b> „Text erkennen“, Text prüfen, dann starten. <b>Ohne Kontrolle:</b> Claude liest den Text und analysiert alles im Hintergrund; die fertige Lektion kommt von selbst in die Web App. Du kannst die App danach schließen.</p>` : ''}
      <div class="knoepfe"><button class="btn" data-w="erkennen" id="ws-erkennen" disabled>Text erkennen</button>
        ${hg ? '<button class="btn" data-w="auto" id="ws-auto" type="button" disabled>Ohne Kontrolle starten</button>' : ''}
        <button class="btn2" data-w="neu" data-s="ws-s1-status" id="ws-neu1" type="button" hidden>Seite verwerfen</button><span class="leise" id="ws-s1-status"></span></div>
    </section>

    <section class="schritt zu" id="ws-s2">
      <h3><span class="nr">2</span>Text prüfen</h3>
      <p class="leise">Vergleiche jede Einheit Wort für Wort mit dem Buch und korrigiere Lesefehler. Trag ein, wie der Text heißen soll.</p>
      ${st.fotos?.length ? '<div class="knoepfe nur-offen"><button class="btn2 klein" data-w="foto-zeigen" type="button">Foto groß ansehen</button></div>' : ''}
      <div class="felder nur-offen">
        <label>Autor<input type="text" id="ws-autor" data-meta="autor"></label>
        <label>Werk / Lektion<input type="text" id="ws-werk" data-meta="werk"></label>
        <label>Stelle<input type="text" id="ws-stelle" data-meta="stelle"></label>
      </div>
      <p class="unsicher nur-offen" id="ws-unsicher" hidden></p>
      <ol class="einheiten nur-offen" id="ws-einheiten"></ol>
      ${hg ? `<p class="leise nur-offen">Im Hintergrund: Eine Claude-Code-Sitzung analysiert alle Sätze und schickt die Lektion an die Web App – du kannst die App schließen und bekommst eine Nachricht. Hier analysieren: wie bisher, die App muss offen bleiben.</p>` : ''}
      <div class="knoepfe nur-offen">${hg ? '<button class="btn" data-w="hintergrund" id="ws-hintergrund" type="button">Im Hintergrund fertig machen</button>' : ''}
        <button class="${hg ? 'btn2' : 'btn'}" data-w="analysieren" id="ws-analysieren">Analysieren</button><span class="leise" id="ws-s2-status"></span></div>
    </section>

    <section class="schritt zu" id="ws-s3">
      <h3><span class="nr">3</span>Analyse</h3>
      <p class="leise">Pro Satz ein bis zwei Minuten. Fertige Sätze bleiben gespeichert, auch wenn du die App schließt.</p>
      <p class="leise nur-offen" id="ws-wach" hidden></p>
      <ul class="liste nur-offen" id="ws-fortschritt"></ul>
      <div class="knoepfe nur-offen">
        <button class="btn2" data-w="stopp" id="ws-stopp" hidden>Anhalten</button>
        <button class="btn" data-w="analysieren" id="ws-weiter" hidden>Fehlende analysieren</button>
      </div>
    </section>

    <section class="schritt zu" id="ws-s4">
      <h3><span class="nr">4</span>In die Bibliothek</h3>
      <div class="ergebnis nur-offen" id="ws-ergebnis" hidden></div>
      <div class="knoepfe nur-offen"><button class="btn" data-w="uebernehmen" id="ws-uebernehmen">Übernehmen und übersetzen</button><span class="leise" id="ws-s4-status"></span></div>
    </section>

    <div class="knoepfe"><button class="btn2" data-w="neu" data-s="ws-neu-status" id="ws-neu" hidden>Seite verwerfen</button><span class="leise" id="ws-neu-status"></span></div>
    </div>`;
  }

  function zeigeEinheiten() {
    const $ = api.$, esc = api.esc;
    if (!$('ws-einheiten')) return;
    for (const k of ['autor', 'werk', 'stelle']) $('ws-' + k).value = st[k];
    $('ws-unsicher').hidden = !st.unsicher.length;
    $('ws-unsicher').textContent = st.unsicher.length ? 'Unsicher gelesen, bitte besonders prüfen: ' + st.unsicher.join(', ') : '';
    $('ws-einheiten').innerHTML = st.einheiten.map((e, i) => `<li class="einheit">
        <div class="ekopf">Einheit ${i + 1} · Stelle <input type="text" data-feld="ref" data-i="${i}" value="${esc(e.ref)}" aria-label="Stelle Einheit ${i + 1}">
          <button class="weg" data-w="weg" data-i="${i}" type="button">Entfernen</button></div>
        <textarea class="latein" rows="3" data-feld="text" data-i="${i}" aria-label="Text Einheit ${i + 1}">${esc(e.text)}</textarea></li>`).join('');
    $('ws-einheiten').querySelectorAll('textarea').forEach(hoehe);
    const fertig = st.einheiten.filter(e => e.status === 'fertig').length;
    const hier = api.hintergrund ? 'Hier analysieren' : 'Analysieren';
    $('ws-analysieren').textContent = fertig ? `${api.hintergrund ? 'Hier weiter' : 'Weiter'} analysieren (${st.einheiten.length - fertig} offen)` : `${hier} (${st.einheiten.length} Sätze)`;
  }

  function zeigeListe() {
    const $ = api.$, esc = api.esc;
    if (!$('ws-fortschritt')) return;
    $('ws-fortschritt').innerHTML = st.einheiten.map((e, i) => `<li>
        <span class="snr">${i + 1}</span><span class="sanf">${esc(e.text)}</span>
        <span class="sstat s-${e.status}">${esc(e.info || STATUS[e.status])}${e.status === 'fehler' && !analyseLaeuft ? ` <button class="btn2" data-w="nochmal" data-i="${i}" type="button">Nochmal</button>` : ''}</span>
        ${e.fehler?.length ? `<span class="smeld">${e.fehler.map(esc).join('<br>')}</span>` : ''}</li>`).join('');
    const offen = st.einheiten.some(e => e.status !== 'fertig');
    $('ws-stopp').hidden = !analyseLaeuft;
    $('ws-weiter').hidden = analyseLaeuft || !offen || st.phase < 3;
  }

  function zeigeErgebnis() {
    const $ = api.$, esc = api.esc;
    if (st.phase < 4 || !$('ws-ergebnis')) return;
    const t = textObjekt(), fehler = Pruefung.pruefeText(t), groesse = JSON.stringify(t).length;
    if (groesse > MAX_JSON) fehler.unshift('Die Seite ist zu umfangreich für ein Dokument. Entferne einige Einheiten und übernimm sie in einer zweiten Seite.');
    $('ws-ergebnis').hidden = false;
    $('ws-ergebnis').className = 'ergebnis ' + (fehler.length ? 'schlecht' : 'gut');
    $('ws-ergebnis').innerHTML = fehler.length
      ? 'Noch nicht übernehmbar:<br>' + fehler.slice(0, 5).map(esc).join('<br>')
      : `<b>${esc(t.titel)}</b>${t.untertitel ? ', ' + esc(t.untertitel) : ''} – ${t.saetze.length} Sätze, ${(groesse / 1024).toFixed(0)} KB.`;
    $('ws-uebernehmen').disabled = !!fehler.length;
  }

  function zeige() {
    const $ = api.$;
    if (!$('ws-s1')) return;
    for (const n of [2, 3, 4]) $('ws-s' + n).classList.toggle('zu', st.phase < n);
    if (st.phase >= 2) zeigeEinheiten();
    if (st.phase >= 3) zeigeListe();
    zeigeErgebnis();
    const roh = ($('ws-rohtext')?.value || '').trim(), gespeichert = !!st.fotos?.length;
    $('ws-erkennen').disabled = begradigeLaeuft || sendet || laufend.size > 0 || (!fotos.length && !roh && !gespeichert);
    if ($('ws-auto')) $('ws-auto').disabled = $('ws-erkennen').disabled || analyseLaeuft;
    if ($('ws-hintergrund')) $('ws-hintergrund').disabled = sendet || analyseLaeuft || !st.einheiten.length;
    const ersk = $('ws-erkennen');
    if (ersk.dataset.sicher !== '1') ersk.textContent = st.einheiten.length && (fotos.length || roh || gespeichert) ? 'Text neu erkennen' : 'Text erkennen';
    const etwas = st.einheiten.length || gespeichert || fotos.length;
    for (const id of ['ws-neu', 'ws-neu1']) if ($(id)) $(id).hidden = !etwas || analyseLaeuft;
    const w = $('ws-original');
    if (w) { w.hidden = !gerade.length || begradigeLaeuft || gerade === originale; w.textContent = fotos === originale ? 'Begradigtes Foto verwenden' : 'Original verwenden'; }
  }

  function zeigeVorschau() {
    const v = api.$('ws-vorschau');
    if (!v) return;
    v.innerHTML = '';
    // Frisch gewählte Fotos aus dem Gerät, sonst die schon gespeicherten der angefangenen Seite
    const quellen = vorschau.length ? vorschau : (st.fotos || []).map(f => '/_blob/' + f.thumb);
    for (const url of quellen) { const img = document.createElement('img'); img.alt = 'Vorschau der Buchseite'; img.src = url; v.append(img); }
  }

  function setzeFotos(liste) {
    fotos = liste;
    vorschau.forEach(u => URL.revokeObjectURL(u));
    vorschau = fotos.map(f => URL.createObjectURL(f));
    zeigeVorschau(); zeige();
  }
  function vergissFotos() { begradigeLauf++; begradigeLaeuft = false; originale = []; gerade = []; fotos = []; vorschau.forEach(u => URL.revokeObjectURL(u)); vorschau = []; }

  // Jedes Foto wird begradigt und gleichmäßig ausgeleuchtet (Scan.begradige aus scan.js), bevor Claude es liest.
  // Geht das nicht (zu wenig Text, kein Scanner, Zeitlimit), bleibt das Foto, wie es ist.
  // schonGerade: je Foto true, wenn es schon begradigt ist (gespeichertes Foto einer angefangenen Seite)
  async function nimmFotos(dateien, schonGerade = []) {
    const bilder = [...dateien].filter(f => f && /^image\//.test(f.type || 'image/'));
    if (!bilder.length) return status('ws-s1-status', 'Das war kein Bild. Bitte ein Foto wählen oder einfügen.');
    const lauf = ++begradigeLauf, n = Math.min(2, bilder.length), bereit = n === 1 ? 'Foto bereit' : '2 Fotos bereit';
    originale = bilder.slice(0, 2); gerade = []; geradeOk = [];
    const ek = api.$('ws-erkennen'); if (ek) delete ek.dataset.sicher;
    if (originale.every((f, k) => schonGerade[k] === true)) {
      gerade = originale; geradeOk = originale.map(() => true); setzeFotos(gerade);
      return status('ws-s1-status', `${bereit}, schon begradigt.`);
    }
    const scan = window.Scan;
    begradigeLaeuft = !!scan;
    setzeFotos(originale);
    if (!scan) return status('ws-s1-status', bereit + '.');
    const neu = []; let gelungen = 0;
    for (let k = 0; k < n; k++) {
      status('ws-s1-status', n === 1 ? 'Seite wird begradigt …' : `Seite ${k + 1} von ${n} wird begradigt …`);
      let blob = null;
      if (schonGerade[k] === true) blob = originale[k];
      else try { blob = await scan.begradige(originale[k]); } catch (e) { /* Foto bleibt unverändert */ }
      if (lauf !== begradigeLauf) return;            // inzwischen wurde ein anderes Foto gewählt
      neu.push(blob || originale[k]); geradeOk.push(!!blob); if (blob) gelungen++;
    }
    begradigeLaeuft = false;
    gerade = gelungen ? neu : [];
    setzeFotos(gelungen ? neu : originale);
    status('ws-s1-status', gelungen === n ? `${bereit}, ${n === 1 ? 'Seite' : 'Seiten'} begradigt.` : gelungen ? `${bereit}, eine Seite begradigt.` : `${bereit}. Begradigen ging nicht, das Foto bleibt unverändert.`);
  }

  function render(el) {
    el.innerHTML = html();
    zeigeVorschau();
    zeige();
    if (!fotos.length && st.fotos?.length) {
      const b = st.begradigt, ja = Array.isArray(b) && b.length && b.every(x => x === true);
      status('ws-s1-status', !Array.isArray(b) ? 'Gespeichertes Foto (vor Version 3.10, ob begradigt, ist unbekannt). „Text neu erkennen“ begradigt es erst.'
        : ja ? 'Gespeichertes Foto, begradigt.' : 'Gespeichertes Foto, nicht begradigt. „Text neu erkennen“ begradigt es erst.');
    }
  }

  // ───────── Ereignisse (nur innerhalb des Reiters wirksam)
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-w]');
    if (!el || !api) return;
    const i = Number(el.dataset.i);
    switch (el.dataset.w) {
      case 'erkennen': return erkennen();
      case 'auto': {                             // ohne Kontrolle: erkennen, dann gleich als Auftrag abschicken
        const grund = api.hintergrund?.grund();
        if (grund) return status('ws-s1-status', grund);
        autoStart = true; return erkennen().finally(() => { autoStart = false; });
      }
      case 'hintergrund': return starteHintergrund('ws-s2-status');
      case 'analysieren': return analysiereAlle();
      case 'nochmal': return analysiereAlle({ i });
      case 'stopp': for (const c of laufend) c.abort(); return;
      case 'weg': st.einheiten.splice(i, 1); sichere(); return zeige();
      case 'uebernehmen': {
        const t = textObjekt(), vorher = st;
        st = leer(); sichere();                    // erst leeren, damit die Bibliothek die Seite nicht mehr „in Arbeit“ zeigt
        const fehler = api.uebernehmen(t);
        if (fehler) { st = vorher; sichere(); return status('ws-s4-status', fehler); }
        vergissFotos();
        return;
      }
      case 'foto-original':
        if (!gerade.length || begradigeLaeuft) return;
        setzeFotos(fotos === originale ? gerade : originale);
        return status('ws-s1-status', fotos === originale ? 'Original wird verwendet.' : 'Begradigtes Foto wird verwendet.');
      case 'foto-zeigen': return api.zeigeFotos(st.fotos, st.werk || 'Neue Seite');
      case 'neu':
        if (el.dataset.sicher !== '1') {
          el.dataset.alt = el.textContent; el.dataset.sicher = '1'; el.textContent = 'Wirklich verwerfen?'; el.classList.add('scharf');
          return status(el.dataset.s || 'ws-neu-status', 'Erneut tippen: Text, Analyse und Foto dieser Seite werden gelöscht.');
        }
        api.loescheFotos(st.fotos);
        st = leer(); vergissFotos();
        sichere(); render(el.closest('.ws').parentElement); return window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  });
  document.addEventListener('change', e => {
    if (!api || !['ws-foto', 'ws-kamera'].includes(e.target.id) || !e.target.files.length) return;
    nimmFotos(e.target.files);
  });
  // Einfügen aus der Zwischenablage (Fotos-App: Teilen → Kopieren, hier: lange drücken → Einsetzen)
  document.addEventListener('paste', e => {
    if (!api || !api.$('ws-s1')) return;
    const dateien = [...(e.clipboardData?.items || [])].filter(it => it.kind === 'file' && /^image\//.test(it.type)).map(it => it.getAsFile()).filter(Boolean);
    if (e.target.id === 'ws-einfuegen' || dateien.length) e.preventDefault();
    if (dateien.length) nimmFotos(dateien);
    else if (e.target.id === 'ws-einfuegen') status('ws-s1-status', 'In der Zwischenablage ist kein Bild. Kopiere zuerst das Foto.');
  });
  document.addEventListener('input', e => {
    if (!api || !e.target.closest('.ws')) return;
    if (e.target.id === 'ws-rohtext') return zeige();
    if (e.target.dataset.meta) { st[e.target.dataset.meta] = e.target.value; return sichere(); }
    const i = Number(e.target.dataset.i), feld = e.target.dataset.feld;
    if (!feld || !st.einheiten[i]) return;
    st.einheiten[i][feld] = e.target.value;
    st.einheiten[i].status = 'offen'; st.einheiten[i].satz = null; delete st.einheiten[i].roh;   // geänderter Text → neu analysieren
    if (feld === 'text') hoehe(e.target);
    if (st.phase > 2) st.phase = 3;
    sichere();
  });

  function init(a) {
    api = a;
    st = Object.assign(leer(), api.laden() || {});
    // Ein unterbrochener Lauf (Seite geschlossen, während Sätze liefen) geht von selbst weiter;
    // „Anhalten“ und fertige Läufe hinterlassen kein „läuft“. Aufgehobene Antworten nach einer Korrektur der Prüfung neu prüfen.
    const unterbrochen = st.einheiten.some(e => e.status === 'laeuft');
    st.einheiten.forEach((e, i) => {
      delete e.info;                             // Anzeige eines abgebrochenen Laufs („Claude denkt nach …“) nicht stehen lassen
      if (e.status === 'laeuft') e.status = 'offen';
      if (e.status === 'fehler' && e.roh && !pruefeEinheit(i, e.roh).length) { e.status = 'fertig'; e.satz = e.roh; e.fehler = []; delete e.roh; }
    });
    if (st.einheiten.length && st.einheiten.every(e => e.status === 'fertig')) st.phase = 4;
    if (unterbrochen && st.phase === 3) setTimeout(() => analysiereAlle(), 0);
  }

  // Für die Bibliothek: die angefangene Seite (oder null)
  function inArbeit() {
    if (!st.einheiten.length) return null;
    return { werk: st.werk, stelle: st.stelle, fotos: st.fotos || [], n: st.einheiten.length, fertig: st.einheiten.filter(e => e.status === 'fertig').length, text: st.einheiten[0].text, laeuft: analyseLaeuft };
  }

  // Für die Hintergrund-Analyse in Claude Code (tools/auftrag.mjs): dieselbe Anweisung und dieselbe Prüfung wie in der App.
  // seite = { autor, werk, stelle, einheiten: [{ ref, text }] }
  function mitStand(fremd, tu) { const alt = st; st = fremd; try { return tu(); } finally { st = alt; } }
  const auftrag = {
    prompt: (seite, i, vorige) => mitStand(seite, () => promptAnalyse(i, vorige)),
    pruefe: (seite, i, satz) => mitStand(seite, () => ({
      fehler: pruefeEinheit(i, satz),
      stil: satz && typeof satz === 'object' && !Array.isArray(satz) ? Pruefung.vorabUebersetzt(satz, 'Einheit ' + (i + 1)) : [] })),
  };

  return { init, render, inArbeit, standText, laeuft: () => analyseLaeuft, fortschritt, auftrag };
})();
