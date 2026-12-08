'use strict';
/* Latein Satz für Satz – Logik. Daten: daten.js (TEXTE, eingebaut) und eigene Seiten.
   Läuft an zwei Orten: als Artefakt in claude.ai (Stand im Konto, neue Seiten per Foto über werkstatt.js)
   und als Web-App auf GitHub Pages (Stand im Gerät, neue Seiten nur per Einfügen). */

// Fassung – setzt tools/baue_artefakt.mjs über window.APP_KONFIG; ohne sie gilt die Seneca-Web-App (GitHub Pages):
//   name, start (Startansicht), beispiel (Marke am eingebauten Text),
//   eingebaut: der von Hand analysierte Seneca-Text aus daten.js steht in der Bibliothek,
//   speicher: Vorsatz für den Gerätespeicher (zwei Web-Apps unter einer Adresse dürfen sich nicht mischen),
//   webapp: aufgeräumte Bibliothek der Offline-App, weitergabe: Knopf „Offline-App“ an eigenen Seiten,
//   artefakt: die Fassung in claude.ai, auf die eine Web-App verweist.
const KONFIG = Object.assign({ name: 'Seneca übersetzen', start: 'text', beispiel: false, eingebaut: true, speicher: 'seneca',
  webapp: false, weitergabe: false, artefakt: 'https://claude.ai/artifact/EM8QYEVRPWn95FFsMkh4tx' }, window.APP_KONFIG || {});
const ARTEFAKT = KONFIG.artefakt;
const WEBAPP = 'https://luperttrading-lab.github.io/Latein-satz/';   // Offline-App „Latein Satz für Satz“ (Repo Latein-satz)
const IM_ARTEFAKT = !!(window.claude && typeof window.claude.use === 'function');
const VORSATZ = (KONFIG.speicher || 'seneca') + '.';
const EINGEBAUT = KONFIG.eingebaut ? TEXTE : [];

const ROLLEN = { P: 'Prädikat', S: 'Subjekt', O: 'Objekt / Ergänzung', A: 'Adverbiale', T: 'Attribut', K: 'Konnektor / Einleitewort', V: 'Anrede' };
// Legende: jede Rolle so gezeigt, wie sie im Text aussieht (Klasse, Beschriftung)
const LEGENDE = [['P', 'Prädikat'], ['P hs', 'Prädikat im Hauptsatz'], ['P pn', 'Prädikatsnomen'], ['S', 'Subjekt'], ['O', 'Objekt'], ['O od', 'Dativobjekt'],
  ['A', 'Adverbiale'], ['T', 'Attribut'], ['K', 'Konnektor'], ['K e', 'Einleitewort'], ['V', 'Anrede']];
const PHASEN = {
  gliedern: '1 · Teilsätze', verb: '2 · Prädikate', subjekt: '3 · Subjekte', ergaenzung: '4 · Objekte',
  bezug: '5 · Bezüge (KNG)', konstr: '6 · Konstruktionen', falle: 'Falle!', uebersetzen: '7 · Übersetzen',
};
// Welche Satzglied-Farben nach einem gelösten Schritt sichtbar werden
const PHASE_ROLLEN = { gliedern: ['K'], verb: ['P'], subjekt: ['S'], ergaenzung: ['O'], bezug: ['T'] };

const CHECKLISTE = [
  ['Teilsätze', 'Satzzeichen, Subjunktionen, Relativ- und Fragewörter: Wo beginnen Gliedsätze?'],
  ['Prädikate', 'Alle finiten Verben finden. Eins je Teilsatz – sonst Ellipse?'],
  ['Bestimmen', 'Person, Numerus, Tempus, Modus, Genus verbi. Konjunktiv → warum?'],
  ['Subjekt', 'Nominativ im passenden Numerus – oder steckt es in der Endung?'],
  ['Objekte', 'Was verlangt das Verb? Wen oder was? Wem? Infinitiv? Richtung?'],
  ['Bezüge', 'KNG: Was gehört zusammen? Pronomen → Bezugswort?'],
  ['Konstruktionen', 'nd-Formen, Partizipien, AcI, indirekte Frage, Signalwörter?'],
  ['Übersetzen', 'Vom Hauptsatz aus. Erst wörtlich, dann gutes Deutsch. Jedes Wort untergebracht?'],
];

const KONTROLLE = [
  'Jedes Prädikat übersetzt – mit richtigem Tempus und Modus?',
  'Jedes lateinische Wort ist in deiner Übersetzung vertreten?',
  'Bezüge stimmen (KNG, Pronomen)?',
  'Konstruktionen aufgelöst (Partizipien, nd-Formen, indirekte Fragen)?',
  'Ergibt der Satz im Zusammenhang Sinn?',
];

// ───────────────────────────── Texte: eingebaute und importierte
const finde = Pruefung.finde;
function bereite(text) {
  if (text._bereit) return;
  text._bereit = true;
  for (const s of text.saetze) {
    for (const wd of s.w) {
      if (wd.p) continue;
      wd.rolle = wd.r[0];
      wd.einl = Pruefung.istEinleitewort(wd);
      wd.zusatz = wd.rolle === 'P' ? (/Prädikatsnomen/.test(wd.fn) ? 'pn' : (text.saetze && s.teile[wd.c]?.lvl === 0 ? 'hs' : ''))
        : wd.rolle === 'O' && /Dat\./.test(wd.f) ? 'od' : '';
    }
    for (const st of s.schritte) {
      st._ziel = (st.ziel || []).map(r => finde(s, r));
      st._auch = (st.auch || []).map(r => finde(s, r));
      st._falsch = new Map(Object.entries(st.falsch || {}).map(([r, t]) => [finde(s, r), t]));
      st._fokus = st.fokus ? finde(s, st.fokus) : -1;
    }
  }
}

// ───────────────────────────── Speicher: Konto (claude.ai) oder Gerät (localStorage, eigene Seiten in IndexedDB)
// Dokumente: stand (Fortschritt), vokabeln, werkstatt (angefangene Seite), texte/<id> (eigene Seiten als JSON-Text).
// Im Konto liegt alles unter data/users/<id>/ – privat, auf jedem Gerät gleich. Auf dem Gerät unter seneca.*.
const use = n => (window.claude && typeof window.claude.use === 'function' ? window.claude.use(n) : Promise.resolve(null));
const klon = x => (x == null ? x : JSON.parse(JSON.stringify(x)));
let db = null, uid = null, sample = null, grenzen = null, assets = null, geladen = false;

// Eigene Seiten auf dem Gerät: je Seite ein Eintrag in IndexedDB. localStorage fasst nur etwa 5 MB, das sind
// rund 25 Lektionen zu je 100 kB; bis Version 3.1 lagen die Seiten dort (<vorsatz>.importe) und ziehen beim Laden um.
const Geraet = {
  bank: null,
  oeffne() {
    return this.bank || (this.bank = new Promise((ok, nein) => {
      const a = indexedDB.open((KONFIG.speicher || 'seneca') + '-seiten', 1);
      a.onupgradeneeded = () => a.result.createObjectStore('texte', { keyPath: 'id' });
      a.onsuccess = () => ok(a.result);
      a.onerror = a.onblocked = () => nein(a.error || new Error('gesperrt'));
    }));
  },
  async lauf(modus, tu) {
    const bank = await this.oeffne();
    return new Promise((ok, nein) => {
      const t = bank.transaction('texte', modus), anfrage = tu(t.objectStore('texte'));
      t.oncomplete = () => ok(anfrage && anfrage.result);
      t.onerror = t.onabort = () => nein(t.error || new Error('abgebrochen'));
    });
  },
};

const Lager = {
  art: 'geraet', idb: false,
  letzt: {}, kette: {},
  ref(name) { return db.doc(`data/users/${uid}/${name}`); },
  texte() { return db.collection(`data/users/${uid}/bibliothek/texte`); },
  async lies(name) {
    if (this.art === 'konto') {
      const snap = await this.ref(name).get();
      const d = snap.exists ? klon(snap.data()) : null;
      this.letzt[name] = d ? JSON.stringify(d) : null;
      return d;
    }
    try { return JSON.parse(localStorage.getItem(VORSATZ + name)); } catch (_) { return null; }
  },
  // Schreibt nur bei Änderung, je Dokument einen Vorgang nach dem anderen
  schreib(name, obj) {
    const json = JSON.stringify(obj);
    if (json === this.letzt[name]) return;
    this.letzt[name] = json;
    if (this.art !== 'konto') { try { localStorage.setItem(VORSATZ + name, json); } catch (_) { melde('Der Speicher auf diesem Gerät ist voll.'); } return; }
    const daten = JSON.parse(json);
    this.kette[name] = (this.kette[name] || Promise.resolve())
      .then(() => this.ref(name).set(daten))
      .catch(e => this.ref(name).set(daten).catch(e2 => melde(e2?.code === 'quota_exceeded' ? 'Dein Speicher in claude.ai ist voll – entferne einen älteren Text.' : 'Speichern im Konto fehlgeschlagen.')));
  },
  async ladeTexte() {
    if (this.art === 'konto') {
      const q = await this.texte().get();
      return q.docs.map(d => d.data().json).filter(x => typeof x === 'string');
    }
    let alt = [];
    try { alt = JSON.parse(localStorage.getItem(VORSATZ + 'importe')) || []; } catch (_) {}
    try {
      if (alt.length) {                         // Umzug aus dem alten Speicher, erst danach dort löschen
        await Geraet.lauf('readwrite', s => { for (const roh of alt) { try { s.put({ id: JSON.parse(roh).id, json: roh }); } catch (_) {} } });
        try { localStorage.removeItem(VORSATZ + 'importe'); } catch (_) {}
      }
      const zeilen = await Geraet.lauf('readonly', s => s.getAll());
      this.idb = true;
      return zeilen.map(z => z.json).filter(x => typeof x === 'string');
    } catch (_) { return alt; }                 // kein IndexedDB (z. B. privates Surfen): weiter wie bisher
  },
  // Liefert ein Versprechen (Konto, IndexedDB) oder wirft sofort, wenn der alte Gerätespeicher voll ist
  speichereText(id, json, alle) {
    if (this.art === 'konto') return this.texte().doc(id).set({ id, json });
    if (this.idb) return Geraet.lauf('readwrite', s => s.put({ id, json }));
    try { localStorage.setItem(VORSATZ + 'importe', JSON.stringify(alle)); }
    catch (_) { throw new Error('voll'); }
  },
  loescheText(id, alle) {
    if (this.art === 'konto') return this.texte().doc(id).delete().catch(() => {});
    if (this.idb) return Geraet.lauf('readwrite', s => s.delete(id)).catch(() => {});
    try { localStorage.setItem(VORSATZ + 'importe', JSON.stringify(alle)); } catch (_) {}
  },
};

let importRoh = [];               // eigene Seiten als JSON-Zeichenketten (ohne Laufzeitfelder)
const ALLE = [...EINGEBAUT];
ALLE.forEach(bereite);
let TEXT = null, SAETZE = [];

// ───────────────────────────── Zustand
function neuerStand() {
  return { text: null, pos: {}, satz: 0, tab: KONFIG.start, modus: {}, fort: {}, ueb: {}, haken: {}, vok: {}, alle: {}, dialog: {}, zuletzt: {} };
}
let stand = neuerStand();

function waehleText(id) {
  if (TEXT) stand.pos[TEXT.id] = stand.satz;
  TEXT = ALLE.find(t => t.id === id) || ALLE[0] || null;   // null: Bibliothek noch leer
  SAETZE = TEXT ? TEXT.saetze : [];
  stand.text = TEXT ? TEXT.id : null;
  stand.satz = TEXT ? stand.pos[TEXT.id] ?? 0 : 0;
  if (!(stand.satz >= 0 && stand.satz < SAETZE.length)) stand.satz = 0;
}

let speicherTimer = null;
function speichere() { clearTimeout(speicherTimer); speicherTimer = setTimeout(speichereAlles, Lager.art === 'konto' ? 800 : 250); }
function speichereAlles() {
  clearTimeout(speicherTimer);
  if (!geladen) return;
  const { vok, ...rest } = stand;
  Lager.schreib('stand', rest);
  Lager.schreib('vokabeln', { vok });
  if (werkstattTimer) { clearTimeout(werkstattTimer); werkstattTimer = null; Lager.schreib('werkstatt', werkstattStand); }
}
let werkstattTimer = null, werkstattStand = null;
function speichereWerkstatt(st) {
  werkstattStand = st;
  clearTimeout(werkstattTimer);
  werkstattTimer = setTimeout(() => { werkstattTimer = null; Lager.schreib('werkstatt', werkstattStand); }, 600);
}

// Flüchtiger Zustand des gerade bearbeiteten Schritts
let sitzung;
function neueSitzung() {
  sitzung = {
    auswahl: new Set(), ergebnis: null, rueck: '', tipp: false, versuche: 0,
    wahlFalsch: new Set(), zeigeW: false, zeigeG: false,
    satzbildOffen: sitzung ? sitzung.satzbildOffen : null, aufgedeckt: sitzung ? sitzung.aufgedeckt : new Set(),
  };
}
neueSitzung();
let abfrage = null;   // Vokabelabfrage

const satz = () => SAETZE[stand.satz];
const fort = () => (stand.fort[satz().id] ||= { akt: 0, g: {} });
const schritt = () => satz().schritte[fort().akt];
const modus = () => stand.modus[satz().id] || 'gefuehrt';

function sichtbareRollen() {
  const s = satz(), f = fort();
  if (f.fertig || stand.alle[s.id]) return new Set(Object.keys(ROLLEN));
  const r = new Set();
  s.schritte.forEach((st, k) => { if (f.g[k]) (PHASE_ROLLEN[st.ph] || []).forEach(x => r.add(x)); });
  return r;
}
function gegliedert() {
  const s = satz(), f = fort();
  return f.fertig || s.schritte.some((st, k) => st.ph === 'gliedern' && f.g[k]);
}

