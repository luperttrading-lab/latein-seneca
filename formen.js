'use strict';
// Formentabellen: Deklination und Konjugation, aus der Wörterbuchzeile („murus, muri m.“,
// „munire, munio, munivi, munitum“) nach Regeln berechnet – offline, ohne Claude, für jede Lektion.
// Geprüft gegen das Lateinprogramm Collatinus (tests/formen_collatinus.py) und gegen handgetippte
// Muster aus der Schulgrammatik (tests/formen_test.mjs).
//
// Ergebnis von FORMEN.baue(lemma, bestimmung):
//   { kopf, art, hinweis, seiten: [{ gruppe, genus, tabellen: [{ titel, spalten, zeilen: [{ l, z: [Zelle] }] }] }] }
//   Zelle: { f: Form, m: Merkmale, vor, nach }  –  Merkmale: k Kasus, n Numerus, g Genus, p Person,
//   mo Modus, t Tempus, v Genus Verbi, nf Nominalform, dep Deponens.

const FORMEN = (() => {
  const KASUS = ['Nom.', 'Gen.', 'Dat.', 'Akk.', 'Abl.', 'Vok.'];
  const KASUS5 = KASUS.slice(0, 5);
  const PERS = [[1, 'Sg.'], [2, 'Sg.'], [3, 'Sg.'], [1, 'Pl.'], [2, 'Pl.'], [3, 'Pl.']];
  const GENUS = { m: 'maskulin', f: 'feminin', n: 'neutrum' };
  const S = s => s.split(' ');
  const Z = (f, m, x) => (f ? { f, m, ...(x || {}) } : null);

  // ───────── Vergleich: klein, ohne Längen, j→i, v→u, angeglichene Vorsilben gleich
  const ANGL = [[/^adp/, 'app'], [/^inp/, 'imp'], [/^inm/, 'imm'], [/^inl/, 'ill'], [/^inr/, 'irr'], [/^conp/, 'comp'],
    [/^conm/, 'comm'], [/^conl/, 'coll'], [/^conr/, 'corr'], [/^adc/, 'acc'], [/^adf/, 'aff'], [/^adg/, 'agg'],
    [/^adl/, 'all'], [/^adn/, 'ann'], [/^adr/, 'arr'], [/^ads/, 'ass'], [/^adt/, 'att'], [/^compreh/, 'compr'], [/^repreh/, 'repr']];
  function normal(w) {
    let s = String(w || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/j/g, 'i').replace(/v/g, 'u').replace(/\s+/g, ' ').trim();
    for (const [re, z] of ANGL) s = s.replace(re, z);
    return s;
  }

  // ───────── Wörterbuchzeile zerlegen
  function zerlege(l) {
    let s = String(l || '').replace(/\s*\+\s*-?(que|ne|ve)\b.*$/i, '');
    const notiz = (s.match(/\([^)]*\)/g) || []).join(' ');
    s = s.replace(/\([^)]*\)/g, ' ').replace(/\bGen\.\s*/g, '').replace(/\s+/g, ' ').trim().replace(/[,;]\s*$/, '');
    const teile = s.split(/\s*,\s*/).map(x => x.trim()).filter(Boolean);
    return { teile, notiz };
  }

  // ───────── Tabellen bauen
  const tabNomen = (sg, pl, kas = KASUS, titel) => ({
    titel, spalten: [sg && 'Singular', pl && 'Plural'].filter(Boolean),
    zeilen: kas.map((k, i) => ({ l: k, z: [sg && Z(sg[i], { k, n: 'Sg.' }), pl && Z(pl[i], { k, n: 'Pl.' })].filter(x => x !== undefined && x !== false) })),
  });
  // F = { m: { sg, pl }, f: …, n: … } – Spalten frei wählbar (für quis: m./f. zusammen)
  function tabGenera(F, kas, extra, spalten = [['m.', 'm'], ['f.', 'f'], ['n.', 'n']], titelZusatz = '') {
    return ['sg', 'pl'].filter(nu => spalten.some(([, g]) => F[g] && F[g][nu])).map(nu => ({
      titel: (nu === 'sg' ? 'Singular' : 'Plural') + titelZusatz,
      spalten: spalten.map(([t]) => t),
      zeilen: kas.map((k, i) => ({
        l: k,
        z: spalten.map(([, g]) => Z(F[g] && F[g][nu] && F[g][nu][i], { k, n: nu === 'sg' ? 'Sg.' : 'Pl.', ...(g.length === 1 ? { g } : {}), ...extra })),
      })),
    }));
  }

  // ───────── Substantive
  const KONS_AUSNAHME = new Set(['canis', 'iuvenis', 'senex', 'vates', 'panis', 'accipiter', 'sedes', 'parens']);
  const silben = w => (w.match(/(ae|au|oe|[aeiouy])/g) || []).length;
  function nomen(nom, gen, g) {
    const n = g === 'n';
    let art, sg, pl, st, hinweis = '';
    if (/arum$/.test(gen)) {                                  // Pluralwort a-Dekl.: divitiae, -arum
      st = gen.slice(0, -4); art = 'a-Deklination';
      pl = [st + 'ae', gen, st + 'is', st + 'as', st + 'is', st + 'ae'];
    } else if (/orum$/.test(gen)) {                           // Pluralwort o-Dekl.: castra, -orum
      st = gen.slice(0, -4); art = 'o-Deklination';
      pl = n ? [st + 'a', gen, st + 'is', st + 'a', st + 'is', st + 'a'] : [st + 'i', gen, st + 'is', st + 'os', st + 'is', st + 'i'];
    } else if (/ae$/.test(gen)) {
      st = gen.slice(0, -2); art = 'a-Deklination';
      sg = [nom, st + 'ae', st + 'ae', st + 'am', st + 'a', nom];
      pl = [st + 'ae', st + 'arum', st + 'is', st + 'as', st + 'is', st + 'ae'];
    } else if (/ei$/.test(gen) && /es$/.test(nom)) {
      st = nom.slice(0, -2); art = 'e-Deklination';
      sg = [nom, st + 'ei', st + 'ei', st + 'em', st + 'e', nom];
      pl = [st + 'es', st + 'erum', st + 'ebus', st + 'es', st + 'ebus', st + 'es'];
    } else if (/i$/.test(gen)) {
      st = gen.slice(0, -1); art = 'o-Deklination';
      if (n) {
        sg = [nom, st + 'i', st + 'o', nom, st + 'o', nom];
        pl = [st + 'a', st + 'orum', st + 'is', st + 'a', st + 'is', st + 'a'];
      } else {
        const voc = /ius$/.test(nom) ? nom.slice(0, -2) : /us$/.test(nom) ? nom.slice(0, -2) + 'e' : nom;
        sg = [nom, st + 'i', st + 'o', st + 'um', st + 'o', voc];
        pl = [st + 'i', st + 'orum', st + 'is', st + 'os', st + 'is', st + 'i'];
      }
    } else if (/us$/.test(gen) && /(us|u)$/.test(nom)) {
      st = gen.slice(0, -2); art = 'u-Deklination';
      if (/u$/.test(nom)) {
        sg = [nom, st + 'us', st + 'u', nom, st + 'u', nom];
        pl = [st + 'ua', st + 'uum', st + 'ibus', st + 'ua', st + 'ibus', st + 'ua'];
      } else {
        sg = [nom, st + 'us', st + 'ui', st + 'um', st + 'u', nom];
        pl = [st + 'us', st + 'uum', st + 'ibus', st + 'us', st + 'ibus', st + 'us'];
      }
    } else if (/is$/.test(gen)) {
      st = gen.slice(0, -2);
      const kl = nom.toLowerCase();
      let iSt = false;
      if (n && /(e|al|ar)$/.test(kl)) iSt = 'neutrum';
      else if (!n && /(is|es)$/.test(kl) && silben(kl) === silben(gen)) iSt = true;
      else if (!n && /[sx]$/.test(kl) && /[^aeiouy][^aeiouy]$/.test(st)) iSt = true;
      if (KONS_AUSNAHME.has(kl)) iSt = false;
      art = iSt ? '3. Deklination, i-Stamm (Gen. Pl. -ium)' : '3. Deklination, konsonantisch';
      hinweis = 'In der 3. Deklination folgt -um oder -ium einer Regel mit Ausnahmen – im Zweifel das Wörterbuch fragen.';
      sg = [nom, st + 'is', st + 'i', n ? nom : st + 'em', st + (iSt === 'neutrum' ? 'i' : 'e'), nom];
      pl = n ? [st + (iSt ? 'ia' : 'a'), st + (iSt ? 'ium' : 'um'), st + 'ibus', st + (iSt ? 'ia' : 'a'), st + 'ibus', st + (iSt ? 'ia' : 'a')]
        : [st + 'es', st + (iSt ? 'ium' : 'um'), st + 'ibus', st + 'es', st + 'ibus', st + 'es'];
    } else return null;
    return { art: `${art}${GENUS[g] ? ', ' + GENUS[g] : ''}`, hinweis, seiten: [{ gruppe: '', genus: '', tabellen: [tabNomen(sg, pl)] }] };
  }

  // ───────── Adjektive (auch Partizipien)
  const PRONADJ = new Set(['solus', 'totus', 'unus', 'ullus', 'nullus', 'alius', 'alter', 'uter', 'neuter']);
  function adjAO(m, f, n, nurPl) {
    const st = nurPl ? f.slice(0, -2) : f.slice(0, -1);
    const pron = PRONADJ.has(m);
    const gen = m === 'alius' ? 'alterius' : st + 'ius';
    const F = {
      m: { pl: [st + 'i', st + 'orum', st + 'is', st + 'os', st + 'is', st + 'i'] },
      f: { pl: [st + 'ae', st + 'arum', st + 'is', st + 'as', st + 'is', st + 'ae'] },
      n: { pl: [st + 'a', st + 'orum', st + 'is', st + 'a', st + 'is', st + 'a'] },
    };
    if (!nurPl) {
      F.m.sg = [m, pron ? gen : st + 'i', pron ? st + 'i' : st + 'o', st + 'um', st + 'o', /us$/.test(m) ? st + 'e' : m];
      F.f.sg = [f, pron ? gen : st + 'ae', pron ? st + 'i' : st + 'ae', st + 'am', st + 'a', f];
      F.n.sg = [n, pron ? gen : st + 'i', pron ? st + 'i' : st + 'o', n, st + 'o', n];
      if (pron) { F.m.sg[5] = F.f.sg[5] = F.n.sg[5] = null; }
    }
    return F;
  }
  // typ: 'i' (omnis), 'k' (vetus), 'komp' (maior), 'ppa' (vocans: Abl. -e, sonst wie i-Stamm)
  function adj3(mN, fN, nN, st, typ) {
    const ablI = typ === 'i', iPl = typ === 'i' || typ === 'ppa';
    const sg = nom => [nom, st + 'is', st + 'i', nom === nN && nN !== mN ? nN : st + 'em', st + (ablI ? 'i' : 'e'), nom];
    const sgN = [nN, st + 'is', st + 'i', nN, st + (ablI ? 'i' : 'e'), nN];
    const pl = [st + 'es', st + (iPl ? 'ium' : 'um'), st + 'ibus', st + 'es', st + 'ibus', st + 'es'];
    const a = iPl ? 'ia' : 'a';
    const plN = [st + a, st + (iPl ? 'ium' : 'um'), st + 'ibus', st + a, st + 'ibus', st + a];
    return { m: { sg: sg(mN), pl }, f: { sg: sg(fN), pl: [...pl] }, n: { sg: sgN, pl: plN } };
  }
  const KONS_ADJ = new Set(['vetus', 'pauper', 'dives', 'princeps', 'particeps', 'compos', 'memor', 'superstes', 'sospes', 'uber', 'degener']);

  function adjektiv(teile, notiz, best) {
    const t = teile.map(x => x.toLowerCase());
    // Steigerungsstufe aus der Notiz, wenn die Bestimmung sie nennt
    const sup = notiz.match(/Superlativ:\s*(\p{L}+)/u), komp = notiz.match(/Komparativ:\s*(\p{L}+)/u);
    if (sup && /Superl/i.test(best || '') && /us$/.test(sup[1])) {
      const x = sup[1].toLowerCase(), st = x.slice(0, -2);
      return { kopf: `${x}, -a, -um`, art: `Superlativ zu ${teile[0]} (a-/o-Deklination)`, F: adjAO(x, st + 'a', st + 'um') };
    }
    if (komp && /Kompar/i.test(best || '') && /ior$/.test(komp[1])) {
      const x = komp[1].toLowerCase();
      return { kopf: `${x}, ${x.slice(0, -3)}ius`, art: `Komparativ zu ${teile[0]} (3. Deklination)`, F: adj3(x, x, x.slice(0, -3) + 'ius', x, 'komp') };
    }
    if (t.length === 3) {
      const [m, f, n] = t;
      if (/i$/.test(m) && /ae$/.test(f) && /a$/.test(n)) return { art: 'a-/o-Deklination, nur Plural', F: adjAO(m, f, n, true) };
      if (/a$/.test(f) && /um$/.test(n)) return { art: PRONADJ.has(m) ? 'a-/o-Deklination, Gen. -ius, Dat. -i (wie unus)' : 'a-/o-Deklination (Adjektiv dreier Endungen)', F: adjAO(m, f, n) };
      if (/is$/.test(f) && /e$/.test(n)) return { art: '3. Deklination (Adjektiv dreier Endungen)', F: adj3(m, f, n, f.slice(0, -2), 'i') };
      return null;
    }
    if (t.length === 2) {
      const [a, b] = t;
      if (/is$/.test(a) && /e$/.test(b)) return { art: '3. Deklination (Adjektiv zweier Endungen)', F: adj3(a, a, b, a.slice(0, -2), 'i') };
      if (/ior$/.test(a) && /ius$/.test(b)) return { art: 'Komparativ (3. Deklination)', F: adj3(a, a, b, a, 'komp') };
      if (/is$/.test(b) && !/\s/.test(b)) {
        const typ = KONS_ADJ.has(a) ? 'k' : 'i';
        return { art: `3. Deklination (Adjektiv einer Endung${typ === 'k' ? ', konsonantisch' : ''})`, F: adj3(a, a, a, b.slice(0, -2), typ) };
      }
    }
    return null;
  }

  // ───────── Pronomen (feste Tabellen, 5 Kasus)
  const MF = [['m./f.', 'm'], ['n.', 'n']];
  const PRON = {
    is: { art: 'Demonstrativpronomen', F: { m: { sg: S('is eius ei eum eo'), pl: S('ei eorum eis eos eis') }, f: { sg: S('ea eius ei eam ea'), pl: S('eae earum eis eas eis') }, n: { sg: S('id eius ei id eo'), pl: S('ea eorum eis ea eis') } } },
    idem: { art: 'Demonstrativpronomen', F: { m: { sg: S('idem eiusdem eidem eundem eodem'), pl: S('eidem eorundem eisdem eosdem eisdem') }, f: { sg: S('eadem eiusdem eidem eandem eadem'), pl: S('eaedem earundem eisdem easdem eisdem') }, n: { sg: S('idem eiusdem eidem idem eodem'), pl: S('eadem eorundem eisdem eadem eisdem') } } },
    hic: { art: 'Demonstrativpronomen', F: { m: { sg: S('hic huius huic hunc hoc'), pl: S('hi horum his hos his') }, f: { sg: S('haec huius huic hanc hac'), pl: S('hae harum his has his') }, n: { sg: S('hoc huius huic hoc hoc'), pl: S('haec horum his haec his') } } },
    qui: { art: 'Relativpronomen (auch Fragepronomen adjektivisch)', F: { m: { sg: S('qui cuius cui quem quo'), pl: S('qui quorum quibus quos quibus') }, f: { sg: S('quae cuius cui quam qua'), pl: S('quae quarum quibus quas quibus') }, n: { sg: S('quod cuius cui quod quo'), pl: S('quae quorum quibus quae quibus') } } },
    quis: { art: 'Fragepronomen (substantivisch)', spalten: MF, F: { m: { sg: S('quis cuius cui quem quo'), pl: S('qui quorum quibus quos quibus') }, n: { sg: S('quid cuius cui quid quo'), pl: S('quae quorum quibus quae quibus') } } },
    aliquis: { art: 'Indefinitpronomen (substantivisch)', spalten: MF, F: { m: { sg: S('aliquis alicuius alicui aliquem aliquo'), pl: S('aliqui aliquorum aliquibus aliquos aliquibus') }, n: { sg: S('aliquid alicuius alicui aliquid aliquo'), pl: S('aliqua aliquorum aliquibus aliqua aliquibus') } } },
    aliqui: { art: 'Indefinitpronomen (adjektivisch)', F: { m: { sg: S('aliqui alicuius alicui aliquem aliquo'), pl: S('aliqui aliquorum aliquibus aliquos aliquibus') }, f: { sg: S('aliqua alicuius alicui aliquam aliqua'), pl: S('aliquae aliquarum aliquibus aliquas aliquibus') }, n: { sg: S('aliquod alicuius alicui aliquod aliquo'), pl: S('aliqua aliquorum aliquibus aliqua aliquibus') } } },
    quisque: { art: 'Indefinitpronomen („jeder“)', F: { m: { sg: S('quisque cuiusque cuique quemque quoque'), pl: S('quique quorumque quibusque quosque quibusque') }, f: { sg: S('quaeque cuiusque cuique quamque quaque'), pl: S('quaeque quarumque quibusque quasque quibusque') }, n: { sg: S('quidque cuiusque cuique quidque quoque'), pl: S('quaeque quorumque quibusque quaeque quibusque') } } },
  };
  for (const [k, st, n] of [['ille', 'ill', 'illud'], ['iste', 'ist', 'istud'], ['ipse', 'ips', 'ipsum']]) {
    PRON[k] = { art: 'Demonstrativpronomen', F: {
      m: { sg: [k, st + 'ius', st + 'i', st + 'um', st + 'o'], pl: [st + 'i', st + 'orum', st + 'is', st + 'os', st + 'is'] },
      f: { sg: [st + 'a', st + 'ius', st + 'i', st + 'am', st + 'a'], pl: [st + 'ae', st + 'arum', st + 'is', st + 'as', st + 'is'] },
      n: { sg: [n, st + 'ius', st + 'i', n, st + 'o'], pl: [st + 'a', st + 'orum', st + 'is', st + 'a', st + 'is'] } } };
  }
  const PERSPRON = {
    ego: { art: 'Personalpronomen (1. Person)', sg: S('ego mei mihi me me'), pl: S('nos nostrum nobis nos nobis') },
    tu: { art: 'Personalpronomen (2. Person)', sg: S('tu tui tibi te te'), pl: S('vos vestrum vobis vos vobis') },
    se: { art: 'Reflexivpronomen (3. Person, Sg. und Pl. gleich)', sg: ['', 'sui', 'sibi', 'se', 'se'] },
  };
  PERSPRON.nos = PERSPRON.ego; PERSPRON.vos = PERSPRON.tu; PERSPRON.sui = PERSPRON.se;

  // ───────── Verben
  const AKT6 = S('m s t mus tis nt'), PASS6 = S('r ris tur mur mini ntur');
  const E6 = (b, e) => e.map(x => b + x);
  const KI = { pk: S('iam ias iat iamus iatis iant'), pkp: S('iar iaris iatur iamur iamini iantur'), f: S('iam ies iet iemus ietis ient'), fp: S('iar ieris ietur iemur iemini ientur') };
  const KL = {
    a: { name: 'a-Konjugation', pi: S('o as at amus atis ant'), pk: S('em es et emus etis ent'), pip: S('or aris atur amur amini antur'), pkp: S('er eris etur emur emini entur'), ii: 'aba', f: S('abo abis abit abimus abitis abunt'), fp: S('abor aberis abitur abimur abimini abuntur'), inf: 'are', infp: 'ari', imp: ['a', 'ate'], ppa: 'ant', nd: 'and' },
    e: { name: 'e-Konjugation', pi: S('eo es et emus etis ent'), pk: S('eam eas eat eamus eatis eant'), pip: S('eor eris etur emur emini entur'), pkp: S('ear earis eatur eamur eamini eantur'), ii: 'eba', f: S('ebo ebis ebit ebimus ebitis ebunt'), fp: S('ebor eberis ebitur ebimur ebimini ebuntur'), inf: 'ere', infp: 'eri', imp: ['e', 'ete'], ppa: 'ent', nd: 'end' },
    k: { name: 'konsonantische Konjugation', pi: S('o is it imus itis unt'), pk: S('am as at amus atis ant'), pip: S('or eris itur imur imini untur'), pkp: S('ar aris atur amur amini antur'), ii: 'eba', f: S('am es et emus etis ent'), fp: S('ar eris etur emur emini entur'), inf: 'ere', infp: 'i', imp: ['e', 'ite'], ppa: 'ent', nd: 'end' },
    ki: { name: 'konsonantische Konjugation mit i-Erweiterung (wie capere)', pi: S('io is it imus itis iunt'), ...KI, pip: S('ior eris itur imur imini iuntur'), ii: 'ieba', inf: 'ere', infp: 'i', imp: ['e', 'ite'], ppa: 'ient', nd: 'iend' },
    i: { name: 'i-Konjugation', pi: S('io is it imus itis iunt'), ...KI, pip: S('ior iris itur imur imini iuntur'), ii: 'ieba', inf: 'ire', infp: 'iri', imp: ['i', 'ite'], ppa: 'ient', nd: 'iend' },
  };
  function regulaer(kl, b) {
    const K = KL[kl];
    return {
      pi: E6(b, K.pi), pk: E6(b, K.pk), pip: E6(b, K.pip), pkp: E6(b, K.pkp),
      ii: E6(b + K.ii, AKT6), iip: E6(b + K.ii, PASS6), ik: E6(b + K.inf, AKT6), ikp: E6(b + K.inf, PASS6),
      f: E6(b, K.f), fp: E6(b, K.fp), inf: b + K.inf, infp: b + K.infp,
      imp: [b + K.imp[0], b + K.imp[1]], impp: [b + K.inf, b + K.pip[4]],
      ppa: [b + K.ppa.slice(0, -1) + 's', b + K.ppa + 'is', b + K.ppa], nd: b + K.nd,
    };
  }
  const ESSE = { pi: S('sum es est sumus estis sunt'), pk: S('sim sis sit simus sitis sint'), ii: S('eram eras erat eramus eratis erant'), ik: S('essem esses esset essemus essetis essent'), f: S('ero eris erit erimus eritis erunt') };
  function perfekt(perf) {
    const st = perf.slice(0, -1), kurz = /ii$/.test(perf);
    const v = e => (kurz && e.startsWith('is') ? st + e.slice(1) : st + e);
    return { pi: S('i isti it imus istis erunt').map(v), pk: S('erim eris erit erimus eritis erint').map(v),
      qi: S('eram eras erat eramus eratis erant').map(v), qk: S('issem isses isset issemus issetis issent').map(v),
      f2: S('ero eris erit erimus eritis erint').map(v), inf: v('isse') };
  }
  function perfPass(ppp) {
    const pl = ppp.slice(0, -2) + 'i';
    const z = arr => arr.map((h, i) => (i < 3 ? ppp : pl) + ' ' + h);
    return { pi: z(ESSE.pi), pk: z(ESSE.pk), qi: z(ESSE.ii), qk: z(ESSE.ik), f2: z(ESSE.f) };
  }

  // Verbdaten → Seiten. G: [{ name, v, dep, praes:{ind,konj}, imperf, futI, perf, plusq, futII, imp }]
  const GRUPPEN = [['praes', 'Präsens', 'Präs.'], ['imperf', 'Imperfekt', 'Imperf.'], ['futI', 'Futur I', 'Fut. I'], ['perf', 'Perfekt', 'Perf.'], ['plusq', 'Plusquamperfekt', 'Plusqpf.'], ['futII', 'Futur II', 'Fut. II']];
  function seitenVerb(V, best) {
    const seiten = [];
    for (const [key, gruppe, t] of GRUPPEN) {
      for (const G of V.genera) {
        const x = G[key];
        if (!x) continue;
        const mm = { t, v: G.v, ...(G.dep ? { dep: true } : {}) };
        const cols = [x.ind && ['Indikativ', x.ind, 'Ind.'], x.konj && ['Konjunktiv', x.konj, 'Konj.']].filter(Boolean);
        const tabellen = [{ spalten: cols.map(c => c[0]), zeilen: PERS.map(([p, n], i) => ({ l: `${p}. ${n}`, z: cols.map(([, a, mo]) => Z(a[i], { p, n, mo, ...mm })) })) }];
        if (key === 'praes' && G.imp) tabellen.push({ titel: 'Imperativ', spalten: ['Form'], zeilen: [['Sg.', 0], ['Pl.', 1]].map(([n, i]) => ({ l: `2. ${n}`, z: [Z(G.imp[i], { p: 2, n, mo: 'Imp.', t: 'Präs.', v: G.v, ...(G.dep ? { dep: true } : {}) })] })) });
        seiten.push({ gruppe, genus: G.name, tabellen });
      }
    }
    // Nominalformen
    const N = V.nominal, tab = [];
    const ein = V.genera.length === 1;
    const infZ = (f, t, v) => Z(f, { nf: 'Inf.', t, v, ...(V.dep ? { dep: true } : {}) });
    const infZeilen = [['Präsens', 'Präs.'], ['Perfekt', 'Perf.'], ['Futur', 'Fut. I']].map(([l, t], i) => ({ l, z: ein ? [infZ(N.inf[i][0], t, V.genera[0].v)] : [infZ(N.inf[i][0], t, 'Akt.'), infZ(N.inf[i][1], t, 'Pass.')] }))
      .filter(r => r.z.some(Boolean));
    if (infZeilen.length) tab.push({ titel: 'Infinitive', spalten: ein ? ['Form'] : ['Aktiv', 'Passiv'], zeilen: infZeilen });
    const part = [];
    if (N.ppa) part.push({ l: 'PPA', z: [Z(N.ppa[0], { nf: 'PPA' }, { nach: ', ' + N.ppa[1] })] });
    if (N.ppp) part.push({ l: V.dep ? 'PPP (aktiv)' : 'PPP', z: [Z(N.ppp, { nf: 'PPP', ...(V.dep ? { dep: true } : {}) }, { nach: ', -a, -um' })] });
    if (N.pfa) part.push({ l: 'PFA', z: [Z(N.pfa, { nf: 'PFA' }, { nach: ', -a, -um' })] });
    if (part.length) tab.push({ titel: 'Partizipien', spalten: ['Form'], zeilen: part });
    if (N.nd) {
      tab.push({ titel: 'Gerundium', spalten: ['Form'], zeilen: [['Gen.', 'i'], ['Dat.', 'o'], ['Akk.', 'um'], ['Abl.', 'o']].map(([k, e]) => ({ l: k, z: [Z(N.nd + e, { nf: 'Gerundium', k }, k === 'Akk.' ? { vor: 'ad ' } : null)] })) });
      tab.push({ titel: 'Gerundivum', spalten: ['Form'], zeilen: [{ l: 'Nom.', z: [Z(N.nd + 'us', { nf: 'Gerundivum' }, { nach: ', -a, -um' })] }] });
    }
    // Steht im Satz ein Partizip oder Gerundivum: es durchdekliniert dazu
    const d = liesBestimmung(best);
    const dek = { PPA: N.ppa && adj3(N.ppa[0], N.ppa[0], N.ppa[0], N.ppa[2], 'ppa'), PPP: N.ppp && adjAO(N.ppp, N.ppp.slice(0, -2) + 'a', N.ppp.slice(0, -2) + 'um'),
      PFA: N.pfa && adjAO(N.pfa, N.pfa.slice(0, -2) + 'a', N.pfa.slice(0, -2) + 'um'), Gerundivum: N.nd && adjAO(N.nd + 'us', N.nd + 'a', N.nd + 'um') };
    if (d.nf && dek[d.nf]) tab.push(...tabGenera(dek[d.nf], KASUS, { nf: d.nf, ...(V.dep ? { dep: true } : {}) }, undefined, ` – ${d.nf} dekliniert`));
    if (tab.length) seiten.push({ gruppe: 'Nominalformen', genus: '', tabellen: tab });
    return seiten;
  }

  function verb(teile, notiz, best) {
    const t = teile.map(x => x.toLowerCase());
    const [inf, s1, p3, p4] = t;
    const nominal = { inf: [[], [], []] };
    let art, hinweis = '', genera, dep = false;
    const fam = (name, x, perf, extra = {}) => {
      const P = perf ? perfekt(perf) : null;
      return { name: '', v: 'Akt.', praes: { ind: x.pi, konj: x.pk }, imperf: { ind: x.ii, konj: x.ik }, futI: { ind: x.f },
        ...(P ? { perf: { ind: P.pi, konj: P.pk }, plusq: { ind: P.qi, konj: P.qk }, futII: { ind: P.f2 } } : {}), imp: x.imp, ...extra, _P: P };
    };
    if (/esse$/.test(inf) && /sum$/.test(s1) && inf !== 'posse') {
      const px = s1.slice(0, -3), pv = inf.slice(0, -4);
      const vor = w => (/^e/.test(w) ? pv : px) + w;
      const x = { pi: ESSE.pi.map(vor), pk: ESSE.pk.map(vor), ii: ESSE.ii.map(vor), ik: ESSE.ik.map(vor), f: ESSE.f.map(vor), imp: [vor('es'), vor('este')] };
      const G = fam('', x, p3);
      genera = [G]; art = 'unregelmäßig (wie esse)';
      nominal.inf = [[pv + 'esse'], [G._P && G._P.inf], [p3 && p3.slice(0, -2) + 'uturum esse']];
      if (p3) nominal.pfa = p3.slice(0, -2) + 'uturus';
    } else if (inf === 'posse') {
      const x = { pi: S('possum potes potest possumus potestis possunt'), pk: S('possim possis possit possimus possitis possint'), ii: S('poteram poteras poterat poteramus poteratis poterant'), ik: S('possem posses posset possemus possetis possent'), f: S('potero poteris poterit poterimus poteritis poterunt') };
      const G = fam('', x, p3 || 'potui'); delete G.imp;
      genera = [G]; art = 'unregelmäßig (pot- + esse)';
      nominal.inf = [['posse'], [G._P.inf], []];
    } else if (['velle', 'nolle', 'malle'].includes(inf)) {
      const W = {
        velle: { pi: 'volo vis vult volumus vultis volunt', pk: 'velim velis velit velimus velitis velint', st: 'vol', ik: 'vell', ppa: ['volens', 'volentis', 'volent'] },
        nolle: { pi: 'nolo non_vis non_vult nolumus non_vultis nolunt', pk: 'nolim nolis nolit nolimus nolitis nolint', st: 'nol', ik: 'noll', ppa: ['nolens', 'nolentis', 'nolent'], imp: ['noli', 'nolite'] },
        malle: { pi: 'malo mavis mavult malumus mavultis malunt', pk: 'malim malis malit malimus malitis malint', st: 'mal', ik: 'mall' },
      }[inf];
      const x = { pi: S(W.pi).map(w => w.replace('_', ' ')), pk: S(W.pk), ii: E6(W.st + 'eba', AKT6), ik: E6(W.ik + 'e', AKT6), f: E6(W.st, S('am es et emus etis ent')), imp: W.imp };
      const G = fam('', x, p3); if (!W.imp) delete G.imp;
      genera = [G]; art = 'unregelmäßig (velle, nolle, malle)';
      nominal.inf = [[inf], [G._P && G._P.inf], []];
      if (W.ppa) nominal.ppa = W.ppa;
    } else if (/ire$/.test(inf) && /eo$/.test(s1)) {
      const px = s1.slice(0, -2);
      const x = { pi: S('eo is it imus itis eunt').map(w => px + w), pk: S('eam eas eat eamus eatis eant').map(w => px + w), ii: E6(px + 'iba', AKT6), ik: E6(px + 'ire', AKT6),
        f: S('ibo ibis ibit ibimus ibitis ibunt').map(w => px + w), imp: [px + 'i', px + 'ite'] };
      const G = fam('', x, p3);
      genera = [G]; art = 'unregelmäßig (wie ire)';
      hinweis = 'Ein Passiv haben nur manche Komposita (z. B. adire, transire) – hier nicht gezeigt.';
      const pfa = p4 && /um$/.test(p4) ? p4.replace(/(urum|um)$/, 'urus') : null;
      nominal.inf = [[px + 'ire'], [G._P && G._P.inf], [pfa && pfa.slice(0, -2) + 'um esse']];
      nominal.ppa = [px + 'iens', px + 'euntis', px + 'eunt']; nominal.nd = px + 'eund'; nominal.pfa = pfa;
    } else if (inf === 'fieri' && s1 === 'fio') {
      const x = { pi: S('fio fis fit fimus fitis fiunt'), pk: E6('fi', S('am as at amus atis ant')), ii: E6('fieba', AKT6), ik: E6('fiere', AKT6), f: E6('fi', S('am es et emus etis ent')), imp: ['fi', 'fite'] };
      const ppp = (p3 || 'factus sum').replace(/\s+sum$/, '');
      const PP = perfPass(ppp);
      genera = [{ name: '', v: '', praes: { ind: x.pi, konj: x.pk }, imperf: { ind: x.ii, konj: x.ik }, futI: { ind: x.f }, perf: { ind: PP.pi, konj: PP.pk }, plusq: { ind: PP.qi, konj: PP.qk }, futII: { ind: PP.f2 }, imp: x.imp }];
      art = 'unregelmäßig (Passiv-Ersatz zu facere)';
      hinweis = 'fieri heißt „werden, geschehen, gemacht werden“; die Formen sehen aktiv aus.';
      nominal.inf = [['fieri'], [ppp.slice(0, -2) + 'um esse'], []]; nominal.ppp = ppp;
    } else {
      dep = /or$/.test(s1) || /deponens/i.test(notiz);
      let kl, b;
      if (dep) {
        if (/ari$/.test(inf)) { kl = 'a'; b = inf.slice(0, -3); }
        else if (/eor$/.test(s1)) { kl = 'e'; b = s1.slice(0, -3); }
        else if (/iri$/.test(inf)) { kl = 'i'; b = s1.slice(0, -3); }
        else if (/ior$/.test(s1)) { kl = 'ki'; b = s1.slice(0, -3); }
        else if (/or$/.test(s1)) { kl = 'k'; b = s1.slice(0, -2); }
        else return null;
      } else if (/ferre$/.test(inf) && /fero$/.test(s1)) { kl = 'k'; b = s1.slice(0, -1); }
      else if (/are$/.test(inf) && /o$/.test(s1)) { kl = 'a'; b = inf.slice(0, -3); }
      else if (/ire$/.test(inf) && /io$/.test(s1)) { kl = 'i'; b = s1.slice(0, -2); }
      else if (/ere$/.test(inf) && /eo$/.test(s1)) { kl = 'e'; b = inf.slice(0, -3); }
      else if (/ere$/.test(inf) && /io$/.test(s1)) { kl = 'ki'; b = s1.slice(0, -2); }
      else if (/ere$/.test(inf) && /o$/.test(s1)) { kl = 'k'; b = s1.slice(0, -1); }
      else return null;
      const r = regulaer(kl, b);
      if (/ferre$/.test(inf)) {   // ferre: athematische Formen
        r.pi[1] = b + 's'; r.pi[2] = b + 't'; r.pi[4] = b + 'tis'; r.pip[1] = b + 'ris'; r.pip[2] = b + 'tur';
        r.ik = E6(b + 're', AKT6); r.ikp = E6(b + 're', PASS6); r.inf = b + 're'; r.infp = b + 'ri'; r.imp = [b, b + 'te'];
        art = 'unregelmäßig (wie ferre)';
      } else art = KL[kl].name;
      if (kl === 'k' && /^(dic|duc|fac)$|duc$/.test(b)) r.imp[0] = b;
      if (dep) {
        art += ', Deponens';
        hinweis = 'Deponens: passive Formen, aktive Bedeutung.';
        const ppp = p3 ? p3.replace(/\s+sum$/, '') : null;
        const PP = ppp && perfPass(ppp);
        genera = [{ name: '', v: 'Pass.', dep: true, praes: { ind: r.pip, konj: r.pkp }, imperf: { ind: r.iip, konj: r.ikp }, futI: { ind: r.fp },
          ...(PP ? { perf: { ind: PP.pi, konj: PP.pk }, plusq: { ind: PP.qi, konj: PP.qk }, futII: { ind: PP.f2 } } : {}), imp: r.impp }];
        const pfa = ppp && ppp.slice(0, -2) + 'urus';
        nominal.inf = [[r.infp], [ppp && ppp.slice(0, -2) + 'um esse'], [pfa && pfa.slice(0, -2) + 'um esse']];
        Object.assign(nominal, { ppa: r.ppa, ppp, pfa, nd: r.nd });
      } else {
        const P = p3 ? perfekt(p3) : null;
        let ppp = null, pfa = null;
        if (p4) {
          if (/urum$/.test(p4)) pfa = p4.slice(0, -2) + 'us';
          else if (/um$/.test(p4)) ppp = p4.slice(0, -2) + 'us';
          else if (/us$/.test(p4)) ppp = p4;
        }
        if (ppp) pfa = ppp.slice(0, -2) + 'urus';
        const akt = { name: 'Aktiv', v: 'Akt.', praes: { ind: r.pi, konj: r.pk }, imperf: { ind: r.ii, konj: r.ik }, futI: { ind: r.f },
          ...(P ? { perf: { ind: P.pi, konj: P.pk }, plusq: { ind: P.qi, konj: P.qk }, futII: { ind: P.f2 } } : {}), imp: r.imp };
        genera = [akt];
        if (ppp) {
          const PP = perfPass(ppp);
          genera.push({ name: 'Passiv', v: 'Pass.', praes: { ind: r.pip, konj: r.pkp }, imperf: { ind: r.iip, konj: r.ikp }, futI: { ind: r.fp },
            perf: { ind: PP.pi, konj: PP.pk }, plusq: { ind: PP.qi, konj: PP.qk }, futII: { ind: PP.f2 } });
        } else {
          hinweis = 'Ohne PPP in der Wörterbuchzeile kein persönliches Passiv – meist ein intransitives Verb.';
          genera[0].name = '';
        }
        const sup = ppp && ppp.slice(0, -2) + 'um';
        nominal.inf = [[r.inf, ppp && r.infp], [P && P.inf, sup && sup + ' esse'], [pfa && pfa.slice(0, -2) + 'um esse', sup && sup + ' iri']];
        Object.assign(nominal, { ppa: r.ppa, ppp, pfa, nd: r.nd });
      }
    }
    for (const G of genera) delete G._P;
    // nur eine Genus-Spalte bei den Infinitiven: erstes Feld nehmen
    if (genera.length === 1) nominal.inf = nominal.inf.map(x => [x[0]]);
    const V = { genera, nominal, dep };
    return { art, hinweis, seiten: seitenVerb(V, best) };
  }

  // ───────── Bestimmung („Abl. Pl.“, „3. Sg. Konj. Präs. Pass.“) lesen
  function liesBestimmung(f) {
    const d = {};
    const s = String(f || '').replace(/\([^)]*\)/g, ' ');
    let m;
    if ((m = s.match(/\b([123])\.\s*(Sg|Pl)\./))) { d.p = +m[1]; d.n = m[2] + '.'; }
    else if ((m = s.match(/\b(Sg|Pl)\./))) d.n = m[1] + '.';
    if ((m = s.match(/\b(Nom|Gen|Dat|Akk|Abl|Vok)\./))) d.k = m[1] + '.';
    if ((m = s.match(/\b(?:Sg|Pl)\.\s*(m|f|n)\.(?!\p{L})/u))) d.g = m[1];
    if (/\bInd\./.test(s)) d.mo = 'Ind.'; else if (/\bKonj\./.test(s)) d.mo = 'Konj.'; else if (/\bImp\.|Imperativ/.test(s)) d.mo = 'Imp.';
    if (/Gerundiv(?!um)/.test(s) || /Gerundivum/.test(s)) d.nf = 'Gerundivum';
    else if (/Gerundium/.test(s)) d.nf = 'Gerundium';
    else if (/\bPPA\b|Part\.\s*Präs/.test(s)) d.nf = 'PPA';
    else if (/\bPFA\b|Part\.\s*Fut/.test(s)) d.nf = 'PFA';
    else if (/\bPPP\b|Part\.\s*Perf/.test(s)) d.nf = 'PPP';
    else if (/\bInf\./.test(s)) d.nf = 'Inf.';
    if (!d.nf || d.nf === 'Inf.') {
      if (/Plusq|Plqpf|Plusquamperf/.test(s)) d.t = 'Plusqpf.';
      else if (/Fut\.\s*(II|2)|Futur\s*II/.test(s)) d.t = 'Fut. II';
      else if (/Fut\.|Futur/.test(s)) d.t = 'Fut. I';
      else if (/Imperf\.|Impf\.|Imperfekt/.test(s)) d.t = 'Imperf.';
      else if (/Perf\.|Perfekt/.test(s)) d.t = 'Perf.';
      else if (/Präs\.|Präsens/.test(s)) d.t = 'Präs.';
      if (/\bPass\./.test(s)) d.v = 'Pass.'; else if (/\bAkt\./.test(s)) d.v = 'Akt.';
    }
    return d;
  }

  // ───────── Hauptfunktion
  function baue(l, best) {
    const { teile, notiz } = zerlege(l);
    if (!teile.length || /adverb|präp|konjunktion|subjunktion|interjektion|negation|partikel/i.test(notiz)) return null;
    const erst = teile[0].toLowerCase();
    let e = null;
    if (PERSPRON[erst]) {
      const P = PERSPRON[erst];
      e = { art: P.art, seiten: [{ gruppe: '', genus: '', tabellen: [tabNomen(P.sg, P.pl, KASUS5)] }] };
    } else if (PRON[erst]) {
      const P = PRON[erst];
      e = { art: P.art, seiten: [{ gruppe: '', genus: '', tabellen: tabGenera(P.F, KASUS5, {}, P.spalten) }] };
    } else if (teile.length >= 2 && /(o|or|sum)$/i.test(teile[1]) && /(re|ri|i|sse|lle)$/i.test(teile[0])) {
      e = verb(teile, notiz, best);
    } else {
      const last = teile[teile.length - 1];
      const gm = last.match(/^(\S+)\s+(m|f|n)\.?(?:\s*\/\s*(?:m|f|n)\.?)?(?:\s+Pl\.?)?$/);
      if (gm && teile.length === 2) e = nomen(teile[0], gm[1], gm[2]);
      else {
        const a = adjektiv(teile, notiz, best);
        if (a) e = { kopf: a.kopf, art: a.art, seiten: [{ gruppe: '', genus: '', tabellen: tabGenera(a.F, KASUS) }] };
      }
    }
    if (!e || !e.seiten.length) return null;
    e.kopf = e.kopf || teile.join(', ');
    e.hinweis = e.hinweis || '';
    return e;
  }

  // Zellen markieren, die zur Form im Satz passen: „treffer“ (passt zur Bestimmung), „gleich“ (gleich lautend).
  // Gibt den Index der ersten Seite mit Treffer zurück (oder -1).
  function markiere(e, form, best) {
    const d = liesBestimmung(best);
    const ziel = normal(form), ohne = ziel.replace(/(que|ne|ue)$/, '');
    const passt = m => {
      if ((d.nf || '') !== (m.nf || '')) return false;
      for (const k of ['k', 'n', 'g', 'p', 'mo', 't']) if (d[k] && m[k] && d[k] !== m[k]) return false;
      if (d.v && m.v && !m.dep && d.v !== m.v) return false;
      return true;
    };
    const alle = [];
    e.seiten.forEach((s, si) => s.tabellen.forEach(tb => tb.zeilen.forEach(z => z.z.forEach(c => {
      if (!c) return;
      delete c.mark;
      const w = normal(c.f);
      if (w === ziel || w === ohne || w.split(' ')[0] === ziel) alle.push([c, si]);
    }))));
    const treffer = alle.filter(([c]) => passt(c.m));
    const haupt = treffer.length ? treffer : alle;
    for (const [c] of alle) c.mark = haupt.some(([x]) => x === c) ? 'treffer' : 'gleich';
    return haupt.length ? haupt[0][1] : -1;
  }

  return { baue, markiere, normal, liesBestimmung, zerlege };
})();
if (typeof module !== 'undefined') module.exports = FORMEN;
