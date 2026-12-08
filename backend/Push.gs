/**
 * Notifications « Web Push » (iPhone, Android, ordinateur), sans service tiers.
 * Chiffrement RFC 8291 (aes128gcm) et signature VAPID RFC 8292, en JavaScript pur
 * car Apps Script ne propose ni courbe P-256 ni AES.
 */
var P_ = BigInt('0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff');
var N_ = BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551');
var G_ = [BigInt('0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'),
          BigInt('0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5')];
var B_ = BigInt('0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b');
var O0 = BigInt(0), O1 = BigInt(1), O2 = BigInt(2), O3 = BigInt(3), O4 = BigInt(4), O8 = BigInt(8);

function mod_(a, m) { var r = a % m; return r < O0 ? r + m : r; }
function inv_(a, m) {
  var x = mod_(a, m), y = m, u = O1, v = O0;
  while (x > O1) { var q = y / x, t = y - q * x; y = x; x = t; t = v - q * u; v = u; u = t; }
  return mod_(u, m);
}
/* Coordonnées jacobiennes */
function dbl_(p) {
  if (p[2] === O0) return p;
  var zz = mod_(p[2] * p[2], P_), yy = mod_(p[1] * p[1], P_), s = mod_(O4 * p[0] * yy, P_);
  var m = mod_(O3 * (p[0] - zz) * (p[0] + zz), P_), x = mod_(m * m - O2 * s, P_);
  return [x, mod_(m * (s - x) - O8 * yy * yy, P_), mod_(O2 * p[1] * p[2], P_)];
}
function add_(p, q) {
  if (p[2] === O0) return q;
  if (q[2] === O0) return p;
  var z1 = mod_(p[2] * p[2], P_), z2 = mod_(q[2] * q[2], P_);
  var u1 = mod_(p[0] * z2, P_), u2 = mod_(q[0] * z1, P_), s1 = mod_(p[1] * z2 * q[2], P_), s2 = mod_(q[1] * z1 * p[2], P_);
  if (u1 === u2) return s1 === s2 ? dbl_(p) : [O1, O1, O0];
  var h = u2 - u1, r = s2 - s1, hh = mod_(h * h, P_), hhh = mod_(h * hh, P_), v = mod_(u1 * hh, P_);
  var x = mod_(r * r - hhh - O2 * v, P_);
  return [x, mod_(r * (v - x) - s1 * hhh, P_), mod_(h * p[2] * q[2], P_)];
}
function mul_(k, pt) {
  var r = [O1, O1, O0], q = [pt[0], pt[1], O1];
  for (var i = 255; i >= 0; i--) { r = dbl_(r); if ((k >> BigInt(i)) & O1) r = add_(r, q); }
  var zi = inv_(r[2], P_), z2 = mod_(zi * zi, P_);
  return [mod_(r[0] * z2, P_), mod_(r[1] * z2 * zi, P_)];
}

/* Octets : tableaux de nombres 0-255 (Apps Script utilise des octets signés : conversion aux frontières) */
function non_(a) { return a.map(function (b) { return b & 255; }); }
function sig_(a) { return a.map(function (b) { return b > 127 ? b - 256 : b; }); }
function big_(a) { return BigInt('0x' + a.map(function (b) { return ('0' + b.toString(16)).slice(-2); }).join('')); }
function oct32_(n) {
  var h = n.toString(16), o = [];
  while (h.length < 64) h = '0' + h;
  for (var i = 0; i < 64; i += 2) o.push(parseInt(h.substr(i, 2), 16));
  return o;
}
function utf_(s) { return non_(Utilities.newBlob(s).getBytes()); }
function b64_(a) { return Utilities.base64EncodeWebSafe(sig_(a)).replace(/=+$/, ''); }
function deb64_(s) { s = String(s).replace(/^'+/, '').replace(/=+$/, ''); while (s.length % 4) s += '='; return non_(Utilities.base64DecodeWebSafe(s)); }
function sha_(a) { return non_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, sig_(a))); }
function hmac_(cle, a) { return non_(Utilities.computeHmacSha256Signature(sig_(a), sig_(cle))); }
function alea_() { return sha_(utf_([0, 0, 0, 0].map(function () { return Utilities.getUuid(); }).join())); }
function scalaire_() { var k; do { k = big_(alea_()); } while (k === O0 || k >= N_); return k; }
function point_(a) {
  if (a.length !== 65 || a[0] !== 4) throw new Error('Clé de notification invalide');
  var x = big_(a.slice(1, 33)), y = big_(a.slice(33));
  if (x >= P_ || y >= P_ || mod_(y * y - (x * x * x - O3 * x + B_), P_) !== O0) throw new Error('Clé de notification invalide');
  return [x, y];
}
function brut_(p) { return [4].concat(oct32_(p[0]), oct32_(p[1])); }