// ───────────────────────────── Hilfen
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const $ = id => document.getElementById(id);
const lemmaKey = wd => wd.l.split(/[ ,(]/)[0].toLowerCase();

function wortKlassen(s, i, rollen, imText) {
  const wd = s.w[i], k = ['wort'];
  if (imText && hinweisWoerter.has(i)) k.push('frage');
  if (rollen.has(wd.rolle)) { k.push('r-' + wd.rolle); if (wd.zusatz) k.push(wd.zusatz); }
  if (rollen.has('K') && wd.einl) k.push('e');
  if (imText && modus() === 'gefuehrt') {
    const st = schritt(), geloest = fort().g[fort().akt];
    if (st.typ === 'tippen' || st.typ === 'bezug') {
      if (geloest) {
        if (st._ziel.includes(i)) k.push('ok');
      } else {
        if (sitzung.auswahl.has(i)) k.push('sel');
        if (sitzung.ergebnis?.ok.has(i)) k.push('ok');
        if (sitzung.ergebnis?.bad.has(i)) k.push('bad');
      }
      if (st._fokus === i) k.push('fokus');
    }
  }
  return k.join(' ');
}

function woerterHtml(s, von, bis, rollen, imText) {
  let h = '';
  for (let i = von; i < bis; i++) {
    const wd = s.w[i];
    if (wd.p) continue;
    // Satzzeichen hängen am Wort davor, damit kein Zeilenumbruch dazwischen fällt
    let pz = '', j = i;
    while (j + 1 < bis && s.w[j + 1].p) pz += `<span class="pz">${esc(s.w[++j].p)}</span>`;
    h += (h ? ' ' : '') + `<span class="wg"><span class="${wortKlassen(s, i, rollen, imText)}" data-i="${i}">${esc(wd.t)}</span>${pz}</span>`;
    i = j;
  }
  return h;
}

// ───────────────────────────── Darstellung: Übersetzen
function renderText() {
  const s = satz(), f = fort(), n = SAETZE.length, rollen = sichtbareRollen();
  hinweisWoerter = markierteWoerter(s);
  let h = `<section class="navi">
    <button class="pfeil" data-act="zurueck" ${stand.satz === 0 ? 'disabled' : ''} aria-label="Voriger Satz">‹</button>
    <button class="mitte" data-act="uebersicht"><b>Satz ${stand.satz + 1}</b> von ${n} <small>· § ${esc(s.ref)}${f.fertig ? ' · ✓' : ''}</small></button>
    <button class="pfeil" data-act="vor" ${stand.satz === n - 1 ? 'disabled' : ''} aria-label="Nächster Satz">›</button>
  </section>
  <div class="modus">
    <button data-act="modus" data-m="gefuehrt" class="${modus() === 'gefuehrt' ? 'an' : ''}">Geführt</button>
    <button data-act="modus" data-m="selbst" class="${modus() === 'selbst' ? 'an' : ''}">Selbstständig</button>
  </div>
  <p class="thema"><b>Worum geht’s:</b> ${esc(s.thema)}</p>`;
  if (!stand.intro) h += renderIntro();
  if (TEXT.auto) h += '<p class="auto">Automatisch erstellt – niemand hat diese Analysen von Hand geprüft. Kommt dir etwas falsch vor, prüf es im Wörterbuch.</p>';

  if (stand.satz > 0) {
    const v = SAETZE[stand.satz - 1].w;
    const rest = v.slice(-7).map(x => x.p ? x.p : ' ' + x.t).join('').trim();
    h += `<div class="kontext">… ${esc(rest)}</div>`;
  }
  h += `<div class="latein" id="latein">${woerterHtml(s, 0, s.w.length, rollen, true)}</div>`;

  if (rollen.size) {
    const vorhanden = new Set(s.w.filter(wd => !wd.p && rollen.has(wd.rolle)).map(wd => wd.rolle + (wd.einl && wd.rolle === 'K' ? ' e' : wd.zusatz ? ' ' + wd.zusatz : '')));
    h += '<div class="legende">' + LEGENDE.filter(([kl]) => vorhanden.has(kl) || (kl.length === 1 && [...vorhanden].some(v => v.startsWith(kl + ' '))))
      .map(([kl, name]) => `<span class="wort r-${kl}">${name}</span>`).join('') + '</div>';
  }

  // Aufgabe direkt unter den Text: Antippen und Prüfen ohne Scrollen; das Satzbild ist Nachschlagewerk
  h += modus() === 'selbst' ? renderCheckliste() : renderKarte();
  h += renderSatzbild(s, rollen);
  $('haupt').innerHTML = h;
}

function renderIntro() {
  return `<div class="intro"><h3>So arbeitest du hier</h3><ol>
    <li>Jeder Satz wird in festen Schritten zerlegt, wie es die Lateindidaktik lehrt: erst Teilsätze, dann Prädikate, dann Subjekte, dann der Rest. Übersetzt wird zuletzt.</li>
    <li>Die Karte unter dem Text stellt die Aufgabe. Tippe die gesuchten Wörter im Text an, dann auf „Prüfen“. Falsch getippte Wörter erklärt dir die App.</li>
    <li>Ein Wort <b>lange drücken</b> schlägt es nach: erst Wörterbuch und Bedeutung, Form und Funktion deckst du auf, wenn du sie selbst bestimmt hast.</li>
    <li>Gepunktet unterstrichene <b>Fachbegriffe</b> (etwa „finite Verbform“) antippen erklärt sie; alle stehen unter „Methode“.</li>
    <li>Jeder gelöste Schritt färbt den Satz wie im Schulbuch: <span class="probe"><span class="wort r-P">Prädikat</span> <span class="wort r-S">Subjekt</span> <span class="wort r-O">Objekt</span></span> …</li>
  </ol><button class="btn" data-act="intro-weg">Los geht’s</button></div>`;
}

function renderSatzbild(s, rollen) {
  const frei = gegliedert() || sitzung.satzbildOffen;
  if (!frei) {
    return `<details class="satzbild"><summary>Satzbild</summary>
      <div class="gesperrt">Das Satzbild zeigt Haupt- und Gliedsätze eingerückt. Es erscheint, sobald du den Satz gegliedert hast.
      <div class="knoepfe" style="margin-top:8px"><button class="btn2" data-act="satzbild-frei">Trotzdem zeigen</button></div></div></details>`;
  }
  const zeilen = [], gesehen = new Set();
  let akt = null;
  s.w.forEach((wd, i) => {
    if (wd.p) return;
    if (!akt || akt.c !== wd.c) { akt = { c: wd.c, von: i, bis: i + 1, neu: !gesehen.has(wd.c) }; gesehen.add(wd.c); zeilen.push(akt); }
    akt.bis = i + 1;
    while (akt.bis < s.w.length && s.w[akt.bis].p) akt.bis++;
  });
  const offen = sitzung.satzbildOffen !== false;
  return `<details class="satzbild" ${offen ? 'open' : ''}><summary>Satzbild</summary><div class="zeilen">` +
    zeilen.map(z => {
      const t = s.teile[z.c];
      return `<div class="zeile" data-lvl="${t.lvl}" style="--lvl:${t.lvl}">
        <div class="ztag">${z.neu ? esc(t.name) : '↳ Fortsetzung ' + esc(t.name)}</div>
        <div class="zwoerter">${woerterHtml(s, z.von, z.bis, rollen, false)}</div>
        ${z.neu && t.info ? `<div class="zinfo">${esc(t.info)}</div>` : ''}</div>`;
    }).join('') + '</div></details>';
}

function renderKarte() {
  const s = satz(), f = fort(), k = f.akt, st = s.schritte[k], status = f.g[k], n = s.schritte.length;
  let h = `<div class="karte" id="karte"><div class="kkopf"><span class="phase ph-${st.ph}">${PHASEN[st.ph]}</span><span class="zaehler">Schritt ${k + 1} von ${n}</span></div>
    <p class="frage">${esc(st.frage)}</p>`;

  if ((st.typ === 'tippen' || st.typ === 'bezug') && !status) {
    h += '<div class="antippen">Antippen wählt aus · lange drücken zeigt die Bedeutung</div>';
  }
  if (st.typ === 'wahl' && !status) h += '<div class="antippen">Vokabel unbekannt? Wort im Text antippen – die Bedeutung steht sofort da.</div>';
  if (st.typ === 'wahl') {
    h += '<div class="optionen">' + st.opts.map((o, i) => {
      const falsch = sitzung.wahlFalsch.has(i), richtig = status && i === st.ok;
      const warum = falsch && st.warum?.[i] ? `<span class="warum">${esc(st.warum[i])}</span>` : '';
      return `<button class="option ${falsch ? 'falsch' : ''} ${richtig ? 'richtig' : ''}" data-act="wahl" data-o="${i}" ${status ? 'disabled' : ''}>${falsch ? '✗ ' : richtig ? '✓ ' : ''}${esc(o)}${warum}</button>`;
    }).join('') + '</div>';
  }
  if (st.typ === 'text') return h + renderUebersetzung() + punkteHtml() + '</div>';

  if (sitzung.tipp && st.tipp && !status) h += `<div class="tipp">Tipp: ${esc(st.tipp)}</div>`;
  if (sitzung.rueck && !status) h += `<div class="rueck">${sitzung.rueck}</div>`;
  if (status) {
    const titel = status === 'ok' ? 'Richtig – auf Anhieb.' : status === 'fehler' ? 'Richtig.' : 'Die Lösung:';
    h += `<div class="lehrer"><div class="ltitel">${titel}</div>${esc(st.erk)}</div>`;
  }

  h += '<div class="knoepfe">';
  if (!status) {
    if (st.tipp) h += `<button class="btn2" data-act="tipp" ${sitzung.tipp ? 'disabled' : ''}>Tipp</button>`;
    if (st.typ !== 'wahl') h += '<button class="btn" data-act="pruefen">Prüfen</button>';
    h += '<button class="btn2" data-act="loesung">Lösung zeigen</button>';
  } else {
    h += '<button class="btn rechts" data-act="weiter">Weiter →</button>';
  }
  return h + '</div>' + punkteHtml() + '</div>';
}

function punkteHtml() {
  const s = satz(), f = fort();
  const erster = s.schritte.findIndex((_, k) => !f.g[k]);
  return '<div class="punkte">' + s.schritte.map((st, k) => {
    const g = f.g[k], erlaubt = g || k === erster || f.fertig;
    return `<button class="punkt ${g || ''} ${k === f.akt ? 'akt' : ''}" data-act="gehe" data-k="${k}" ${erlaubt ? '' : 'disabled'} aria-label="Schritt ${k + 1}">${k + 1}</button>`;
  }).join('') + '</div>';
}

function renderUebersetzung() {
  const s = satz(), f = fort();
  let h = `<textarea id="ueb" placeholder="Deine Übersetzung …" autocomplete="off" autocapitalize="sentences">${esc(stand.ueb[s.id] || '')}</textarea>
    ${renderSokrates()}
    <details class="kontrolle"><summary>Selbstkontrolle vor dem Vergleich</summary><ul>${KONTROLLE.map(t => `<li>${esc(t)}</li>`).join('')}</ul></details>
    <div class="knoepfe">
      <button class="btn2" data-act="zeige-w">${sitzung.zeigeW ? 'Wörtlich ✓' : 'Wörtliche Fassung'}</button>
      <button class="btn2" data-act="zeige-g">${sitzung.zeigeG ? 'Gutes Deutsch ✓' : 'Gutes Deutsch'}</button>
    </div>`;
  if (sitzung.zeigeW || f.fertig) h += `<div class="loesung"><div class="wlabel">Wörtlich</div>${esc(s.woertlich)}</div>`;
  if (sitzung.zeigeG || f.fertig) h += `<div class="loesung"><div class="wlabel">Gutes Deutsch</div>${esc(s.gut)}</div>`;

  if (!f.fertig) {
    h += '<div class="knoepfe" style="margin-top:10px"><button class="btn voll" data-act="fertig">Satz abschließen ✓</button></div>';
  } else {
    h += `<div class="merke"><div class="ltitel">Das nimmst du mit</div><ul>${s.merke.map(m => `<li>${esc(m)}</li>`).join('')}</ul></div>`;
    if (modus() === 'gefuehrt') {
      const aufg = s.schritte.filter(st => st.typ !== 'text').length;
      const anhieb = s.schritte.filter((st, k) => st.typ !== 'text' && f.g[k] === 'ok').length;
      h += `<p class="bilanz">${anhieb} von ${aufg} Schritten auf Anhieb gelöst. Die Farben im Text zeigen jetzt alle Satzglieder.</p>`;
    }
    if (stand.satz < SAETZE.length - 1) h += '<div class="knoepfe"><button class="btn voll" data-act="vor">Nächster Satz →</button></div>';
    else h += '<p class="bilanz">Das war der letzte Satz dieses Abschnitts. Deine Gesamtübersetzung findest du in der Übersicht (Mitte oben).</p>';
  }
  return h;
}

// ───────────────────────────── Übersetzung prüfen lassen (sokratisch)
// Claude bewertet die eigene Übersetzung gegen die gespeicherte Analyse und nennt je Runde EINEN Fehler:
// Stufe 1 offene Leitfrage, Stufe 2 gezielte Frage, Stufe 3 Erklärung mit Lösung dieser Stelle.
let hinweisWoerter = new Set(), sokratesLaeuft = null;
const STUFE = { 1: 'Leitfrage', 2: 'Gezielter Hinweis', 3: 'Erklärung' };

function markierteWoerter(s) {
  const runden = stand.dialog[s.id] || [], letzte = runden[runden.length - 1];
  const set = new Set();
  if (!letzte || letzte.urteil !== 'fehler') return set;
  for (const form of letzte.woerter || []) {
    const i = s.w.findIndex(wd => !wd.p && wd.t.toLowerCase() === String(form).toLowerCase());
    if (i >= 0) set.add(i);
  }
  return set;
}

function renderSokrates() {
  const s = satz(), runden = stand.dialog[s.id] || [];
  if (!sample) return `<p class="leise sok-hinweis">Übersetzung prüfen lassen gibt es in der <a href="${ARTEFAKT}" target="_blank" rel="noopener">Fassung in claude.ai</a>.</p>`;
  const laeuft = sokratesLaeuft === s.id, letzte = runden[runden.length - 1];
  let h = '<div class="sokrates" id="sokrates">';
  for (const r of runden) {
    h += `<div class="runde">
      <div class="ich"><span class="wlabel">Deine Fassung</span>${esc(r.ueb)}${r.antwort ? `<div class="antw"><span class="wlabel">Deine Antwort</span>${esc(r.antwort)}</div>` : ''}</div>
      <div class="rueckfrage ${r.urteil === 'gut' ? 'gut' : ''}">
        ${r.richtig ? `<div class="richtig">${esc(r.richtig)}</div>` : ''}
        ${r.urteil === 'gut' ? '<span class="stufe gut">Stimmt</span>' : `<span class="stufe">${STUFE[r.stufe] || 'Hinweis'} · ${r.stufe}/3</span>`}
        <div>${esc(r.frage)}</div></div></div>`;
  }
  if (laeuft) h += '<p class="leise sok-status">Claude liest deine Übersetzung …</p>';
  else if (sitzung.sokFehler) h += `<p class="sok-fehler">${esc(sitzung.sokFehler)}</p>`;
  const offen = letzte && letzte.urteil === 'fehler';
  if (offen && !laeuft) h += `<input type="text" id="sok-antwort" class="sok-antwort" placeholder="Antwort auf die Frage (optional)" autocomplete="off" value="${esc(sitzung.sokAntwort || '')}">`;
  h += `<div class="knoepfe"><button class="btn2" data-act="sokrates" ${laeuft ? 'disabled' : ''}>${runden.length ? (offen ? 'Antworten / erneut prüfen' : 'Erneut prüfen') : 'Übersetzung prüfen lassen'}</button>
    ${runden.length && !laeuft ? '<button class="btn2 klein" data-act="sokrates-neu">Gespräch leeren</button>' : ''}</div>`;
  if (!runden.length) h += '<p class="leise sok-hinweis">Claude sagt dir nicht die Lösung, sondern fragt dich zu deinem wichtigsten Fehler – Schritt für Schritt. Jede Prüfung zählt als eine Nachricht in deinem Claude-Konto.</p>';
  return h + '</div>';
}

function promptSokrates(s, runden, ueb, antwort) {
  const latein = s.w.map(x => (x.p ? x.p : ' ' + x.t)).join('').trim();
  const woerter = s.w.filter(x => !x.p).map(x => `- ${x.t} | ${x.l} | ${x.b} | ${x.f} | ${x.fn}`).join('\n');
  const teile = Object.entries(s.teile).map(([id, t]) => `- ${t.name}: ${s.w.filter(x => !x.p && String(x.c) === id).map(x => x.t).join(' ')}${t.info ? ' (' + t.info + ')' : ''}`).join('\n');
  const vorher = runden[runden.length - 1];
  const verlauf = runden.length
    ? runden.map((r, k) => `Runde ${k + 1}: Übersetzung „${r.ueb}“${r.antwort ? `, Antwort „${r.antwort}“` : ''} → deine Rückmeldung [${r.urteil}${r.urteil === 'fehler' ? `, fehler_id ${r.fehler_id}, Stufe ${r.stufe}` : ''}]: „${r.frage}“`).join('\n')
    : '(noch keins)';
  const naechste = vorher && vorher.urteil === 'fehler' ? Math.min(3, (vorher.stufe || 1) + 1) : 1;
  return `Du bist ein geduldiger Lateinlehrer und arbeitest nach der sokratischen Methode: Du verrätst keine Lösung, sondern führst den Lernenden mit Fragen selbst zur Einsicht. Die App, in der du antwortest, übt eine feste Methode: Teilsätze → Prädikate → Subjekte → Objekte → Bezüge (KNG) → Konstruktionen → Übersetzen.

Lateinischer Satz [${s.ref}]: ${latein}

Verbindliche Analyse (Grundlage deiner Bewertung – erfinde keine Formen oder Bedeutungen darüber hinaus):
Wörter (Form | Wörterbuch | Bedeutung | Bestimmung | Funktion):
${woerter}
Teilsätze:
${teile}
Musterübersetzung wörtlich: ${s.woertlich}
Musterübersetzung gutes Deutsch: ${s.gut}

Bisheriges Gespräch:
${verlauf}

Aktuelle Übersetzung des Lernenden: „${ueb}“
Antwort auf deine letzte Frage: ${antwort ? '„' + antwort + '“' : '(keine)'}

So gehst du vor:
1. Vergleiche die Übersetzung mit der Analyse. Bewerte Sinn und Grammatik, nicht den Stil: Eine freie, aber sachlich richtige Wiedergabe ist richtig. Abweichungen von der Musterübersetzung sind kein Fehler, solange Kasus, Numerus, Person, Tempus, Modus, Bezüge und Konstruktionen stimmen. Fehlt ein Wort oder Satzteil ganz, ist das ein Fehler.
2. Gibt es Fehler, wähle den wichtigsten (Satzbau und Bezüge vor Formen vor Wortwahl) und gib genau EINE Rückmeldung dazu:
   Stufe 1: eine offene Frage, die auf die Stelle und den passenden Methodenschritt lenkt, z. B. „Schau dir das Prädikat des Hauptsatzes noch einmal an – welche Person hat es?“
   Stufe 2: eine gezielte Frage mit Hinweis auf Form oder Regel, ohne die Lösung zu nennen.
   Stufe 3: erkläre den Fehler und nenne die richtige Wiedergabe dieser Stelle.
${vorher && vorher.urteil === 'fehler'
    ? `   Besteht der Fehler aus der letzten Runde (fehler_id „${vorher.fehler_id}“) noch, nimm denselben fehler_id und Stufe ${naechste}. Ist er behoben, sag das kurz in "richtig" und nimm den nächsten Fehler auf Stufe 1.
   Hat der Lernende deine Frage richtig beantwortet, die Übersetzung aber noch nicht angepasst, bestätige die Antwort in "richtig" und frage (gleicher fehler_id, gleiche Stufe ${vorher.stufe}), was das für seine Übersetzung bedeutet.`
    : '   Beginne mit Stufe 1.'}
3. Ist die Übersetzung richtig: urteil "gut", nenne in "richtig" konkret, was gelungen ist, und gib in "frage" höchstens einen kurzen Stilvorschlag oder eine Frage zum Inhalt des Satzes.
Schreib Deutsch, per du, knapp: "frage" höchstens zwei Sätze, "richtig" höchstens ein Satz. Kein Lob ohne Inhalt.

Antworte nur mit JSON:
{"urteil": "fehler", "fehler_id": "kurzer-schluessel", "stufe": 1, "frage": "…", "woerter": ["lateinische Wörter genau wie im Satz, auf die sich die Frage bezieht"], "richtig": "…"}`;
}

async function sokratesPruefen() {
  const s = satz(), ueb = (stand.ueb[s.id] || '').trim();
  if (sokratesLaeuft) return;
  if (!ueb) { sitzung.sokFehler = 'Schreib zuerst deine Übersetzung ins Feld.'; return render(); }
  const antwort = ($('sok-antwort')?.value || '').trim();
  const runden = stand.dialog[s.id] || [];
  sokratesLaeuft = s.id; sitzung.sokFehler = ''; sitzung.sokAntwort = antwort;
  aktualisiereSokrates();
  try {
    const a = await sample.json(promptSokrates(s, runden, ueb, antwort), { modelTier: 'complex' });
    const vorher = runden[runden.length - 1];
    const urteil = a?.urteil === 'gut' ? 'gut' : 'fehler';
    const frage = typeof a?.frage === 'string' ? a.frage.trim() : '';
    if (!frage && urteil === 'fehler') throw { code: 'leer' };
    let stufe = Math.max(1, Math.min(3, Number(a?.stufe) || 1));
    // Gleicher Fehler wie zuvor: Stufe steigt mindestens um eins (höchstens 3), egal was Claude angibt
    if (urteil === 'fehler' && vorher?.urteil === 'fehler' && a?.fehler_id === vorher.fehler_id && !(antwort && stufe === vorher.stufe)) stufe = Math.max(stufe, Math.min(3, vorher.stufe + 1));
    (stand.dialog[s.id] ||= []).push({
      ueb, antwort, urteil, stufe, frage,
      fehler_id: String(a?.fehler_id || ''),
      woerter: Array.isArray(a?.woerter) ? a.woerter.map(String).slice(0, 6) : [],
      richtig: typeof a?.richtig === 'string' ? a.richtig.trim() : '',
    });
    sitzung.sokAntwort = '';
    speichere();
  } catch (e) {
    sitzung.sokFehler = { not_granted: 'Claude ist für diese Seite nicht freigegeben. Lade die Seite neu, um wieder gefragt zu werden.',
      rate_limited: 'Nutzungslimit erreicht – später noch einmal versuchen.', session_expired: 'Bitte in claude.ai neu anmelden.',
      refused: 'Claude hat diese Anfrage abgelehnt.' }[e?.code] || 'Die Prüfung hat nicht geklappt. Bitte noch einmal tippen.';
  } finally {
    sokratesLaeuft = null;
    aktualisiereSokrates();
  }
}

// Während jemand tippt, nur den Gesprächsblock erneuern – sonst alles (für die Markierung im Text)
function aktualisiereSokrates() {
  const tippt = document.activeElement && ['ueb', 'sok-antwort'].includes(document.activeElement.id);
  if (stand.tab === 'text' && tippt && $('sokrates')) $('sokrates').outerHTML = renderSokrates();
  else render();
}

function renderCheckliste() {
  const s = satz(), haken = stand.haken[s.id] || [];
  return `<div class="karte" id="karte"><div class="kkopf"><span class="phase ph-selbst">Selbstständig</span><span class="zaehler">${haken.filter(Boolean).length} / ${CHECKLISTE.length}</span></div>
    <p class="frage">Arbeite die Schritte ab wie bei einem Text ohne App. Wörter antippen = nachschlagen.</p>
    <ol class="haken">${CHECKLISTE.map(([t, d], i) => `<li><label><input type="checkbox" data-act="haken" data-k="${i}" ${haken[i] ? 'checked' : ''}><span><b>${i + 1}. ${t}</b><small>${esc(d)}</small></span></label></li>`).join('')}</ol>
    <div class="knoepfe" style="margin-bottom:12px">
      <button class="btn2" data-act="alle">${stand.alle[s.id] ? 'Farben aus' : 'Satzglieder färben'}</button>
    </div>
    ${renderUebersetzung()}</div>`;
}

// ───────────────────────────── Darstellung: Methode
function renderMethode() {
  const gesammelt = ALLE.flatMap(t => t.saetze.filter(s => stand.fort[s.id]?.fertig)
    .map(s => ({ s, wo: (ALLE.length > 1 ? t.titel + ', ' : '') + 'Satz ' + (t.saetze.indexOf(s) + 1) })));
  $('haupt').innerHTML = `
  <h2>Die Methode</h2>
  <p>Von links nach rechts Wort für Wort zu raten, scheitert an jedem langen Satz. Gute Übersetzer gehen immer in derselben Reihenfolge vor – so lange, bis es automatisch läuft. Genau diese Reihenfolge übt die App mit dir.</p>
  <p class="leise">Gepunktet unterstrichene Fachbegriffe antippen: Es öffnet sich eine Erklärung mit Beispiel. Alle stehen im Verzeichnis weiter unten – oder hier: <span class="begriff" data-act="begriff-index" role="button" tabindex="0">alle Fachbegriffe</span>.</p>
  <ol class="schrittliste">
    <li><b>0 · Lesen</b>Den ganzen Satz lesen, am besten laut. Was weißt du schon aus dem Zusammenhang? Satzzeichen beachten.</li>
    <li><b>1 · Gliedern</b>Einleitewörter suchen: Subjunktionen (ut, cum, si, quod, quia, quoniam, ubi, dum, ne …), Relativpronomen (qui, quae, quod …), Fragewörter (quis, quid, quo, qua, quantus …). Jedes eröffnet einen Gliedsatz.<div class="pf">Ergebnis: das Satzbild – Hauptsatz links, Gliedsätze eingerückt.</div></li>
    <li><b>2 · Prädikat</b>Alle finiten Verben (mit Personalendung) suchen und bestimmen: Person, Numerus, Tempus, Modus, Genus verbi.<div class="pf">Prüffrage: Je Teilsatz ein Prädikat? Wenn nicht → Ellipse. Konjunktiv → sofort fragen: warum?</div></li>
    <li><b>3 · Subjekt</b>Ein Nominativ, der im Numerus zum Prädikat passt. Keiner da → es steckt in der Endung (wir, sie …).<div class="pf">Vorsicht: Anrede (Vokativ), Prädikatsnomen, Neutrum Plural auf -a.</div></li>
    <li><b>4 · Ergänzungen</b>Was verlangt das Verb? Akkusativ (wen/was), Dativ (wem), Infinitiv, Richtung. Das Wörterbuch zeigt die Konstruktion.</li>
    <li><b>5 · Bezüge</b>Adjektive, Pronomen und Partizipien suchen ihr Bezugswort: gleicher Kasus, Numerus, Genus (KNG) – nicht unbedingt gleiche Endung.<div class="pf">Getrennt Stehendes (Hyperbaton) zusammenführen. Jedes Pronomen auf sein Bezugswort zurückführen.</div></li>
    <li><b>6 · Konstruktionen</b>Partizipien (PC, Ablativus absolutus), AcI, nd-Formen, indirekte Fragen, Relativsätze, Litotes, Ellipsen – die Signale stehen in der Tabelle unten.</li>
    <li><b>7 · Übersetzen</b>Vom Hauptsatz aus, Gliedsatz für Gliedsatz. Erst wörtlich (alles untergebracht?), dann gutes Deutsch.<div class="pf">Kontrolle: Jedes Wort vertreten? Jede Form richtig? Sinn im Zusammenhang?</div></li>
  </ol>

  <h3>Signale und was sie bedeuten</h3>
  <table class="tabelle"><thead><tr><th>Signal</th><th>Bedeutung → Übersetzung</th></tr></thead><tbody>
    <tr><td>Name zwischen zwei Kommas</td><td>Anrede (Vokativ)</td></tr>
    <tr><td>qu-Wort + Konj. nach Verb des Wissens, Fragens, Sehens</td><td>indirekte Frage → deutsch Indikativ</td></tr>
    <tr><td>adeo / ita / tam / sic / tantus / talis … ut + Konj.</td><td>Konsekutivsatz → „so …, dass“</td></tr>
    <tr><td>ut / ne + Konj. ohne „so“-Wort</td><td>Final- oder Begehrsatz → „damit“, „dass“, „damit nicht“</td></tr>
    <tr><td>ut / ubi + Indikativ</td><td>„wie“ / „sobald, wenn“</td></tr>
    <tr><td>eo … quo + Komparativ</td><td>„um so …, je …“</td></tr>
    <tr><td>nd-Form + esse</td><td>Notwendigkeit → „muss … werden“, „man muss“</td></tr>
    <tr><td>ad + nd-Form (Akk.)</td><td>Zweck → „zum …“, „um zu“</td></tr>
    <tr><td>-urus, -ura, -urum</td><td>Partizip Futur → „im Begriff zu“, „werden“</td></tr>
    <tr><td>-ns, -ntis</td><td>Partizip Präsens → gleichzeitig: „während“, „indem“, „einer, der …“</td></tr>
    <tr><td>Partizip + Nomen im Ablativ, von keinem Verb verlangt</td><td>Ablativus absolutus → „nachdem / während / weil …“</td></tr>
    <tr><td>Akkusativ + Infinitiv nach Verb des Sagens, Denkens, Wahrnehmens</td><td>AcI → „dass“-Satz</td></tr>
    <tr><td>Relativpronomen am Satzanfang</td><td>relativer Satzanschluss → „dieser“</td></tr>
    <tr><td>Konjunktiv im Hauptsatz, ohne Einleitewort</td><td>Aufforderung oder Wunsch → „soll“, „lasst uns“, „möge“</td></tr>
    <tr><td>Wörterbuch: 1. Person auf -or</td><td>Deponens → aktiv übersetzen, auch das Partizip Perfekt</td></tr>
    <tr><td>-e- in der 3./4. Konjugation (1. Sg. -am)</td><td>Futur I → „wird …“</td></tr>
    <tr><td>Superlativ + quisque</td><td>„gerade die …-sten“</td></tr>
    <tr><td>non sine, non nemo, haud …</td><td>Litotes → betont bejahend</td></tr>
    <tr><td>Zeitangabe im Akkusativ ohne Präposition</td><td>Zeitdauer → „… lang“</td></tr>
    <tr><td>esse, fieri, videri</td><td>Kopula → Prädikatsnomen suchen</td></tr>
  </tbody></table>

  <h3>Typische Fallen</h3>
  <ul class="fallen">
    <li><b>-a</b>: Nom. Sg. f. – Abl. Sg. f. – Nom./Akk. Pl. n. (via, ea, diversa). Die Kongruenz entscheidet.</li>
    <li><b>-is</b>: Gen. Sg. der 3. Dekl. – Dat./Abl. Pl. – Nom. Sg. (brevis, naturalis).</li>
    <li><b>-e</b>: Adverb – Abl. Sg. – Neutrum Sg. (beate, facile).</li>
    <li><b>hic, illo, eo, quo</b>: Pronomen oder Adverb? Gibt es ein Bezugswort? Keins → Adverb.</li>
    <li><b>causa</b>: Substantiv („Ursache“) oder nachgestellt „wegen“? Braucht ein Kopulaverb ein Prädikatsnomen?</li>
    <li><b>incola, nauta, agricola, poeta</b>: a-Deklination, aber maskulin.</li>
    <li><b>-etur</b>: in der 2. Konjugation Präsens (videtur), in der 3./4. Futur (conteretur).</li>
    <li><b>Vorsilben</b>: adp → app, inp → imp – im Wörterbuch beide Schreibungen prüfen.</li>
  </ul>

  <h3>So lernst du es</h3>
  <ol>
    <li><b>Geführt:</b> Jeder Satz in Schritten, mit Rückmeldung. Erst selbst versuchen, Tipps sparsam nutzen. Ziel: möglichst viele Schritte auf Anhieb.</li>
    <li><b>Selbstständig:</b> Nur noch die Checkliste. Die App hilft beim Nachschlagen und zeigt am Ende die Lösung.</li>
    <li><b>Ohne App:</b> Buch, Bleistift, Checkliste daneben. Prädikate unterstreichen, Einleitewörter einkreisen, Gliedsätze einklammern.</li>
    <li><b>Vokabeln:</b> Alles, was du nachschlägst, landet unter „Vokabeln“. Genau das ist dein Lernbedarf – täglich fünf Minuten abfragen.</li>
  </ol>

  <h3 id="begriffe">Fachbegriffe von A bis Z</h3>
  <div class="chips verzeichnis">${begriffeAlphabetisch().map(begriffKnopf).join('')}</div>

  <h3>Deine Merksätze</h3>
  ${gesammelt.length ? '<ul>' + gesammelt.flatMap(({ s, wo }) => s.merke.map(m => `<li>${esc(m)} <span class="leise">(${esc(wo)})</span></li>`)).join('') + '</ul>'
    : '<p class="leise">Sobald du einen Satz abschließt, sammeln sich hier seine Merksätze.</p>'}

  <p class="hinweis">Analysen und Übersetzungen wurden mit Claude erstellt. Wenn dir eine Analyse falsch vorkommt: Wörterbuch und Grammatik gegenprüfen und Bescheid geben.</p>`;
}

// ───────────────────────────── Darstellung: Vokabeln
function renderVokabeln() {
  const eintraege = Object.entries(stand.vok).sort((a, b) => a[1].zeit - b[1].zeit);
  if (abfrage) return renderAbfrage();
  $('haupt').innerHTML = `<h2>Meine Vokabeln</h2>
    <p class="leise">Jedes Wort, das du im Text nachschlägst, landet hier. Was du dreimal gewusst hast, bekommt einen Haken.</p>
    ${eintraege.length ? `<div class="knoepfe" style="margin:10px 0"><button class="btn voll" data-act="abfrage">Abfragen (${eintraege.length})</button></div>` : ''}
    ${eintraege.length ? eintraege.map(([key, v]) => `<div class="vzeile"><div class="vtext">
        <div class="vlemma">${esc(v.l)}</div><div>${esc(v.b)}</div>
        <div class="vmeta">im Text: ${esc(v.form)} · ${v.werk ? esc(v.werk) + ', ' : ''}Satz ${v.satz}${v.gewusst >= 3 ? ' · <span class="sitzt">sitzt ✓</span>' : v.gewusst ? ` · ${v.gewusst}× gewusst` : ''}</div></div>
        <button class="vweg" data-act="vok-weg" data-key="${esc(key)}" aria-label="Entfernen">✕</button></div>`).join('')
      : '<p>Noch leer. Tippe im Text auf ein Wort, um es nachzuschlagen.</p>'}`;
}

function renderAbfrage() {
  const key = abfrage.reihe[0];
  if (!key) {
    $('haupt').innerHTML = `<div class="karte abfrage"><div class="afrage">Fertig</div>
      <p>${abfrage.gewusst} gewusst, ${abfrage.nochmal} wiederholt.</p>
      <div class="knoepfe"><button class="btn" data-act="abfrage-ende">Zur Liste</button></div></div>`;
    return;
  }
  const v = stand.vok[key];
  $('haupt').innerHTML = `<div class="karte abfrage">
    <div class="leise">Noch ${abfrage.reihe.length}</div>
    <div class="afrage">${esc(v.l.split(',')[0])}</div>
    <div class="aform">im Text: ${esc(v.form)}</div>
    ${abfrage.zeigen ? `<div class="aantwort"><div class="wlemma">${esc(v.l)}</div><div>${esc(v.b)}</div></div>
      <div class="knoepfe"><button class="btn2" data-act="abfrage-nochmal">Nochmal ↺</button><button class="btn" data-act="abfrage-gewusst">Gewusst ✓</button></div>`
      : '<div class="knoepfe"><button class="btn" data-act="abfrage-zeigen">Aufdecken</button></div>'}
    <div class="knoepfe" style="margin-top:16px"><button class="btn2" data-act="abfrage-ende">Beenden</button></div></div>`;
}

function renderNeu() {
  if (sample) return Werkstatt.render($('haupt'));
  // Ohne Claude (GitHub Pages): auf die Fassung in claude.ai verweisen, Einfügen bleibt als Weg
  $('haupt').innerHTML = `<button class="btn2 klein" data-tab="bibliothek" type="button">‹ Zur Bibliothek</button><h2>Neue Seite</h2>
    <p>Fotos von Buchseiten analysiert die App nur in claude.ai – dort gehört Claude zur App. <a href="${ARTEFAKT}" target="_blank" rel="noopener">${esc(KONFIG.name)} in claude.ai öffnen</a></p>
    <div class="karte nurpages"><h3 style="margin-top:0">Seite einfügen</h3>
      ${KONFIG.webapp ? `<ol class="wege"><li>In claude.ai bei einer fertigen Seite auf <b>Offline-App</b> tippen, dann auf <b>Kopieren</b>.</li>
        <li>Hier auf <b>Aus der Zwischenablage übernehmen</b> tippen und „Einsetzen“ bestätigen.</li></ol>
      <div class="knoepfe"><button class="btn" data-act="import-ablage">Aus der Zwischenablage übernehmen</button></div>
      <div class="rueck" id="import-meldung" hidden style="margin-top:12px"></div>
      <p class="leise" style="margin-top:14px">Geht das nicht, füge den kopierten Text von Hand ein – eine Seite oder mehrere auf einmal.</p>`
      : `<p class="leise">Hast du anderswo eine fertig analysierte Seite als Text, füge sie hier ein.</p>`}
      <textarea id="import-feld" placeholder="Hier einfügen …" autocomplete="off" spellcheck="false"></textarea>
      <label class="btn2 datei">Oder Datei wählen (.json)<input type="file" id="import-datei" accept=".json,application/json,text/plain"></label>
      ${KONFIG.webapp ? '' : '<div class="rueck" id="import-meldung" hidden></div>'}
      <div class="knoepfe" style="margin-top:12px"><button class="${KONFIG.webapp ? 'btn2' : 'btn'}" data-act="importieren">${KONFIG.webapp ? 'Eingefügten Text übernehmen' : 'Übernehmen'}</button></div></div>`;
}

function render() {
  if (!geladen) { $('haupt').innerHTML = '<p class="lade">Dein Stand wird geladen …</p>'; return; }
  const imText = stand.tab === 'text' && !!TEXT;
  $('autor').textContent = imText ? (TEXT.autor || '') : KONFIG.name;
  $('schrift').textContent = imText ? TEXT.titel : '';
  const reiter = stand.tab === 'neu' || (stand.tab === 'text' && !TEXT) ? 'bibliothek' : stand.tab;
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('an', b.dataset.tab === reiter));
  if (stand.tab === 'methode') renderMethode();
  else if (stand.tab === 'vokabeln') renderVokabeln();
  else if (stand.tab === 'neu') renderNeu();
  else if (stand.tab === 'bibliothek' || !TEXT) renderBibliothek();
  else renderText();
  verlinkeBegriffe($('haupt'));
  if (auftraege.length || $('hgleiste')) frischeLeiste();
}

