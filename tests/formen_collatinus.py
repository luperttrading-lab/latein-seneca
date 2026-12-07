"""Prüft die Formentabellen (formen.js) gegen Collatinus – unabhängig gebaut, eigenes Lexikon und eigene Modelle.

Jede Einzelwortform jeder Tabelle muss Collatinus mit genau dieser Bestimmung bekannt sein.
Einrichtung (einmalig, außerhalb des Repos):
    python3 -m venv /tmp/pc && /tmp/pc/bin/pip install pycollatinus
    sed -i 's/from collections import OrderedDict, Callable/from collections import OrderedDict\\nfrom collections.abc import Callable/' \\
        /tmp/pc/lib/python3*/site-packages/pycollatinus/util.py
Aufruf:  /tmp/pc/bin/python -W ignore tests/formen_collatinus.py
"""
import json, subprocess, sys, unicodedata, re, collections
from pycollatinus import Lemmatiseur

KASUS = {'Nom.': 'nominatif', 'Gen.': 'génitif', 'Dat.': 'datif', 'Akk.': 'accusatif', 'Abl.': 'ablatif', 'Vok.': 'vocatif'}
NUM = {'Sg.': 'singulier', 'Pl.': 'pluriel'}
GEN = {'m': 'masculin', 'f': 'féminin', 'n': 'neutre'}
PERS = {1: '1ère', 2: '2ème', 3: '3ème'}
MODUS = {'Ind.': 'indicatif', 'Konj.': 'subjonctif', 'Imp.': 'impératif'}
TEMPUS = {'Präs.': 'présent', 'Imperf.': 'imparfait', 'Fut. I': 'futur', 'Perf.': 'parfait', 'Plusqpf.': 'PQP', 'Fut. II': 'futur antérieur'}
PART = {'PPA': 'participe présent actif', 'PPP': 'participe parfait passif', 'PFA': 'participe futur actif', 'Gerundivum': 'adjectif verbal'}


def erwartet(m):
    """Collatinus-Bestimmungen, die zu den Merkmalen passen (mehrere, wo Collatinus anders einteilt)."""
    v = 'passif' if m.get('v') == 'Pass.' else 'actif'
    if m.get('dep'):          # Collatinus führt Deponentien als aktiv
        v = 'actif'
    nf = m.get('nf')
    if nf == 'Inf.':
        return {f"infinitif {TEMPUS[m['t']]} {v}"}
    if nf == 'Gerundium':
        return {f"gérondif {KASUS[m['k']]}"}
    if nf in PART:
        p = {PART[nf], 'participe parfait actif'} if nf == 'PPP' and m.get('dep') else {PART[nf]}
        if 'k' in m:
            return {f"{KASUS[m['k']]} {GEN[m['g']]} {NUM[m['n']]} {x}" for x in p}
        return {f"nominatif masculin singulier {x}" for x in p}
    if 'p' in m:
        return {f"{PERS[m['p']]} {NUM[m['n']]} {MODUS[m['mo']]} {TEMPUS[m['t']]} {x}" for x in ([v] if m.get('v') else ['actif', 'passif'])}
    if 'k' in m:
        if 'g' in m:
            return {f"{KASUS[m['k']]} {GEN[m['g']]} {NUM[m['n']]}"}
        # Substantiv; bei Pronomen ohne Genusspalte (m./f.) nimmt Collatinus das Genus mit
        return {f"{KASUS[m['k']]} {NUM[m['n']]}"} | {f"{KASUS[m['k']]} {g} {NUM[m['n']]}" for g in ('masculin', 'féminin')}
    return set()


# Formen, die in Collatinus fehlen, aber in der Schulgrammatik stehen (geprüft: Rubenbauer/Hofmann, Bayer/Lindauer)
LUECKEN = {('ferre', 'ferris'), ('auferre', 'auferris'), ('fieri', 'fieri'), ('idem', 'eorundem'), ('idem', 'earundem'),
           ('aliqui', 'aliqua'), ('aliquis', 'aliqua'), ('cornu', 'cornu'),
           ('vereri', 'verendus')}  # verendus führt Collatinus als eigenes Adjektiv
ZUSATZ_LEMMA = {'ego': {'nos'}, 'tu': {'vos'}, 'nos': {'ego'}, 'vos': {'tu'}}


# Angleichung der Vorsilben (adp = app …): Collatinus führt manche Verben nur unter einer Schreibung
ANGL = [('adp', 'app'), ('inp', 'imp'), ('inm', 'imm'), ('inl', 'ill'), ('conp', 'comp'), ('conl', 'coll'), ('compreh', 'compr')]


def normal(w):
    w = unicodedata.normalize('NFD', w.lower())
    w = ''.join(c for c in w if not unicodedata.combining(c)).replace('j', 'i').replace('v', 'u')
    for a, b in ANGL:
        if w.startswith(a):
            w = b + w[len(a):]
    return w


def varianten(w):
    w = normal(w)
    aus = {w}
    for a, b in ANGL:
        if w.startswith(b):
            aus.add(a + w[len(b):])
    if w.startswith('compr'):
        aus.add('compreh' + w[5:])
    return aus


def main():
    dump = json.loads(subprocess.run(['node', 'tests/formen_dump.mjs'], capture_output=True, text=True, check=True).stdout)
    lem = Lemmatiseur()
    fehler, unbekannt, gepr = [], [], 0
    for e in dump:
        if e.get('ohne'):
            continue
        kandidaten = {normal(w) for w in re.findall(r'[A-Za-z]+', e['l'])} | {normal(w) for w in ZUSATZ_LEMMA.get(e['teile'][0], set())}
        kandidaten |= {k[:-1] + 'us' for k in kandidaten if k.endswith('i')} | {k[:-1] for k in kandidaten if k.endswith('or')}
        nom_m = normal(e['teile'][0])
        erkannt = False
        eigene = []
        for c in e['zellen']:
            if ' ' in c['f']:
                continue          # zusammengesetzte Formen (munitus est) prüft Collatinus nicht
            soll = erwartet(c['m'])
            if not soll:
                continue
            gepr += 1
            ana = [a for v in varianten(c['f']) for a in lem.lemmatise(v)]
            passend = [a for a in ana if normal(re.sub(r'\d', '', a['lemma'])) in kandidaten]
            if passend:
                erkannt = True
            soll |= {x + ' comparatif' for x in soll} | {x + ' superlatif' for x in soll}
            if (e['teile'][0], c['f']) in LUECKEN:
                continue
            # Adjektive einer Endung (felix): Collatinus führt das Neutrum im Nom./Akk./Vok. Sg. nicht
            m = c['m']
            if m.get('g') == 'n' and m.get('n') == 'Sg.' and m.get('k') in ('Nom.', 'Akk.', 'Vok.') and normal(c['f']) == nom_m and not m.get('nf'):
                continue
            if not any(a['morph'] in soll for a in passend):
                eigene.append((c['f'], sorted(soll)[0], sorted({a['morph'] for a in passend})[:4]))
        if not erkannt:
            unbekannt.append(e['l'])
        else:
            fehler += [(e['l'], *x) for x in eigene]
    print(f'{gepr} Formen geprüft, {len(dump)} Lemmata, Collatinus unbekannt: {len(unbekannt)}')
    for l in unbekannt:
        print('  unbekannt:', l)
    for f in fehler:
        print('  ABWEICHUNG', f)
    sys.exit(1 if fehler else 0)


main()
