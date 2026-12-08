/* Essais sur le Mac, sans Google : fait tourner backend/*.gs avec une fausse feuille en mémoire.
   node outils/serveur_local.js [port]   → http://localhost:port/?cle=cle-essai (noms inventés, code « essai-marie ») */
const fs = require('fs'), vm = require('vm'), http = require('http'), path = require('path'), crypto = require('crypto');
const R = path.join(__dirname, '..');
const u8 = a => Buffer.from(Array.from(a, b => b & 255)), s8 = b => Array.from(b, x => x > 127 ? x - 256 : x);
function creer() {
  const tables = {}, props = {}, cache = {}, env = { mails: [], envois: [], code: 201, declencheurs: [], tables, heure: null };
  const feuille = nom => tables[nom] && {
    getDataRange: () => ({ getDisplayValues: () => tables[nom].map(l => l.slice()) }),
    getLastRow: () => tables[nom].length, getMaxRows: () => 1000, insertRowsAfter() {}, setFrozenRows() {},
    getRange: (r, c, n, w) => ({
      setNumberFormat() { return this; },
      setValues(v) { if (v.length !== n || v.some(l => l.length !== w)) throw Error('dimensions'); v.forEach((l, i) => tables[nom][r - 1 + i] = l.map(x => { if (typeof x !== 'string' || /^=/.test(x)) throw Error('valeur'); return x.replace(/^'/, ''); })); },
      clearContent() { tables[nom].splice(r - 1, n); }
    })
  };
  const ss = { getSheetByName: feuille, insertSheet: n => { tables[n] = []; return feuille(n); } };
  class D extends Date { constructor(...a) { if (a.length) super(...a); else super(env.heure || Date.now()); } static now() { return env.heure || Date.now(); } }
  const ctx = {
    console, Date: D,
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, flush() {} },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => props[k] = v }) },
    CacheService: { getScriptCache: () => ({ get: k => cache[k] || null, put: (k, v) => cache[k] = v, remove: k => delete cache[k] }) },
    ContentService: { MimeType: { JSON: 1 }, createTextOutput: t => ({ t, setMimeType() { return this; } }) },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'responsable@example.org' }) },
    MailApp: { sendEmail: m => env.mails.push(m) },
    UrlFetchApp: { fetchAll: q => q.map(x => { env.envois.push(x); return { getResponseCode: () => env.code, getContentText: () => '' }; }) },
    ScriptApp: { getProjectTriggers: () => env.declencheurs, newTrigger: f => { const o = { getHandlerFunction: () => f }; for (const k of ['timeBased', 'everyDays', 'atHour', 'inTimezone']) o[k] = () => o; o.create = () => env.declencheurs.push(o); return o; } },
    Utilities: {
      DigestAlgorithm: { SHA_256: 1 }, getUuid: () => crypto.randomUUID(), newBlob: s => ({ getBytes: () => s8(Buffer.from(s)) }),
      computeDigest: (_, a) => s8(crypto.createHash('sha256').update(u8(a)).digest()),
      computeHmacSha256Signature: (a, k) => s8(crypto.createHmac('sha256', u8(k)).update(u8(a)).digest()),
      base64EncodeWebSafe: a => u8(a).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'), base64DecodeWebSafe: s => s8(Buffer.from(s, 'base64url')),
      formatDate: d => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' }).format(d)
    }
  };
  const ec = crypto.createECDH('prime256v1'); ec.generateKeys();
  const hash = s => crypto.createHash('sha256').update(s).digest('hex');
  let code = fs.readFileSync(R + '/backend/Code.gs', 'utf8').replace('__VAPID_PUBLIC__', ec.getPublicKey('base64url'))
    .replace('__VAPID_PRIVE__', ec.getPrivateKey().toString('base64url').padStart(43, 'A')).replace('__CODE_EMPREINTE__', hash('essai-marie')).replace('__CLE_EMPREINTE__', hash('cle-essai')).replace('__SITE_URL__', 'https://example.org/');
  vm.createContext(ctx);
  for (const s of [fs.readFileSync(R + '/data/calendrier.js', 'utf8'), fs.readFileSync(R + '/backend/Push.gs', 'utf8'), code]) vm.runInContext(s, ctx);
  tables['Médecins'] = [['id', 'prenom', 'nom', 'statut', 'part', 'avant', 'responsable'],
    ['m0', 'Marie', 'RESPONSABLE', 'actif', '1', '1', 'oui'], ['m1', 'Zoé', 'TESTARD', 'actif', '1', '1', ''],
    ['m2', 'Anne-Lise', 'EXEMPLE', 'actif', '0.5', '0', ''], ['m3', 'Paul', 'DEMO', 'actif', '1', '2', ''],
    ['m4', 'Inès', 'ESSAI', 'actif', '1', '0', ''], ['m5', 'Lou', 'PAUSE', 'pause', '1', '0', '']];
  return { env, ctx, vapid: ec.getPublicKey(), post: o => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ cle: 'cle-essai', ...o }) } }).t) };
}
module.exports = { creer };
if (require.main === module) {
  const s = creer(), port = +process.argv[2] || 8931, types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
  http.createServer((q, r) => {
    if (q.method === 'POST') { let b = ''; q.on('data', x => b += x).on('end', () => setTimeout(() => r.end(s.ctx.doPost({ postData: { contents: b } }).t), 150)); return; }
    let f = decodeURIComponent(q.url.split('?')[0]); if (f === '/') f = '/index.html';
    if (f === '/config.js') { r.setHeader('content-type', 'text/javascript'); return r.end('window.CONFIG={API_URL:"/api"}'); }
    const p = path.join(R, f);
    if (!p.startsWith(R) || !fs.existsSync(p)) { r.statusCode = 404; return r.end(); }
    r.setHeader('content-type', (types[path.extname(p)] || 'text/plain') + '; charset=utf-8'); r.end(fs.readFileSync(p));
  }).listen(port, '127.0.0.1', () => console.log('http://localhost:' + port));
}