// ───────────────────────────── Erklär-Verzeichnis: Fachbegriffe (begriffe.js) antippbar machen
// Ein Ausdruck für alle Muster; mehrwortige und längere zuerst, damit „Ablativus absolutus“ vor „Ablativ“ greift.
const BEGRIFF_TEILE = typeof BEGRIFFE === 'undefined' ? [] : Object.entries(BEGRIFFE).flatMap(([k, b]) => b.m.map(m => [k, m]))
  .sort((a, b) => (/\\s/.test(b[1]) - /\\s/.test(a[1])) || b[1].length - a[1].length);
const BEGRIFF_RE = BEGRIFF_TEILE.length
  ? new RegExp('(?<!\\p{L})(?:' + BEGRIFF_TEILE.map(([, m]) => '(' + m + ')').join('|') + ')(?!\\p{L})', 'gu') : null;
// Wo Begriffe verlinkt werden: Aufgaben, Tipps, Lösungen, Begründungen, Checkliste, Satzbild, Wortkarte, Methode
const BEGRIFF_ORTE = '.frage, .tipp, .lehrer, .warum, .haken small, .zinfo, .begriffe, .schrittliste li, .tabelle td, .fallen li';

function begriffBei(text) {   // → [{von, bis, k}] für jeden Fund im Text
  const funde = [];
  if (!BEGRIFF_RE) return funde;
  BEGRIFF_RE.lastIndex = 0;
  for (const m of text.matchAll(BEGRIFF_RE)) {
    const g = m.findIndex((x, i) => i > 0 && x !== undefined);
    funde.push({ von: m.index, bis: m.index + m[0].length, k: BEGRIFF_TEILE[g - 1][0] });
  }
  return funde;
}