function signer_(texte, priveOctets) {
  var d = big_(priveOctets), h = sha_(utf_(texte)), e = big_(h);
  for (;;) {
    var k = big_(hmac_(priveOctets, h.concat(alea_())));
    if (k === O0 || k >= N_) continue;
    var r = mod_(mul_(k, G_)[0], N_), s = mod_(inv_(k, N_) * (e + r * d), N_);
    if (r !== O0 && s !== O0) return oct32_(r).concat(oct32_(s));
  }
}

/* AES-128-GCM (chiffrement seul) */
var SBOX_ = (function () {
  var s = [], p = 1, q = 1;
  do {
    p = (p ^ (p << 1) ^ (p & 128 ? 0x11b : 0)) & 255;
    q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 255; if (q & 128) q ^= 9;
    s[p] = (q ^ ((q << 1) | (q >> 7)) ^ ((q << 2) | (q >> 6)) ^ ((q << 3) | (q >> 5)) ^ ((q << 4) | (q >> 4)) ^ 99) & 255;
  } while (p !== 1);
  s[0] = 99;
  return s;
})();
function cles_(k) {
  var w = k.slice(), rc = 1;
  for (var i = 16; i < 176; i += 4) {
    var t = w.slice(i - 4, i);
    if (i % 16 === 0) { t = [SBOX_[t[1]] ^ rc, SBOX_[t[2]], SBOX_[t[3]], SBOX_[t[0]]]; rc = (rc << 1) ^ (rc & 128 ? 0x11b : 0); }
    for (var j = 0; j < 4; j++) w.push(w[i - 16 + j] ^ t[j]);
  }
  return w;
}
function bloc_(w, b) {
  var s = b.map(function (x, i) { return x ^ w[i]; });
  function x2(a) { return ((a << 1) ^ (a & 128 ? 0x11b : 0)) & 255; }
  for (var r = 1; r <= 10; r++) {
    var t = [];
    for (var i = 0; i < 16; i++) t.push(SBOX_[s[(i + 4 * (i % 4)) % 16]]);
    if (r < 10) for (var c = 0; c < 16; c += 4) {
      var a = t.slice(c, c + 4), z = a[0] ^ a[1] ^ a[2] ^ a[3];
      for (var j = 0; j < 4; j++) t[c + j] = a[j] ^ z ^ x2(a[j] ^ a[(j + 1) % 4]);
    }
    s = t.map(function (x, n) { return x ^ w[16 * r + n]; });
  }
  return s;
}
function gcm_(cle, iv, clair) {
  var w = cles_(cle), zero = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  function ctr(n) { return bloc_(w, iv.concat([0, (n >> 16) & 255, (n >> 8) & 255, n & 255])); }
  var c = [];
  for (var i = 0; i < clair.length; i += 16) {
    var f = ctr(2 + i / 16);
    for (var j = i; j < Math.min(i + 16, clair.length); j++) c.push(clair[j] ^ f[j - i]);
  }
  var H = big_(bloc_(w, zero)), R = BigInt('0xe1000000000000000000000000000000'), y = O0;
  function bl16(a) { while (a.length < 16) a = a.concat([0]); return big_(a); }
  function gm(x) { var z = O0, v = H; for (var b = 127; b >= 0; b--) { if ((x >> BigInt(b)) & O1) z ^= v; v = v & O1 ? (v >> O1) ^ R : v >> O1; } return z; }
  for (i = 0; i < c.length; i += 16) y = gm(y ^ bl16(c.slice(i, i + 16)));
  y = gm(y ^ BigInt(c.length * 8));
  var tag = oct32_(y).slice(16), e = ctr(1);
  return c.concat(tag.map(function (x, n) { return x ^ e[n]; }));
}

