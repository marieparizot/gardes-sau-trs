/**
 * Gardes SAU — serveur Google Apps Script rattaché à la Google Sheet privée de Marie.
 * Aucun nom de médecin dans ce fichier : la liste vit uniquement dans la feuille « Médecins ».
 * Les valeurs __ENTRE_TIRETS__ sont remplies par outils/deployer.py au moment de l'envoi à Google.
 */
var VAPID_PUBLIC = '__VAPID_PUBLIC__';
var VAPID_PRIVE = '__VAPID_PRIVE__';
var CODE_EMPREINTE = '__CODE_EMPREINTE__';   // empreinte du code de la responsable
var CLE_EMPREINTE = '__CLE_EMPREINTE__';     // empreinte de la clé du lien secret
var SITE_URL = '__SITE_URL__';

var TABLES = {
  'Médecins': ['id', 'prenom', 'nom', 'statut', 'part', 'avant', 'responsable'],
  'Accès': ['id', 'prenom', 'nom', 'medecin', 'statut', 'admin', 'empreinte', 'cree'],
  'Désidératas': ['date', 'medecin', 'choix', 'modifie'],
  'Planning': ['date', 'medecin'],
  'Périodes': ['id', 'limite', 'publie', 'rappel7', 'rappel2'],
  'Messages': ['id', 'texte', 'cible', 'cree'],
  'Notifications': ['acces', 'adresse', 'p256dh', 'auth']
};
var CHOIX = ['Je veux', 'Disponible', 'Indisponible'];