function verlinkeBegriffe(wurzel) {
  if (!BEGRIFF_RE || !wurzel) return;
  for (const block of wurzel.querySelectorAll(BEGRIFF_ORTE)) {
    if (block.parentElement?.closest(BEGRIFF_ORTE)) continue;   // innerer Block: schon mit dem äußeren erledigt
    const gesehen = new Set(), knoten = [];
    const gang = document.createTreeWalker(block, NodeFilter.SHOW_TEXT,
      { acceptNode: n => n.parentElement.closest('.begriff, .wort, i, button:not(.option)') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    while (gang.nextNode()) knoten.push(gang.currentNode);
    for (const n of knoten) {
      const funde = begriffBei(n.data).filter(f => !gesehen.has(f.k) && gesehen.add(f.k));   // je Block nur der erste Fund
      if (!funde.length) continue;
      const frag = document.createDocumentFragment();
      let pos = 0;
      for (const f of funde) {
        frag.append(n.data.slice(pos, f.von));
        const sp = document.createElement('span');
        sp.className = 'begriff'; sp.dataset.act = 'begriff'; sp.dataset.b = f.k;
        sp.setAttribute('role', 'button'); sp.tabIndex = 0;
        sp.textContent = n.data.slice(f.von, f.bis);
        frag.append(sp);
        pos = f.bis;
      }
      frag.append(n.data.slice(pos));
      n.replaceWith(frag);
    }
  }
}

const begriffKnopf = k => `<button class="chip" data-act="begriff" data-b="${k}">${esc(BEGRIFFE[k].t)}</button>`;
const begriffeAlphabetisch = () => Object.keys(BEGRIFFE).sort((a, b) => BEGRIFFE[a].t.localeCompare(BEGRIFFE[b].t, 'de'));

// Blatt mit der Erklärung. Liegt schon ein Blatt offen (Wortkarte, andere Erklärung), führt „Zurück“ dorthin.
let blattStapel = [];
function zeigeBegriff(k) {
  const b = BEGRIFFE[k];
  if (!b) return;
  const offen = !$('blatt').hidden && $('blatt').classList.contains('an');
  if (offen) blattStapel.push($('blatt').innerHTML.replace(/^<div class="griff"><\/div>/, ''));
  const verwandt = (b.v || []).filter(x => BEGRIFFE[x]).map(begriffKnopf).join('');
  // Endungen wie -mus nicht am Bindestrich umbrechen: in Lateinischem geschützter Bindestrich (U+2011)
  const fest = html => html.replace(/<i>([\s\S]*?)<\/i>/g, (_, x) => '<i>' + x.replace(/-/g, '\u2011') + '</i>');
  oeffneBlatt(`<div class="wlabel">Erklärung</div><h2 class="btitel">${esc(b.t)}</h2>
    <p class="berkl">${fest(b.e)}</p>
    <div class="wfeld"><div class="wlabel">Beispiel</div><div>${fest(b.b)}</div></div>
    <div class="wfeld"><div class="wlabel">Woran erkennst du es?</div><div>${fest(b.w)}</div></div>
    ${verwandt ? `<div class="wfeld"><div class="wlabel">Hängt zusammen mit</div><div class="chips">${verwandt}</div></div>` : ''}
    <div class="knoepfe" style="margin-top:10px">
      ${blattStapel.length ? '<button class="btn2" data-act="blatt-zurueck">← Zurück</button>' : ''}
      <button class="btn2" data-act="begriff-index">Alle Begriffe</button>
      <button class="btn rechts" data-act="schliessen">Schließen</button></div>`, true);
}
function zeigeBegriffIndex() {
  const offen = !$('blatt').hidden && $('blatt').classList.contains('an');
  if (offen) blattStapel.push($('blatt').innerHTML.replace(/^<div class="griff"><\/div>/, ''));
  oeffneBlatt(`<h2>Fachbegriffe</h2><p class="leise">Antippen erklärt den Begriff mit Beispiel.</p>
    <div class="chips">${begriffeAlphabetisch().map(begriffKnopf).join('')}</div>
    <div class="knoepfe" style="margin-top:14px">
      ${blattStapel.length ? '<button class="btn2" data-act="blatt-zurueck">← Zurück</button>' : ''}
      <button class="btn rechts" data-act="schliessen">Schließen</button></div>`, true);
}

// ───────────────────────────── Bibliothek: alle Texte mit Foto, Fortschritt, zuletzt benutzt
let bibSuche = '', bearbeiten = false;   // bearbeiten: Web-App zeigt „Entfernen“ nur auf Wunsch
const datum = ms => ms ? new Date(ms).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '';

function marke(t) {
  if (EINGEBAUT.includes(t)) return KONFIG.beispiel ? 'Beispiel · von Hand geprüft' : 'von Hand geprüft';
  return t.auto ? 'automatisch erstellt' : '';
}

function bildHtml(fotos, erstesWort) {
  const f = (fotos || [])[0];
  return f ? `<img src="/_blob/${esc(f.thumb || f.id)}" alt="" loading="lazy">` : `<span class="tersatz">${esc(erstesWort || '')}</span>`;
}

function karteHtml(t) {
  const n = t.saetze.length, fertig = fortschritt(t), proz = Math.round(100 * fertig / n);
  const zuletzt = stand.zuletzt[t.id], erstes = t.saetze[0]?.w.find(x => !x.p)?.t;
  const eigen = !EINGEBAUT.includes(t);
  return `<li class="tkarte ${t === TEXT ? 'hier' : ''}">
    <button class="toffnen" data-act="oeffne" data-id="${esc(t.id)}">
      <span class="tbild">${bildHtml(t.fotos, erstes)}</span>
      <span class="tinfo">
        <span class="ttitel">${esc(t.titel)}</span>
        <span class="tunter">${esc([t.untertitel, t.autor].filter(Boolean).join(' · '))}</span>
        <span class="tbalken" aria-hidden="true"><i style="width:${proz}%"></i></span>
        <span class="tstand">${fertig} von ${n} Sätzen${zuletzt ? ' · zuletzt ' + datum(zuletzt) : t.erstellt ? ' · neu seit ' + esc(t.erstellt.split('-').reverse().join('.')) : ''}</span>
        ${marke(t) && !KONFIG.webapp ? `<span class="tmarke">${esc(marke(t))}</span>` : ''}
      </span>
    </button>
    ${!KONFIG.webapp || bearbeiten ? `<div class="taktionen">
      ${t.fotos?.length && IM_ARTEFAKT ? `<button class="btn2 klein" data-act="fotos" data-id="${esc(t.id)}">Foto</button>` : ''}
      ${eigen ? `<button class="btn2 klein vweg2" data-act="text-weg" data-id="${esc(t.id)}">Entfernen</button>` : ''}
    </div>` : ''}</li>`;
}

function regalHtml() {
  const q = bibSuche.trim().toLowerCase();
  const passt = t => !q || [t.titel, t.untertitel, t.autor].some(x => (x || '').toLowerCase().includes(q)) ||
    t.saetze.some(s => s.w.some(x => !x.p && x.t.toLowerCase().startsWith(q)));
  const liste = ALLE.filter(passt).sort((a, b) => (stand.zuletzt[b.id] || Date.parse(b.erstellt || 0) || 0) - (stand.zuletzt[a.id] || Date.parse(a.erstellt || 0) || 0));
  return liste.length ? liste.map(karteHtml).join('') : '<li class="leise">Kein Text passt zur Suche.</li>';
}

function renderBibliothek() {
  if (KONFIG.webapp) return renderOffline();
  const arbeit = sample ? Werkstatt.inArbeit() : null;
  $('haupt').innerHTML = `<div class="bib">
    <div class="bibkopf"><h2>Deine Texte</h2>
      <button class="btn" data-act="neue-seite">${sample ? '+ Neue Seite aus Foto' : '+ Seite einfügen'}</button></div>
    ${arbeit ? `<button class="tkarte arbeit" data-act="neue-seite">
      <span class="tbild">${bildHtml(arbeit.fotos, arbeit.text.split(' ')[0])}</span>
      <span class="tinfo"><span class="tmarke">In Arbeit</span><span class="ttitel">${esc(arbeit.werk || 'Neue Seite')}</span>
        <span class="tunter">${esc(arbeit.stelle || '')}</span>
        <span class="tstand">${esc(Werkstatt.standText(arbeit))}</span></span></button>` : ''}
    ${[...auftraege.filter(a => a.status !== 'fertig'), ...auftraege.filter(a => a.status === 'fertig')].map(auftragsKarte).join('')}
    ${ALLE.length > 5 ? `<input type="search" id="suche" class="suche" placeholder="Suchen: Titel, Lektion oder lateinisches Wort" value="${esc(bibSuche)}" autocomplete="off">` : ''}
    ${ALLE.length ? `<ul class="regal" id="regal">${regalHtml()}</ul>` : ''}
    ${kannPakete() ? `<div class="karte offlinekarte"><div class="wlabel">Offline-App</div>
      ${zugang ? `<p>Seiten, die du <b>im Hintergrund</b> fertig machen lässt, kommen von selbst in die <a href="${WEBAPP}" target="_blank" rel="noopener">Web App</a> – du musst nichts tun.</p>
        <p class="leise">Für Seiten, die du hier in der App analysiert hast (${paketZahl} verschlüsselt bereit): in Claude Code „Lektionen rüber“ schreiben.</p>
        <button class="btn2" data-act="zugang">Passwort zeigen oder ändern</button>`
      : `<p>Damit deine Lektionen von selbst in die <a href="${WEBAPP}" target="_blank" rel="noopener">Offline-App</a> kommen, einmal ein Passwort festlegen. Damit werden sie verschlüsselt.</p>
        <button class="btn" data-act="zugang">Passwort festlegen</button>`}</div>` : ''}
    ${!ALLE.length && !arbeit && !auftraege.length ? `<p class="leise bibleer">${sample
      ? 'Fotografiere eine Seite aus deinem Lehrbuch oder einer Lektüre: Claude liest den lateinischen Text, du prüfst ihn, dann übersetzt du Satz für Satz.'
      : 'Neue Seiten per Foto gibt es in der Fassung in claude.ai.'}</p>` : ''}
  </div>`;
}

// Web-App (ohne Claude): aufgeräumt – weiter übersetzen, Lektionen, eine neue einfügen
function renderOffline() {
  const zuletzt = ALLE.filter(t => stand.zuletzt[t.id]).sort((a, b) => stand.zuletzt[b.id] - stand.zuletzt[a.id])[0];
  const weiter = zuletzt && fortschritt(zuletzt) < zuletzt.saetze.length ? zuletzt : null;
  const satzNr = t => Math.min((stand.pos[t.id] ?? 0) + 1, t.saetze.length);
  $('haupt').innerHTML = `<div class="bib offline">
    ${weiter ? `<button class="weiter" data-act="oeffne" data-id="${esc(weiter.id)}">
      <span class="tmarke">Weiter übersetzen</span>
      <span class="ttitel">${esc(weiter.titel)}</span>
      <span class="tstand">Satz ${satzNr(weiter)} von ${weiter.saetze.length}</span></button>` : ''}
    ${ALLE.length ? `<div class="bibkopf"><h2>Deine Lektionen</h2>
        <button class="btn2" data-act="lektion-einfuegen">+ Einfügen</button></div>
      ${ALLE.length > 5 ? `<input type="search" id="suche" class="suche" placeholder="Suchen: Titel oder lateinisches Wort" value="${esc(bibSuche)}" autocomplete="off">` : ''}
      <ul class="regal" id="regal">${regalHtml()}</ul>
      <p class="leise fklein">Antippen, um zu übersetzen. Neue Lektionen entstehen in <a href="${ARTEFAKT}" target="_blank" rel="noopener">Latein Satz für Satz in claude.ai</a> und kommen beim Öffnen von selbst.</p>
      <div class="holen"><button class="btn2 klein" data-act="holen">Lektionen holen</button>${holStatus ? `<span class="leise fklein" id="hol-status">${esc(holStatus)}</span>` : ''}</div>
      ${holAus ? '<button class="btn2 klein bearb" data-act="holen-entfernte">Entfernte wieder holen</button>' : ''}
      <button class="btn2 klein bearb" data-act="bearbeiten">${bearbeiten ? 'Fertig' : 'Lektionen entfernen …'}</button>`
    : `<div class="karte willkommen"><h2>Noch keine Lektion</h2>
        <ol class="wege"><li>In <a href="${ARTEFAKT}" target="_blank" rel="noopener">Latein Satz für Satz in claude.ai</a> einmal in der Bibliothek unter „Offline-App“ ein <b>Passwort festlegen</b>.</li>
          <li>Dort eine Seite fotografieren und <b>„Ohne Kontrolle starten“</b> tippen (oder erst den Text prüfen, dann „Im Hintergrund fertig machen“).</li>
          <li>Hier einmal dasselbe Passwort eingeben. Die fertige Lektion kommt nach der Nachricht aufs Handy von selbst – auch jede weitere.</li></ol>
        <button class="btn voll" data-act="passwort">Passwort eingeben und Lektionen holen</button>
        ${holStatus ? `<p class="rueck" id="hol-status" style="margin-top:10px">${esc(holStatus)}</p>` : ''}
        ${holAus ? '<button class="btn2 voll" data-act="holen-entfernte" style="margin-top:8px">Entfernte wieder holen</button>' : ''}
        <button class="btn2 voll" data-act="lektion-einfuegen" style="margin-top:8px">Lektion aus der Zwischenablage einfügen</button>
        <p class="leise fklein" style="margin-top:12px">Danach läuft alles ohne Netz: übersetzen, nachschlagen, Vokabeln.</p></div>`}
  </div>`;
}

function oeffneText(id) {
  waehleText(id); neueSitzung();
  stand.tab = 'text'; stand.zuletzt[TEXT.id] = Date.now();
  speichereAlles(); render(); window.scrollTo(0, 0);
}

// ───────────────────────────── Fotos: verkleinert als Asset gespeichert, Vorschau und Großansicht
function verkleinere(datei, max, qualitaet) {
  return new Promise((ok, nein) => {
    const url = URL.createObjectURL(datei), img = new Image();
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(b => (b ? ok(b) : nein(new Error('leer'))), 'image/jpeg', qualitaet);
    };
    img.onerror = () => { URL.revokeObjectURL(url); nein(new Error('format')); };
    img.src = url;
  });
}
async function speichereFotos(dateien) {
  if (!assets || !dateien?.length) return [];
  const aus = [];
  for (const f of dateien) {
    try {
      const gross = await assets.upload(await verkleinere(f, 2000, 0.85), { type: 'image/jpeg' });
      const klein = await assets.upload(await verkleinere(f, 360, 0.8), { type: 'image/jpeg' });
      aus.push({ id: gross.id, thumb: klein.id });
    } catch (_) { melde('Das Foto konnte nicht gespeichert werden. Der Text bleibt trotzdem.'); }
  }
  return aus;
}
// Nur auf ausdrückliche Handlung (Text entfernen, angefangene Seite verwerfen)
function loescheFotos(liste) {
  if (!assets) return;
  for (const f of liste || []) for (const id of [f.id, f.thumb]) if (id) assets.delete(id).catch(() => {});
}
function zeigeFotos(fotos, titel) {
  oeffneBlatt(`<h2>${esc(titel || 'Foto')}</h2><p class="leise">Tippe aufs Bild, um es zu vergrößern.</p>` +
    (fotos || []).map(f => `<div class="fotorahmen"><img class="foto" src="/_blob/${esc(f.id)}" alt="Foto der Buchseite" data-act="bild-zoom"></div>`).join('') +
    '<button class="btn voll" data-act="schliessen" style="margin-top:10px">Schließen</button>');
}

// ───────────────────────────── Blatt (Wortkarte, Übersicht)
let blattTimer = null;
function oeffneBlatt(html, stapelBehalten) {
  clearTimeout(blattTimer);
  if (!stapelBehalten) blattStapel = [];
  const b = $('blatt'), sch = $('schleier');
  b.innerHTML = '<div class="griff"></div>' + html;
  verlinkeBegriffe(b);
  b.hidden = false; sch.hidden = false; void b.offsetWidth;
  b.classList.add('an'); sch.classList.add('an');
  b.scrollTop = 0;
}
function schliesseBlatt() {
  blattStapel = [];
  const b = $('blatt'), sch = $('schleier');
  b.classList.remove('an'); sch.classList.remove('an');
  clearTimeout(blattTimer);
  blattTimer = setTimeout(() => { b.hidden = true; sch.hidden = true; }, 300);
}

function zeigeWort(i) {
  const s = satz(), wd = s.w[i], key = lemmaKey(wd);
  if (!stand.vok[key]) {
    stand.vok[key] = { l: wd.l, b: wd.b, form: wd.t, werk: TEXT.titel, satz: stand.satz + 1, zeit: Date.now(), gewusst: 0 };
    speichere();
  }
  const offen = fort().fertig || sitzung.aufgedeckt.has(s.id + ':' + i);
  oeffneBlatt(`<div class="wkopf"><span class="wform">${esc(wd.t)}</span>
      <button class="stern ${stand.vok[key] ? 'an' : ''}" data-act="stern" data-i="${i}">${stand.vok[key] ? '★ in Vokabeln' : '☆ merken'}</button></div>
    <div class="wfeld"><div class="wlabel">Wörterbuch</div>${FORMEN.baue(wd.l, wd.f)
      ? `<button class="wlemma formenknopf" data-act="formen" data-i="${i}">${esc(wd.l)}<span class="formenpfeil">Formen ›</span></button>`
      : `<div class="wlemma">${esc(wd.l)}</div>`}</div>
    <div class="wfeld"><div class="wlabel">Bedeutung</div><div>${esc(wd.b)}</div></div>
    ${offen ? `<div class="wfeld"><div class="wlabel">Form</div><div class="begriffe">${esc(wd.f)}</div></div>
      <div class="wfeld"><div class="wlabel">Im Satz</div><div class="begriffe"><span class="wrolle r-${wd.rolle}">${ROLLEN[wd.rolle]}</span> ${esc(wd.fn)}</div></div>`
      : `<div class="wfeld"><p class="leise">Form und Funktion erst selbst bestimmen – dann aufdecken.</p>
      <button class="btn2 voll" data-act="aufdecken" data-i="${i}">Form &amp; Funktion aufdecken</button></div>`}
    <button class="btn voll" data-act="schliessen" style="margin-top:6px">Schließen</button>`);
}

// ───────────────────────────── Formentabellen: Deklination und Konjugation zur Wörterbuchzeile (formen.js)
let formen = null;   // { e, i, gruppe, genus, offen, treffer }
function zeigeFormen(i) {
  const s = satz(), wd = s && s.w[i];
  const e = wd && FORMEN.baue(wd.l, wd.f);
  if (!e) return;
  // Markieren erst, wenn die Form aufgedeckt ist – sonst verrät die Tabelle die Lösung
  const offen = !!(fort().fertig || sitzung.aufgedeckt.has(s.id + ':' + i));
  const seite = offen ? FORMEN.markiere(e, wd.t, wd.f) : -1;
  const start = e.seiten[seite >= 0 ? seite : 0];
  formen = { e, wd, gruppe: start.gruppe, genus: start.genus, offen, treffer: seite >= 0 };
  if (!$('blatt').hidden && $('blatt').classList.contains('an')) blattStapel.push($('blatt').innerHTML.replace(/^<div class="griff"><\/div>/, ''));
  renderFormen();
}
function renderFormen() {
  const { e, wd, offen, treffer } = formen;
  const gruppen = [...new Set(e.seiten.map(x => x.gruppe))];
  const genera = e.seiten.filter(x => x.gruppe === formen.gruppe).map(x => x.genus);
  if (!genera.includes(formen.genus)) formen.genus = genera[0];
  const seite = e.seiten.find(x => x.gruppe === formen.gruppe && x.genus === formen.genus);
  const zelle = c => {
    if (!c) return '<td class="leer">–</td>';
    const mark = offen && c.mark ? ` class="${c.mark}"` : '';
    return `<td${mark}>${c.vor ? `<span class="leise">${esc(c.vor)}</span>` : ''}${esc(c.f)}${c.nach ? `<span class="leise">${esc(c.nach)}</span>` : ''}</td>`;
  };
  const tabelle = t => `${t.titel ? `<div class="wlabel ftitel">${esc(t.titel)}</div>` : ''}<table class="formtab">
      <thead><tr><th></th>${t.spalten.map(x => `<th>${esc(x)}</th>`).join('')}</tr></thead>
      <tbody>${t.zeilen.map(z => `<tr><th>${esc(z.l)}</th>${z.z.map(zelle).join('')}</tr>`).join('')}</tbody></table>`;
  const hatGleich = offen && e.seiten.some(x => x.tabellen.some(t => t.zeilen.some(z => z.z.some(c => c && c.mark === 'gleich'))));
  const info = !offen ? '<p class="leise fklein">Die Form aus dem Satz wird markiert, sobald du Form &amp; Funktion aufgedeckt hast.</p>'
    : treffer ? `<p class="leise fklein"><span class="fmuster treffer">${esc(wd.t)}</span> so steht es im Satz${hatGleich ? ' · <span class="fmuster gleich">hell</span> gleich lautende Formen' : ''}</p>`
      : '<p class="leise fklein">Die Form aus dem Satz steht so nicht in der Tabelle (andere Schreibung oder Sonderform).</p>';
  oeffneBlatt(`<div class="wlabel">Formen</div><h2 class="btitel">${esc(e.kopf)}</h2>
    <p class="fart begriffe">${esc(e.art)}</p>
    ${gruppen.length > 1 ? `<div class="chips fgruppen">${gruppen.map(g => `<button class="chip ${g === formen.gruppe ? 'an' : ''}" data-act="formen-gruppe" data-k="${esc(g)}">${esc(g)}</button>`).join('')}</div>` : ''}
    ${genera.length > 1 ? `<div class="modus fgenus">${genera.map(g => `<button class="${g === formen.genus ? 'an' : ''}" data-act="formen-genus" data-k="${esc(g)}">${esc(g)}</button>`).join('')}</div>` : ''}
    ${info}
    ${seite.tabellen.map(tabelle).join('')}
    ${e.hinweis ? `<p class="leise fklein">${esc(e.hinweis)}</p>` : ''}
    <div class="knoepfe" style="margin-top:12px">
      ${blattStapel.length ? '<button class="btn2" data-act="blatt-zurueck">← Zurück</button>' : ''}
      <button class="btn rechts" data-act="schliessen">Schließen</button></div>`, true);
}

function fortschritt(t) {
  return t.saetze.filter(s => stand.fort[s.id]?.fertig).length;
}

function zeigeUebersicht() {
  const gesamt = SAETZE.map(s => (stand.ueb[s.id] || '').trim()).filter(Boolean).join(' ');
  oeffneBlatt(`<h2>${esc(TEXT.titel)}</h2><p class="leise">${esc(TEXT.untertitel || '')}</p>
    <ul class="uliste">${SAETZE.map((s, k) => {
      const f = stand.fort[s.id], anf = s.w.filter(x => !x.p).slice(0, 5).map(x => x.t).join(' ');
      const st = f?.fertig ? '✓' : f && Object.keys(f.g).length ? '…' : '';
      return `<li><button data-act="springe" data-k="${k}"><span class="nr ${k === stand.satz ? 'hier' : ''}">${k + 1}</span><span class="anf">${esc(anf)} …</span><span class="st">${st}</span></button></li>`;
    }).join('')}</ul>
    <h3>Deine Übersetzung</h3>
    <p class="gesamt">${gesamt ? esc(gesamt) : '<span class="leise">Noch leer.</span>'}</p>
    <div class="knoepfe" style="margin-top:14px">
      ${TEXT.fotos?.length ? `<button class="btn2" data-act="fotos" data-id="${esc(TEXT.id)}">Foto ansehen</button>` : ''}
      <button class="btn2" data-act="zur-bibliothek">Alle Texte</button>
      <button class="btn2" data-act="reset-satz">Satz ${stand.satz + 1} neu beginnen</button>
      <button class="btn rechts" data-act="schliessen">Schließen</button></div>`);
}

// Prüft eine Seite und stellt sie in die Bibliothek. Ergebnis: { text } | { schon: text } | { fehler: [...] } | { voll: true }
function nimmAuf(roh) {
  const fehler = Pruefung.pruefeText(roh);
  if (fehler.length) return { fehler };
  const schon = ALLE.find(x => x.id === roh.id);
  if (schon) return { schon };
  const t = klon(roh);
  if (!/^[A-Za-z0-9_.~:@+-]+$/.test(t.id)) t.id = 'seite-' + Date.now().toString(36) + ALLE.length;
  t.saetze.forEach(s => { s.id = `${t.id}/${s.id}`; });   // Fortschritt je Text getrennt halten
  if (t.auto !== false) t.auto = true;
  t.fotos = Array.isArray(t.fotos) ? t.fotos.filter(f => f && /^[A-Za-z0-9_-]{8,64}$/.test(f.id || '') && /^[A-Za-z0-9_-]{8,64}$/.test(f.thumb || f.id)).slice(0, 4) : [];
  const json = JSON.stringify(t);
  importRoh.push(json);
  const ging = () => melde(Lager.art === 'konto' ? 'Speichern im Konto fehlgeschlagen.' : 'Speichern auf diesem Gerät fehlgeschlagen – ist der Speicher voll?');
  try { Lager.speichereText(t.id, json, importRoh)?.catch?.(ging); }
  catch (_) { importRoh.pop(); return { voll: true }; }
  bereite(t); ALLE.push(t);
  if (zugang) verpacke(t.id).then(() => { paketZahl++; }).catch(() => melde('Verschlüsseln für die Offline-App fehlgeschlagen.'));
  return { text: t };
}

// Nimmt eine Seite oder eine Liste von Seiten (Objekt, Liste oder JSON-Text) in die Bibliothek auf.
// Liefert null bei Erfolg, sonst eine Fehlermeldung (HTML).
function uebernimm(quelle) {
  let roh = quelle;
  if (typeof quelle === 'string') {
    try { roh = JSON.parse(quelle.trim()); } catch (_) { return 'Das ist keine vollständige Seite. Bitte den ganzen Text einfügen.'; }
  }
  const liste = Array.isArray(roh) ? roh : [roh];
  if (!liste.length) return 'Darin steht keine Seite.';
  const neu = [], schon = [], kaputt = [];
  let voll = false;
  for (const [k, eine] of liste.entries()) {
    const e = nimmAuf(eine);
    if (e.text) neu.push(e.text);
    else if (e.schon) schon.push(e.schon);
    else if (e.voll) { voll = true; break; }
    else kaputt.push(`<b>${esc(eine && typeof eine.titel === 'string' ? eine.titel : 'Seite ' + (k + 1))}</b>: ${e.fehler.slice(0, 6).map(esc).join('<br>')}${e.fehler.length > 6 ? `<br>… und ${e.fehler.length - 6} weitere.` : ''}`);
  }
  if (neu.length && Lager.art !== 'konto') navigator.storage?.persist?.().catch(() => {});   // das Gerät soll die Seiten nicht von sich aus räumen
  const eine = liste.length === 1;
  if (eine && neu.length) {
    oeffneText(neu[0].id);
    showInfo('Neu in der Bibliothek: ' + TEXT.titel + ' – ' + SAETZE.length + ' Sätze', 4);
    return null;
  }
  if (eine && schon.length) {
    oeffneText(schon[0].id);
    showInfo('Schon in der Bibliothek: ' + TEXT.titel, 4);
    return null;
  }
  if (eine && kaputt.length) return 'Nicht übernommen – die Seite hat formale Fehler:<br>' + kaputt[0].replace(/^<b>.*?<\/b>: /, '');
  const bilanz = [neu.length ? `${neu.length} ${neu.length === 1 ? 'Seite' : 'Seiten'} neu in der Bibliothek` : 'Keine neue Seite',
    schon.length ? `${schon.length} schon vorhanden` : ''].filter(Boolean).join(', ');
  if (!voll && !kaputt.length) {
    stand.tab = 'bibliothek'; speichereAlles(); render(); window.scrollTo(0, 0);
    showInfo(bilanz, 5);
    return null;
  }
  return bilanz + '.' + (voll ? '<br>Der Speicher auf diesem Gerät ist voll. Entferne zuerst eine ältere Seite.' : '') +
    (kaputt.length ? `<br>Nicht übernommen wegen formaler Fehler:<br>${kaputt.join('<br>')}` : '');
}

// ───────────────────────────── Weitergabe an die Offline-App: eigene Seiten als Text in die Zwischenablage
// So, wie jede Fassung der App sie wieder annimmt: ohne Fotos (sie liegen nur im Konto) und ohne den Id-Vorsatz der Sätze.
function fuerWeitergabe(id) {
  for (const json of importRoh) {
    let t = null;
    try { t = JSON.parse(json); } catch (_) { continue; }
    if (t.id !== id) continue;
    delete t.fotos;
    for (const s of t.saetze) if (typeof s.id === 'string' && s.id.startsWith(t.id + '/')) s.id = s.id.slice(t.id.length + 1);
    return t;
  }
  return null;
}

let weitergabe = '';
function zeigeWeitergabe(ids) {
  const seiten = ids.map(fuerWeitergabe).filter(Boolean);
  if (!seiten.length) return;
  weitergabe = JSON.stringify(seiten.length === 1 ? seiten[0] : seiten);
  const was = seiten.length === 1 ? `„${esc(seiten[0].titel)}“` : `${seiten.length} Seiten`;
  oeffneBlatt(`<h2>Für die Offline-App kopieren</h2>
    <p>${was}, ${Math.max(1, Math.round(weitergabe.length / 1000)).toLocaleString('de-DE')} kB Text. Übertragen wird der analysierte Text; Fotos und dein Fortschritt bleiben hier.</p>
    <ol class="wege"><li>Unten auf <b>Kopieren</b> tippen.</li>
      <li>Die Offline-App vom Home-Bildschirm öffnen. Noch nicht eingerichtet? <a href="${WEBAPP}" target="_blank" rel="noopener">Web-App in Safari öffnen</a>, dort „Teilen → Zum Home-Bildschirm“.</li>
      <li>Dort auf <b>Lektion einfügen</b> (oder <b>+ Einfügen</b>) tippen und „Einsetzen“ bestätigen.</li></ol>
    <div class="rueck" id="weiter-meldung" hidden></div>
    <textarea id="weiter-feld" readonly hidden spellcheck="false"></textarea>
    <div class="knoepfe" style="margin-top:12px"><button class="btn2" data-act="schliessen">Schließen</button>
      <button class="btn rechts" data-act="weiter-kopieren">Kopieren</button></div>`);
}

function kopiereWeitergabe() {
  const m = $('weiter-meldung'), feld = $('weiter-feld');
  const sag = text => { m.textContent = text; m.hidden = false; };
  const fertig = () => sag('Kopiert. Jetzt in der Offline-App einfügen.');
  const vonHand = () => {
    feld.value = weitergabe; feld.hidden = false;
    feld.focus(); feld.select(); feld.setSelectionRange(0, weitergabe.length);
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (_) {}
    if (ok) fertig();
    else sag('Kopieren ging hier nicht von selbst. Der Text unten ist markiert: im Menü über der Markierung „Kopieren“ wählen.');
  };
  try { navigator.clipboard.writeText(weitergabe).then(fertig, vonHand); } catch (_) { vonHand(); }
}

// Web-App: aus der Bibliothek gleich die Zwischenablage lesen; klappt das nicht, die Seite mit dem Feld zeigen
async function lektionEinfuegen() {
  let text = '';
  try { text = await navigator.clipboard.readText(); } catch (_) {}
  const fehler = text.trim() ? uebernimm(text) : 'Die Zwischenablage war leer oder ließ sich nicht lesen. Erst in claude.ai auf „Kopieren“ tippen – oder den Text unten von Hand einfügen.';
  if (!fehler) return;
  stand.tab = 'neu'; speichere(); render(); window.scrollTo(0, 0);
  const m = $('import-meldung'); if (m) { m.innerHTML = fehler; m.hidden = false; }
}

// Offline-App: Seite(n) direkt aus der Zwischenablage holen (das Gerät fragt mit „Einsetzen“ nach)
async function uebernimmAusAblage() {
  const m = $('import-meldung');
  const sag = html => { if (m) { m.innerHTML = html; m.hidden = false; } };
  let text = '';
  try { text = await navigator.clipboard.readText(); }
  catch (_) { return sag('Die Zwischenablage ließ sich nicht lesen. Füge den Text unten von Hand ein.'); }
  if (!text.trim()) return sag('Die Zwischenablage ist leer. Erst in claude.ai auf „Kopieren“ tippen.');
  const fehler = uebernimm(text);
  if (fehler) sag(fehler);
}

function entferneText(id) {
  const t = ALLE.find(x => x.id === id);
  if (!t || EINGEBAUT.includes(t)) return;
  importRoh = importRoh.filter(roh => { try { return JSON.parse(roh).id !== id; } catch (_) { return false; } });
  Lager.loescheText(id, importRoh);
  if (kannPakete()) { pakete().doc(id).delete().catch(() => {}); if (zugang) paketZahl = Math.max(0, paketZahl - 1); }
  loescheFotos(t.fotos);
  delete stand.zuletzt[id];
  if (KONFIG.webapp) merkeEntfernt([...entfernte(), id]);
  holStatus = ''; holAus = 0;   // sonst steht „Alle Lektionen sind schon da.“ noch unter der leeren Bibliothek
  ALLE.splice(ALLE.indexOf(t), 1);
  for (const s of t.saetze) for (const feld of ['fort', 'ueb', 'haken', 'alle', 'modus', 'dialog']) delete stand[feld][s.id];
  delete stand.pos[id];
  if (TEXT === t) { TEXT = null; waehleText(ALLE[0]?.id); }
  neueSitzung(); speichereAlles();
}

// ───────────────────────────── Offline-App: Lektionen verschlüsselt weitergeben
// claude.ai verschlüsselt jede eigene Seite mit dem Passwort des Nutzers (PBKDF2-SHA-256 → AES-GCM-256) und legt sie
// privat im Konto ab (bibliothek/offline/<id>). Claude Code kopiert nur diese Chiffrate als lektionen.enc.json ins
// öffentliche Repo Latein-satz (tools/lektionen_rueber.mjs). Die Offline-App holt die Datei und entschlüsselt mit
// demselben Passwort. Lesbar liegt der Lehrbuchtext so nur im Konto und auf dem Gerät.
const PAKET = { runden: 600000, datei: 'lektionen.enc.json', minLaenge: 12 };
const nachB64 = buf => { const b = new Uint8Array(buf); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
const ausB64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
const paketSchluessel = new Map();   // Passwort+Salz → CryptoKey (die Ableitung dauert am Handy etwa eine Sekunde)
function schluessel(passwort, salz) {
  const k = passwort + '\u0000' + salz;
  if (!paketSchluessel.has(k)) paketSchluessel.set(k, crypto.subtle.importKey('raw', new TextEncoder().encode(passwort), 'PBKDF2', false, ['deriveKey'])
    .then(roh => crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: ausB64(salz), iterations: PAKET.runden }, roh,
      { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])));
  return paketSchluessel.get(k);
}
async function verschluessle(text, passwort, salz) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const daten = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await schluessel(passwort, salz), new TextEncoder().encode(text));
  return { salz, iv: nachB64(iv), daten: nachB64(daten) };
}
// Zwei Formen: direkt mit dem Passwortschlüssel (Pakete aus der App) oder mit Umschlag (Hintergrund-Aufträge):
// dann steckt in k/kiv ein Zufallsschlüssel, der seinerseits mit dem Passwortschlüssel verschlüsselt ist.
async function entschluessle(e, passwort) {
  let key = await schluessel(passwort, e.salz);
  if (e.k) {
    const ck = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ausB64(e.kiv) }, key, ausB64(e.k));
    key = await crypto.subtle.importKey('raw', ck, 'AES-GCM', false, ['decrypt']);
  }
  const klar = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ausB64(e.iv) }, key, ausB64(e.daten));
  return new TextDecoder().decode(klar);
}

