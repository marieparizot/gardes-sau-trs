const t = require('node:test'), A = require('node:assert'), crypto = require('crypto'), { creer } = require('../outils/serveur_local.js');
const J = c => c.repeat(64);
function abo() { const e = crypto.createECDH('prime256v1'); e.generateKeys(); const auth = crypto.randomBytes(16); return { e, auth, s: { endpoint: 'https://web.push.apple.com/' + crypto.randomUUID(), keys: { p256dh: e.getPublicKey('base64url'), auth: auth.toString('base64url') } } }; }
function dechiffrer(b, a) {
  b = Buffer.from(b.map(x => x & 255)); const sel = b.subarray(0, 16), pub = b.subarray(21, 86), c = b.subarray(86);
  const hk = (s, i, inf, n) => Buffer.from(crypto.hkdfSync('sha256', i, s, inf, n));
  const ikm = hk(a.auth, a.e.computeSecret(pub), Buffer.concat([Buffer.from('WebPush: info\0'), a.e.getPublicKey(), pub]), 32);
  const d = crypto.createDecipheriv('aes-128-gcm', hk(sel, ikm, Buffer.from('Content-Encoding: aes128gcm\0'), 16), hk(sel, ikm, Buffer.from('Content-Encoding: nonce\0'), 12));
  d.setAuthTag(c.subarray(-16)); const o = Buffer.concat([d.update(c.subarray(0, -16)), d.final()]);
  A.equal(o.at(-1), 2); return JSON.parse(o.subarray(0, -1));
}
function pret() {
  const s = creer(); s.env.heure = Date.parse('2026-12-08T10:00:00Z');
  A.equal(s.post({ action: 'demander', prenom: 'marie', nom: 'Responsable', jeton: J('a') }).statut, 'code');
  A.equal(s.post({ action: 'demander', prenom: 'marie', nom: 'Responsable', code: 'faux', jeton: J('a') }).erreur, 'Code incorrect');
  A.equal(s.post({ action: 'demander', prenom: 'marie', nom: 'Responsable', code: 'essai-marie', jeton: J('a') }).statut, 'ok');
  return s;
}
function entrer(s, prenom, nom, j, m, attente = true) {
  const r = s.post({ action: 'demander', prenom, nom, jeton: j });
  if (!attente) {
    A.equal(r.statut, 'ok');
    A.equal(s.post({ action: 'etat', jeton: j }).moi.id, m);
    return;
  }
  A.equal(r.statut, 'attente');
  const g = s.post({ action: 'etat', jeton: J('a') }).gestion, a = g.acces.filter(x => x.statut === 'attente').at(-1);
  A.equal(a.propose, m); A.ok(s.post({ action: 'decider', id: a.id, ok: true, medecin: m, jeton: J('a') }).ok);
}
t('calendrier 2027', () => {
  const C = creer().ctx.CALENDRIER, d = C.dates.map(x => x.d);
  // du samedi 9/01 au 30/11 : 47 samedis + 47 dimanches, plus les 6 fériés de semaine
  A.equal(d[0], '2027-01-09');
  A.equal(C.dates.filter(x => x.jour === 6).length, 47); A.equal(C.dates.filter(x => x.jour === 0).length, 47);
  A.deepEqual(d.filter(x => ![0, 6].includes(new Date(x).getUTCDay())), ['2027-03-29', '2027-05-06', '2027-05-17', '2027-07-14', '2027-11-01', '2027-11-11']);
  A.equal(C.periodes.reduce((n, p) => n + C.datesDe(p.id).length, 0), 100);
});
t('accès : première connexion en attente, reconnexion directe si déjà accepté, variante validée et révocation', () => {
  const s = pret(), n = s.env.mails.length;
  // première connexion d'un médecin listé : en attente de validation, aucune donnée exposée
  A.equal(s.post({ action: 'demander', prenom: 'zoe', nom: 'Testard', jeton: J('b') }).statut, 'attente');
  A.equal(s.env.mails.length, n + 1);
  const att = s.post({ action: 'etat', jeton: J('b') }); A.equal(att.statut, 'attente'); A.ok(!att.planning && !att.gestion);
  A.ok(!s.post({ action: 'voeux', voeux: { '2027-01-09': 'Je veux' }, jeton: J('b') }).ok);
  // validation par Marie
  const a0 = s.post({ action: 'etat', jeton: J('a') }).gestion.acces.find(x => x.statut === 'attente');
  A.equal(a0.propose, 'm1');
  s.post({ action: 'decider', id: a0.id, ok: true, medecin: 'm1', jeton: J('a') });
  const f = s.post({ action: 'etat', jeton: J('b') }); A.equal(f.statut, 'ok'); A.equal(f.moi.id, 'm1'); A.ok(!f.gestion && !f.moi.admin);
  // nouvel appareil une fois accepté : accès immédiat sans mail de demande et désidératas retrouvés
  A.ok(s.post({ action: 'voeux', voeux: { '2027-01-09': 'Je veux' }, jeton: J('b') }).ok);
  A.equal(s.post({ action: 'demander', prenom: 'Zoé', nom: 'TESTARD', jeton: J('1') }).statut, 'ok');
  A.equal(s.env.mails.length, n + 1);
  A.equal(s.post({ action: 'etat', jeton: J('1') }).voeux['2027-01-09'], 'Je veux');
  for (const x of ['decider', 'medecin', 'limite', 'message', 'planning']) A.match(s.post({ action: x, jeton: J('b') }).erreur, /Réservé/);
  // nom d'usage proche d'un médecin déjà accepté : invite à corriger sans envoyer de demande, sauf forcer: true
  A.equal(s.post({ action: 'demander', prenom: 'Zoé', nom: 'Testard-Dupont', jeton: J('2') }).statut, 'proche');
  A.equal(s.env.mails.length, n + 1);
  A.equal(s.post({ action: 'etat', jeton: J('2') }).statut, 'inconnu');
  A.equal(s.post({ action: 'demander', prenom: 'Zoé', nom: 'Testard-Dupont', jeton: J('2'), forcer: true }).statut, 'attente');
  A.equal(s.env.mails.length, n + 2);
  const e = s.post({ action: 'etat', jeton: J('2') }); A.equal(e.statut, 'attente'); A.ok(!e.planning && !e.gestion);
  A.ok(!s.post({ action: 'voeux', voeux: { '2027-01-10': 'Je veux' }, jeton: J('2') }).ok);
  // une fois validé par Marie, la variante est aussi reconnue automatiquement ensuite
  const a = s.post({ action: 'etat', jeton: J('a') }).gestion.acces.find(x => x.statut === 'attente');
  s.post({ action: 'decider', id: a.id, ok: true, medecin: 'm1', jeton: J('a') });
  A.equal(s.post({ action: 'demander', prenom: 'zoe', nom: 'testard dupont', jeton: J('3') }).statut, 'ok');
  A.equal(s.post({ action: 'etat', jeton: J('3') }).moi.id, 'm1');
  // retrait d'un seul appareil : les autres restent actifs et la reconnexion reste directe
  s.post({ action: 'decider', id: a.id, ok: false, jeton: J('a') });
  A.equal(s.post({ action: 'etat', jeton: J('2') }).statut, 'refuse');
  A.equal(s.post({ action: 'demander', prenom: 'zoe', nom: 'testard', jeton: J('4') }).statut, 'ok');
  // retrait de tous les appareils de m1 : la reconnexion repasse en attente
  for (const x of s.post({ action: 'etat', jeton: J('a') }).gestion.acces.filter(x => x.medecin === 'm1' && x.statut === 'ok')) {
    A.ok(s.post({ action: 'decider', id: x.id, ok: false, jeton: J('a') }).ok);
  }
  A.equal(s.post({ action: 'demander', prenom: 'zoe', nom: 'testard', jeton: J('5') }).statut, 'attente');
  A.equal(s.post({ action: 'demander', prenom: 'zoe', nom: 'testar', jeton: J('6') }).statut, 'attente');
  A.ok(!s.post({ action: 'demander', prenom: '=HYPERLINK', nom: 'x1', jeton: J('c') }).ok);
});
t('nom proche : détection faute de frappe et prénom/nom composé sans fuite pour non-validés ou admins', () => {
  const s = pret();
  entrer(s, 'Zoé', 'Testard', J('b'), 'm1');
  entrer(s, 'Anne-Lise', 'Exemple', J('c'), 'm2');
  // faute de frappe, prénom/nom composé ou découpage décalé → proche
  A.equal(s.post({ action: 'demander', prenom: 'Zoe', nom: 'Testar', jeton: J('1') }).statut, 'proche');
  A.equal(s.post({ action: 'demander', prenom: 'Anne', nom: 'Exemple', jeton: J('2') }).statut, 'proche');
  A.equal(s.post({ action: 'demander', prenom: 'Anne', nom: 'Lise Exemple', jeton: J('3') }).statut, 'proche');
  // même prénom seul ou nom inconnu → attente directe
  A.equal(s.post({ action: 'demander', prenom: 'Zoé', nom: 'Dupont', jeton: J('4') }).statut, 'attente');
  A.equal(s.post({ action: 'demander', prenom: 'Claire', nom: 'Inconnue', jeton: J('5') }).statut, 'attente');
  // médecin listé mais pas encore accepté (Paul DEMO) → pas d'indice
  A.equal(s.post({ action: 'demander', prenom: 'Paul', nom: 'Damo', jeton: J('6') }).statut, 'attente');
  // responsable principale → pas d'indice
  A.equal(s.post({ action: 'demander', prenom: 'Marie', nom: 'Responsabl', jeton: J('7') }).statut, 'attente');
  // co-gestionnaire → pas d'indice (elle ne peut pas entrer automatiquement)
  entrer(s, 'Lou', 'Pause', J('f'), 'm5');
  A.ok(s.post({ action: 'medecin', medecin: { id: 'm5', gestion: 'oui' }, jeton: J('a') }).ok);
  A.equal(s.post({ action: 'demander', prenom: 'Lou', nom: 'Paus', jeton: J('8') }).statut, 'attente');
});
t('sans la clé du lien, le serveur refuse tout', () => {
  const s = pret();
  for (const cle of [undefined, '', 'autre', 1]) for (const action of ['etat', 'demander', 'appairer', 'message']) A.equal(s.post({ action, cle, prenom: 'Zoé', nom: 'Testard', jeton: J('a') }).erreur, 'Site réservé');
});
t('code : blocage après 10 essais', () => {
  const s = creer(); for (let i = 0; i < 10; i++) s.post({ action: 'demander', prenom: 'Marie', nom: 'Responsable', code: 'x', jeton: J('a') });
  A.match(s.post({ action: 'demander', prenom: 'Marie', nom: 'Responsable', code: 'essai-marie', jeton: J('a') }).erreur, /Trop/);
});
t('installation : code à usage unique', () => {
  const s = pret(); entrer(s, 'Testard', 'Zoé', J('b'), 'm1');
  const { code } = s.post({ action: 'installer', jeton: J('b') });
  A.ok(s.post({ action: 'appairer', code, jeton: J('c') }).ok); A.equal(s.post({ action: 'etat', jeton: J('c') }).moi.id, 'm1');
  A.ok(!s.post({ action: 'appairer', code, jeton: J('d') }).ok);
});
t('notification chiffrée et signée, lisible par le téléphone', () => {
  const s = pret(), a = abo(), b = abo(); A.ok(s.post({ action: 'abonner', abonnement: a.s, jeton: J('a') }).ok);
  A.equal(s.post({ action: 'demander', prenom: 'Nouveau', nom: 'Inconnu', jeton: J('b') }).statut, 'attente');
  A.deepEqual(dechiffrer(s.env.envois.at(-1).payload, a), { titre: "Demande d'accès", texte: 'Nouveau Inconnu demande à se connecter.', lien: '#gestion/acces' });
  const acc = s.post({ action: 'etat', jeton: J('a') }).gestion.acces.find(x => x.statut === 'attente');
  A.ok(s.post({ action: 'decider', id: acc.id, ok: true, medecin: 'm1', jeton: J('a') }).ok);
  A.ok(!s.post({ action: 'abonner', abonnement: { ...b.s, endpoint: 'https://evil.example/push.apple.com/' }, jeton: J('b') }).ok);
  A.ok(s.post({ action: 'abonner', abonnement: b.s, jeton: J('b') }).ok);
  s.env.envois.length = 0;
  const long = 'é'.repeat(700), r = s.post({ action: 'message', cible: 'tous', texte: long, jeton: J('a') });
  A.equal(r.recus, 2); A.equal(dechiffrer(s.env.envois[1].payload, b).texte, long);
  const m = s.env.envois[0].headers.Authorization.match(/^vapid t=(.+)\.(.+), k=(.+)$/);
  const key = crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: s.vapid.subarray(1, 33).toString('base64url'), y: s.vapid.subarray(33).toString('base64url') }, format: 'jwk' });
  A.ok(crypto.verify('sha256', Buffer.from(m[1]), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(m[2], 'base64url')));
  s.env.code = 410; s.post({ action: 'message', cible: 'tous', texte: 'x', jeton: J('a') });
  A.equal(s.env.tables['Notifications'].length, 1);
});
t('date sans personne : alerte unique, en ignorant les médecins en pause', () => {
  const s = pret(), noms = [['Zoé', 'Testard', 'b', 'm1'], ['Anne Lise', 'Exemple', 'c', 'm2'], ['Paul', 'Demo', 'd', 'm3'], ['Ines', 'Essai', 'e', 'm4']];
  noms.forEach(([p, n, j, m]) => entrer(s, p, n, J(j), m)); s.env.mails.length = 0;
  for (const j of 'abcd') s.post({ action: 'voeux', voeux: { '2027-01-09': 'Indisponible' }, jeton: J(j) });
  A.equal(s.env.mails.length, 0);
  s.post({ action: 'voeux', voeux: { '2027-01-09': 'Indisponible', '2027-01-10': 'Je veux' }, jeton: J('e') });
  A.equal(s.env.mails.length, 1); A.match(s.env.mails[0].body, /samedi 9 janvier/);
  s.post({ action: 'voeux', voeux: { '2027-01-16': 'Disponible' }, jeton: J('e') }); A.equal(s.env.mails.length, 1);
  // date limite dépassée : les dates sans réponse sont signalées à leur tour
  s.post({ action: 'limite', periode: 'p1', limite: '2026-12-15', jeton: J('a') }); s.env.mails.length = 0;
  s.env.heure = Date.parse('2026-12-13T08:00:00Z'); s.ctx.chaqueMatin(); A.equal(s.env.mails.length, 1); A.match(s.env.mails[0].body, /reste 2 jours/);
  s.env.heure = Date.parse('2026-12-16T08:00:00Z'); s.ctx.chaqueMatin(); A.equal(s.env.mails.length, 2); A.match(s.env.mails[1].subject, /dates sans personne/);
  const l = s.post({ action: 'etat', jeton: J('a') }).gestion.sansPersonne; A.ok(l.includes('2027-01-09') && !l.includes('2027-01-10') && !l.includes('2027-01-16') && !l.includes('2027-03-06'));
});
t('rappels, planning et verrouillage', () => {
  const s = pret(); entrer(s, 'Zoé', 'Testard', J('b'), 'm1'); entrer(s, 'Lou', 'Pause', J('f'), 'm5');
  A.ok(!s.post({ action: 'voeux', voeux: { '2027-01-09': 'Je veux' }, jeton: J('f') }).ok);
  const r = s.post({ action: 'message', cible: 'p1', periode: 'p1', rappel: 7, texte: 'Il ne vous reste que 7 jours', jeton: J('a') });
  A.equal(r.periodes[0].limite, '2026-12-15'); A.ok(r.periodes[0].rappel7);
  A.equal(s.post({ action: 'etat', jeton: J('b') }).messages.length, 1); A.equal(s.post({ action: 'etat', jeton: J('f') }).messages.length, 0);
  s.post({ action: 'planning', periode: 'p1', gardes: { '2027-01-09': 'm1' }, jeton: J('a') });
  A.deepEqual(s.post({ action: 'etat', jeton: J('b') }).planning, {});
  s.post({ action: 'planning', periode: 'p1', gardes: { '2027-01-09': 'm1' }, publie: true, jeton: J('a') });
  A.equal(s.post({ action: 'etat', jeton: J('f') }).planning['2027-01-09'].nom, 'Zoé TESTARD');
  A.deepEqual(s.post({ action: 'voeux', voeux: { '2027-01-10': 'Je veux', '2027-03-06': 'Je veux' }, jeton: J('b') }).refus, ['2027-01-10']);
});
t('notifications demandes d\'accès : test admin, rappel matinal et apostrophe Sheets', () => {
  const s = pret(), a = abo();
  entrer(s, 'Zoé', 'Testard', J('b'), 'm1');
  A.match(s.post({ action: 'testerNotif', jeton: J('b') }).erreur, /Réservé/);
  A.match(s.post({ action: 'testerNotif', jeton: J('a') }).erreur, /Activez/);
  A.ok(s.post({ action: 'abonner', abonnement: a.s, jeton: J('a') }).ok);
  A.ok(s.post({ action: 'testerNotif', jeton: J('a') }).ok);
  A.equal(dechiffrer(s.env.envois.at(-1).payload, a).lien, '#gestion/acces');
  // rappel matinal si une demande d'accès reste en attente
  A.equal(s.post({ action: 'demander', prenom: 'Nouveau', nom: 'Medecin', jeton: J('d') }).statut, 'attente');
  s.env.envois.length = 0;
  s.ctx.chaqueMatin();
  A.equal(s.env.envois.length, 1);
  A.match(dechiffrer(s.env.envois[0].payload, a).titre, /demande d'accès en attente/i);
  // apostrophe initiale éventuelle sur une clé base64url dans Sheets
  A.deepEqual(s.ctx.deb64_("'" + a.s.keys.auth), s.ctx.deb64_(a.s.keys.auth));
  // abonnement expiré (410) nettoyé par testerNotif
  s.env.code = 410;
  A.ok(!s.post({ action: 'testerNotif', jeton: J('a') }).ok);
  A.equal(s.post({ action: 'etat', jeton: J('a') }).notifs, false);
});
t('assistantes partagées 50 % : création, bascule et lecture tolérante (0,5 / 50% / 1/2)', () => {
  const s = pret();
  const r1 = s.post({ action: 'medecin', medecin: { prenom: 'Camille', nom: 'Partagee', part: '0.5' }, jeton: J('a') });
  const c = r1.gestion.medecins.find(m => m.nom === 'PARTAGEE');
  A.equal(c.part, 0.5);
  const r2 = s.post({ action: 'medecin', medecin: { id: c.id, part: '1' }, jeton: J('a') });
  A.equal(r2.gestion.medecins.find(m => m.id === c.id).part, 1);
  for (const v of ['0.5', '0,5', '50%', '50 %', '1/2']) A.equal(s.ctx.part_(v), 0.5);
  for (const v of ['1', '', null, 'abc']) A.equal(s.ctx.part_(v), 1);
});
t('co-gestionnaire sans garde : accès gestion sans code personnel, sans désidératas, responsable principale protégée', () => {
  const s = pret();
  entrer(s, 'Lou', 'Pause', J('f'), 'm5');
  A.equal(s.post({ action: 'etat', jeton: J('f') }).moi.admin, false);
  // activer le rôle gestion sur m5 (déjà en pause)
  const r1 = s.post({ action: 'medecin', medecin: { id: 'm5', statut: 'pause', gestion: 'oui' }, jeton: J('a') });
  A.equal(r1.gestion.medecins.find(m => m.id === 'm5').gestion, true);
  // m5 a aussitôt l'accès gestion sans se reconnecter, reste non actif (pas de désidératas)
  const ef = s.post({ action: 'etat', jeton: J('f') });
  A.equal(ef.moi.admin, true); A.equal(ef.moi.actif, false); A.ok(ef.gestion);
  A.ok(s.post({ action: 'limite', periode: 'p1', limite: '2026-12-20', jeton: J('f') }).ok);
  // m5 ne peut ni modifier le rôle de la responsable principale ni retirer son accès
  A.ok(!s.post({ action: 'medecin', medecin: { id: 'm0', gestion: '' }, jeton: J('f') }).ok);
  const accMarie = ef.gestion.acces.find(x => x.medecin === 'm0');
  A.ok(!s.post({ action: 'decider', id: accMarie.id, ok: false, jeton: J('f') }).ok);
  // un nouvel appareil pour m5 (co-gestionnaire) demande toujours validation, puis hérite de admin='oui'
  entrer(s, 'Lou', 'Pause', J('9'), 'm5', true);
  A.equal(s.post({ action: 'etat', jeton: J('9') }).moi.admin, true);
  // retrait du rôle gestion coupe immédiatement tous ses appareils
  A.ok(s.post({ action: 'medecin', medecin: { id: 'm5', gestion: '' }, jeton: J('a') }).ok);
  A.equal(s.post({ action: 'etat', jeton: J('f') }).moi.admin, false);
  A.equal(s.post({ action: 'etat', jeton: J('9') }).moi.admin, false);
});
