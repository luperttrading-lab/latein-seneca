// scan.js – Buchseite aus einem Foto begradigen und gleichmäßig ausleuchten.
// ERZEUGT von tools/baue_scan.mjs aus kern/ und tools/scan-huelle.js (Repo luperttrading-lab/Latein-satz).
// Nicht von Hand ändern, sondern dort ändern und neu bauen.
//
//   const blob = await Scan.begradige(datei);        // datei: File oder Blob (JPEG, PNG, auch aus der Zwischenablage)
//   Scan.letzte                                      // Diagnose des letzten Laufs: Zeiten, Zeilen, Brennweite
//
// begradige() wirft, wenn keine Seite erkannt wird (zu wenig Text) oder das Zeitlimit abläuft. Die aufrufende App
// nimmt dann das Foto unverändert. Gerechnet wird in einem Web Worker (blob:-URL); wo das nicht geht, im Hauptfaden.
(function (wurzel) {
  'use strict';

  // Der ganze Rechenkern in einer Funktion ohne Bezug nach außen: so läuft er hier und, über toString(), im Worker.
  function kern() {
    'use strict';
    // ───── kern/modell.js
    // Flächenmodell und Ausgleichsrechnung.
    //
    // Kamera: Lochkamera mit Brennweite f (Pixel) und Hauptpunkt (cx, cy), Blick entlang +z, x rechts, y unten.
    // Seite: Zylinder. Im Seitensystem läuft a quer zur Mantellinie (Bogenlänge), b entlang der Mantellinie.
    //   Profil: Neigungswinkel θ(a), stückweise linear über K Stützstellen;  X(a) = ∫cos θ,  Z(a) = ∫sin θ.
    //   Raumpunkt:  S(a,b) = T + R · (X(a), b, Z(a)).   T liegt fest auf dem Sehstrahl durch den Schwerpunkt der
    //   Messpunkte im Abstand 1 (legt Maßstab und Nullpunkt fest), R ist die Lage (3 Drehwinkel).
    //   Die Druckzeilen dürfen um α gegen den Zylinder verdreht sein: (u,v) = Drehung(−α)·(a,b).
    // Unbekannte: 3 Drehwinkel, α, K Profilwerte; wahlweise Brennweite (ln f/f0) und Hauptpunkt, wenn das Foto keine
    // Angaben mitbringt oder beschnitten ist. Die Seitenkoordinaten jedes Messpunkts folgen aus dem Schnitt
    // seines Sehstrahls mit der Fläche, sie sind keine eigenen Unbekannten.

    const M = 384; // Stützpunkte der Profiltabelle
    const AUS = 1.4; // Auslauflänge der Krümmung jenseits des Textes, in Stützabständen

    function dreh(w) { // Drehvektor → Matrix (Rodrigues), zeilenweise
      const t = Math.hypot(w[0], w[1], w[2]);
      if (t < 1e-12) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
      const x = w[0] / t, y = w[1] / t, z = w[2] / t, c = Math.cos(t), s = Math.sin(t), C = 1 - c;
      return [c + x * x * C, x * y * C - z * s, x * z * C + y * s, y * x * C + z * s, c + y * y * C, y * z * C - x * s, z * x * C - y * s, z * y * C + x * s, c + z * z * C];
    }
    function mal(A, B) {
      const C = new Array(9);
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j];
      return C;
    }

    /**
     * @param par  [w0,w1,w2, alpha, c_0..c_{K-1}, ln(f/f0), dcx, dcy]
     * @param cfg  {f0, cx, cy, kante (lange Bildkante), p0:[x,y] Schwerpunkt der Messpunkte, R0:[9], a0, da, K}
     */
    function baueModell(par, cfg) {
      const { a0, da, K } = cfg;
      const f = cfg.f0 * Math.exp(par[4 + K] || 0);
      const cx = cfg.cx + (par[5 + K] || 0) * cfg.kante, cy = cfg.cy + (par[6 + K] || 0) * cfg.kante; // Hauptpunkt, Versatz in Anteilen der langen Bildkante
      const T = [(cfg.p0[0] - cx) / f, (cfg.p0[1] - cy) / f, 1]; { const l = Math.hypot(T[0], T[1], T[2]); T[0] /= l; T[1] /= l; T[2] /= l; }
      const R = mal(cfg.R0, dreh(par));
      const alpha = par[3], ca = Math.cos(alpha), sa = Math.sin(alpha);
      const c = par.subarray ? par.subarray(4, 4 + K) : par.slice(4, 4 + K);
      const theta = (a) => {
        const t = (a - a0) / da;
        // außerhalb der Stützstellen läuft die Krümmung des letzten Stücks aus (Vorgabe: halbiert je Stützabstand)
        if (t <= 0) return c[0] + (K > 2 ? (c[0] - c[1]) * AUS * (1 - Math.exp(t / AUS)) : 0);
        if (t >= K - 1) return c[K - 1] + (K > 2 ? (c[K - 1] - c[K - 2]) * AUS * (1 - Math.exp(-(t - K + 1) / AUS)) : 0);
        const i = Math.floor(t), g = t - i;
        return c[i] + g * (c[i + 1] - c[i]);
      };
      // Tabelle über [tA, tB], reichlich über die Stützstellen hinaus
      const spann = da * (K - 1), tA = Math.min(a0 - 0.6 * spann, -0.2), tB = Math.max(a0 + 1.6 * spann, 0.2), dt = (tB - tA) / (M - 1);
      const th0 = theta(0);
      const tabT = new Float64Array(M), tabX = new Float64Array(M), tabZ = new Float64Array(M);
      for (let i = 0; i < M; i++) tabT[i] = theta(tA + i * dt) - th0;
      for (let i = 1; i < M; i++) {
        // Mittelpunktregel, dieselbe wie unten in profil(): so bleibt das Profil an den Tabellenstellen stetig
        const tm = 0.5 * (tabT[i - 1] + tabT[i]);
        tabX[i] = tabX[i - 1] + dt * Math.cos(tm);
        tabZ[i] = tabZ[i - 1] + dt * Math.sin(tm);
      }
      const i0 = -tA / dt, j0 = Math.floor(i0), g0 = i0 - j0;
      const X0 = tabX[j0] + g0 * (tabX[j0 + 1] - tabX[j0]), Z0 = tabZ[j0] + g0 * (tabZ[j0 + 1] - tabZ[j0]);
      for (let i = 0; i < M; i++) { tabX[i] -= X0; tabZ[i] -= Z0; }
      const profil = (a, aus) => { // X, Z, θ an der Stelle a; außerhalb der Tabelle gerade fortgesetzt
        let t = (a - tA) / dt;
        if (t <= 0) { aus[2] = tabT[0]; aus[0] = tabX[0] + (a - tA) * Math.cos(tabT[0]); aus[1] = tabZ[0] + (a - tA) * Math.sin(tabT[0]); return; }
        if (t >= M - 1) { aus[2] = tabT[M - 1]; aus[0] = tabX[M - 1] + (a - tB) * Math.cos(tabT[M - 1]); aus[1] = tabZ[M - 1] + (a - tB) * Math.sin(tabT[M - 1]); return; }
        const i = Math.floor(t), g = t - i;
        aus[2] = tabT[i] + g * (tabT[i + 1] - tabT[i]);
        // von der Stützstelle aus mit dem Winkel in der Mitte des Wegs weitergehen
        const h = g * dt, tm = tabT[i] + 0.5 * g * (tabT[i + 1] - tabT[i]);
        aus[0] = tabX[i] + h * Math.cos(tm); aus[1] = tabZ[i] + h * Math.sin(tm);
      };
      // Kamerapunkt im Seitensystem: o = Rᵀ(−T)
      const ox = -(R[0] * T[0] + R[3] * T[1] + R[6] * T[2]), oy = -(R[1] * T[0] + R[4] * T[1] + R[7] * T[2]), oz = -(R[2] * T[0] + R[5] * T[1] + R[8] * T[2]);
      const pr = [0, 0, 0];

      // Bildpunkt → Seite: aus = [u, v, Tiefe]
      function rueck(x, y, aus) {
        const rx = (x - cx) / f, ry = (y - cy) / f;
        const dx = R[0] * rx + R[3] * ry + R[6], dy = R[1] * rx + R[4] * ry + R[7], dz = R[2] * rx + R[5] * ry + R[8];
        let a = Math.abs(dz) > 1e-9 ? ox - oz / dz * dx : 0;
        if (a < tA) a = tA; else if (a > tB) a = tB;
        for (let it = 0; it < 12; it++) {
          profil(a, pr);
          const F = (pr[0] - ox) * dz - (pr[1] - oz) * dx, dF = Math.cos(pr[2]) * dz - Math.sin(pr[2]) * dx;
          if (Math.abs(dF) < 1e-12) break;
          let schritt = F / dF;
          if (schritt > 0.3) schritt = 0.3; else if (schritt < -0.3) schritt = -0.3;
          a -= schritt;
          if (Math.abs(schritt) < 1e-10) break;
        }
        profil(a, pr);
        const t = ((pr[0] - ox) * dx + (pr[1] - oz) * dz) / (dx * dx + dz * dz), b = oy + t * dy;
        aus[0] = ca * a + sa * b; aus[1] = -sa * a + ca * b; aus[2] = t;
        return aus;
      }
      // Seite → Bildpunkt: aus = [x, y, Tiefe]
      function vor(u, v, aus) {
        const a = ca * u - sa * v, b = sa * u + ca * v;
        profil(a, pr);
        const X = T[0] + R[0] * pr[0] + R[1] * b + R[2] * pr[1], Y = T[1] + R[3] * pr[0] + R[4] * b + R[5] * pr[1], Z = T[2] + R[6] * pr[0] + R[7] * b + R[8] * pr[1];
        aus[0] = cx + f * X / Z; aus[1] = cy + f * Y / Z; aus[2] = Z;
        return aus;
      }
      return { rueck, vor, R, alpha, f, cx, cy, theta: (a) => theta(a) - th0 };
    }

    // Levenberg-Marquardt mit Zahlen-Ableitung und Huber-Gewichten.
    // resFn(p) → {r: Float64Array, delta: Float64Array|number}  (delta = Huber-Schwelle je Rest, Infinity = quadratisch)
    function lm(resFn, p0, opt = {}) {
      const P = p0.length, schritt = opt.schritt || 1e-6, maxIt = opt.maxIt || 40;
      let p = Float64Array.from(p0), cur = resFn(p), mu = opt.mu || 1e-3;
      const deltaVon = (res, i) => (typeof res.delta === 'number' ? res.delta : res.delta[i]);
      const kosten = (res) => { let s = 0; for (let i = 0; i < res.r.length; i++) { const a = Math.abs(res.r[i]), d = deltaVon(res, i); s += a <= d ? 0.5 * a * a : d * (a - 0.5 * d); } return s; };
      let K = kosten(cur), verlauf = [K];
      for (let it = 0; it < maxIt; it++) {
        const N = cur.r.length, J = new Float64Array(N * P), wgt = new Float64Array(N);
        for (let i = 0; i < N; i++) { const a = Math.abs(cur.r[i]), d = deltaVon(cur, i); wgt[i] = a <= d ? 1 : d / a; }
        for (let k = 0; k < P; k++) {
          const q = Float64Array.from(p); q[k] += schritt;
          const rk = resFn(q).r;
          if (rk.length !== N) throw new Error('Restzahl ändert sich');
          for (let i = 0; i < N; i++) J[i * P + k] = (rk[i] - cur.r[i]) / schritt;
        }
        const A = new Float64Array(P * P), g = new Float64Array(P);
        for (let i = 0; i < N; i++) {
          const wi = wgt[i], ri = cur.r[i], z = i * P;
          for (let k = 0; k < P; k++) {
            const jk = J[z + k] * wi; if (jk === 0) continue;
            g[k] += jk * ri;
            for (let l = k; l < P; l++) A[k * P + l] += jk * J[z + l];
          }
        }
        for (let k = 0; k < P; k++) for (let l = 0; l < k; l++) A[k * P + l] = A[l * P + k];
        let besser = false;
        for (let versuch = 0; versuch < 8; versuch++) {
          const B = Float64Array.from(A), rhs = Float64Array.from(g, v => -v);
          for (let k = 0; k < P; k++) B[k * P + k] += mu * (A[k * P + k] + 1e-12);
          const d = loese(B, rhs, P);
          if (d) {
            const q = Float64Array.from(p, (v, k) => v + d[k]), neu = resFn(q), Kn = kosten(neu);
            if (Kn < K) {
              const gewinn = (K - Kn) / K;
              p = q; cur = neu; K = Kn; mu = Math.max(1e-9, mu * 0.3); besser = true; verlauf.push(K);
              if (gewinn < (opt.tol || 1e-7)) it = maxIt;
              break;
            }
          }
          mu *= 5;
        }
        if (!besser) break;
      }
      return { p, kosten: K, res: cur, verlauf };
    }

    // lineares Gleichungssystem, Gauß mit Zeilentausch; null bei singulärer Matrix
    function loese(A, b, n) {
      A = Float64Array.from(A); b = Float64Array.from(b);
      for (let k = 0; k < n; k++) {
        let piv = k, max = Math.abs(A[k * n + k]);
        for (let i = k + 1; i < n; i++) if (Math.abs(A[i * n + k]) > max) { max = Math.abs(A[i * n + k]); piv = i; }
        if (max < 1e-300) return null;
        if (piv !== k) { for (let j = 0; j < n; j++) { const t = A[k * n + j]; A[k * n + j] = A[piv * n + j]; A[piv * n + j] = t; } const t = b[k]; b[k] = b[piv]; b[piv] = t; }
        for (let i = k + 1; i < n; i++) {
          const fak = A[i * n + k] / A[k * n + k]; if (fak === 0) continue;
          for (let j = k; j < n; j++) A[i * n + j] -= fak * A[k * n + j];
          b[i] -= fak * b[k];
        }
      }
      const x = new Float64Array(n);
      for (let k = n - 1; k >= 0; k--) { let s = b[k]; for (let j = k + 1; j < n; j++) s -= A[k * n + j] * x[j]; x[k] = s / A[k * n + k]; }
      return x;
    }

    // ───── kern/bild.js
    // Bildgrundlagen ohne fremde Pakete. Bild = {w, h, data: Uint8ClampedArray RGBA}; Ebene = Float32Array (w*h).
    // Koordinaten: Pixelmitte liegt auf der ganzen Zahl.

    function grau(bild) {
      const { w, h, data } = bild, g = new Float32Array(w * h);
      for (let i = 0, o = 0; i < g.length; i++, o += 4) g[i] = 0.299 * data[o] + 0.587 * data[o + 1] + 0.114 * data[o + 2];
      return g;
    }

    // Verkleinern um einen beliebigen Faktor ≥ 1 durch Flächenmittel
    function verkleinere(src, w, h, faktor) {
      if (faktor <= 1.0001) return { g: src, w, h, faktor: 1 };
      const W = Math.max(1, Math.round(w / faktor)), H = Math.max(1, Math.round(h / faktor));
      const fx = w / W, fy = h / H, aus = new Float32Array(W * H);
      for (let Y = 0; Y < H; Y++) {
        const y0 = Y * fy, y1 = (Y + 1) * fy, ya = Math.floor(y0), yb = Math.min(h, Math.ceil(y1));
        for (let X = 0; X < W; X++) {
          const x0 = X * fx, x1 = (X + 1) * fx, xa = Math.floor(x0), xb = Math.min(w, Math.ceil(x1));
          let s = 0, n = 0;
          for (let y = ya; y < yb; y++) {
            const wy = Math.min(y + 1, y1) - Math.max(y, y0);
            for (let x = xa; x < xb; x++) { const wx = Math.min(x + 1, x1) - Math.max(x, x0); s += wx * wy * src[y * w + x]; n += wx * wy; }
          }
          aus[Y * W + X] = s / n;
        }
      }
      return { g: aus, w: W, h: H, faktor: (fx + fy) / 2, fx, fy };
    }

    // Kastenfilter (Mittelwert) mit Radius r, getrennt in x und y
    function kasten(src, w, h, r) {
      if (r < 1) return Float32Array.from(src);
      const tmp = new Float32Array(w * h), aus = new Float32Array(w * h);
      for (let y = 0; y < h; y++) {
        let s = 0, n = 0; const z = y * w;
        for (let x = 0; x <= Math.min(r, w - 1); x++) { s += src[z + x]; n++; }
        for (let x = 0; x < w; x++) {
          tmp[z + x] = s / n;
          const raus = x - r, rein = x + r + 1;
          if (raus >= 0) { s -= src[z + raus]; n--; }
          if (rein < w) { s += src[z + rein]; n++; }
        }
      }
      for (let x = 0; x < w; x++) {
        let s = 0, n = 0;
        for (let y = 0; y <= Math.min(r, h - 1); y++) { s += tmp[y * w + x]; n++; }
        for (let y = 0; y < h; y++) {
          aus[y * w + x] = s / n;
          const raus = y - r, rein = y + r + 1;
          if (raus >= 0) { s -= tmp[raus * w + x]; n--; }
          if (rein < h) { s += tmp[rein * w + x]; n++; }
        }
      }
      return aus;
    }

    // größter (max=true) oder kleinster Wert im Fenster mit Radius r, getrennt
    function extrem(src, w, h, r, max = true) {
      const tmp = new Float32Array(w * h), aus = new Float32Array(w * h);
      const besser = max ? (a, b) => (a > b ? a : b) : (a, b) => (a < b ? a : b);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let m = src[y * w + x];
        for (let d = Math.max(0, x - r); d <= Math.min(w - 1, x + r); d++) m = besser(m, src[y * w + d]);
        tmp[y * w + x] = m;
      }
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let m = tmp[y * w + x];
        for (let d = Math.max(0, y - r); d <= Math.min(h - 1, y + r); d++) m = besser(m, tmp[d * w + x]);
        aus[y * w + x] = m;
      }
      return aus;
    }

    // bilinear aus einer Ebene lesen (Rand festgehalten)
    function lies(src, w, h, x, y) {
      if (x < 0) x = 0; else if (x > w - 1) x = w - 1;
      if (y < 0) y = 0; else if (y > h - 1) y = h - 1;
      const ix = Math.min(w - 2, Math.floor(x)), iy = Math.min(h - 2, Math.floor(y));
      if (w < 2 || h < 2) return src[Math.round(y) * w + Math.round(x)];
      const tx = x - ix, ty = y - iy, o = iy * w + ix;
      return (src[o] * (1 - tx) + src[o + 1] * tx) * (1 - ty) + (src[o + w] * (1 - tx) + src[o + w + 1] * tx) * ty;
    }

    // Ebene auf neue Größe bringen (bilinear), für glatte Felder
    function strecke(src, w, h, W, H) {
      const aus = new Float32Array(W * H), fx = w / W, fy = h / H;
      for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) aus[Y * W + X] = lies(src, w, h, (X + 0.5) * fx - 0.5, (Y + 0.5) * fy - 0.5);
      return aus;
    }

    // zusammenhängende Flächen (8er-Nachbarschaft) einer Maske; liefert Rahmen und Größe je Fläche
    function flaechen(maske, w, h) {
      const marke = new Int32Array(w * h), stapel = new Int32Array(w * h), liste = [];
      let nr = 0;
      for (let start = 0; start < w * h; start++) {
        if (!maske[start] || marke[start]) continue;
        nr++;
        let top = 0, x0 = w, x1 = -1, y0 = h, y1 = -1, n = 0, sx = 0;
        stapel[top++] = start; marke[start] = nr;
        while (top) {
          const p = stapel[--top], x = p % w, y = (p - x) / w;
          n++; sx += x;
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
          for (let dy = -1; dy <= 1; dy++) {
            const yy = y + dy; if (yy < 0 || yy >= h) continue;
            for (let dx = -1; dx <= 1; dx++) {
              const xx = x + dx; if (xx < 0 || xx >= w) continue;
              const q = yy * w + xx;
              if (maske[q] && !marke[q]) { marke[q] = nr; stapel[top++] = q; }
            }
          }
        }
        liste.push({ nr, x0, x1, y0, y1, n, cx: sx / n });
      }
      return { liste, marke };
    }

    function median(werte) {
      if (!werte.length) return NaN;
      const a = Float64Array.from(werte).sort(), m = a.length >> 1;
      return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
    }
    function quantil(werte, q) {
      if (!werte.length) return NaN;
      const a = Float64Array.from(werte).sort(), t = q * (a.length - 1), i = Math.floor(t);
      return i + 1 < a.length ? a[i] + (t - i) * (a[i + 1] - a[i]) : a[i];
    }

    // ───── kern/anpassen.js
    // Ausgleichsrechnung in Stufen: aus den gemessenen Zeilen die Lage und Wölbung der Seite bestimmen.
    //
    // Was die Rechnung als Wissen über eine Druckseite benutzt:
    //   1. Grundlinien sind gerade und waagerecht.
    //   2. Die Mittellänge (x-Höhe) ist in einer Schrift überall gleich groß  → liefert die Kippung nach hinten.
    //   3. Zeilenanfänge (und im Blocksatz Zeilenenden) einer Spalte stehen senkrecht übereinander.
    //   4. Innerhalb eines Absatzes ist der Zeilenabstand gleich.
    // 3 und 4 gelten nicht überall, deshalb werden sie erst nach einer ersten Lösung gesucht und robust gewichtet.



    function passeAn(zeilenAlle, kam, opt = {}) {
      const { f, cx, cy } = kam;
      const zeilen = zeilenAlle.filter(z => z.basis.length >= 4);
      if (zeilen.length < 3) throw new Error('Zu wenig Text gefunden (weniger als drei Zeilen).');
      // Messpunkte in flache Felder legen
      const nB = zeilen.reduce((s, z) => s + z.basis.length, 0), nO = zeilen.reduce((s, z) => s + z.oben.length, 0);
      const bx = new Float64Array(nB), by = new Float64Array(nB), bz = new Int32Array(nB);
      const ox = new Float64Array(nO), oyT = new Float64Array(nO), oyB = new Float64Array(nO), oz = new Int32Array(nO);
      let k = 0, m = 0, sx = 0, sy = 0;
      zeilen.forEach((z, i) => {
        for (const q of z.basis) { bx[k] = q[0]; by[k] = q[1]; bz[k++] = i; sx += q[0]; sy += q[1]; }
        for (const q of z.oben) { ox[m] = q[0]; oyT[m] = q[1]; oyB[m] = q[2]; oz[m++] = i; }
      });
      const xhPx = median(zeilen.map(z => z.xh));
      const dB = (opt.huber || 0.1) * xhPx;           // Huber-Schwelle in Pixeln
      const x0 = sx / nB, y0 = sy / nB;
      // Startlage: Seite parallel zum Bild, um die mittlere Zeilenrichtung gedreht
      const roll = median(zeilen.filter(z => z.basis.length >= 8).map(z => Math.atan2(z.ende[1] - z.anfang[1], z.ende[0] - z.anfang[0])));
      const R0 = dreh([0, 0, roll || 0]);
      let cfg = { f0: f, cx, cy, kante: kam.kante || 2 * Math.max(cx, cy), p0: [x0, y0], R0, a0: -0.5, da: 1, K: 2 };
      let par = new Float64Array(7 + cfg.K); // die letzten drei: ln(f/f0) und Hauptpunktversatz, bleiben 0, solange die Kamera bekannt ist

      // Zustand, den die Stufen nach und nach füllen
      let xhGruppe = new Uint8Array(zeilen.length).fill(1); // Zeilen, deren Mittellänge zur Hauptschrift gehört
      let raender = [];   // [{idx:[Zeilen], seite:'a'|'e'}]
      let bloecke = [];   // [{idx:[Zeilen in Folge]}]
      const gew = { xh: opt.gewXh ?? 0.7, rand: opt.gewRand ?? 1, abstand: opt.gewAbstand ?? 1.5, glatt: opt.glatt ?? 25, alpha: 40, f: opt.gewF ?? 6, hp: opt.gewHp ?? 60 };
      const tmp = [0, 0, 0];

      function reste(parVoll) {
        const mod = baueModell(parVoll, cfg), f = mod.f;
        const K = cfg.K, nRand = raender.reduce((s, r) => s + r.idx.length, 0), nAbst = bloecke.reduce((s, b) => s + b.idx.length, 0);
        const N = nB + nO + Math.max(0, K - 2) + 4 + nRand + nAbst;
        const r = new Float64Array(N), delta = new Float64Array(N).fill(dB);
        // 1) Grundlinien
        const sum = new Float64Array(zeilen.length), anz = new Float64Array(zeilen.length), vv = new Float64Array(nB), tt = new Float64Array(nB);
        for (let i = 0; i < nB; i++) { mod.rueck(bx[i], by[i], tmp); vv[i] = tmp[1]; tt[i] = tmp[2]; sum[bz[i]] += tmp[1]; anz[bz[i]]++; }
        const vMittel = sum.map((s, i) => s / anz[i]);
        for (let i = 0; i < nB; i++) r[i] = (vv[i] - vMittel[bz[i]]) * f / tt[i];
        // 2) Mittellänge
        let o = nB, se = 0, ne = 0;
        const ee = new Float64Array(nO), te = new Float64Array(nO);
        for (let i = 0; i < nO; i++) {
          mod.rueck(ox[i], oyB[i], tmp); const vb = tmp[1], t1 = tmp[2];
          mod.rueck(ox[i], oyT[i], tmp);
          ee[i] = vb - tmp[1]; te[i] = 0.5 * (t1 + tmp[2]);
          if (xhGruppe[oz[i]]) { se += ee[i]; ne++; }
        }
        const eMittel = ne ? se / ne : 0;
        for (let i = 0; i < nO; i++) r[o + i] = xhGruppe[oz[i]] ? gew.xh * (ee[i] - eMittel) * f / te[i] : 0;
        o += nO;
        // 3) Glätte des Profils und Zügel für die Verdrehung
        for (let j = 1; j < K - 1; j++) { r[o] = gew.glatt * xhPx / 12 * (parVoll[4 + j - 1] - 2 * parVoll[4 + j] + parVoll[4 + j + 1]); delta[o++] = Infinity; }
        { const al = parVoll[3]; r[o] = gew.alpha * al + 3000 * Math.sign(al) * Math.max(0, Math.abs(al) - 0.1); delta[o++] = Infinity; } // mehr als etwa 6° Verdrehung gibt es nicht
        { const lf = parVoll[4 + K]; r[o] = gew.f * lf + 300 * Math.sign(lf) * Math.max(0, Math.abs(lf) - 0.9); delta[o++] = Infinity; } // Brennweite: lose am Startwert, harte Grenze bei Faktor 2,5
        r[o] = gew.hp * parVoll[5 + K]; delta[o++] = Infinity; r[o] = gew.hp * parVoll[6 + K]; delta[o++] = Infinity; // Hauptpunkt: lose an der Bildmitte
        // 4) Ränder: Zeilenanfänge bzw. -enden einer Gruppe haben dasselbe u
        for (const rd of raender) {
          let s = 0; const us = [], ts = [];
          for (const i of rd.idx) { const q = rd.seite === 'a' ? zeilen[i].anfang : zeilen[i].ende; mod.rueck(q[0], q[1], tmp); us.push(tmp[0]); ts.push(tmp[2]); s += tmp[0]; }
          const um = s / us.length;
          for (let j = 0; j < us.length; j++) { r[o] = gew.rand * (us[j] - um) * f / ts[j]; delta[o++] = 2 * dB; }
        }
        // 5) Zeilenabstand: v der Zeilen eines Blocks liegt auf einer Geraden über der Zeilennummer
        for (const bl of bloecke) {
          const n = bl.idx.length; let sv = 0, sk = 0, skk = 0, skv = 0;
          for (let j = 0; j < n; j++) { const v = vMittel[bl.idx[j]], kk = bl.nr[j]; sv += v; sk += kk; skk += kk * kk; skv += kk * v; }
          const d = (n * skv - sk * sv) / (n * skk - sk * sk), a = (sv - d * sk) / n;
          for (let j = 0; j < n; j++) { r[o] = gew.abstand * (vMittel[bl.idx[j]] - a - d * bl.nr[j]) * f; delta[o++] = dB; }
        }
        return { r, delta, mod, vMittel, eMittel, ee };
      }

      const loeseFrei = (frei, maxIt = 40) => {
        const res = lm((q) => { const voll = Float64Array.from(par); frei.forEach((j, i) => { voll[j] = q[i]; }); return reste(voll); }, frei.map(j => par[j]), { maxIt });
        frei.forEach((j, i) => { par[j] = res.p[i]; });
        return res;
      };
      const alle = () => Array.from({ length: 4 + cfg.K }, (_, i) => i);
      const protokoll = [];

      // Stufe 1: ebene Seite, nur die Lage. Mehrere Startkippungen, die beste gewinnt.
      let best = null;
      for (const rx of [0, 0.45, -0.45]) for (const ry of [0, 0.35, -0.35]) {
        par = new Float64Array(7 + cfg.K); par[0] = rx; par[1] = ry;
        const res = loeseFrei([0, 1, 2], 30);
        if (!best || res.kosten < best.kosten) best = { kosten: res.kosten, par: Float64Array.from(par) };
      }
      par = best.par; protokoll.push(['eben', best.kosten]);

      // Stützstellen über die Breite des Textes legen und Wölbung zulassen, erst grob, dann fein
      const stuetzen = (K) => {
        const alt = baueModell(par, cfg);
        let lo = Infinity, hi = -Infinity;
        for (let i = 0; i < nB; i++) { alt.rueck(bx[i], by[i], tmp); const a = Math.cos(alt.alpha) * tmp[0] - Math.sin(alt.alpha) * tmp[1]; if (a < lo) lo = a; if (a > hi) hi = a; }
        const rand = 0.06 * (hi - lo), a0 = lo - rand, da = (hi - lo + 2 * rand) / (K - 1);
        const neu = new Float64Array(7 + K); neu.set(par.subarray(0, 4));
        for (let j = 0; j < K; j++) neu[4 + j] = alt.theta(a0 + j * da);
        for (let j = 0; j < 3; j++) neu[4 + K + j] = par[4 + cfg.K + j];
        cfg = { ...cfg, a0, da, K }; par = neu;
      };
      for (const K of (opt.stufen || [4, 7, 11])) {
        stuetzen(K);
        const res = loeseFrei(alle(), 40);
        protokoll.push(['K=' + K, res.kosten]);
      }

      // Zeilenlage in Seitenkoordinaten
      const lage = () => {
        const R = reste(par), mod = R.mod;
        return zeilen.map((z, i) => {
          mod.rueck(z.anfang[0], z.anfang[1], tmp); const ua = tmp[0], ta = tmp[2];
          mod.rueck(z.ende[0], z.ende[1], tmp);
          return { i, ua, ue: tmp[0], v: R.vMittel[i], t: 0.5 * (ta + tmp[2]), amRandA: z.anfangAmRand, amRandE: z.endeAmRand };
        });
      };

      if (opt.nurGrund) return { par, cfg, modell: baueModell(par, cfg), zeilen, lage: lage(), raender, bloecke, protokoll, xhPx };

      // Stufe 2: Ränder und Blöcke suchen, damit nachrechnen (zweimal, weil die Suche von der Lösung abhängt)
      for (let runde = 0; runde < 2; runde++) {
        const L = lage(), R = reste(par), xhS = R.eMittel || xhPx / f;
        // Mittellänge je Zeile gegen die Hauptschrift prüfen
        { const se = new Float64Array(zeilen.length), ne = new Float64Array(zeilen.length);
          for (let i = 0; i < nO; i++) { se[oz[i]] += R.ee[i]; ne[oz[i]]++; }
          const je = Array.from(se, (s, i) => (ne[i] >= 3 ? s / ne[i] : NaN)), mitte = median(je.filter(v => v === v));
          xhGruppe = Uint8Array.from(je, v => (v === v && Math.abs(v / mitte - 1) < (runde ? 0.08 : 0.15) ? 1 : 0)); }
        raender = [...sucheRaender(L, 'a', xhS), ...sucheRaender(L, 'e', xhS)];
        bloecke = sucheBloecke(L, xhS);
        const frei = alle();
        if (opt.brennweiteFrei) frei.push(4 + cfg.K);
        if (opt.hauptpunktFrei) frei.push(5 + cfg.K, 6 + cfg.K); // nur für Versuche: laut Messung schadet es (README, Sackgassen)
        const res = loeseFrei(frei, 40);
        protokoll.push(['Ränder ' + raender.map(r => r.seite + r.idx.length).join(',') + ' Blöcke ' + bloecke.map(b => b.idx.length).join(','), res.kosten]);
      }
      // Vergleichswert für verschiedene Kamera-Annahmen: Kosten nur aus Grundlinien und Mittellänge, je Messwert
      const merkR = raender, merkB = bloecke; raender = []; bloecke = [];
      const g = reste(par); let kg = 0;
      for (let i = 0; i < nB + nO; i++) { const a = Math.abs(g.r[i]); kg += a <= dB ? 0.5 * a * a : dB * (a - 0.5 * dB); }
      raender = merkR; bloecke = merkB;
      return { par, cfg, modell: baueModell(par, cfg), zeilen, lage: lage(), raender, bloecke, protokoll, xhPx, xhGruppe, f: cfg.f0 * Math.exp(par[4 + cfg.K]), kosten: protokoll[protokoll.length - 1][1], kostenGrund: kg / (nB + nO) };
    }

    // Gruppen von Zeilen, deren Anfänge (seite 'a') oder Enden ('e') auf einer fast senkrechten Geraden liegen
    function sucheRaender(L, seite, xh) {
      const tol = 0.4 * xh, gruppen = [];
      let rest = L.filter(z => z.ue - z.ua > 6 * xh && !(seite === 'a' ? z.amRandA : z.amRandE));
      const uVon = (z) => (seite === 'a' ? z.ua : z.ue);
      for (let g = 0; g < 6 && rest.length >= 5; g++) {
        let best = [];
        for (let i = 0; i < rest.length; i++) for (let j = i + 1; j < rest.length; j++) {
          const dv = rest[j].v - rest[i].v;
          if (Math.abs(dv) < 5 * xh) continue;
          const kk = (uVon(rest[j]) - uVon(rest[i])) / dv;
          if (Math.abs(kk) > 0.12) continue;
          const drin = rest.filter(z => Math.abs(uVon(z) - uVon(rest[i]) - kk * (z.v - rest[i].v)) < tol);
          if (drin.length > best.length) best = drin;
        }
        if (best.length < 5) break;
        gruppen.push({ seite, idx: best.map(z => z.i) });
        const weg = new Set(best.map(z => z.i));
        rest = rest.filter(z => !weg.has(z.i));
      }
      return gruppen;
    }

    // Folgen untereinander stehender Zeilen mit gleichem Abstand
    function sucheBloecke(L, xh) {
      const nach = new Map();
      for (const z of L) {
        let best = null;
        for (const y of L) {
          const dv = y.v - z.v;
          if (dv < 0.8 * xh || dv > 8 * xh) continue;
          const ueber = Math.min(z.ue, y.ue) - Math.max(z.ua, y.ua);
          if (ueber < 0.5 * Math.min(z.ue - z.ua, y.ue - y.ua)) continue;
          if (!best || dv < best.v - z.v) best = y;
        }
        if (best) nach.set(z.i, best);
      }
      const hatVor = new Set([...nach.values()].map(y => y.i)), benutzt = new Set(), bloecke = [];
      const anf = L.filter(z => !hatVor.has(z.i)).concat(L);
      const vonI = new Map(L.map(z => [z.i, z]));
      for (const start of anf) {
        if (benutzt.has(start.i)) continue;
        const folge = [start];
        for (let c = start; nach.has(c.i) && !benutzt.has(nach.get(c.i).i) && folge.length < 400;) { c = nach.get(c.i); folge.push(c); }
        // in Läufe gleichen Abstands teilen
        let lauf = [folge[0]];
        const fertig = () => { if (lauf.length >= 5) { bloecke.push({ idx: lauf.map(z => z.i), nr: lauf.map((z, j) => j) }); lauf.forEach(z => benutzt.add(z.i)); } };
        for (let j = 1; j < folge.length; j++) {
          const d = folge[j].v - folge[j - 1].v;
          const letzte = []; for (let q = lauf.length - 1; q >= 1 && letzte.length < 3; q--) letzte.push(lauf[q].v - lauf[q - 1].v);
          if (!letzte.length || Math.abs(d / median(letzte) - 1) < 0.07) lauf.push(folge[j]);
          else { fertig(); lauf = [folge[j - 1], folge[j]]; }
        }
        fertig();
      }
      return bloecke;
    }

    // ───── kern/zeilen.js
    // Textzeilen im Foto finden: Tinte vom Papier trennen, Buchstaben zu Zeilen ketten, je Zeile Grundlinie,
    // Mittellänge (x-Höhe) und Zeilenenden messen. Alle Ergebnisse in Pixeln des Originalbilds.


    // Papierhelligkeit ohne Schrift: größter Wert der Umgebung, danach kleinster (Schließen), grob gerastert
    function papierGrob(g, w, h, block = 4, radius = 3) {
      const W = Math.ceil(w / block), H = Math.ceil(h / block), grob = new Float32Array(W * H);
      for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) {
        let m = 0;
        for (let y = Y * block; y < Math.min(h, (Y + 1) * block); y++) for (let x = X * block; x < Math.min(w, (X + 1) * block); x++) if (g[y * w + x] > m) m = g[y * w + x];
        grob[Y * W + X] = m;
      }
      const zu = extrem(extrem(grob, W, H, radius, true), W, H, radius, false);
      return strecke(zu, W, H, w, h);
    }

    function schwelleOtsu(N, lo, hi) {
      const bins = 128, hist = new Float64Array(bins);
      for (let i = 0; i < N.length; i++) { const b = Math.min(bins - 1, Math.max(0, Math.floor(N[i] / 1.1 * bins))); hist[b]++; }
      let sum = 0, tot = 0; for (let b = 0; b < bins; b++) { sum += b * hist[b]; tot += hist[b]; }
      let wB = 0, sB = 0, best = -1, bb = 0;
      for (let b = 0; b < bins; b++) {
        wB += hist[b]; if (!wB) continue; const wF = tot - wB; if (!wF) break;
        sB += b * hist[b];
        const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) * (mB - mF);
        if (v > best) { best = v; bb = b; }
      }
      return Math.min(hi, Math.max(lo, (bb + 0.5) / bins * 1.1));
    }

    // Gerade durch Punkte, unempfindlich gegen Ausreißer (Median der Steigungen aller Paare)
    function theilSen(xs, ys) {
      const st = [];
      for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) if (xs[j] !== xs[i]) st.push((ys[j] - ys[i]) / (xs[j] - xs[i]));
      const m = st.length ? median(st) : 0;
      const b = median(xs.map((x, i) => ys[i] - m * x));
      return [m, b];
    }

    function findeZeilen(bild, opt = {}) {
      const g0 = grau(bild);
      const kl = verkleinere(g0, bild.w, bild.h, Math.max(1, Math.max(bild.w, bild.h) / (opt.arbeitskante || 2000)));
      const { g, w, h } = kl, fx = kl.fx || 1, fy = kl.fy || 1;
      const papier = papierGrob(g, w, h);
      const N = new Float32Array(w * h);
      for (let i = 0; i < N.length; i++) N[i] = g[i] / Math.max(8, papier[i]);
      const schwelle = schwelleOtsu(N, 0.55, 0.85);
      const tinte = new Uint8Array(w * h);
      for (let i = 0; i < N.length; i++) tinte[i] = N[i] < schwelle ? 1 : 0;
      const { liste, marke } = flaechen(tinte, w, h);

      const kand = liste.filter(c => { const cw = c.x1 - c.x0 + 1, ch = c.y1 - c.y0 + 1; return ch >= 5 && c.n >= 8 && cw <= 12 * ch && ch <= 10 * cw; });
      if (kand.length < 20) return { zeilen: [], hBuchstabe: 0, arbeit: { w, h, fx, fy, schwelle }, tinte };
      const hMed = median(kand.map(c => c.y1 - c.y0 + 1));
      // Die Schrift ist im Foto nicht überall gleich groß (Kippung, Wölbung): Buchstabenhöhe örtlich schätzen
      const KX = 5, KY = 6, feld = new Float64Array(KX * KY);
      {
        const topf = Array.from({ length: KX * KY }, () => []);
        for (const c of kand) topf[Math.min(KY - 1, Math.floor((c.y0 + c.y1) / 2 / h * KY)) * KX + Math.min(KX - 1, Math.floor(c.cx / w * KX))].push(c.y1 - c.y0 + 1);
        for (let i = 0; i < feld.length; i++) feld[i] = topf[i].length >= 25 ? median(topf[i]) : NaN;
        // Lücken aus den Nachbarn füllen, dann einmal glätten
        for (let runde = 0; runde < KX + KY; runde++) {
          const alt = Float64Array.from(feld);
          for (let y = 0; y < KY; y++) for (let x = 0; x < KX; x++) {
            if (alt[y * KX + x] === alt[y * KX + x]) continue;
            let sum = 0, n = 0;
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < KX && yy < KY && alt[yy * KX + xx] === alt[yy * KX + xx]) { sum += alt[yy * KX + xx]; n++; } }
            if (n) feld[y * KX + x] = sum / n;
          }
        }
        for (let i = 0; i < feld.length; i++) if (feld[i] !== feld[i]) feld[i] = hMed;
      }
      const hBei = (x, y) => {
        const gx = Math.min(KX - 1, Math.max(0, x / w * KX - 0.5)), gy = Math.min(KY - 1, Math.max(0, y / h * KY - 0.5));
        const ix = Math.min(KX - 2, Math.floor(gx)), iy = Math.min(KY - 2, Math.floor(gy)), tx = gx - ix, ty = gy - iy;
        return (feld[iy * KX + ix] * (1 - tx) + feld[iy * KX + ix + 1] * tx) * (1 - ty) + (feld[(iy + 1) * KX + ix] * (1 - tx) + feld[(iy + 1) * KX + ix + 1] * tx) * ty;
      };
      // „Buchstaben“ dürfen auch zusammengelaufene Wörter sein (kleine oder unscharfe Schrift), deshalb breite Flächen zulassen
      const bst = kand.filter(c => { const cw = c.x1 - c.x0 + 1, ch = c.y1 - c.y0 + 1, hl = hBei(c.cx, (c.y0 + c.y1) / 2); c.hl = hl; return ch >= 0.5 * hl && ch <= 2.5 * hl && cw <= 40 * hl; });
      bst.forEach((c, i) => { c.i = i; c.w = c.x1 - c.x0 + 1; c.h = c.y1 - c.y0 + 1; });

      // Nachbarsuche über ein Raster
      const zelle = Math.max(8, Math.round(2 * hMed)), GW = Math.ceil(w / zelle), GH = Math.ceil(h / zelle);
      const raster = Array.from({ length: GW * GH }, () => []);
      for (const c of bst) raster[Math.floor(((c.y0 + c.y1) / 2) / zelle) * GW + Math.floor(c.cx / zelle)].push(c);
      const fLuecke = opt.luecke || 1.3;
      const wertung = (a, b) => { // a links, b rechts
        if (b.cx <= a.cx) return Infinity;
        const luecke = b.x0 - a.x1 - 1;
        if (luecke > fLuecke * a.hl || luecke < -0.6 * Math.min(a.w, b.w)) return Infinity;
        const ueber = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) + 1;
        if (ueber < 0.4 * Math.min(a.h, b.h)) return Infinity;
        return Math.max(0, luecke) + 1.5 * Math.abs(b.y1 - a.y1);
      };
      const rechts = new Int32Array(bst.length).fill(-1), links = new Int32Array(bst.length).fill(-1);
      const rW = new Float64Array(bst.length).fill(Infinity), lW = new Float64Array(bst.length).fill(Infinity);
      for (const a of bst) {
        const gx = Math.floor(a.cx / zelle), gy = Math.floor(((a.y0 + a.y1) / 2) / zelle);
        for (let yy = Math.max(0, gy - 1); yy <= Math.min(GH - 1, gy + 1); yy++) for (let xx = gx; xx <= Math.min(GW - 1, gx + 4); xx++) {
          for (const b of raster[yy * GW + xx]) {
            if (b === a) continue;
            const s = wertung(a, b);
            if (s < rW[a.i]) { rW[a.i] = s; rechts[a.i] = b.i; }
            if (s < lW[b.i]) { lW[b.i] = s; links[b.i] = a.i; }
          }
        }
      }
      // Ketten aus den gegenseitig besten Nachbarn
      let ketten = [];
      for (const start of bst) {
        const vor = links[start.i];
        if (vor >= 0 && rechts[vor] === start.i) continue; // nicht der Anfang einer Kette
        const kette = [start];
        for (let c = start; ;) {
          const n = rechts[c.i];
          if (n < 0 || links[n] !== c.i) break;
          c = bst[n]; kette.push(c);
        }
        ketten.push(kette);
      }
      // Bruchstücke einer Zeile verbinden (Komma, Fußnotenziffer, weite Wortlücke): das Ende der einen Kette muss auf
      // der verlängerten Grundlinie der anderen liegen
      const endGerade = (kette, vorn) => {
        const teil = vorn ? kette.slice(0, 8) : kette.slice(-8);
        if (teil.length < 3) return [null, median(teil.map(c => c.y1 + 0.5))];
        return theilSen(teil.map(c => c.cx), teil.map(c => c.y1 + 0.5));
      };
      const fBruch = opt.bruch || 2.2;
      for (let runde = 0; runde < 4; runde++) {
        const info = ketten.map(k => ({ k, xa: k[0].x0, xe: k[k.length - 1].x1, vorn: endGerade(k, true), hinten: endGerade(k, false) }));
        const bestR = new Int32Array(info.length).fill(-1), bestL = new Int32Array(info.length).fill(-1);
        const wR = new Float64Array(info.length).fill(Infinity), wL = new Float64Array(info.length).fill(Infinity);
        for (let i = 0; i < info.length; i++) for (let j = 0; j < info.length; j++) {
          if (i === j) continue;
          const A = info[i], B = info[j], luecke = B.xa - A.xe;
          const hl = A.k[A.k.length - 1].hl;
          if (luecke > fBruch * hl || luecke < -0.3 * hl) continue;
          const m = A.k.length >= B.k.length ? (A.hinten[0] ?? B.vorn[0] ?? 0) : (B.vorn[0] ?? A.hinten[0] ?? 0);
          const xm = (A.xe + B.xa) / 2;
          const yA = A.hinten[0] === null ? A.hinten[1] + m * (xm - (A.xa + A.xe) / 2) : m * xm + (A.hinten[1] + (A.hinten[0] - m) * A.xe);
          const yB = B.vorn[0] === null ? B.vorn[1] + m * (xm - (B.xa + B.xe) / 2) : m * xm + (B.vorn[1] + (B.vorn[0] - m) * B.xa);
          const dy = Math.abs(yA - yB);
          if (dy > 0.25 * hl) continue;
          const s = Math.max(0, luecke) + 3 * dy;
          if (s < wR[i]) { wR[i] = s; bestR[i] = j; }
          if (s < wL[j]) { wL[j] = s; bestL[j] = i; }
        }
        const neu = [], verbraucht = new Uint8Array(info.length);
        let etwas = false;
        for (let i = 0; i < info.length; i++) {
          if (verbraucht[i]) continue;
          if (bestL[i] >= 0 && bestR[bestL[i]] === i) continue; // wird von links angehängt
          let k = info[i].k.slice(), c = i; verbraucht[i] = 1;
          while (bestR[c] >= 0 && bestL[bestR[c]] === c && !verbraucht[bestR[c]]) { c = bestR[c]; verbraucht[c] = 1; k = k.concat(info[c].k); etwas = true; }
          neu.push(k);
        }
        for (let i = 0; i < info.length; i++) if (!verbraucht[i]) neu.push(info[i].k); // Ringe und Reste
        ketten = neu;
        if (!etwas) break;
      }

      // Jede Fläche in senkrechte Streifen teilen: je Streifen die tiefste und die höchste Tinte. So liefern auch
      // zusammengelaufene Wörter mehrere Messpunkte; Unterlängen und Oberlängen fallen später als Ausreißer heraus.
      const streifen = (c) => {
        const n = Math.max(1, Math.round(c.w / Math.max(3, 0.6 * c.hl))), aus = [];
        for (let k = 0; k < n; k++) {
          const xa = c.x0 + Math.round(k * c.w / n), xe = c.x0 + Math.round((k + 1) * c.w / n) - 1;
          const unten = [], oben = [];
          for (let x = xa; x <= xe; x++) {
            let yu = -1, yo = -1;
            for (let y = c.y1; y >= c.y0; y--) if (marke[y * w + x] === c.nr) { yu = y; break; }
            if (yu < 0) continue;
            for (let y = c.y0; y <= yu; y++) if (marke[y * w + x] === c.nr) { yo = y; break; }
            unten.push(yu); oben.push(yo);
          }
          if (!unten.length) continue;
          unten.sort((p, q) => p - q); oben.sort((p, q) => p - q);
          const yb = unten[Math.min(unten.length - 1, Math.floor(0.9 * unten.length))], yt = oben[Math.floor(0.1 * (oben.length - 1))];
          aus.push({ cx: (xa + xe) / 2, yb: yb + 0.5, yt: yt - 0.5, hl: c.hl });
        }
        return aus;
      };

      const zeilen = [];
      const zuX = (x) => (x + 0.5) * fx - 0.5, zuY = (y) => (y + 0.5) * fy - 0.5;
      for (const kette of ketten) {
        const st = kette.flatMap(streifen);
        if (kette.reduce((s, c) => s + c.w, 0) < (opt.minLaenge || 4) * kette[0].hl || st.length < 5) continue;
        const xs = st.map(c => c.cx), yb = st.map(c => c.yb), yt = st.map(c => c.yt);
        // Grundlinie: örtliche robuste Gerade je Streifen, Unterlängen fallen heraus
        const ref = new Float64Array(st.length), steig = new Float64Array(st.length);
        for (let k = 0; k < st.length; k++) {
          let a = Math.max(0, k - 6), b = Math.min(st.length, k + 7);
          if (b - a < 13) { if (a === 0) b = Math.min(st.length, 13); else a = Math.max(0, st.length - 13); }
          const [m, c0] = theilSen(xs.slice(a, b), yb.slice(a, b));
          ref[k] = m * xs[k] + c0; steig[k] = m;
        }
        const gut = st.map((c, k) => Math.abs(yb[k] - ref[k]) < 0.14 * c.hl);
        const anz = gut.filter(Boolean).length;
        if (anz < 4) continue;
        // Mittellänge: kleinste deutliche Häufung der Höhen (Oberlängen bilden eine zweite, höhere Häufung)
        const hoehen = st.map((c, k) => yb[k] - yt[k]).filter((v, k) => gut[k]).sort((a, b) => a - b);
        const haeuf = [];
        let dichte = 0;
        for (let i = 0; i < hoehen.length; i++) {
          let j = i; while (j < hoehen.length && hoehen[j] <= hoehen[i] * 1.12 + 0.5) j++;
          haeuf.push([j - i, median(hoehen.slice(i, j))]);
          if (j - i > dichte) dichte = j - i;
        }
        const xh = haeuf.find(e => e[0] >= 0.6 * dichte)[1];
        const basis = [], oben = [];
        for (let k = 0; k < st.length; k++) {
          if (!gut[k]) continue;
          basis.push([zuX(xs[k]), zuY(yb[k])]);
          if (Math.abs(yb[k] - yt[k] - xh) < 0.08 * xh + 0.6) oben.push([zuX(xs[k]), zuY(yt[k]), zuY(yb[k])]);
        }
        const xa = kette[0].x0 - 0.5, xe = kette[kette.length - 1].x1 + 0.5, L = st.length - 1;
        // Zeile läuft aus dem Foto: ihr Ende (oder Anfang) ist kein Textrand
        const hl0 = kette[0].hl, hl1 = kette[kette.length - 1].hl;
        // Helligkeit des Untergrunds an der Zeile (für die Frage: steht sie überhaupt auf Papier?)
        const grund = median(st.map((c, k) => papier[Math.max(0, Math.min(h - 1, Math.round(yb[k]))) * w + Math.max(0, Math.min(w - 1, Math.round(xs[k])))]).filter((v, k) => gut[k]));
        zeilen.push({
          basis, oben, xh: xh * fy, n: st.length, grund,
          anfangAmRand: xa < 1.5 * hl0, endeAmRand: xe > w - 1 - 1.5 * hl1,
          anfang: [zuX(xa), zuY(ref[0] + steig[0] * (xa - xs[0]))],
          ende: [zuX(xe), zuY(ref[L] + steig[L] * (xe - xs[L]))],
        });
      }
      // Scheinzeilen im Hintergrund verwerfen: Stoff, Tischmaserung oder Teppich ergeben nach der Normierung kurze
      // „Zeilen“. Ihr Untergrund ist viel dunkler als das Papier, auf dem die Masse des Textes steht (auch im Schatten
      // bleibt Papier über einem Drittel der Helligkeit).
      if (zeilen.length) {
        const alle = []; for (const z of zeilen) for (let k = 0; k < z.basis.length; k++) alle.push(z.grund);
        const papierhell = median(alle);
        for (let i = zeilen.length - 1; i >= 0; i--) if (zeilen[i].grund < 0.35 * papierhell) zeilen.splice(i, 1);
      }
      zeilen.sort((a, b) => a.anfang[1] - b.anfang[1]);
      return { zeilen, hBuchstabe: hMed * fy, arbeit: { w, h, fx, fy, schwelle }, tinte };
    }

    // ───── kern/fein.js
    // Örtliche Feinkorrektur: Was das Zylindermodell nicht erklärt (Kegelform, schiefe Lage, Wellen im Papier),
    // bleibt als kleine, glatte Restabweichung der Grundlinien und Ränder. Sie wird als geglättetes Feld
    // (örtlich lineare Kernregression) von den Seitenkoordinaten abgezogen.



    // Feld aus Stützwerten: punkte = [[u, v, wert, gewicht], …]; Kern mit den Breiten su, sv
    function baueFeld(punkte, rahmen, su, sv, nu = 36, nv = 48, nurV = false, daempfung = 0.05) {
      const { u0, u1, v0, v1 } = rahmen, w = new Float32Array(nu * nv);
      if (!punkte.length) return { wert: () => 0 };
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
        const u = u0 + (u1 - u0) * i / (nu - 1), v = v0 + (v1 - v0) * j / (nv - 1);
        let erg = 0;
        for (let weite = 1; weite <= 8; weite *= 2) {
          // gewichtete Ausgleichsebene  wert ≈ c0 + c1·du + c2·dv
          const A = new Float64Array(9), b = new Float64Array(3);
          let sw = 0;
          for (const p of punkte) {
            const du = (p[0] - u) / (su * weite), dv = (p[1] - v) / (sv * weite);
            const q = (nurV ? 0 : du * du) + dv * dv;
            if (q > 12) continue;
            const g = p[3] * Math.exp(-0.5 * q), x = [1, du, dv];
            sw += g;
            for (let r = 0; r < 3; r++) { b[r] += g * x[r] * p[2]; for (let c = 0; c < 3; c++) A[r * 3 + c] += g * x[r] * x[c]; }
          }
          if (sw < 4) continue; // zu wenig Messung in der Nähe: Kern weiten
          // leichte Dämpfung der Steigungen, damit das Feld bei einseitigen Daten nicht kippt
          A[4] += daempfung * sw; A[8] += daempfung * sw;
          const c = loese(A, b, 3);
          if (c) { erg = c[0]; break; }
        }
        w[j * nu + i] = erg;
      }
      return {
        wert(u, v) {
          let x = (u - u0) / (u1 - u0) * (nu - 1), y = (v - v0) / (v1 - v0) * (nv - 1);
          if (x < 0) x = 0; else if (x > nu - 1) x = nu - 1;
          if (y < 0) y = 0; else if (y > nv - 1) y = nv - 1;
          const ix = Math.min(nu - 2, Math.floor(x)), iy = Math.min(nv - 2, Math.floor(y)), tx = x - ix, ty = y - iy, o = iy * nu + ix;
          return (w[o] * (1 - tx) + w[o + 1] * tx) * (1 - ty) + (w[o + nu] * (1 - tx) + w[o + nu + 1] * tx) * ty;
        },
      };
    }

    /**
     * @param fit  Ergebnis von passeAn
     * @returns {du(u,v), dv(u,v), rahmen, xh}  korrigierte Koordinate: (u − du, v − dv)
     */
    function feinkorrektur(fit) {
      const { modell: mod, zeilen, lage, raender, bloecke } = fit, tmp = [0, 0, 0];
      // Soll-v je Zeile: Blockraster, wo die Zeile zu einem Block gleichen Abstands gehört, sonst ihr eigenes Mittel
      const soll = lage.map(l => l.v);
      for (const bl of bloecke) {
        const n = bl.idx.length; let sv = 0, sk = 0, skk = 0, skv = 0;
        for (let j = 0; j < n; j++) { const v = lage[bl.idx[j]].v, k = bl.nr[j]; sv += v; sk += k; skk += k * k; skv += k * v; }
        const d = (n * skv - sk * sv) / (n * skk - sk * sk), a = (sv - d * sk) / n;
        for (let j = 0; j < n; j++) soll[bl.idx[j]] = a + d * bl.nr[j];
      }
      const xh = median(zeilen.map(z => z.xh)) / mod.f; // Mittellänge in Seiteneinheiten (bei Abstand 1)
      const pv = [], pu = [];
      let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      zeilen.forEach((z, i) => {
        for (const q of z.basis) {
          mod.rueck(q[0], q[1], tmp);
          const d = tmp[1] - soll[i];
          if (tmp[0] < u0) u0 = tmp[0]; if (tmp[0] > u1) u1 = tmp[0]; if (tmp[1] < v0) v0 = tmp[1]; if (tmp[1] > v1) v1 = tmp[1];
          if (Math.abs(d) < 0.6 * xh) pv.push([tmp[0], soll[i], d, 1]);
        }
      });
      for (const rd of raender) {
        const us = rd.idx.map(i => (rd.seite === 'a' ? lage[i].ua : lage[i].ue)), um = median(us);
        rd.idx.forEach((i, j) => { if (Math.abs(us[j] - um) < 0.5 * xh) pu.push([us[j], lage[i].v, us[j] - um, 1]); });
      }
      const rahmen = { u0, u1, v0, v1 };
      const fv = baueFeld(pv, rahmen, 5 * xh, 5 * xh);
      // Randfeld: nur entlang v örtlich, quer dazu eine Gerade zwischen linkem und rechtem Rand
      const fu = baueFeld(pu, rahmen, u1 - u0, 8 * xh, 6, 48, true, 0.01);
      return { dv: (u, v) => fv.wert(u, v), du: (u, v) => fu.wert(u, v), rahmen, xh, soll, nPunkte: [pv.length, pu.length] };
    }

    // ───── kern/licht.js
    // Licht angleichen, Farben belassen: Die Papierhelligkeit wird als glattes Feld geschätzt und herausgeteilt.
    // Papier- und Druckfarben bleiben, nur der Verlauf durch Lampe, Schatten und Wölbung verschwindet.
    // Bilder und farbige Kästen zählen nicht als Papier: Sie sind von scharfen Kanten umschlossen, das Lichtfeld wird
    // über sie hinweg aus dem Papier ringsum fortgesetzt.


    // dichteste Häufung: Mittel der kürzesten Bereiche, die 40 % der Werte fassen (bei Gleichstand über alle gemittelt)
    function haeufung(werte) {
      const v = Float32Array.from(werte).sort(), n = v.length, k = Math.max(3, Math.ceil(0.4 * n));
      if (n <= k) { let s = 0; for (const x of v) s += x; return s / n; }
      let best = Infinity, summe = 0, zahl = 0, lauf = 0;
      for (let i = 0; i < k; i++) lauf += v[i];
      for (let i = 0; ; i++) {
        const breite = v[i + k - 1] - v[i];
        if (breite < best) { best = breite; summe = lauf / k; zahl = 1; } else if (breite === best) { summe += lauf / k; zahl++; }
        if (i + k >= n) break;
        lauf += v[i + k] - v[i];
      }
      return summe / zahl;
    }

    /**
     * @param bild   entzerrtes Bild {w,h,data}; Alpha 0 = außerhalb des Fotos
     * @param xhPx   Mittellänge der Schrift im Bild (Pixel)
     * @param tinte  wahlweise Punkte [[x,y],…], an denen sicher Text steht (Keime für „hier ist Papier“)
     */
    function gleicheLichtAn(bild, xhPx, tinte = [], opt = {}) {
      const { w, h, data } = bild;
      const D = Math.max(2, Math.round(xhPx / 3)), W = Math.ceil(w / D), H = Math.ceil(h / D);
      // 1) je Farbkanal das Papier ohne Schrift: Blockmaximum, dann Schließen über etwa eine Zeilenhöhe
      const zu = [], gueltig = new Uint8Array(W * H);
      for (let c = 0; c < 3; c++) {
        const g = new Float32Array(W * H);
        for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) {
          let m = 0, n = 0;
          for (let y = Y * D; y < Math.min(h, (Y + 1) * D); y++) for (let x = X * D; x < Math.min(w, (X + 1) * D); x++) { const o = (y * w + x) * 4; if (data[o + 3]) { n++; if (data[o + c] > m) m = data[o + c]; } }
          g[Y * W + X] = m; if (c === 0) gueltig[Y * W + X] = n >= 0.75 * D * D ? 1 : 0;
        }
        zu.push(extrem(extrem(g, W, H, 4, true), W, H, 4, false));
      }
      // 1b) Das Maximum liegt zu hoch, wo Schrift steht: Kameras schärfen nach und hellen das Papier direkt neben den
      //     Buchstaben auf. Der Median der schriftfreien Pixel liegt umgekehrt zu tief (unscharfe Buchstabenränder).
      //     Als Papierwert zählt deshalb die dichteste Häufung der Pixel, die keine Schrift sind (heller als 88 %
      //     der Hülle): Mittel des kürzesten Bereichs, der 40 % der Werte fasst. Felder fast ohne Papier bekommen
      //     kein Gewicht.
      const mitte = [0, 1, 2].map(() => new Float32Array(W * H)), gewicht = new Float32Array(W * H), sammel = [[], [], []];
      for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) {
        const i = Y * W + X, hl = 0.88 * (0.299 * zu[0][i] + 0.587 * zu[1][i] + 0.114 * zu[2][i]);
        let n = 0; sammel[0].length = sammel[1].length = sammel[2].length = 0;
        for (let y = Y * D; y < Math.min(h, (Y + 1) * D); y++) for (let x = X * D; x < Math.min(w, (X + 1) * D); x++) {
          const o = (y * w + x) * 4; if (!data[o + 3]) continue;
          n++;
          if (0.299 * data[o] + 0.587 * data[o + 1] + 0.114 * data[o + 2] >= hl) { sammel[0].push(data[o]); sammel[1].push(data[o + 1]); sammel[2].push(data[o + 2]); }
        }
        if (n && sammel[0].length >= 0.4 * n) { gewicht[i] = sammel[0].length >= 0.97 * n ? 1 : 0.5; for (let c = 0; c < 3; c++) mitte[c][i] = haeufung(sammel[c]); }
        else for (let c = 0; c < 3; c++) mitte[c][i] = zu[c][i];
      }
      // Felder mit Schrift und ihre direkten Nachbarn liegen im aufgehellten Saum und zählen deshalb weniger als
      // das Papier zwischen den Zeilen und am Rand. Das Gewicht 0,15 ist ein Mittelweg aus zwei Messungen:
      // 0,03 trifft die künstlich nachgeschärfte Seite genau, macht am echten Foto den Textblock aber 1,5 % zu hell;
      // 0,4 trifft das echte Foto, lässt am künstlichen Fall aber 1,6 % Hof.
      {
        const schrift = new Float32Array(W * H);
        for (let i = 0; i < schrift.length; i++) schrift[i] = gueltig[i] && gewicht[i] < 1 ? 1 : 0;
        const nah = extrem(schrift, W, H, 1, true);
        for (let i = 0; i < gewicht.length; i++) if (gewicht[i] > 0 && nah[i]) gewicht[i] = opt.schrift ?? 0.15;
      }
      const lum = new Float32Array(W * H);
      for (let i = 0; i < lum.length; i++) lum[i] = Math.log(Math.max(4, 0.299 * zu[0][i] + 0.587 * zu[1][i] + 0.114 * zu[2][i]));
      // 2) scharfe Kanten = Grenzen von Bildern, Kästen, Gegenständen (Licht ändert sich nie so schnell)
      const kante = new Uint8Array(W * H), schwelleK = opt.kante || 0.07;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (!gueltig[i]) { kante[i] = 1; continue; }
        const gx = x + 1 < W ? Math.abs(lum[i + 1] - lum[i]) : 0, gy = y + 1 < H ? Math.abs(lum[i + W] - lum[i]) : 0;
        // auch Farbkanten zählen (ein heller farbiger Kasten ist kaum dunkler als Papier)
        let gf = 0;
        if (x + 1 < W) for (let c = 0; c < 3; c++) gf = Math.max(gf, Math.abs(Math.log((zu[c][i + 1] + 4) / (zu[c][i] + 4))));
        if (y + 1 < H) for (let c = 0; c < 3; c++) gf = Math.max(gf, Math.abs(Math.log((zu[c][i + W] + 4) / (zu[c][i] + 4))));
        if (Math.max(gx, gy, gf) > schwelleK) kante[i] = 1;
      }
      const kanteBreit = extrem(Float32Array.from(kante), W, H, 1, true);
      // 3) Papier = die zusammenhängende kantenfreie Fläche, in der der meiste Text steht
      const frei = new Uint8Array(W * H);
      for (let i = 0; i < frei.length; i++) frei[i] = kanteBreit[i] ? 0 : 1;
      const { liste, marke } = flaechen(frei, W, H);
      const stimmen = new Float64Array(liste.length + 1);
      for (const [x, y] of tinte) { const X = Math.floor(x / D), Y = Math.floor(y / D); if (X >= 0 && Y >= 0 && X < W && Y < H) stimmen[marke[Y * W + X]]++; }
      let haupt = 0, best = -1;
      for (const fl of liste) { const s = tinte.length ? stimmen[fl.nr] * 1e6 + fl.n : fl.n; if (s > best) { best = s; haupt = fl.nr; } }
      const papier = new Float32Array(W * H);
      for (let i = 0; i < papier.length; i++) papier[i] = marke[i] === haupt ? 1 : 0;
      // 4) Lichtfeld: Mittel über das Papier, Löcher (Bilder) aus immer weiteren Umgebungen füllen
      const R = Math.max(2, Math.round((opt.glatt || 2) * xhPx / D));
      const stuetze = new Float32Array(W * H);
      for (let i = 0; i < stuetze.length; i++) stuetze[i] = papier[i] * gewicht[i];
      const felder = mitte.map((z) => {
        const wert = new Float32Array(W * H);
        for (let i = 0; i < wert.length; i++) wert[i] = stuetze[i] ? stuetze[i] * Math.log(Math.max(4, z[i])) : 0;
        let erg = new Float32Array(W * H), offen = new Uint8Array(W * H).fill(1), rest = W * H;
        for (let r = R; rest > 0 && r < 4 * Math.max(W, H); r *= 2) {
          // dreimal Kasten ≈ Gauß
          let zs = wert, ns = stuetze;
          for (let k = 0; k < 3; k++) { zs = kasten(zs, W, H, Math.max(1, Math.round(r / 2))); ns = kasten(ns, W, H, Math.max(1, Math.round(r / 2))); }
          for (let i = 0; i < erg.length; i++) if (offen[i] && ns[i] > 0.08) { erg[i] = zs[i] / ns[i]; offen[i] = 0; rest--; }
        }
        return erg;
      });
      // 5) Bezug: das Papier dort, wo es gut beleuchtet ist (oberes Viertel der Helligkeit)
      const hell = [];
      for (let i = 0; i < papier.length; i++) if (papier[i]) hell.push(0.299 * Math.exp(felder[0][i]) + 0.587 * Math.exp(felder[1][i]) + 0.114 * Math.exp(felder[2][i]));
      const grenze = quantil(hell, 0.75);
      const bezug = [0, 1, 2].map((c) => {
        const werte = [];
        for (let i = 0, k = 0; i < papier.length; i++) if (papier[i]) { if (hell[k++] >= grenze) werte.push(felder[c][i]); }
        return quantil(werte, 0.5);
      });
      // 6) anwenden
      const aus = new Uint8ClampedArray(data.length);
      for (let c = 0; c < 3; c++) {
        const gewinn = new Float32Array(W * H);
        for (let i = 0; i < gewinn.length; i++) gewinn[i] = Math.exp(bezug[c] - felder[c][i]);
        const voll = strecke(gewinn, W, H, w, h);
        for (let i = 0, o = c; i < w * h; i++, o += 4) aus[o] = data[o] * voll[i];
      }
      const papierfarbe = bezug.map(b => Math.exp(b));
      for (let o = 0; o < data.length; o += 4) {
        if (data[o + 3]) aus[o + 3] = 255;
        else { aus[o] = papierfarbe[0]; aus[o + 1] = papierfarbe[1]; aus[o + 2] = papierfarbe[2]; aus[o + 3] = 255; }
      }
      return { bild: { w, h, data: aus }, papierfarbe, raster: { W, H, D, w, h, papier, gueltig, kante: kanteBreit } };
    }

    // ───── kern/entzerren.js
    // Der ganze Weg: Foto → Zeilen → Flächenmodell → Feinkorrektur → gerade Seite → Licht angleichen.
    // Läuft unverändert im Browser und in Node. Bild = {w, h, data: Uint8ClampedArray RGBA}.






    /**
     * @param bild  Foto
     * @param opt   { brennweite: Pixel (aus den Fotodaten) | undefined, hauptpunkt: [cx,cy] | undefined,
     *                rand: Rand um den Text in Zeilenhöhen (Vorgabe 2.5), maxPixel: Obergrenze der Ausgabe,
     *                licht: true|false, fein: true|false }
     * @returns { bild, karte, diag }   karte: Ausgabepixel → Fotopixel auf einem Raster
     */
    function entzerre(bild, opt = {}) {
      const zeit = { start: Date.now() };
      const fund = findeZeilen(bild, opt.zeilen);
      zeit.zeilen = Date.now();
      const fBekannt = opt.brennweite > 0, kante = Math.max(bild.w, bild.h);
      const kam = { f: fBekannt ? opt.brennweite : 0.74 * kante, cx: opt.hauptpunkt?.[0] ?? (bild.w - 1) / 2, cy: opt.hauptpunkt?.[1] ?? (bild.h - 1) / 2, kante };
      // Die Brennweite lässt sich aus der Seite selbst schätzen, wenn zwei Fluchtrichtungen feststehen: ein senkrechter
      // Textrand und dazu ein zweiter Rand oder ein langer Block gleichen Zeilenabstands. Die Bildmitte lässt sich nicht
      // schätzen (bei flacher Seite grundsätzlich nicht, getestet: der Versuch schadet).
      const legtFest = (k) => {
        const stark = (s) => k.raender.filter(r => r.seite === s).reduce((m, r) => Math.max(m, r.idx.length), 0) >= 8;
        return (stark('a') && stark('e')) || ((stark('a') || stark('e')) && k.bloecke.reduce((m, b) => Math.max(m, b.idx.length), 0) >= 10);
      };
      let fit = passeAn(fund.zeilen, kam, opt.anpassen), geschaetzt = false;
      if (!fBekannt && opt.brennweiteSchaetzen !== false) {
        // unbekannte Kamera: erst mit Handy-Weitwinkel rechnen; legt die Seite die Brennweite fest, mitschätzen.
        // Tut sie es mit diesem Startwert nicht, einmal mit längerer Brennweite versuchen (beschnittenes oder gezoomtes Foto).
        for (const start of [0.74, 1.5]) {
          const k = start === 0.74 ? fit : passeAn(fund.zeilen, { ...kam, f: start * kante }, opt.anpassen);
          if (!legtFest(k)) continue;
          const frei = passeAn(fund.zeilen, { ...kam, f: start * kante }, { ...opt.anpassen, brennweiteFrei: true });
          if (legtFest(frei) && frei.f > 0.4 * kante && frei.f < 2.6 * kante) { fit = frei; geschaetzt = true; }
          break;
        }
      }
      zeit.modell = Date.now();
      const fein = opt.fein === false ? null : feinkorrektur(fit);
      const mod = fit.modell, tmp = [0, 0, 0];
      const xh = fein ? fein.xh : fit.xhPx / mod.f;
      const du = fein ? fein.du : () => 0, dv = fein ? fein.dv : () => 0;

      // Rahmen: Hülle des Textes in korrigierten Koordinaten plus Rand
      let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      const tiefen = [];
      for (const z of fit.zeilen) for (const q of [z.anfang, z.ende, ...z.basis]) {
        mod.rueck(q[0], q[1], tmp); tiefen.push(tmp[2]);
        const u = tmp[0] - du(tmp[0], tmp[1]), v = tmp[1] - dv(tmp[0], tmp[1]);
        if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v;
      }
      // Zeilenhöhe: gemessener Abstand in den Blöcken, sonst das Dreifache der Mittellänge
      const abst = fit.bloecke.map(b => (fit.lage[b.idx[b.idx.length - 1]].v - fit.lage[b.idx[0]].v) / (b.idx.length - 1));
      const zeilenhoehe = abst.length ? quantil(abst, 0.5) : 3 * xh, rand = (opt.rand ?? 8) * zeilenhoehe;
      const text = { u0, u1, v0: v0 - xh, v1 };
      let rahmen = { u0: u0 - rand, u1: u1 + rand, v0: v0 - xh - rand, v1: v1 + rand };
      // (u',v') → Foto
      const zuFoto = (us, vs, aus) => {
        let u = us, v = vs;
        for (let k = 0; k < 3; k++) { const nu = us + du(u, v), nv = vs + dv(u, v); u = nu; v = nv; }
        return mod.vor(u, v, aus);
      };
      // Rahmen einziehen, wo er aus dem Foto läuft: immer die Seite, die am weitesten draußen liegt
      const drin = (us, vs) => { zuFoto(us, vs, tmp); return tmp[0] >= 0 && tmp[1] >= 0 && tmp[0] <= bild.w - 1 && tmp[1] <= bild.h - 1 && tmp[2] > 0; };
      const draussen = (fn) => { let n = 0; for (let k = 0; k <= 40; k++) if (!fn(k / 40)) n++; return n / 41; };
      for (let runde = 0; runde < 200; runde++) {
        const s = 0.25 * zeilenhoehe, r = rahmen;
        const seiten = [
          ['v0', r.v0 < text.v0 ? draussen(t => drin(r.u0 + t * (r.u1 - r.u0), r.v0)) : 0, () => { r.v0 = Math.min(text.v0, r.v0 + s); }],
          ['v1', r.v1 > text.v1 ? draussen(t => drin(r.u0 + t * (r.u1 - r.u0), r.v1)) : 0, () => { r.v1 = Math.max(text.v1, r.v1 - s); }],
          ['u0', r.u0 < text.u0 ? draussen(t => drin(r.u0, r.v0 + t * (r.v1 - r.v0))) : 0, () => { r.u0 = Math.min(text.u0, r.u0 + s); }],
          ['u1', r.u1 > text.u1 ? draussen(t => drin(r.u1, r.v0 + t * (r.v1 - r.v0))) : 0, () => { r.u1 = Math.max(text.u1, r.u1 - s); }],
        ].sort((p, q) => q[1] - p[1]);
        if (seiten[0][1] <= 0.03) break;
        seiten[0][2]();
      }
      // Maßstab: so fein wie das Foto an der nahen Seite, begrenzt durch maxPixel
      let ppe = mod.f / quantil(tiefen, 0.2);
      const maxPixel = opt.maxPixel || 16e6;
      const flaeche = (rahmen.u1 - rahmen.u0) * (rahmen.v1 - rahmen.v0) * ppe * ppe;
      if (flaeche > maxPixel) ppe *= Math.sqrt(maxPixel / flaeche);
      const W = Math.max(8, Math.round((rahmen.u1 - rahmen.u0) * ppe)), H = Math.max(8, Math.round((rahmen.v1 - rahmen.v0) * ppe));

      // Karte auf grobem Raster, dazwischen linear
      const schritt = 8, gw = Math.ceil((W - 1) / schritt) + 1, gh = Math.ceil((H - 1) / schritt) + 1;
      const sx = new Float32Array(gw * gh), sy = new Float32Array(gw * gh);
      for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
        zuFoto(rahmen.u0 + i * schritt / ppe, rahmen.v0 + j * schritt / ppe, tmp);
        sx[j * gw + i] = tmp[2] > 0 ? tmp[0] : -1e6; sy[j * gw + i] = tmp[1];
      }
      let karte = { W, H, X0: 0, Y0: 0, schritt, gw, gh, sx, sy, ppe, rahmen };
      zeit.karte = Date.now();
      let roh = taste(bild, karte);
      zeit.abtasten = Date.now();
      // Textpunkte im Ausgabebild (Keime für die Papierfläche)
      const keime = [];
      for (const z of fit.zeilen) for (let k = 0; k < z.basis.length; k += 3) {
        mod.rueck(z.basis[k][0], z.basis[k][1], tmp);
        keime.push([(tmp[0] - du(tmp[0], tmp[1]) - rahmen.u0) * ppe, (tmp[1] - dv(tmp[0], tmp[1]) - rahmen.v0) * ppe - 0.5 * xh * ppe]);
      }
      const licht = gleicheLichtAn(roh, xh * ppe, keime, opt.lichtOpt);
      zeit.licht = Date.now();
      // Zuschnitt auf das Blatt: Tisch und Fotorand abschneiden, aber nie in den Text
      let ergebnis = opt.licht === false ? roh : licht.bild;
      if (opt.zuschnitt !== false) {
        let t = { x0: (text.u0 - rahmen.u0) * ppe, x1: (text.u1 - rahmen.u0) * ppe, y0: (text.v0 - rahmen.v0) * ppe, y1: (text.v1 - rahmen.v0) * ppe };
        // Als Text, der im Bild bleiben muss, zählt nur, was auf dem Papier steht. Scheinzeilen auf Tisch oder Stoff
        // dürfen den Zuschnitt nicht aufhalten.
        {
          const r = licht.raster, aufPapier = keime.filter(q => {
            const X = Math.floor(q[0] / r.D), Y = Math.floor(q[1] / r.D);
            for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const xx = X + dx, yy = Y + dy; if (xx >= 0 && yy >= 0 && xx < r.W && yy < r.H && r.papier[yy * r.W + xx]) return true; }
            return false;
          });
          if (aufPapier.length >= 0.5 * keime.length && aufPapier.length < keime.length) {
            const hx = aufPapier.map(q => q[0]), hy = aufPapier.map(q => q[1]), saum = 1.5 * xh * ppe;
            t = { x0: Math.max(t.x0, Math.min(...hx) - saum), x1: Math.min(t.x1, Math.max(...hx) + saum), y0: Math.max(t.y0, Math.min(...hy) - saum), y1: Math.min(t.y1, Math.max(...hy) + saum) };
          }
        }
        const k = blattKasten(licht.raster, t, zeilenhoehe * ppe);
        if (k.x0 > 0 || k.y0 > 0 || k.x1 < W - 1 || k.y1 < H - 1) {
          ergebnis = schneide(ergebnis, k); roh = schneide(roh, k);
          karte = { ...karte, W: k.x1 - k.x0 + 1, H: k.y1 - k.y0 + 1, X0: k.x0, Y0: k.y0 };
          for (const q of keime) { q[0] -= k.x0; q[1] -= k.y0; }
        }
      }
      return {
        bild: ergebnis, roh, karte, licht, keime,
        diag: {
          zeilen: fit.zeilen.length, raender: fit.raender.map(r => r.seite + r.idx.length), bloecke: fit.bloecke.map(b => b.idx.length),
          brennweite: fit.f, brennweiteGeschaetzt: geschaetzt, hauptpunkt: [fit.modell.cx, fit.modell.cy], kostenGrund: fit.kostenGrund, xhAusgabe: xh * ppe, protokoll: fit.protokoll,
          zeit: { zeilen: zeit.zeilen - zeit.start, modell: zeit.modell - zeit.zeilen, karte: zeit.karte - zeit.modell, abtasten: zeit.abtasten - zeit.karte, licht: zeit.licht - zeit.abtasten },
        },
        fit, fein,
      };
    }

    // Karte an einer Ausgabestelle auswerten → Fotokoordinate
    function karteBei(karte, X, Y, aus) {
      const { schritt, gw, gh, sx, sy } = karte;
      const gx = (X + (karte.X0 || 0)) / schritt, gy = (Y + (karte.Y0 || 0)) / schritt;
      const ix = Math.min(gw - 2, Math.max(0, Math.floor(gx))), iy = Math.min(gh - 2, Math.max(0, Math.floor(gy))), tx = gx - ix, ty = gy - iy, o = iy * gw + ix;
      aus[0] = (sx[o] * (1 - tx) + sx[o + 1] * tx) * (1 - ty) + (sx[o + gw] * (1 - tx) + sx[o + gw + 1] * tx) * ty;
      aus[1] = (sy[o] * (1 - tx) + sy[o + 1] * tx) * (1 - ty) + (sy[o + gw] * (1 - tx) + sy[o + gw + 1] * tx) * ty;
      return aus;
    }

    // Foto nach der Karte abtasten (bikubisch nach Catmull-Rom; außerhalb des Fotos Alpha 0)
    function taste(bild, karte) {
      const { W, H } = karte, { w, h, data } = bild, aus = new Uint8ClampedArray(W * H * 4), p = [0, 0];
      const gewichte = (t, g) => { const t2 = t * t, t3 = t2 * t; g[0] = -0.5 * t3 + t2 - 0.5 * t; g[1] = 1.5 * t3 - 2.5 * t2 + 1; g[2] = -1.5 * t3 + 2 * t2 + 0.5 * t; g[3] = 0.5 * t3 - 0.5 * t2; };
      const gx = [0, 0, 0, 0], gy = [0, 0, 0, 0];
      for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) {
        karteBei(karte, X, Y, p);
        const x = p[0], y = p[1], o = (Y * W + X) * 4;
        if (!(x >= 0 && y >= 0 && x <= w - 1 && y <= h - 1)) continue;
        const ix = Math.floor(x), iy = Math.floor(y);
        gewichte(x - ix, gx); gewichte(y - iy, gy);
        let r = 0, g = 0, b = 0;
        for (let j = 0; j < 4; j++) {
          const yy = Math.min(h - 1, Math.max(0, iy - 1 + j)) * w;
          for (let i = 0; i < 4; i++) {
            const q = (yy + Math.min(w - 1, Math.max(0, ix - 1 + i))) * 4, k = gx[i] * gy[j];
            r += k * data[q]; g += k * data[q + 1]; b += k * data[q + 2];
          }
        }
        aus[o] = r; aus[o + 1] = g; aus[o + 2] = b; aus[o + 3] = 255;
      }
      return { w: W, h: H, data: aus };
    }

    function schneide(bild, k) {
      const W = k.x1 - k.x0 + 1, H = k.y1 - k.y0 + 1, aus = new Uint8ClampedArray(W * H * 4);
      for (let y = 0; y < H; y++) aus.set(bild.data.subarray(((y + k.y0) * bild.w + k.x0) * 4, ((y + k.y0) * bild.w + k.x0 + W) * 4), y * W * 4);
      return { w: W, h: H, data: aus };
    }

    // Kasten um das Blatt, in zwei Schritten. Der Text bleibt immer drin.
    // 1. Fotorand: von jeder Seite Zeilen/Spalten wegnehmen, die über den Rand des Fotos hinausragen.
    // 2. Tisch: „draußen“ ist Nicht-Papier, das mit dem Bildrand zusammenhängt. Weggenommen wird nur, was direkt am
    //    Rand beginnt und mindestens zwei Zeilenhöhen dick ist – ein Kopfband oder ein Bild, über dem noch Papier
    //    liegt, bleibt stehen. Lieber ein Streifen Tisch zu viel als ein Stück Seite zu wenig.
    function blattKasten(raster, text, zeilenhoehe) {
      const { W, H, D, papier, gueltig } = raster;
      let x0 = 0, x1 = W - 1, y0 = 0, y1 = H - 1;
      const tx0 = Math.max(0, Math.floor(text.x0 / D)), tx1 = Math.min(W - 1, Math.ceil(text.x1 / D)), ty0 = Math.max(0, Math.floor(text.y0 / D)), ty1 = Math.min(H - 1, Math.ceil(text.y1 / D));
      const zeile = (feld, y) => { let n = 0; for (let x = x0; x <= x1; x++) n += feld[y * W + x]; return n / (x1 - x0 + 1); };
      const spalte = (feld, x) => { let n = 0; for (let y = y0; y <= y1; y++) n += feld[y * W + x]; return n / (y1 - y0 + 1); };
      const ungueltig = Uint8Array.from(gueltig, v => 1 - v);
      for (let runde = 0; runde < W + H; runde++) {
        const s = [[y0 < ty0 ? zeile(ungueltig, y0) : 0, () => y0++], [y1 > ty1 ? zeile(ungueltig, y1) : 0, () => y1--], [x0 < tx0 ? spalte(ungueltig, x0) : 0, () => x0++], [x1 > tx1 ? spalte(ungueltig, x1) : 0, () => x1--]].sort((a, b) => b[0] - a[0]);
        if (s[0][0] <= 0.02) break;
        s[0][1]();
      }
      const aussen = new Uint8Array(W * H), stapel = [];
      const start = (x, y) => { const i = y * W + x; if (x >= x0 && x <= x1 && y >= y0 && y <= y1 && !papier[i] && !aussen[i]) { aussen[i] = 1; stapel.push(i); } };
      for (let x = x0; x <= x1; x++) { start(x, y0); start(x, y1); }
      for (let y = y0; y <= y1; y++) { start(x0, y); start(x1, y); }
      while (stapel.length) {
        const i = stapel.pop(), x = i % W, y = (i - x) / W;
        start(x - 1, y); start(x + 1, y); start(x, y - 1); start(x, y + 1);
      }
      const dick = Math.ceil(2 * zeilenhoehe / D), saum = Math.ceil(1.5 * zeilenhoehe / D);
      for (let runde = 0; runde < 2; runde++) {
        // Lauf vom Rand nach innen, solange überwiegend draußen; nur anwenden, wenn dick genug, dann noch einen Saum
        let n = 0; while (y0 + n < ty0 && zeile(aussen, y0 + n) > 0.5) n++;
        if (n >= dick) { y0 += n; for (let k = 0; k < saum && y0 < ty0 && zeile(aussen, y0) > 0.04; k++) y0++; }
        n = 0; while (y1 - n > ty1 && zeile(aussen, y1 - n) > 0.5) n++;
        if (n >= dick) { y1 -= n; for (let k = 0; k < saum && y1 > ty1 && zeile(aussen, y1) > 0.04; k++) y1--; }
        n = 0; while (x0 + n < tx0 && spalte(aussen, x0 + n) > 0.5) n++;
        if (n >= dick) { x0 += n; for (let k = 0; k < saum && x0 < tx0 && spalte(aussen, x0) > 0.04; k++) x0++; }
        n = 0; while (x1 - n > tx1 && spalte(aussen, x1 - n) > 0.5) n++;
        if (n >= dick) { x1 -= n; for (let k = 0; k < saum && x1 > tx1 && spalte(aussen, x1) > 0.04; k++) x1--; }
      }
      return { x0: x0 * D, y0: y0 * D, x1: Math.min(raster.w - 1, (x1 + 1) * D - 1), y1: Math.min(raster.h - 1, (y1 + 1) * D - 1) };
    }

    return entzerre;
  }

  function imArbeiter(kern) {
    const entzerre = kern();
    self.onmessage = (e) => {
      const { w, h, puffer, opt } = e.data, t0 = Date.now();
      try {
        const erg = entzerre({ w, h, data: new Uint8ClampedArray(puffer) }, opt || {}), aus = erg.bild.data.buffer;
        self.postMessage({ ok: true, w: erg.bild.w, h: erg.bild.h, puffer: aus, diag: erg.diag, ms: Date.now() - t0 }, [aus]);
      } catch (f) { self.postMessage({ ok: false, fehler: String(f && f.message || f), ms: Date.now() - t0 }); }
    };
  }

  let ohneArbeiter = false;
  function rechne(w, h, puffer, opt, zeitlimit) {
    const imHauptfaden = () => new Promise((gut, schlecht) => setTimeout(() => {
      const t0 = Date.now();
      try { const erg = kern()({ w, h, data: new Uint8ClampedArray(puffer) }, opt); gut({ ok: true, w: erg.bild.w, h: erg.bild.h, puffer: erg.bild.data.buffer, diag: erg.diag, ms: Date.now() - t0, hauptfaden: true }); }
      catch (f) { schlecht(f); }
    }, 30));
    if (ohneArbeiter || typeof Worker === 'undefined') return imHauptfaden();
    let arbeiter, adresse;
    try {
      adresse = URL.createObjectURL(new Blob(['(' + imArbeiter.toString() + ')(' + kern.toString() + ')'], { type: 'text/javascript' }));
      arbeiter = new Worker(adresse);
    } catch (f) { ohneArbeiter = true; if (adresse) URL.revokeObjectURL(adresse); return imHauptfaden(); }
    return new Promise((gut, schlecht) => {
      let gestartet = false;
      const ende = () => { clearTimeout(uhr); arbeiter.terminate(); URL.revokeObjectURL(adresse); };
      const uhr = setTimeout(() => { ende(); schlecht(new Error('Begradigen hat zu lange gedauert.')); }, zeitlimit);
      arbeiter.onmessage = (n) => { gestartet = true; ende(); n.data.ok ? gut(n.data) : schlecht(new Error(n.data.fehler)); };
      // Worker startet nicht (z. B. von der Seite verboten): einmal im Hauptfaden rechnen und es sich merken
      arbeiter.onerror = (f) => { ende(); if (gestartet) return schlecht(new Error(f.message || 'Fehler im Worker')); ohneArbeiter = true; imHauptfaden().then(gut, schlecht); };
      // Kopie schicken, damit der Puffer für den Notweg im Hauptfaden erhalten bleibt
      arbeiter.postMessage({ w, h, puffer, opt });
    });
  }

  // Brennweite aus den Fotodaten eines JPEG: FocalLengthIn35mmFilm (Exif 0xA405). null, wenn nicht vorhanden.
  async function liesBrennweite35(datei) {
    const b = new DataView(await datei.slice(0, 262144).arrayBuffer());
    if (b.byteLength < 4 || b.getUint16(0) !== 0xFFD8) return null;
    let p = 2;
    while (p + 4 <= b.byteLength) {
      const marke = b.getUint16(p), laenge = b.getUint16(p + 2);
      if ((marke & 0xFF00) !== 0xFF00 || marke === 0xFFDA) return null;
      if (marke === 0xFFE1 && p + 10 <= b.byteLength && b.getUint32(p + 4) === 0x45786966) { // "Exif"
        const t = p + 10, ende = Math.min(b.byteLength, p + 2 + laenge);
        if (t + 8 > ende) return null;
        const klein = b.getUint16(t) === 0x4949;
        const u16 = (o) => b.getUint16(o, klein), u32 = (o) => b.getUint32(o, klein);
        const suche = (ifd, kennung) => {
          if (ifd + 2 > ende) return null;
          const n = u16(ifd);
          for (let i = 0; i < n; i++) { const e = ifd + 2 + 12 * i; if (e + 12 > ende) return null; if (u16(e) === kennung) return e; }
          return null;
        };
        const zeiger = suche(t + u32(t + 4), 0x8769);
        if (zeiger === null) return null;
        const e = suche(t + u32(zeiger + 8), 0xA405);
        if (e === null) return null;
        const f = u16(e + 2) === 4 ? u32(e + 8) : u16(e + 8);
        return f > 0 && f < 2000 ? f : null;
      }
      p += 2 + laenge;
    }
    return null;
  }

  async function ladeBild(datei) {
    if (typeof createImageBitmap === 'function') {
      try { return await createImageBitmap(datei, { imageOrientation: 'from-image' }); } catch (f) { /* ältere Browser: nächster Weg */ }
      try { return await createImageBitmap(datei); } catch (f) { /* nächster Weg */ }
    }
    const adresse = URL.createObjectURL(datei);
    try {
      const bild = new Image();
      await new Promise((gut, schlecht) => { bild.onload = gut; bild.onerror = () => schlecht(new Error('Das Bild lässt sich nicht lesen.')); bild.src = adresse; });
      return bild;
    } finally { URL.revokeObjectURL(adresse); }
  }

  /**
   * @param datei  File oder Blob mit einem Foto
   * @param opt    kante: längste Kante, mit der gerechnet wird (Vorgabe 2016); qualitaet: JPEG 0..1 (0,9);
   *               zeitlimit in ms (60000); brennweite35: Kleinbild-Brennweite, falls die App sie schon kennt
   * @returns Blob (image/jpeg) der begradigten Seite
   */
  async function begradige(datei, opt = {}) {
    const t0 = Date.now();
    const [quelle, f35] = await Promise.all([ladeBild(datei), opt.brennweite35 ? opt.brennweite35 : liesBrennweite35(datei).catch(() => null)]);
    const bw = quelle.width || quelle.naturalWidth, bh = quelle.height || quelle.naturalHeight;
    const m = Math.min(1, (opt.kante || 2016) / Math.max(bw, bh)), w = Math.round(bw * m), h = Math.round(bh * m);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(quelle, 0, 0, w, h);
    if (quelle.close) quelle.close();
    const daten = g.getImageData(0, 0, w, h);
    c.width = c.height = 0;
    // Die Kleinbild-Brennweite gilt für das volle Sensorbild. Nur bei 4:3 ist das Foto sicher unbeschnitten.
    const vierDrei = Math.abs(Math.max(w, h) / Math.min(w, h) - 4 / 3) < 0.02;
    const brennweite = f35 && vierDrei ? f35 / 43.27 * Math.hypot(w, h) : undefined;
    const antwort = await rechne(w, h, daten.data.buffer, brennweite ? { brennweite } : {}, opt.zeitlimit || 60000);
    const c2 = document.createElement('canvas'); c2.width = antwort.w; c2.height = antwort.h;
    c2.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(antwort.puffer), antwort.w, antwort.h), 0, 0);
    const blob = await new Promise((gut, schlecht) => c2.toBlob(b => b ? gut(b) : schlecht(new Error('Das Ergebnis lässt sich nicht speichern.')), 'image/jpeg', opt.qualitaet || 0.9));
    c2.width = c2.height = 0;
    Scan.letzte = {
      eingabe: [bw, bh], gerechnet: [w, h], ausgabe: [antwort.w, antwort.h], brennweite35: f35 || null, brennweiteBenutzt: !!brennweite,
      msRechnen: antwort.ms, msGesamt: Date.now() - t0, imWorker: !antwort.hauptfaden, diag: antwort.diag,
    };
    return blob;
  }

  const Scan = { begradige, liesBrennweite35, kern, letzte: null, version: '1.0.0' };
  wurzel.Scan = Scan;
})(typeof self !== 'undefined' ? self : this);