// ───────────────────────────── Hintergrund-Aufträge (claude.ai): Seite als Auftrag ins Konto, Claude Code analysiert
// Dokumente: bibliothek/auftraege/<id> (Seite, Status, Zufallsschlüssel ck, Umschlag huelle) und hintergrund
// ({ trigger }: die geplante Aufgabe, die die Sitzung startet). Ablauf: CLAUDE.md, „Hintergrund-Aufträge“.
// Die fertige Lektion geht verschlüsselt direkt an die Web App; hier bleibt nur die Karte mit dem Stand.
// Anstoß: Die geplante Aufgabe ist an die feste Arbeitssitzung gebunden (nur die darf nach Latein-satz pushen). Die
// App stellt ihren Einmal-Start auf die übernächste volle Minute. Ein direktes Auslösen (fire_trigger) taugt nicht:
// es erzeugt eine frische Sitzung ohne Schreibrecht (gemessen 08.12.2026).
const HG = { server: 'Claude Code Remote', werkzeug: 'update_trigger', takt: 10000 };
const hgStart = () => Math.ceil((Date.now() + 70000) / 60000) * 60000;   // Millisekunden, volle Minute
let mcp = null, auftraege = [], hgTimer = null, hgLaedt = false, hgUhr = null;
// Marke der Seite: gleicher Titel und gleicher Wortlaut geben dieselbe Marke. Die Sitzung ersetzt damit in der Datei
// den alten Eintrag derselben Seite, statt einen zweiten anzulegen. Die Marke steht offen in der Datei; sie hängt am
// Passwort (PBKDF2, eigener Salz-Vorsatz), verrät also ohne Passwort nichts über den Text.
async function seitenMarke(auftrag) {
  const kod = new TextEncoder();
  const roh = await crypto.subtle.importKey('raw', kod.encode(zugang.passwort), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: kod.encode('marke|' + zugang.salz), iterations: PAKET.runden }, roh, 256);
  const k = await crypto.subtle.importKey('raw', bits, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const text = nurBuchstaben([auftrag.werk, ...auftrag.einheiten.map(e => e.text)].join(' '));
  return nachB64(new Uint8Array(await crypto.subtle.sign('HMAC', k, kod.encode(text))).slice(0, 12));
}
const auftragsSammlung = () => db.collection(`data/users/${uid}/bibliothek/auftraege`);