function chiffrer_(texte, p256dh, auth) {
  var ua = deb64_(p256dh), k = scalaire_(), asPub = brut_(mul_(k, G_)), sel = alea_().slice(0, 16);
  var secret = oct32_(mul_(k, point_(ua))[0]);
  var ikm = hmac_(hmac_(deb64_(auth), secret), utf_('WebPush: info').concat([0], ua, asPub, [1]));
  var prk = hmac_(sel, ikm);
  var cek = hmac_(prk, utf_('Content-Encoding: aes128gcm').concat([0, 1])).slice(0, 16);
  var iv = hmac_(prk, utf_('Content-Encoding: nonce').concat([0, 1])).slice(0, 12);
  return sel.concat([0, 0, 16, 0, 65], asPub, gcm_(cek, iv, utf_(texte).concat([2])));
}

/* Seuls les vrais services de notification sont acceptés comme destination. */
function adressePush_(u) {
  return /^https:\/\/([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)\/[^\s]*$/i.test(String(u || ''));
}

/* Envoie à une liste d'abonnements. Renvoie { envoyes: [ids d'accès], morts: [adresses à oublier] }. */
function pousser_(abonnes, notif) {
  var texte = JSON.stringify({ titre: notif.titre, texte: String(notif.texte).slice(0, 900), lien: notif.lien || '' });
  var prive = deb64_(VAPID_PRIVE), jwt = {}, req = [], suivis = [];
  abonnes.forEach(function (a) {
    try {
      if (!adressePush_(a.adresse)) return;
      var o = a.adresse.match(/^https:\/\/[^\/]+/)[0];
      if (!jwt[o]) {
        var t = b64_(utf_(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))) + '.' +
          b64_(utf_(JSON.stringify({ aud: o, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: SITE_URL })));
        jwt[o] = t + '.' + b64_(signer_(t, prive));
      }
      req.push({
        url: a.adresse, method: 'post', contentType: 'application/octet-stream', muteHttpExceptions: true,
        headers: { TTL: '259200', Urgency: 'high', 'Content-Encoding': 'aes128gcm', Authorization: 'vapid t=' + jwt[o] + ', k=' + VAPID_PUBLIC },
        payload: sig_(chiffrer_(texte, a.p256dh, a.auth))
      });
      suivis.push(a);
    } catch (e) { console.error('Notification non préparée : ' + e); }
  });
  var out = { envoyes: [], morts: [], erreurs: [] };
  if (!req.length) return out;
  try {
    UrlFetchApp.fetchAll(req).forEach(function (r, i) {
      var c = r.getResponseCode();
      if (c >= 200 && c < 300) out.envoyes.push(suivis[i].acces);
      else if (c === 404 || c === 410) out.morts.push(suivis[i].adresse);
      else { var msg = c + (r.getContentText() ? ' ' + r.getContentText().slice(0, 120) : ''); out.erreurs.push(msg); console.error('Notification refusée : ' + msg); }
    });
  } catch (e) { out.erreurs.push(String(e)); console.error('Envoi des notifications impossible : ' + e); }
  return out;
}
