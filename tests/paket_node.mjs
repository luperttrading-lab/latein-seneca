// Unabhängige Gegenrechnung zum Paket der Offline-App (app.js: verschluessle/entschluessle, dort WebCrypto):
// hier mit node:crypto (pbkdf2Sync, aes-256-gcm). Festgelegt ist nur das Verfahren: PBKDF2-SHA-256 mit 600 000 Runden,
// 16 Byte Salz, AES-GCM-256 mit 12 Byte IV, Prüfsumme (16 Byte) hinten am Chiffrat, alles Base64.
import { pbkdf2Sync, createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const RUNDEN = 600000;
const schluessel = (pw, salz) => pbkdf2Sync(Buffer.from(pw, 'utf8'), Buffer.from(salz, 'base64'), RUNDEN, 32, 'sha256');

export function verschluesseleNode(text, pw, salz = randomBytes(16).toString('base64')) {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', schluessel(pw, salz), iv);
  const daten = Buffer.concat([c.update(text, 'utf8'), c.final(), c.getAuthTag()]);
  return { salz, iv: iv.toString('base64'), daten: daten.toString('base64') };
}

export function entschluesseleNode(e, pw) {
  const roh = Buffer.from(e.daten, 'base64');
  const d = createDecipheriv('aes-256-gcm', schluessel(pw, e.salz), Buffer.from(e.iv, 'base64'));
  d.setAuthTag(roh.subarray(roh.length - 16));
  return Buffer.concat([d.update(roh.subarray(0, roh.length - 16)), d.final()]).toString('utf8');
}