async function sendeAuftrag(auftrag) {
  const ck = crypto.getRandomValues(new Uint8Array(32)), kiv = crypto.getRandomValues(new Uint8Array(12));
  const k = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: kiv }, await schluessel(zugang.passwort, zugang.salz), ck);
  const start = hgStart();
  const dok = { ...auftrag, status: 'wartet', erstellt: Date.now(), start, marke: await seitenMarke(auftrag), ck: nachB64(ck), huelle: { salz: zugang.salz, kiv: nachB64(kiv), k: nachB64(k) } };
  await auftragsSammlung().doc(auftrag.id).set(dok);
  auftraege.push({ ...dok, id: auftrag.id });
  const panne = await stosseAn(auftrag.id, start);
  planeAuftragsblick();
  return panne ? 'Auftrag gespeichert. ' + panne
    : `„${auftrag.werk || 'Neue Seite'}“ wird im Hintergrund analysiert. Du kannst die App schließen – die Lektion kommt von selbst in die Web App.`;
}
// Startet die Claude-Code-Sitzung über die geplante Aufgabe. Liefert '' oder einen Satz, was nicht ging.
async function stosseAn(id, start = hgStart()) {
  const rest = ' Tippe in der Bibliothek auf „Nochmal anstoßen“ oder schreib in Claude Code „Aufträge abarbeiten“.';
  let trigger = null;
  try { const s = await db.doc(`data/users/${uid}/hintergrund`).get(); trigger = s.exists ? s.data().trigger : null; } catch (_) {}
  if (!trigger) return 'Die geplante Aufgabe ist noch nicht eingerichtet.' + rest;
  if (!mcp) mcp = await use('mcp');
  if (!mcp) return 'Diese Ansicht darf Claude Code nicht anstoßen.' + rest;
  try { await mcp.callTool(HG.server, HG.werkzeug, { trigger_id: trigger, run_once_at: new Date(start).toISOString().replace(/\.\d+Z$/, 'Z') }); return ''; }
  catch (e) {
    const c = e?.code || '';
    if (c === 'approval_required' || c === 'not_in_manifest' || c === 'consent_required' || c === 'not_granted') return 'Die Erlaubnis für Claude Code fehlt noch.' + rest;
    if (c === 'server_not_connected' || c === 'needs_reauth') return 'Claude Code ist in deinem Konto gerade nicht verbunden.' + rest;
    return `Der Start hat nicht geklappt (${c || 'unbekannt'}).` + rest;
  }
}
// Stand der Aufträge holen
async function ladeAuftraege() {
  if (!kannPakete() || hgLaedt) return;
  hgLaedt = true;
  try {
    const q = await auftragsSammlung().get();
    const bild = l => JSON.stringify(l.map(a => [a.id, a.status, a.fehler, auftragsStand(a).haengt]));
    const vorher = bild(auftraege), gesehen = new Map(auftraege.map(a => [a.id, a.gesehen]));
    auftraege = q.docs.map(d => ({ ...klon(d.data()), id: d.id })).filter(a => !a.probe).sort((a, b) => (a.erstellt || 0) - (b.erstellt || 0));
    if (vorher !== bild(auftraege)) {
      const neuFertig = auftraege.filter(a => a.status === 'fertig' && !JSON.parse(vorher).some(v => v[0] === a.id && v[1] === 'fertig'));
      if (stand.tab === 'bibliothek') render();
      if (JSON.parse(vorher).length) for (const a of neuFertig) a.gesehen = Date.now();
      if (neuFertig.length && JSON.parse(vorher).length) showInfo(`„${neuFertig[0].werk || 'Neue Seite'}“ ist fertig und liegt in der Web App.`, 6);
    }
    for (const a of auftraege) a.gesehen ||= gesehen.get(a.id);
    frischeKarten();
  } catch (_) { /* nächster Blick */ }
  hgLaedt = false;
  planeAuftragsblick();
}
function planeAuftragsblick() {
  clearTimeout(hgTimer);
  const offen = auftraege.some(a => a.status !== 'fertig' && a.status !== 'fehler');
  // die Uhr zählt nur an Ort und Stelle (Sekunden bis zum Start, Minuten); das Konto fragt der Takt darunter
  if (offen && !hgUhr) hgUhr = setInterval(() => {
    frischeKarten();
    if (!auftraege.some(a => a.status === 'wartet' || a.status === 'laeuft' || (a.gesehen && Date.now() - a.gesehen < 120000))) { clearInterval(hgUhr); hgUhr = null; }
  }, 1000);
  if (offen) hgTimer = setTimeout(() => { if (document.visibilityState === 'visible') ladeAuftraege(); else planeAuftragsblick(); }, HG.takt);
}
// Karte löschen: bei fertigen gehen nur Karte und Foto (die Lektion liegt in der Web App), sonst der ganze Auftrag.
// Fertige Karten bleiben stehen, bis der Nutzer sie löscht – sie sind die Liste dessen, was in der Web App liegt.
async function verwirfAuftrag(id) {
  const a = auftraege.find(x => x.id === id);
  if (!a) return;
  await auftragsSammlung().doc(id).delete().catch(() => {});
  loescheFotos(a.fotos);
  auftraege = auftraege.filter(x => x.id !== id);
  render();
}
// Stand eines Auftrags in Worten. Die Arbeitssitzung trägt nach jedem geprüften Satz „geschafft“ und „puls“ (Zeitpunkt)
// ein. Ohne Lebenszeichen gilt ein Lauf erst spät als hängend (10 Minuten + 3 je Satz), mit Lebenszeichen nach 15
// Minuten Stille – dieselbe Regel wie in tools/auftrag.mjs (plan).
function auftragsStand(a) {
  const n = a.einheiten?.length || 0, jetzt = Date.now(), fertig = a.status === 'fertig';
  const still = jetzt - Math.max(a.puls || 0, a.seit || 0);
  const haengt = a.status === 'laeuft' && still > (a.puls ? 900000 : 600000 + 180000 * n);
  const g = Math.min(n, Math.max(0, a.geschafft | 0)), min = Math.max(0, Math.round((jetzt - (a.seit || jetzt)) / 60000));
  const seit = min < 1 ? 'eben gestartet' : `seit ${min} min`;
  // wartend: bis zur Startzeit zählt die Karte herunter; danach braucht die Sitzung noch bis zu einer Minute
  const bis = (a.start || 0) - jetzt, ab = a.start || a.seit || a.erstellt || 0, alt = a.status === 'wartet' && jetzt - ab > (a.start ? 240000 : 360000);
  const uhr = a.start ? new Date(a.start).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : '';
  const lage = fertig ? `${n} Sätze · fertig ✓ – liegt in der Web App`
    : a.status === 'fehler' ? 'Nicht fertig geworden' + (a.fehler ? ': ' + a.fehler : '')
    : haengt ? `${g} von ${n} Sätzen fertig · seit ${Math.round(still / 60000)} min kein Lebenszeichen`
    : a.status === 'laeuft' ? (g >= n && n ? `${n} von ${n} Sätzen fertig · wird verschlüsselt und hochgeladen`
      : a.puls || g ? `${g} von ${n} Sätzen fertig · ${seit}` : `${n} Sätze · Sitzung arbeitet · ${seit}`)
    : alt ? `${n} Sätze · wartet noch auf den Start`
    : bis > 0 ? `${n} Sätze · Start um ${uhr} Uhr · noch ${bis >= 90000 ? Math.round(bis / 60000) + ' min' : Math.ceil(bis / 1000) + ' s'}`
    : a.start ? `${n} Sätze · Sitzung startet gerade …` : `${n} Sätze · abgeschickt – startet in ein bis zwei Minuten`;
  // ein Balken über alles: Warten bis 8 %, Sätze 10 bis 95 %, Hochladen 95 %
  const anteil = fertig ? 100 : a.status === 'fehler' ? null
    : a.status === 'laeuft' ? (n ? Math.round(10 + 85 * g / n) : 10)
    : a.start ? Math.round(8 * Math.min(1, Math.max(0, 1 - bis / 130000))) : 0;
  return { lage, anteil, haengt, alt, fertig };
}
// Karten an Ort und Stelle auffrischen (Minuten, Fortschritt) – ohne die Bibliothek neu zu zeichnen
function frischeKarten() {
  for (const a of auftraege) {
    const k = document.querySelector(`.hgkarte[data-auftrag="${CSS.escape(a.id)}"]`); if (!k) continue;
    const { lage, anteil } = auftragsStand(a), b = k.querySelector('.tbalken'), t = k.querySelector('.tstand');
    if (t.textContent !== lage) t.textContent = lage;
    if (b) { b.hidden = anteil == null; b.firstElementChild.style.width = (anteil || 0) + '%'; }
  }
  frischeLeiste();
}
// Leiste unter dem Kopf: der laufende Auftrag ist in jedem Reiter zu sehen, nicht nur in der Bibliothek.
// Ein Tipp führt zur Karte. Zwei Minuten nach „fertig“ verschwindet sie.
function frischeLeiste() {
  let l = $('hgleiste');
  const a = stand.tab === 'bibliothek' ? null
    : auftraege.find(x => x.status === 'wartet' || x.status === 'laeuft') || auftraege.find(x => x.gesehen && Date.now() - x.gesehen < 120000);
  if (!a) { if (l) l.hidden = true; return; }
  if (!l) {
    l = document.createElement('button'); l.id = 'hgleiste'; l.type = 'button'; l.dataset.tab = 'bibliothek';
    l.innerHTML = '<span class="hgtext"></span><span class="tbalken"><i></i></span>';
    document.querySelector('.kopf').after(l);
  }
  const { lage, anteil } = auftragsStand(a), text = `Im Hintergrund: ${a.werk || 'Neue Seite'} · ${lage.replace(/^\d+ Sätze · /, '')}`;
  if (l.firstElementChild.textContent !== text) l.firstElementChild.textContent = text;
  l.lastElementChild.firstElementChild.style.width = (anteil || 0) + '%';
  l.hidden = false;
}
function auftragsKarte(a) {
  const { lage, anteil, haengt, alt, fertig } = auftragsStand(a);
  const anstossen = a.status === 'fehler' || haengt || (a.status === 'wartet' && alt);
  return `<div class="tkarte arbeit hgkarte${fertig ? ' fertig' : ''}" data-auftrag="${esc(a.id)}">
      <span class="tbild">${bildHtml(a.fotos, (a.einheiten?.[0]?.text || '').split(' ')[0])}</span>
      <span class="tinfo"><span class="tmarke">${fertig ? 'In der Web App' : 'Im Hintergrund'}</span><span class="ttitel">${esc(a.werk || 'Neue Seite')}</span>
        <span class="tunter">${esc(a.stelle || '')}</span>
        <span class="tstand">${esc(lage)}</span>
        <span class="tbalken"${anteil == null ? ' hidden' : ''}><i style="width:${anteil || 0}%"></i></span>
        <span class="knoepfe">${fertig ? `<a class="btn2 klein" href="${WEBAPP}" target="_blank" rel="noopener">Web App öffnen</a>` : ''}
          ${anstossen ? `<button class="btn2 klein" data-act="auftrag-anstossen" data-id="${esc(a.id)}" type="button">Nochmal anstoßen</button>` : ''}
          ${fertig && a.fotos?.length ? `<button class="btn2 klein" data-act="auftrag-foto" data-id="${esc(a.id)}" type="button">Foto</button>` : ''}
          <button class="btn2 klein" data-act="auftrag-weg" data-id="${esc(a.id)}" data-frage="${fertig ? 'Karte und Foto löschen?' : 'Auftrag und Foto löschen?'}" type="button">${fertig ? 'Karte löschen' : 'Verwerfen'}</button></span>
        <span class="leise fklein hgwas">${fertig ? 'Löschen nimmt nur diese Karte und das Foto hier weg. Die Lektion bleibt in der Web App.'
          : 'Verwerfen löscht Auftrag und Foto. Es entsteht keine Lektion.'}</span></span></div>`;
}