/* ---------------- tables ---------------- */
function feuille_(nom) {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), f = ss.getSheetByName(nom);
  if (!f) { f = ss.insertSheet(nom); f.getRange(1, 1, 1, TABLES[nom].length).setValues([TABLES[nom]]); f.setFrozenRows(1); }
  return f;
}
function lire_(nom) {
  var v = feuille_(nom).getDataRange().getDisplayValues(), c = TABLES[nom];
  return v.slice(1).filter(function (l) { return l[0] !== ''; }).map(function (l) {
    var o = {};
    c.forEach(function (k, i) { o[k] = String(l[i] === undefined ? '' : l[i]); });
    return o;
  });
}
/* Réécrit la table : d'abord les lignes, puis on efface ce qui dépasse (jamais de table vide entre les deux). */
function ecrire_(nom, lignes) {
  var f = feuille_(nom), c = TABLES[nom], avant = f.getLastRow();
  if (lignes.length) {
    if (f.getMaxRows() < lignes.length + 1) f.insertRowsAfter(f.getMaxRows(), lignes.length + 1 - f.getMaxRows());
    f.getRange(2, 1, lignes.length, c.length).setNumberFormat('@').setValues(lignes.map(function (o) {
      return c.map(function (k) { var t = String(o[k] === undefined || o[k] === null ? '' : o[k]); return /^[=+\-@']/.test(t) ? "'" + t : t; });
    }));
  }
  if (avant > lignes.length + 1) f.getRange(lignes.length + 2, 1, avant - lignes.length - 1, c.length).clearContent();
}

/* ---------------- outils ---------------- */
function empreinte_(s) { return sha_(utf_(String(s))).map(function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
function id_() { return 'x' + Utilities.getUuid().replace(/-/g, '').slice(0, 12); }
function aujourdhui_() { return Utilities.formatDate(new Date(), 'Europe/Paris', 'yyyy-MM-dd'); }
function ecart_(a, b) { return Math.round((Date.parse(b) - Date.parse(a)) / 864e5); }
function norm_(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]+/g, ' ').trim(); }
function nomPropre_(s) {
  s = String(s || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (!/^[A-Za-zÀ-ÖØ-öø-ÿŒœ][A-Za-zÀ-ÖØ-öø-ÿŒœ' ’-]*$/.test(s)) throw new Error('Écrivez votre prénom et votre nom, sans chiffre');
  return s;
}
function trouver_(l, cle, v) { return l.filter(function (x) { return x[cle] === v; })[0]; }
function nomDe_(m) { return m ? m.prenom + ' ' + m.nom : ''; }
function memeNom_(m, prenom, nom) {
  var a = norm_(m.prenom), b = norm_(m.nom), p = norm_(prenom), n = norm_(nom);
  return (a === p && b === n) || (a === n && b === p);
}
function dist_(a, b) {
  if (a === b) return 0;
  var m = a.length, n = b.length, i, j, p = [], c = [];
  if (!m) return n; if (!n) return m;
  for (j = 0; j <= n; j++) p[j] = j;
  for (i = 1; i <= m; i++) {
    c[0] = i;
    for (j = 1; j <= n; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    var t = p; p = c; c = t;
  }
  return p[n];
}
function motProche_(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  var l = Math.max(a.length, b.length), max = l <= 2 ? 0 : l <= 6 ? 1 : 2;
  return Math.abs(a.length - b.length) <= max && dist_(a, b) <= max;
}
function champProche_(x, y) {
  if (!x || !y) return false;
  if (motProche_(x.replace(/ /g, ''), y.replace(/ /g, ''))) return true;
  var tx = x.split(' ').filter(function (t) { return t.length >= 2; }), ty = y.split(' ').filter(function (t) { return t.length >= 2; });
  if (!tx.length || !ty.length) return false;
  var court = tx.length <= ty.length ? tx : ty, long = tx.length <= ty.length ? ty : tx;
  return court.every(function (t) { return long.some(function (u) { return motProche_(t, u); }); });
}
function paireProche_(p1, n1, p2, n2) {
  var a = norm_(p1), b = norm_(n1), c = norm_(p2), d = norm_(n2);
  if ((champProche_(a, c) && champProche_(b, d)) || (champProche_(a, d) && champProche_(b, c))) return true;
  var ab = (a + b).replace(/ /g, ''), cd = (c + d).replace(/ /g, ''), dc = (d + c).replace(/ /g, '');
  return motProche_(ab, cd) || motProche_(ab, dc);
}
function nomProche_(acces, meds, prenom, nom) {
  var ok = {}, okMeds = {};
  acces.forEach(function (a) { if (a.statut === 'ok' && a.medecin) ok[a.medecin] = true; });
  meds.forEach(function (m) { if (ok[m.id] && m.responsable !== 'oui' && m.responsable !== 'gestion') okMeds[m.id] = m; });
  return Object.keys(okMeds).some(function (id) { return paireProche_(okMeds[id].prenom, okMeds[id].nom, prenom, nom); }) ||
    acces.some(function (a) { return a.statut === 'ok' && okMeds[a.medecin] && paireProche_(a.prenom, a.nom, prenom, nom); });
}
function dateFr_(iso) {
  var d = new Date(iso + 'T12:00:00Z');
  return ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'][d.getUTCDay()] + ' ' + d.getUTCDate() + (d.getUTCDate() === 1 ? 'er ' : ' ') +
    ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'][d.getUTCMonth()];
}
function part_(v) {
  var s = String(v || '').trim().replace(',', '.').replace(/\s+/g, '');
  if (s === '1/2' || s === '50%') return 0.5;
  var n = Number(s);
  return n > 0 && n <= 1 ? n : 1;
}
function periodeId_(id) { if (!CALENDRIER.periode(id)) throw new Error('Période inconnue'); return id; }

/* ---------------- entrée ---------------- */
function doGet() { return ContentService.createTextOutput('Le serveur des gardes est prêt. Vous pouvez fermer cette page.'); }

function doPost(e) {
  var out;
  try {
    var d = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (typeof d.cle !== 'string' || empreinte_(d.cle) !== CLE_EMPREINTE) throw new Error('Site réservé');
    if (typeof d.jeton !== 'string' || !/^[a-f0-9]{64}$/.test(d.jeton)) throw new Error('Connexion invalide');
    if (d.action === 'etat') out = etat_(d);
    else if (d.action === 'testerNotif') out = testerNotif_(d);
    else {
      var lock = LockService.getScriptLock(), notifs = [];
      lock.waitLock(25000);
      try { out = agir_(d, notifs); SpreadsheetApp.flush(); } finally { lock.releaseLock(); }
      var n = notifs.map(envoyer_);
      if (n.length && out.ok && d.action === 'message') out.recus = n[0];
    }
  } catch (err) { out = { ok: false, erreur: String((err && err.message) || err) }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function agir_(d, notifs) {
  if (d.action === 'demander') return demander_(d, notifs);
  if (d.action === 'appairer') return appairer_(d);
  var acces = trouver_(lire_('Accès'), 'empreinte', empreinte_(d.jeton));
  if (!acces || acces.statut !== 'ok') throw new Error('Accès non validé');
  switch (d.action) {
    case 'voeux': return voeux_(d, acces, notifs);
    case 'abonner': return abonner_(d, acces);
    case 'installer':
      var code = empreinte_(alea_().join()).slice(0, 32);
      CacheService.getScriptCache().put('installer.' + code, acces.id, 21600);
      return { ok: true, code: code };
    case 'quitter':
      ecrire_('Notifications', lire_('Notifications').filter(function (n) { return n.acces !== acces.id; }));
      ecrire_('Accès', lire_('Accès').filter(function (a) { return a.id !== acces.id; }));
      return { ok: true };
  }
  if (acces.admin !== 'oui') throw new Error('Réservé à la responsable du planning');
  switch (d.action) {
    case 'decider': return decider_(d, notifs, acces);
    case 'medecin': return medecin_(d, notifs, acces);
    case 'limite': return limite_(d, notifs);
    case 'message': return message_(d, notifs);
    case 'planning': return planning_(d, notifs);
  }
  throw new Error('Action inconnue');
}

/* ---------------- accès ---------------- */
function demander_(d, notifs) {
  var prenom = nomPropre_(d.prenom), nom = nomPropre_(d.nom), emp = empreinte_(d.jeton);
  var acces = lire_('Accès'), deja = trouver_(acces, 'empreinte', emp);
  if (deja && deja.statut !== 'refuse') return { ok: true, statut: deja.statut };
  var meds = lire_('Médecins'), med = meds.filter(function (m) { return memeNom_(m, prenom, nom); })[0];
  if (!med) {
    var ids = {};
    acces.forEach(function (a) { if (a.statut === 'ok' && a.medecin && memeNom_(a, prenom, nom)) ids[a.medecin] = true; });
    var ks = Object.keys(ids);
    if (ks.length === 1) med = trouver_(meds, 'id', ks[0]);
  }
  var admin = !!(med && med.responsable === 'oui'), gestion = !!(med && med.responsable === 'gestion');
  var dejaAccepte = !!(med && acces.some(function (a) { return a.medecin === med.id && a.statut === 'ok'; }));
  var auto = !!(med && !admin && !gestion && dejaAccepte);
  if (admin) {
    if (!d.code) return { ok: true, statut: 'code' };
    var cache = CacheService.getScriptCache(), rates = Number(cache.get('rates') || 0);
    if (rates >= 10) throw new Error('Trop d\'essais. Réessayez dans 15 minutes.');
    if (empreinte_(String(d.code).trim()) !== CODE_EMPREINTE) { cache.put('rates', String(rates + 1), 900); throw new Error('Code incorrect'); }
    programmer_();
  } else if (!auto && acces.filter(function (a) { return a.statut === 'attente'; }).length >= 60) throw new Error('Trop de demandes en attente. Réessayez plus tard.');
  var statut = admin || auto ? 'ok' : 'attente';
  if (statut === 'attente' && !med && !d.forcer && nomProche_(acces, meds, prenom, nom)) return { ok: true, statut: 'proche' };
  acces = acces.filter(function (a) { return a.empreinte !== emp; });
  acces.push({ id: id_(), prenom: prenom, nom: nom, medecin: med ? med.id : '', statut: statut, admin: admin ? 'oui' : '', empreinte: emp, cree: new Date().toISOString() });
  ecrire_('Accès', acces);
  if (statut === 'attente') notifs.push({ admin: true, titre: 'Demande d\'accès', texte: prenom + ' ' + nom + ' demande à se connecter.', lien: '#gestion/acces' });
  return { ok: true, statut: statut };
}

/* iPhone : l'app de l'écran d'accueil ne partage pas la connexion de Safari.
   Un code à usage unique (6 h), créé par un appareil déjà validé, évite une 2e demande. */
function appairer_(d) {
  var cache = CacheService.getScriptCache(), cle = 'installer.' + String(d.code || '').slice(0, 64), src = cache.get(cle);
  var acces = lire_('Accès'), a = src && trouver_(acces, 'id', src);
  if (!a || a.statut !== 'ok') return { ok: false, erreur: 'Lien expiré' };
  cache.remove(cle);
  acces.push({ id: id_(), prenom: a.prenom, nom: a.nom, medecin: a.medecin, statut: 'ok', admin: a.admin, empreinte: empreinte_(d.jeton), cree: new Date().toISOString() });
  ecrire_('Accès', acces);
  return { ok: true, statut: 'ok' };
}

function decider_(d, notifs, moi) {
  var acces = lire_('Accès'), a = trouver_(acces, 'id', String(d.id));
  if (!a) throw new Error('Demande introuvable');
  if (a.id === moi.id) throw new Error('Vous ne pouvez pas retirer votre propre accès ici');
  var meds = lire_('Médecins'), moiMed = trouver_(meds, 'id', moi.medecin), cibleMed = trouver_(meds, 'id', a.medecin);
  if (!d.ok && cibleMed && cibleMed.responsable === 'oui' && !(moiMed && moiMed.responsable === 'oui')) throw new Error('Réservé à la responsable principale');
  if (d.ok) {
    var m = trouver_(meds, 'id', String(d.medecin));
    if (d.medecin === 'nouveau') {
      m = { id: id_(), prenom: a.prenom, nom: a.nom.toUpperCase(), statut: 'actif', part: '1', avant: '0', responsable: '' };
      meds.push(m); ecrire_('Médecins', meds);
    }
    if (!m) throw new Error('Choisissez le médecin correspondant');
    if (m.responsable === 'oui') throw new Error('Ce compte demande le code personnel');
    a.statut = 'ok'; a.medecin = m.id; a.admin = m.responsable === 'gestion' ? 'oui' : '';
  } else {
    a.statut = 'refuse'; a.admin = '';
    ecrire_('Notifications', lire_('Notifications').filter(function (n) { return n.acces !== a.id; }));
  }
  ecrire_('Accès', acces);
  return etat_(d);
}

function abonner_(d, acces) {
  var s = d.abonnement || {}, k = s.keys || {};
  if (!adressePush_(s.endpoint) || s.endpoint.length > 1000) throw new Error('Notifications non prises en charge sur ce navigateur');
  point_(deb64_(k.p256dh));
  if (deb64_(k.auth).length !== 16) throw new Error('Clé de notification invalide');
  var l = lire_('Notifications').filter(function (n) { return n.adresse !== s.endpoint && n.acces !== acces.id; });
  l.push({ acces: acces.id, adresse: s.endpoint, p256dh: k.p256dh, auth: k.auth });
  ecrire_('Notifications', l);
  return { ok: true };
}

/* ---------------- désidératas ---------------- */
function voeux_(d, acces, notifs) {
  var med = trouver_(lire_('Médecins'), 'id', acces.medecin);
  if (!med || med.statut !== 'actif') throw new Error('Vous n\'avez pas de désidératas à remplir pour l\'instant');
  var per = lire_('Périodes'), v = lire_('Désidératas'), idx = {}, maintenant = new Date().toISOString(), refus = [];
  v.forEach(function (x) { if (x.medecin === med.id) idx[x.date] = x; });
  Object.keys(d.voeux || {}).forEach(function (date) {
    var c = CALENDRIER.parDate[date], choix = d.voeux[date], p = c && trouver_(per, 'id', c.p);
    if (!c || (choix !== '' && CHOIX.indexOf(choix) < 0)) throw new Error('Choix invalide');
    if (p && p.publie) { refus.push(date); return; }
    if (idx[date]) { idx[date].choix = choix; idx[date].modifie = maintenant; }
    else { idx[date] = { date: date, medecin: med.id, choix: choix, modifie: maintenant }; v.push(idx[date]); }
  });
  v = v.filter(function (x) { return x.choix; });
  v.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.medecin < b.medecin ? -1 : 1; });
  ecrire_('Désidératas', v);
  alerter_(notifs);
  return { ok: true, refus: refus };
}

/* Dates sans personne : tout le monde a répondu « Indisponible », ou la date limite est passée sans volontaire. */
function sansPersonne_() {
  var actifs = lire_('Médecins').filter(function (m) { return m.statut === 'actif'; }), ok = {}, per = lire_('Périodes'), auj = aujourdhui_(), pris = {}, rep = {};
  actifs.forEach(function (m) { ok[m.id] = true; });
  lire_('Planning').forEach(function (x) { if (x.medecin) pris[x.date] = true; });
  lire_('Désidératas').forEach(function (x) {
    if (!ok[x.medecin]) return;
    var r = rep[x.date] = rep[x.date] || { n: 0, oui: 0 };
    r.n++; if (x.choix !== 'Indisponible') r.oui++;
  });
  return CALENDRIER.dates.filter(function (c) {
    var r = rep[c.d] || { n: 0, oui: 0 }, p = trouver_(per, 'id', c.p);
    if (c.d < auj || pris[c.d] || r.oui || !actifs.length) return false;
    return r.n >= actifs.length || !!(p && p.limite && p.limite < auj);
  }).map(function (c) { return c.d; });
}
/* Une seule notification par date ; si la date redevient couverte puis se vide, on prévient de nouveau. */
function alerter_(notifs) {
  var props = PropertiesService.getScriptProperties(), deja = JSON.parse(props.getProperty('alertes') || '[]'), l = sansPersonne_();
  var neuves = l.filter(function (d) { return deja.indexOf(d) < 0; });
  if (JSON.stringify(l) !== JSON.stringify(deja)) props.setProperty('alertes', JSON.stringify(l));
  if (neuves.length) notifs.push({
    admin: true, titre: neuves.length > 1 ? neuves.length + ' dates sans personne' : 'Une date sans personne',
    texte: 'Personne n\'est disponible : ' + neuves.slice(0, 8).map(dateFr_).join(', ') + (neuves.length > 8 ? '…' : '') + '.',
    lien: '#gestion/' + CALENDRIER.parDate[neuves[0]].p
  });
}

/* ---------------- responsable ---------------- */
function medecin_(d, notifs, moi) {
  var l = lire_('Médecins'), x = d.medecin || {}, m = trouver_(l, 'id', String(x.id || ''));
  if (!m) {
    var prenom = nomPropre_(x.prenom), nom = nomPropre_(x.nom).toUpperCase();
    if (l.some(function (y) { return memeNom_(y, prenom, nom); })) throw new Error('Ce médecin est déjà dans la liste');
    m = { id: id_(), prenom: prenom, nom: nom, statut: 'actif', part: '1', avant: '0', responsable: '' };
    l.push(m);
  }
  if (x.statut === 'actif' || x.statut === 'pause') m.statut = x.statut;
  if (x.part === '1' || x.part === '0.5') m.part = x.part;
  if (x.gestion === true || x.gestion === false || x.gestion === 'oui' || x.gestion === '') {
    var veux = x.gestion === true || x.gestion === 'oui';
    if (m.responsable === 'oui') throw new Error('Impossible de modifier le rôle de la responsable principale');
    var moiMed = moi && trouver_(l, 'id', moi.medecin);
    if (!veux && moiMed && moiMed.id === m.id) throw new Error('Vous ne pouvez pas retirer votre propre accès de gestion');
    m.responsable = veux ? 'gestion' : '';
    var acc = lire_('Accès'), mod = false;
    acc.forEach(function (a) {
      if (a.medecin === m.id && a.statut === 'ok') {
        var nv = veux ? 'oui' : '';
        if (a.admin !== nv) { a.admin = nv; mod = true; }
      }
    });
    if (mod) ecrire_('Accès', acc);
  }
  ecrire_('Médecins', l);
  alerter_(notifs);
  return etat_(d);
}
function periode_(l, id) {
  var p = trouver_(l, 'id', periodeId_(id));
  if (!p) { p = { id: id, limite: '', publie: '', rappel7: '', rappel2: '' }; l.push(p); }
  return p;
}
function limite_(d, notifs) {
  if (d.limite && !/^20\d\d-\d\d-\d\d$/.test(d.limite)) throw new Error('Date invalide');
  var l = lire_('Périodes');
  periode_(l, d.periode).limite = d.limite || '';
  ecrire_('Périodes', l);
  alerter_(notifs);
  return etat_(d);
}
/* cible : 'tous', ou 'p1'…'p6' = seulement les médecins qui n'ont pas fini cette période */
function message_(d, notifs) {
  var texte = String(d.texte || '').trim().slice(0, 900), cible = d.cible === 'tous' ? 'tous' : periodeId_(d.cible);
  if (!texte) throw new Error('Message vide');
  var dest = cible === 'tous' ? null : incomplets_(cible).map(function (m) { return m.id; });
  if (dest && !dest.length) throw new Error('Tout le monde a déjà rempli cette période');
  var l = lire_('Messages');
  l.push({ id: id_(), texte: texte, cible: dest ? dest.join(' ') : 'tous', cree: new Date().toISOString() });
  ecrire_('Messages', l.slice(-200));
  if (d.rappel === 7 || d.rappel === 2) {
    var per = lire_('Périodes'), p = periode_(per, d.periode);
    p['rappel' + d.rappel] = new Date().toISOString();
    if (!p.limite) p.limite = new Date(Date.parse(aujourdhui_()) + d.rappel * 864e5).toISOString().slice(0, 10);
    ecrire_('Périodes', per);
  }
  notifs.push({ dest: dest, titre: 'Gardes SAU', texte: texte, lien: d.periode ? '#voeux/' + periodeId_(d.periode) : '' });
  return etat_(d);
}
function incomplets_(p) {
  var n = {}, total = CALENDRIER.datesDe(p).length;
  lire_('Désidératas').forEach(function (x) { if (CALENDRIER.parDate[x.date] && CALENDRIER.parDate[x.date].p === p) n[x.medecin] = (n[x.medecin] || 0) + 1; });
  return lire_('Médecins').filter(function (m) { return m.statut === 'actif' && (n[m.id] || 0) < total; });
}
/* Enregistre les gardes d'une période ; publie = true (mise en ligne + notification) ou false (retirer) */
function planning_(d, notifs) {
  var id = periodeId_(d.periode), meds = lire_('Médecins'), g = d.gardes || {};
  var l = lire_('Planning').filter(function (x) { return !CALENDRIER.parDate[x.date] || CALENDRIER.parDate[x.date].p !== id; });
  CALENDRIER.datesDe(id).forEach(function (c) {
    if (!g[c.d]) return;
    if (!trouver_(meds, 'id', g[c.d])) throw new Error('Médecin inconnu');
    l.push({ date: c.d, medecin: g[c.d] });
  });
  l.sort(function (a, b) { return a.date < b.date ? -1 : 1; });
  ecrire_('Planning', l);
  if (d.publie === true || d.publie === false) {
    var per = lire_('Périodes'), p = periode_(per, id), avant = p.publie;
    p.publie = d.publie ? (avant || new Date().toISOString()) : '';
    ecrire_('Périodes', per);
    if (d.publie && !avant) notifs.push({ titre: 'Gardes SAU', texte: 'Le planning de garde ' + CALENDRIER.periode(id).nom.toLowerCase() + ' est en ligne.', lien: '#planning/' + id });
  }
  alerter_(notifs);
  return etat_(d);
}

/* ---------------- notifications ---------------- */
/* n.admin : la responsable ; n.dest : liste de médecins ; sinon tout le monde. Renvoie le nombre de personnes jointes. */
function envoyer_(n) {
  try {
    var par = {}, ok = {};
    lire_('Accès').forEach(function (a) {
      if (a.statut !== 'ok' || (n.admin ? a.admin !== 'oui' : n.dest && n.dest.indexOf(a.medecin) < 0)) return;
      par[a.id] = a.medecin;
    });
    var r = pousser_(lire_('Notifications').filter(function (x) { return par[x.acces] !== undefined; }), n);
    r.envoyes.forEach(function (a) { ok[par[a]] = true; });
    if (r.morts.length) {
      var lock = LockService.getScriptLock();
      lock.waitLock(20000);
      try { ecrire_('Notifications', lire_('Notifications').filter(function (x) { return r.morts.indexOf(x.adresse) < 0; })); SpreadsheetApp.flush(); } finally { lock.releaseLock(); }
    }
    var nb = Object.keys(ok).length;
    // La responsable est toujours prévenue : par mail tant que les notifications ne sont pas activées sur son téléphone.
    if (n.admin && !nb) MailApp.sendEmail({ to: Session.getEffectiveUser().getEmail(), subject: '[Gardes SAU] ' + n.titre, body: n.texte + '\n\n' + SITE_URL + (n.lien || '') });
    return nb;
  } catch (e) { console.error('Notification : ' + e); return 0; }
}

function testerNotif_(d) {
  var acces = trouver_(lire_('Accès'), 'empreinte', empreinte_(d.jeton));
  if (!acces || acces.statut !== 'ok') throw new Error('Accès non validé');
  if (acces.admin !== 'oui') throw new Error('Réservé à la responsable du planning');
  var sub = lire_('Notifications').filter(function (x) { return x.acces === acces.id; });
  if (!sub.length) throw new Error('Activez d\'abord les notifications sur cet appareil');
  var r = pousser_(sub, { titre: 'Demande d\'accès', texte: 'Les notifications pour les demandes d\'accès fonctionnent bien.', lien: '#gestion/acces' });
  if (r.morts.length) {
    var lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try { ecrire_('Notifications', lire_('Notifications').filter(function (x) { return r.morts.indexOf(x.adresse) < 0; })); SpreadsheetApp.flush(); } finally { lock.releaseLock(); }
  }
  if (!r.envoyes.length) throw new Error('Notification non reçue' + (r.erreurs && r.erreurs.length ? ' (' + r.erreurs[0] + ')' : '') + '. Réactivez les notifications.');
  return { ok: true };
}

function programmer_() {
  if (ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'chaqueMatin'; })) return;
  ScriptApp.newTrigger('chaqueMatin').timeBased().everyDays(1).atHour(9).inTimezone('Europe/Paris').create();
}
/* Tous les matins : demandes d'accès en attente, dates sans personne une fois la date limite passée, et « c'est le moment d'envoyer le rappel » à J-7 et J-2. */
function chaqueMatin() {
  var notifs = [], lock = LockService.getScriptLock(), auj = aujourdhui_();
  lock.waitLock(25000);
  try {
    alerter_(notifs);
    var att = lire_('Accès').filter(function (a) { return a.statut === 'attente'; });
    if (att.length) notifs.push({
      admin: true,
      titre: att.length > 1 ? att.length + ' demandes d\'accès en attente' : 'Une demande d\'accès en attente',
      texte: att.slice(0, 6).map(function (a) { return a.prenom + ' ' + a.nom; }).join(', ') + (att.length > 6 ? '…' : '') + '.',
      lien: '#gestion/acces'
    });
    lire_('Périodes').forEach(function (p) {
      if (!p.limite || p.publie) return;
      var j = ecart_(auj, p.limite);
      if ((j === 7 || j === 2) && !p['rappel' + j] && incomplets_(p.id).length) notifs.push({
        admin: true, titre: 'Rappel à envoyer', lien: '#gestion/' + p.id,
        texte: 'Il reste ' + j + ' jours pour ' + CALENDRIER.periode(p.id).nom.toLowerCase() + ' : touchez pour envoyer le rappel.'
      });
    });
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  notifs.forEach(envoyer_);
}

/* ---------------- ce que chacun reçoit ---------------- */
function etat_(d) {
  var acces = lire_('Accès'), a = trouver_(acces, 'empreinte', empreinte_(d.jeton));
  if (!a) return { ok: true, statut: 'inconnu' };
  if (a.statut !== 'ok') return { ok: true, statut: a.statut, prenom: a.prenom };
  var meds = lire_('Médecins'), moi = trouver_(meds, 'id', a.medecin), per = lire_('Périodes'), admin = a.admin === 'oui';
  if (!moi) return { ok: true, statut: 'inconnu' };
  var publie = {}, v = lire_('Désidératas'), plan = lire_('Planning'), notifs = lire_('Notifications');
  per.forEach(function (p) { if (p.publie) publie[p.id] = true; });
  var out = {
    ok: true, statut: 'ok', vapid: VAPID_PUBLIC,
    moi: { id: moi.id, prenom: moi.prenom, nom: moi.nom, actif: moi.statut === 'actif', admin: admin },
    notifs: notifs.some(function (n) { return n.acces === a.id; }),
    periodes: per.map(function (p) { return { id: p.id, limite: p.limite, publie: !!p.publie, rappel7: admin ? p.rappel7 : '', rappel2: admin ? p.rappel2 : '' }; }),
    voeux: {}, planning: {}, messages: []
  };
  v.forEach(function (x) { if (x.medecin === moi.id) out.voeux[x.date] = x.choix; });
  plan.forEach(function (x) { var c = CALENDRIER.parDate[x.date]; if (c && publie[c.p]) out.planning[x.date] = { id: x.medecin, nom: nomDe_(trouver_(meds, 'id', x.medecin)) }; });
  out.messages = lire_('Messages').filter(function (m) { return admin || m.cible === 'tous' || m.cible.split(' ').indexOf(moi.id) >= 0; })
    .slice(-20).reverse().map(function (m) { return { id: m.id, texte: m.texte, cree: m.cree }; });
  if (admin) {
    var joints = {}, connectes = {};
    acces.forEach(function (x) { if (x.statut === 'ok') { connectes[x.medecin] = true; if (notifs.some(function (n) { return n.acces === x.id; })) joints[x.medecin] = true; } });
    var tous = {}, gardes = {};
    v.forEach(function (x) { (tous[x.date] = tous[x.date] || {})[x.medecin] = x.choix; });
    plan.forEach(function (x) { gardes[x.date] = x.medecin; });
    out.gestion = {
      medecins: meds.map(function (m) { return { id: m.id, prenom: m.prenom, nom: m.nom, actif: m.statut === 'actif', part: part_(m.part), avant: Number(m.avant) || 0, responsable: m.responsable === 'oui', gestion: m.responsable === 'oui' || m.responsable === 'gestion', connecte: !!connectes[m.id], joint: !!joints[m.id] }; }),
      acces: acces.map(function (x) {
        var m = meds.filter(function (y) { return memeNom_(y, x.prenom, x.nom); })[0];
        return { id: x.id, prenom: x.prenom, nom: x.nom, medecin: x.medecin, propose: m ? m.id : '', statut: x.statut, cree: x.cree, moi: x.id === a.id };
      }),
      voeux: tous, gardes: gardes, sansPersonne: sansPersonne_()
    };
  }
  return out;
}