// claude.ai: Zugang (Passwort, Salz) im Konto, je eigene Seite ein verschlüsseltes Paket
let zugang = null, paketZahl = 0;
const pakete = () => db.collection(`data/users/${uid}/bibliothek/offline`);
const kannPakete = () => IM_ARTEFAKT && KONFIG.weitergabe && Lager.art === 'konto';
async function verpacke(id) {
  if (!kannPakete() || !zugang) return;
  const t = fuerWeitergabe(id);
  if (!t) return;
  const e = await verschluessle(JSON.stringify(t), zugang.passwort, zugang.salz);
  await pakete().doc(id).set({ ...e, stand: Date.now() });
}
async function verpackeAlle() {
  if (!kannPakete()) return;
  const ids = importRoh.map(j => { try { return JSON.parse(j).id; } catch (_) { return null; } }).filter(Boolean);
  const alt = (await pakete().get()).docs.map(d => d.id);
  for (const id of alt) if (!ids.includes(id)) await pakete().doc(id).delete().catch(() => {});
  for (const id of ids) await verpacke(id);
  paketZahl = ids.length;
}
function zeigeZugang() {
  oeffneBlatt(`<h2>Offline-App: Passwort</h2>
    <p>Deine Lektionen werden mit diesem Passwort verschlüsselt. Nur so verschlüsselt kommen sie ins öffentliche Repo, aus dem die Offline-App sie holt. In der Offline-App gibst du dasselbe Passwort einmal ein.</p>
    <p class="leise">Mindestens ${PAKET.minLaenge} Zeichen, am besten ein kurzer Satz. Merk es dir oder schreib es auf – Claude kennt es nicht und kann es nicht wiederherstellen.</p>
    <input type="text" id="zugang-feld" class="suche" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(zugang?.passwort || '')}" placeholder="Passwort">
    <div class="rueck" id="zugang-meldung" hidden></div>
    <div class="knoepfe" style="margin-top:12px"><button class="btn2" data-act="schliessen">Abbrechen</button>
      <button class="btn rechts" data-act="zugang-speichern">Speichern und verschlüsseln</button></div>`);
}
async function speichereZugang() {
  const feld = $('zugang-feld'), m = $('zugang-meldung');
  const pw = (feld?.value || '').trim();
  const sag = t => { m.textContent = t; m.hidden = false; };
  if (pw.length < PAKET.minLaenge) return sag(`Zu kurz: mindestens ${PAKET.minLaenge} Zeichen.`);
  sag('Verschlüssele deine Lektionen …');
  const neu = !zugang || zugang.passwort !== pw;
  zugang = { passwort: pw, salz: neu ? nachB64(crypto.getRandomValues(new Uint8Array(16))) : zugang.salz };
  Lager.schreib('offlinezugang', zugang);
  try { await verpackeAlle(); }
  catch (e) { return sag('Verschlüsseln oder Speichern ging nicht: ' + (e?.message || e)); }
  schliesseBlatt(); render();
  showInfo(`${paketZahl} ${paketZahl === 1 ? 'Lektion' : 'Lektionen'} verschlüsselt bereit`, 4);
}

// Offline-App: Passwort auf dem Gerät, Lektionen aus lektionen.enc.json holen
const PASSWORT = VORSATZ + 'passwort';
let holStatus = '';   // letzte Meldung unter „Lektionen holen“
let holAus = 0;       // beim letzten Holen ausgelassen, weil auf diesem Gerät entfernt
// Auf diesem Gerät entfernte Lektionen (Kennungen): das Holen beim Öffnen bringt sie nicht zurück
const ENTFERNT = VORSATZ + 'entfernt';
const entfernte = () => { try { return JSON.parse(localStorage.getItem(ENTFERNT) || '[]'); } catch (_) { return []; } };
const merkeEntfernt = ids => { try { localStorage.setItem(ENTFERNT, JSON.stringify([...new Set(ids)].slice(-300))); } catch (_) {} };
// Gleiche Lektion = gleicher Titel und gleicher lateinischer Wortlaut, egal aus welchem Auftrag sie stammt
const nurBuchstaben = z => String(z).toLowerCase().normalize('NFD').replace(/[^a-z]/g, '');
const abdruck = t => nurBuchstaben([t.titel, ...t.saetze.map(s => s.w.map(x => x.t).join(' '))].join(' '));
// Dieselbe Seite zweimal abgeschickt: die unberührte Fassung geht, angefangene bleiben beide
function raeumeDoppelte() {
  const erst = new Map(); let weg = 0;
  // bloßes Ansehen legt schon einen leeren Fortschritt an – zählen soll nur echte Arbeit
  const beruehrt = t => t.saetze.some(s => { const f = stand.fort[s.id]; return (f && (f.fertig || f.akt > 0 || Object.keys(f.g || {}).length)) || (stand.ueb[s.id] || '').trim(); });
  for (const t of [...ALLE]) {
    if (EINGEBAUT.includes(t)) continue;
    const a = abdruck(t), alt = erst.get(a);
    if (!alt) { erst.set(a, t); continue; }
    const geht = !beruehrt(t) ? t : !beruehrt(alt) ? alt : null;
    if (!geht) continue;
    if (geht === alt) erst.set(a, t);
    entferneText(geht.id); weg++;
  }
  return weg;
}
async function holeLektionen(vonHand) {
  let pw = '';
  try { pw = localStorage.getItem(PASSWORT) || ''; } catch (_) {}
  if (!pw) { if (vonHand) zeigePasswortFeld(); return; }
  let paket;
  try {
    const res = await fetch(PAKET.datei, { cache: 'no-store' });
    if (res.status === 404) { holStatus = 'Noch keine Lektionen hochgeladen.'; return vonHand && render(); }
    if (!res.ok) throw new Error('HTTP ' + res.status);
    paket = await res.json();
  } catch (_) { holStatus = 'Ohne Netz – es gelten die Lektionen auf dem Gerät.'; return vonHand && render(); }
  let neu = 0, falsch = 0;
  const doppelt = raeumeDoppelte(), weg = entfernte();
  holAus = 0;
  for (const e of paket.eintraege || []) {
    let t;
    try { t = JSON.parse(await entschluessle(e, pw)); } catch (_) { falsch++; continue; }
    let gleich = false;
    try { const a = abdruck(t); gleich = ALLE.some(x => x.id !== t.id && abdruck(x) === a); } catch (_) {}
    if (gleich) continue;   // dieselbe Seite aus einem zweiten Auftrag (auch wenn ihr Doppel hier aufgeräumt wurde)
    if (weg.includes(t?.id)) { holAus++; continue; }
    const erg = nimmAuf(t);
    if (erg.text) neu++;
  }
  const alle = (paket.eintraege || []).length;
  if (neu) navigator.storage?.persist?.().catch(() => {});
  holStatus = alle && falsch === alle ? 'Das Passwort passt nicht zu den Lektionen.'
    : (neu ? `${neu} ${neu === 1 ? 'Lektion' : 'Lektionen'} neu geholt.` : 'Alle Lektionen sind schon da.')
      + (doppelt ? ` ${doppelt === 1 ? 'Eine doppelte' : doppelt + ' doppelte'} entfernt.` : '')
      + (holAus ? ` ${holAus === 1 ? 'Eine entfernte bleibt' : holAus + ' entfernte bleiben'} weg.` : '');
  if (alle && falsch === alle) { try { localStorage.removeItem(PASSWORT); } catch (_) {} }
  if (neu || vonHand || falsch || doppelt) { render(); if (neu) showInfo(holStatus, 4); }
}
function zeigePasswortFeld(meldung) {
  oeffneBlatt(`<h2>Lektionen holen</h2>
    <p>Gib das Passwort ein, das du in <a href="${ARTEFAKT}" target="_blank" rel="noopener">Latein Satz für Satz in claude.ai</a> unter „Offline-App: Passwort“ festgelegt hast. Es bleibt auf diesem Gerät.</p>
    <input type="text" id="passwort-feld" class="suche" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Passwort">
    ${meldung ? `<div class="rueck">${esc(meldung)}</div>` : ''}
    <div class="knoepfe" style="margin-top:12px"><button class="btn2" data-act="schliessen">Abbrechen</button>
      <button class="btn rechts" data-act="passwort-speichern">Lektionen holen</button></div>`);
}
async function speicherePasswort() {
  const pw = ($('passwort-feld')?.value || '').trim();
  if (!pw) return;
  try { localStorage.setItem(PASSWORT, pw); } catch (_) {}
  schliesseBlatt();
  holStatus = 'Hole Lektionen …'; render();
  await holeLektionen(true);
}

// ───────────────────────────── Aktionen
function grund(st, i) {
  if (st._falsch.has(i)) return st._falsch.get(i);
  const wd = satz().w[i];
  switch (st.ph) {
    case 'verb':
      if (/Inf\./.test(wd.f)) return 'Infinitiv – keine Personalendung, also kein Prädikat.';
      if (/Part\.|PPP|PPA|PFA/.test(wd.f)) return 'Partizip – keine Personalendung, also kein Prädikat.';
      if (/Gerund/.test(wd.f)) return 'nd-Form – keine Personalendung.';
      return `keine finite Verbform (${wd.f}).`;
    case 'gliedern': return 'leitet keinen Gliedsatz ein.';
    case 'subjekt': return /Nom\./.test(wd.f) ? 'Nominativ ja – aber passt es inhaltlich und im Numerus zum Prädikat?' : `kein Nominativ (${wd.f}).`;
    case 'ergaenzung': return 'ist keine Ergänzung dieses Verbs.';
    case 'bezug': return 'passt nicht – prüfe Kasus, Numerus, Genus und den Sinn.';
  }
  return 'passt hier nicht.';
}

function loese(status) {
  fort().g[fort().akt] = status;
  sitzung.ergebnis = null; sitzung.rueck = '';
  speichere(); render();
}

function pruefe() {
  const s = satz(), st = schritt(), sel = sitzung.auswahl;
  if (!sel.size) { sitzung.rueck = 'Tippe zuerst im Text die passenden Wörter an.'; return render(); }
  const ziel = new Set(st._ziel), auch = new Set(st._auch);
  const ok = new Set(), bad = new Set();
  sel.forEach(i => (ziel.has(i) || auch.has(i) ? ok : bad).add(i));
  const fehlt = st._ziel.filter(i => !sel.has(i)).length;
  sitzung.versuche++;
  if (!bad.size && !fehlt) return loese(sitzung.versuche === 1 && !sitzung.tipp ? 'ok' : 'fehler');
  const meld = [...bad].map(i => `<b>${esc(s.w[i].t)}</b>: ${esc(grund(st, i))}`);
  if (fehlt) meld.push(fehlt === 1 ? (bad.size ? 'Außerdem fehlt noch eines.' : 'Gut so weit – eines fehlt noch.') : `${bad.size ? 'Außerdem fehlen' : 'Gut so weit – es fehlen'} noch ${fehlt}.`);
  bad.forEach(i => sel.delete(i));
  sitzung.ergebnis = { ok, bad };
  sitzung.rueck = meld.join('<br>');
  render();
}

function wechsleSatz(k) {
  if (k < 0 || k >= SAETZE.length) return;
  stand.satz = k; stand.pos[TEXT.id] = k; stand.zuletzt[TEXT.id] = Date.now(); neueSitzung(); sitzung.satzbildOffen = null;
  speichere(); render(); window.scrollTo(0, 0);
}

function zumText() {
  const el = $('latein');
  if (el && el.getBoundingClientRect().top < 60) window.scrollTo({ top: el.offsetTop - 70, behavior: 'smooth' });
}

// Knöpfe, die erst beim zweiten Tipp löschen: Der erste Tipp macht sie „scharf“ (deutlich rot, neue Aufschrift).
// Ein Tipp irgendwo daneben nimmt das zurück. Gilt auch für die Knöpfe der Werkstatt.
function schaerfe(el, frage) { el.dataset.alt = el.textContent; el.dataset.sicher = '1'; el.textContent = frage; el.classList.add('scharf'); }
function entschaerfe(el) { el.textContent = el.dataset.alt; delete el.dataset.alt; delete el.dataset.sicher; el.classList.remove('scharf', 'warnen'); }
document.addEventListener('click', e => { for (const k of document.querySelectorAll('[data-alt]')) if (!k.contains(e.target)) entschaerfe(k); }, true);
document.addEventListener('click', e => {
  if (langGedrueckt) { langGedrueckt = false; return; }   // der Klick, der ein langes Drücken abschließt, zählt nicht
  const el = e.target.closest('[data-act], [data-i], [data-tab]');
  if (!el || !geladen) return;

  if (el.dataset.tab) {
    stand.tab = el.dataset.tab; abfrage = null; speichere(); render(); window.scrollTo(0, 0); return;
  }
  const act = el.dataset.act;

  // Wort im Text angetippt
  if (!act && el.dataset.i !== undefined) {
    const i = Number(el.dataset.i), st = schritt(), offen = !fort().g[fort().akt];
    const auswahl = el.closest('#latein') && modus() === 'gefuehrt' && offen && (st.typ === 'tippen' || st.typ === 'bezug');
    if (!auswahl) return zeigeWort(i);
    if (i === st._fokus) return;
    if (st.typ === 'bezug') sitzung.auswahl = sitzung.auswahl.has(i) ? new Set() : new Set([i]);
    else sitzung.auswahl.has(i) ? sitzung.auswahl.delete(i) : sitzung.auswahl.add(i);
    sitzung.ergebnis = null; sitzung.rueck = '';
    return render();
  }

  const s = satz(), f = s ? fort() : null, st = s ? schritt() : null;   // leere Bibliothek: kein Satz, Knöpfe müssen trotzdem gehen
  switch (act) {
    case 'zurueck': return wechsleSatz(stand.satz - 1);
    case 'vor': return wechsleSatz(stand.satz + 1);
    case 'uebersicht': return zeigeUebersicht();
    case 'springe': schliesseBlatt(); return wechsleSatz(Number(el.dataset.k));
    case 'oeffne': case 'text': return oeffneText(el.dataset.id);
    case 'neue-seite': stand.tab = 'neu'; speichere(); render(); return window.scrollTo(0, 0);
    case 'zur-bibliothek': schliesseBlatt(); stand.tab = 'bibliothek'; speichere(); render(); return window.scrollTo(0, 0);
    case 'fotos': { const t = ALLE.find(x => x.id === el.dataset.id); return t && zeigeFotos(t.fotos, t.titel); }
    case 'bild-zoom': return el.classList.toggle('gross');
    case 'text-weg':
      // Zweistufig: erst nachfragen, dann entfernen (confirm() gibt es in Web-Apps nicht zuverlässig)
      if (el.dataset.sicher !== '1') { schaerfe(el, 'Wirklich entfernen?'); el.classList.add('warnen'); return; }
      entferneText(el.dataset.id); if (!ALLE.length) bearbeiten = false; return render();
    case 'importieren': {
      const fehler = uebernimm($('import-feld').value);
      if (fehler) { const m = $('import-meldung'); m.innerHTML = fehler; m.hidden = false; m.scrollIntoView({ block: 'center' }); }
      return;
    }
    case 'import-ablage': return uebernimmAusAblage();
    case 'lektion-einfuegen': return lektionEinfuegen();
    case 'zugang': return zeigeZugang();
    case 'auftrag-anstossen': {
      const id = el.dataset.id; el.disabled = true;
      // zurück auf „wartet“, sonst überspringt die Sitzung einen gescheiterten oder hängenden Auftrag
      const start = hgStart(), a = auftraege.find(x => x.id === id), neu = a ? { ...a, status: 'wartet', seit: Date.now(), start } : null;
      if (neu) { delete neu.id; delete neu.fehler; Object.assign(a, { status: 'wartet', seit: neu.seit, start, fehler: undefined }); }
      return (neu ? auftragsSammlung().doc(id).set(neu).catch(() => {}) : Promise.resolve()).then(() => stosseAn(id, start)).then(panne => { showInfo(panne || 'Angestoßen – die Analyse startet in ein bis zwei Minuten.', panne ? 8 : 4); ladeAuftraege(); el.disabled = false; });
    }
    case 'auftrag-weg':
      // immer zwei Tipps, und der zweite sagt, was gelöscht wird (bis 3.16 löschte „Ausblenden“ beim ersten Tipp auch das Foto)
      if (el.dataset.sicher !== '1') return schaerfe(el, el.dataset.frage || 'Wirklich löschen?');
      return verwirfAuftrag(el.dataset.id);
    case 'auftrag-foto': { const a = auftraege.find(x => x.id === el.dataset.id); return a && zeigeFotos(a.fotos, a.werk); }
    case 'zugang-speichern': return speichereZugang();
    case 'holen': holStatus = 'Hole Lektionen …'; render(); return holeLektionen(true);
    case 'holen-entfernte': merkeEntfernt([]); holStatus = 'Hole Lektionen …'; render(); return holeLektionen(true);
    case 'passwort': return zeigePasswortFeld();
    case 'passwort-speichern': return speicherePasswort();
    case 'bearbeiten': bearbeiten = !bearbeiten; return render();
    case 'weitergeben': return zeigeWeitergabe([el.dataset.id]);
    case 'weitergeben-alle': return zeigeWeitergabe(ALLE.filter(t => !EINGEBAUT.includes(t)).map(t => t.id));
    case 'weiter-kopieren': return kopiereWeitergabe();
    case 'schliessen': return schliesseBlatt();
    case 'begriff': e.preventDefault(); return zeigeBegriff(el.dataset.b);   // preventDefault: in der Checkliste nicht den Haken setzen
    case 'formen': return zeigeFormen(Number(el.dataset.i));
    case 'formen-gruppe': if (formen) { const y = $('blatt').scrollTop; formen.gruppe = el.dataset.k; renderFormen(); $('blatt').scrollTop = y; } return;
    case 'formen-genus': if (formen) { const y = $('blatt').scrollTop; formen.genus = el.dataset.k; renderFormen(); $('blatt').scrollTop = y; } return;
    case 'begriff-index': return zeigeBegriffIndex();
    case 'blatt-zurueck': { const vorher = blattStapel.pop(); return vorher != null ? oeffneBlatt(vorher, true) : schliesseBlatt(); }
    case 'modus': stand.modus[s.id] = el.dataset.m; neueSitzung(); speichere(); return render();
    case 'intro-weg': stand.intro = true; speichere(); return render();
    case 'sokrates': return sokratesPruefen();
    case 'sokrates-neu': delete stand.dialog[s.id]; sitzung.sokFehler = ''; speichere(); return render();
    case 'tipp': sitzung.tipp = true; return render();
    case 'pruefen': return pruefe();
    case 'loesung':
      if (st.typ === 'wahl') sitzung.wahlFalsch.clear();
      sitzung.auswahl.clear();
      return loese('hilfe');
    case 'wahl': {
      const o = Number(el.dataset.o);
      if (o === st.ok) return loese(sitzung.wahlFalsch.size || sitzung.tipp ? 'fehler' : 'ok');
      sitzung.wahlFalsch.add(o); return render();
    }
    case 'weiter':
      if (f.akt < s.schritte.length - 1) f.akt++;
      neueSitzung(); speichere(); render(); return zumText();
    case 'gehe': f.akt = Number(el.dataset.k); neueSitzung(); speichere(); return render();
    case 'satzbild-frei': sitzung.satzbildOffen = true; return render();
    case 'zeige-w': sitzung.zeigeW = true; speichereAlles(); return render();
    case 'zeige-g': sitzung.zeigeG = true; speichereAlles(); return render();
    case 'fertig':
      f.fertig = true;
      if (modus() === 'gefuehrt') f.g[s.schritte.length - 1] ||= 'ok';
      speichereAlles(); return render();
    case 'alle': stand.alle[s.id] = !stand.alle[s.id]; speichere(); return render();
    case 'aufdecken': sitzung.aufgedeckt.add(s.id + ':' + el.dataset.i); return zeigeWort(Number(el.dataset.i));
    case 'stern': {
      const wd = s.w[Number(el.dataset.i)], key = lemmaKey(wd);
      if (stand.vok[key]) delete stand.vok[key];
      else stand.vok[key] = { l: wd.l, b: wd.b, form: wd.t, werk: TEXT.titel, satz: stand.satz + 1, zeit: Date.now(), gewusst: 0 };
      speichere();
      el.classList.toggle('an', !!stand.vok[key]);
      el.textContent = stand.vok[key] ? '★ in Vokabeln' : '☆ merken';
      return;
    }
    case 'reset-satz':
      delete stand.fort[s.id]; delete stand.haken[s.id]; delete stand.alle[s.id]; delete stand.dialog[s.id];
      neueSitzung(); speichereAlles(); schliesseBlatt(); return render();
    case 'vok-weg': delete stand.vok[el.dataset.key]; speichere(); return render();
    case 'abfrage': {
      const keys = Object.keys(stand.vok);
      for (let i = keys.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [keys[i], keys[j]] = [keys[j], keys[i]]; }
      keys.sort((a, b) => stand.vok[a].gewusst - stand.vok[b].gewusst);   // stabil: Ungeübtes zuerst
      abfrage = { reihe: keys, zeigen: false, gewusst: 0, nochmal: 0 };
      return render();
    }
    case 'abfrage-zeigen': abfrage.zeigen = true; return render();
    case 'abfrage-gewusst': {
      const key = abfrage.reihe.shift();
      if (stand.vok[key]) stand.vok[key].gewusst++;
      abfrage.gewusst++; abfrage.zeigen = false; speichere(); return render();
    }
    case 'abfrage-nochmal': {
      const key = abfrage.reihe.shift();
      abfrage.reihe.splice(Math.min(3, abfrage.reihe.length), 0, key);
      abfrage.nochmal++; abfrage.zeigen = false; return render();
    }
    case 'abfrage-ende': abfrage = null; return render();
  }
});

// Langes Drücken auf ein Wort = nachschlagen (auch während einer Tipp-Aufgabe)
let langTimer = null, langGedrueckt = false, langStart = null;
document.addEventListener('pointerdown', e => {
  const el = e.target.closest('#latein .wort, .zwoerter .wort');
  langGedrueckt = false;
  if (!el || !geladen) return;
  langStart = [e.clientX, e.clientY];
  clearTimeout(langTimer);
  langTimer = setTimeout(() => { langGedrueckt = true; zeigeWort(Number(el.dataset.i)); }, 450);
});
document.addEventListener('pointermove', e => {
  if (langTimer && langStart && Math.hypot(e.clientX - langStart[0], e.clientY - langStart[1]) > 10) { clearTimeout(langTimer); langTimer = null; }
});
for (const ev of ['pointerup', 'pointercancel']) document.addEventListener(ev, () => { clearTimeout(langTimer); langTimer = null; });

document.addEventListener('change', e => {
  if (e.target.id === 'import-datei' && e.target.files[0]) {
    const leser = new FileReader();
    leser.onload = () => { $('import-feld').value = leser.result; };
    leser.readAsText(e.target.files[0]);
    return;
  }
  if (e.target.dataset.act === 'haken') {
    const id = satz().id, h = stand.haken[id] ||= [];
    h[Number(e.target.dataset.k)] = e.target.checked;
    speichere(); render();
  }
});
document.addEventListener('input', e => {
  if (e.target.id === 'ueb') { stand.ueb[satz().id] = e.target.value; speichere(); }
  if (e.target.id === 'sok-antwort') sitzung.sokAntwort = e.target.value;
  if (e.target.id === 'suche') { bibSuche = e.target.value; $('regal').innerHTML = regalHtml(); }
});
document.addEventListener('toggle', e => {
  if (e.target.matches?.('details.satzbild') && gegliedert()) sitzung.satzbildOffen = e.target.open;
}, true);
$('schleier').addEventListener('click', schliesseBlatt);
window.addEventListener('pagehide', speichereAlles);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') speichereAlles(); });

function melde(text) { showInfo(text, 5); }

async function starte() {
  render();                                   // Ladezustand
  db = await use('db');
  if (db) { const user = await use('user'); uid = user ? await user.id() : null; }
  if (db && uid) Lager.art = 'konto';
  const [standRoh, vokRoh, texte, werkstattRoh] = await Promise.all([Lager.lies('stand'), Lager.lies('vokabeln'), Lager.ladeTexte(), Lager.lies('werkstatt')]);
  stand = Object.assign(neuerStand(), standRoh || {});
  if (vokRoh?.vok) stand.vok = vokRoh.vok;    // sonst bleibt vok aus einem alten Stand (Version 1.x) erhalten
  for (const roh of texte) {
    try { const t = JSON.parse(roh); if (!Pruefung.pruefeText(t).length) { importRoh.push(roh); ALLE.push(t); bereite(t); } } catch (_) {}
  }
  if (!stand.text && stand.satz && EINGEBAUT.length) stand.pos[EINGEBAUT[0].id] = stand.satz;   // Stand aus Version 1.0 übernehmen
  waehleText(stand.text);
  geladen = true;

  sample = await use('sample');
  assets = await use('assets');
  if (sample) {
    grenzen = await sample.limits().catch(() => null);
    Werkstatt.init({ sample, grenzen, esc, $, melde, laden: () => werkstattStand ?? werkstattRoh, speichern: speichereWerkstatt, uebernehmen: uebernimm,
      speichereFotos, loescheFotos, zeigeFotos,
      // Hintergrund-Analyse nur in „Latein Satz für Satz“ (dort gibt es die Weitergabe an die Web App)
      hintergrund: kannPakete() ? { grund: () => (zugang ? '' : 'Lege zuerst in der Bibliothek unter „Offline-App“ ein Passwort fest – damit wird die Lektion für die Web App verschlüsselt.'), sende: sendeAuftrag } : null,
      zurBibliothek: text => { stand.tab = 'bibliothek'; speichereAlles(); render(); window.scrollTo(0, 0); if (text) showInfo(text, 8); } });
  }
  if (kannPakete()) {
    // Pakete für die Offline-App: fehlende nachholen (Seiten von vor 3.6, abgebrochenes Verschlüsseln)
    zugang = await Lager.lies('offlinezugang').catch(() => null);
    if (!(zugang?.passwort && zugang?.salz)) zugang = null;
    const da = await pakete().get().then(q => q.docs.map(d => d.id)).catch(() => []);
    paketZahl = da.length;
    const ids = importRoh.map(j => { try { return JSON.parse(j).id; } catch (_) { return null; } }).filter(Boolean);
    if (zugang && (ids.length !== da.length || ids.some(id => !da.includes(id)))) verpackeAlle().then(render).catch(() => {});
    use('mcp').then(m => { mcp = m; });
    ladeAuftraege();
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') ladeAuftraege(); });
  }
  render();
  if (KONFIG.webapp) holeLektionen(false);
}
starte();

// ───────────────────────────── Updates (siehe Skill app-update-iphone)
const versionEl = $('version');
versionEl.textContent = 'v' + APP_VERSION;
const updateEl = $('update');
let ausTimer = null, infoTimer = null;

function einblenden() {
  clearTimeout(ausTimer);
  updateEl.hidden = false; void updateEl.offsetWidth;
  updateEl.classList.add('an');
}
function ausblenden() {
  updateEl.classList.remove('an'); clearTimeout(ausTimer);
  ausTimer = setTimeout(() => { if (!updateEl.classList.contains('an')) updateEl.hidden = true; }, 380);
}
function bannerAnKante(ausloeser) {
  if (!ausloeser) { updateEl.classList.remove('unten'); return; }
  const r = ausloeser.getBoundingClientRect();
  updateEl.classList.toggle('unten', r.top + r.height / 2 > window.innerHeight / 2);
}
function showInfo(text, sekunden = 2, ausloeser = null) {
  updateEl.className = 'update info';
  bannerAnKante(ausloeser);
  $('update-text').textContent = text;
  $('update-go').hidden = true;
  einblenden();
  clearTimeout(infoTimer);
  if (sekunden) infoTimer = setTimeout(() => { if (updateEl.classList.contains('info')) ausblenden(); }, sekunden * 1000);
}
function zeigeBanner(text) {
  updateEl.className = 'update';
  bannerAnKante(null);
  $('update-text').textContent = text;
  $('update-go').hidden = false;
  einblenden();
}
updateEl.addEventListener('click', () => { if (updateEl.classList.contains('info')) ausblenden(); });
$('update-go').addEventListener('click', () => { speichereAlles(); location.reload(); });

let pruefeGerade = false, gemeldet = null;
const imArtefakt = IM_ARTEFAKT;
async function checkForUpdate(manual = false) {
  if (imArtefakt) { if (manual) showInfo('Version ' + APP_VERSION + ' – Aktualisierungen kommen in claude.ai von selbst', 4, versionEl); return; }
  if (pruefeGerade) return;
  if (!manual && document.visibilityState !== 'visible') return;
  if (!navigator.onLine) { if (manual) showInfo('Offline – Prüfung nicht möglich', 3, versionEl); return; }
  pruefeGerade = true;
  try {
    const res = await fetch('index.html', { cache: 'no-store' });
    if (!res.ok) return;
    const m = (await res.text()).match(/APP_VERSION = '([^']+)'/);
    if (m && m[1] !== APP_VERSION) announceUpdate(m[1], manual);
    else if (manual) showInfo('Version ' + APP_VERSION + ' ist aktuell', 4, versionEl);
  } catch (_) { if (manual) showInfo('Prüfung fehlgeschlagen', 3, versionEl); }
  finally { pruefeGerade = false; }
}
function announceUpdate(v, manual) {
  if (gemeldet === v && !manual) return;
  gemeldet = v;
  speichereAlles();
  zeigeBanner('Neue Version ' + v + ' ist da');
  const tippt = document.activeElement && document.activeElement.id === 'ueb';
  if (manual || !tippt) setTimeout(() => { speichereAlles(); location.reload(); }, manual ? 1500 : 3000);
}
window.addEventListener('pageshow', () => setTimeout(checkForUpdate, 800));
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkForUpdate(); });
versionEl.addEventListener('click', () => checkForUpdate(true));

{
  const GESEHEN = VORSATZ + 'gesehen';
  let vorher = null;
  try { vorher = localStorage.getItem(GESEHEN); } catch (_) {}
  if (vorher !== APP_VERSION) {
    try { localStorage.setItem(GESEHEN, APP_VERSION); } catch (_) {}
    if (vorher) setTimeout(() => showInfo('Version ' + APP_VERSION + ' ist geladen', 4), 400);
  }
}

if (!imArtefakt && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
