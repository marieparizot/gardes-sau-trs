(function () {
  'use strict';
  var C = CALENDRIER, VERSION = 12, API = window.CONFIG.API_URL;
  var app = document.getElementById('app'), S = null, jeton = lit('jeton'), file = lit('file') || {}, brouillon = null, envoi = '', dernierEnvoi = null, codeInstall = '';
  var JOURS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
  var MOIS = ['', 'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
  var CHOIX = [['Je veux', '--veux'], ['Disponible', '--dispo'], ['Indisponible', '--indispo']];
  var iOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var installee = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

  /* clé du lien secret : gardée dans l'adresse (écran d'accueil de l'iPhone) et sur l'appareil */
  var cle = new URLSearchParams(location.search).get('cle') || lit('cle') || '';
  if (cle) garde('cle', cle);

  /* ---------- outils ---------- */
  function lit(k) { try { return JSON.parse(localStorage.getItem('gardes.' + k)); } catch (e) { return null; } }
  function garde(k, v) { try { if (v === null) localStorage.removeItem('gardes.' + k); else localStorage.setItem('gardes.' + k, JSON.stringify(v)); } catch (e) {} }
  function h(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function info(t) { var e = document.getElementById('info'); e.textContent = t; e.className = 'vu'; clearTimeout(info.t); info.t = setTimeout(function () { e.className = ''; }, 3800); }
  function nouveauJeton() { return Array.from(crypto.getRandomValues(new Uint8Array(32)), function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
  function api(o) {
    return fetch(API, { method: 'POST', body: JSON.stringify(Object.assign({ cle: cle, jeton: jeton }, o)) })
      .then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .catch(function () { var e = new Error('Pas de connexion. Réessayez dans un instant.'); e.reseau = true; throw e; })
      .then(function (r) { if (r.erreur === 'Site réservé') { cle = ''; garde('cle', null); reserve(); } if (!r.ok) throw new Error(r.erreur || 'Une erreur est survenue'); return r; });
  }
  function numero(d) { var n = +d.slice(8); return n === 1 ? '1er' : String(n); }
  function jourLong(x) { return JOURS[x.jour] + ' ' + numero(x.d) + ' ' + MOIS[x.mois].toLowerCase(); }
  function dateLibre(iso) { var d = new Date(iso.length > 10 ? iso : iso + 'T12:00:00'); return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }); }
  function aujourdhui() { return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' }).format(new Date()); }
  function reste(iso) { return Math.round((Date.parse(iso) - Date.parse(aujourdhui())) / 864e5); }
  function per(id) { return S.periodes.filter(function (p) { return p.id === id; })[0] || { id: id, limite: '', publie: false }; }
  function voeu(d) { return file[d] !== undefined ? file[d] : S.voeux[d] || ''; }
  function med(id) { return S.gestion.medecins.filter(function (m) { return m.id === id; })[0]; }
  function nom(m) { return m ? m.prenom + ' ' + m.nom : ''; }
  function actifs() { return S.gestion.medecins.filter(function (m) { return m.actif; }); }
  function remplis(id, p) { return C.datesDe(p).filter(function (x) { return (S.gestion.voeux[x.d] || {})[id]; }).length; }
  function manquants(p) { var n = C.datesDe(p).length; return actifs().filter(function (m) { return remplis(m.id, p) < n; }); }
  function attente() { return S.gestion.acces.filter(function (a) { return a.statut === 'attente'; }); }
  function aller(r) { if (location.hash.slice(1) === r) dessiner(); else location.hash = r; }
  function retour(r, t) { return '<button class="retour" data-va="' + r + '">‹ ' + t + '</button>'; }
  function parMois(p, f) {
    return C.periode(p).mois.map(function (m) { return '<h2>' + MOIS[m] + ' ' + C.annee + '</h2><div class="liste">' + C.datesDe(p).filter(function (x) { return x.mois === m; }).map(f).join('') + '</div>'; }).join('');
  }

  /* ---------- données ---------- */
  function recevoir(r) {
    S = r;
    if (r.statut === 'ok') garde('etat', r); else { garde('etat', null); if (r.statut === 'inconnu') { jeton = null; garde('jeton', null); } }
  }
  function charger() {
    if (!cle) { reserve(); return Promise.resolve(); }
    if (!jeton) { S = null; dessiner(); return api({ action: 'etat', jeton: nouveauJeton() }).catch(function () {}); }  // vérifie la clé du lien
    return api({ action: 'etat' }).then(function (r) { if (planEnCours) return; recevoir(r); dessinerDoux(); if (r.statut === 'ok') pousserVoeux(); })
      .catch(function (e) { if (!cle) return; if (!S) { app.innerHTML = '<main class="entree"><h1>Gardes SAU</h1><p>' + h(e.message) + '</p><button class="btn" data-a="recharger">Réessayer</button></main>'; } else info(e.message); });
  }
  /* ne pas redessiner sous les doigts de quelqu'un qui écrit */
  function dessinerDoux() { var a = document.activeElement; if (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && app.contains(a)) return; dessiner(true); }

  /* ---------- écrans ---------- */
  function reserve() { app.innerHTML = '<main class="entree"><h1>Site réservé</h1><p>Ouvrez le lien complet qui vous a été envoyé.</p></main>'; }
  function adresse(i) { return location.pathname + '?cle=' + encodeURIComponent(cle) + (i ? '&i=' + i : ''); }
  function connexion(code, v, proche) {
    v = v || {};
    return '<main class="entree"><img src="assets/icon.svg" alt=""><h1>Gardes SAU 9h-21h</h1><p class="doux">Seniors des étages</p>' +
      (proche ? '<div class="carte bandeau"><b>Déjà un accès validé ?</b><p class="doux">Un prénom et un nom proches ont déjà été acceptés. Réécrivez votre prénom et votre nom exactement comme lors de votre première inscription pour entrer directement.</p></div>' : '') +
      '<form id="f-entrer"><label for="prenom">Prénom</label><input class="champ" id="prenom" autocomplete="given-name" required maxlength="40" value="' + h(v.prenom) + '">' +
      '<label for="nom">Nom de famille</label><input class="champ" id="nom" autocomplete="family-name" required maxlength="40" value="' + h(v.nom) + '">' +
      (code ? '<label for="code">Code personnel</label><input class="champ" id="code" type="password" autocomplete="current-password" required>' : '') +
      '<p></p><button class="btn large">' + (code ? 'Entrer' : 'Se connecter') + '</button></form>' +
      (proche ? '<p><button class="lien" type="button" data-a="forcer">Envoyer quand même la demande à Marie</button></p>' : '') +
      (!code && !proche ? '<p class="doux">Si votre accès a déjà été validé par Marie, vous entrez directement sur votre compte. Sinon, une demande lui est envoyée.</p>' : '') +
      (iOS && !installee ? '<p class="doux">Vous pourrez ajouter l\'application à votre écran d\'accueil une fois connecté.</p>' : '') + '</main>';
  }
  function patienter() {
    var r = S.statut === 'refuse';
    return '<main class="entree"><img src="assets/icon.svg" alt=""><h1>' + (r ? 'Accès non validé' : 'Demande envoyée') + '</h1><p>' +
      (r ? 'Votre demande n\'a pas été acceptée. Contactez la responsable du planning si c\'est une erreur.' : 'Bonjour ' + h(S.prenom) + '. Dès que Marie aura validé votre accès, cette page s\'ouvrira toute seule. Vous pouvez la fermer et revenir plus tard.') +
      '</p><button class="lien" data-a="recommencer">' + (r ? 'Refaire une demande' : 'Corriger mon nom') + '</button></main>';
  }
  function accueil() {
    var pub = S.periodes.filter(function (p) { return p.publie; }), m = S.messages[0], vus = lit('vu'), auj = aujourdhui();
    var ouvertes = C.periodes.filter(function (p) { return !per(p.id).publie && C.datesDe(p.id).some(function (x) { return !voeu(x.d); }); });
    var proch = C.dates.filter(function (x) { return x.d >= auj && S.planning[x.d] && S.planning[x.d].id === S.moi.id; })[0];
    var t = !S.moi.actif ? 'Rien à remplir pour l\'instant' : ouvertes.length ? 'À compléter : ' + ouvertes[0].nom.toLowerCase() + ' (ou modifier)' : 'Tout est rempli · voir ou modifier';
    var html = '<main><h1>Bonjour ' + h(S.moi.prenom) + '</h1><p class="doux">Gardes SAU 9h-21h, seniors des étages</p>';
    if (m && vus !== m.id) html += '<div class="carte"><p class="doux">Message du ' + h(dateLibre(m.cree)) + '</p><p class="message">' + h(m.texte) + '</p><button class="lien" data-a="vu" data-id="' + h(m.id) + '">J\'ai lu</button></div>';
    html += '<div class="dossiers">' + (S.moi.actif || !S.moi.admin ? '<button class="dossier" style="--c:#1f5c5a" data-va="voeux"><b>Mes désidératas</b><span>' + h(t) + '</span></button>' : '') +
      '<button class="dossier" style="--c:#3f5f82" data-va="planning"><b>Planning de garde</b><span>' + (proch ? 'Ma prochaine garde : ' + h(jourLong(proch).toLowerCase()) : pub.length ? 'Voir les gardes' : 'Pas encore publié') + '</span></button>';
    if (S.moi.admin) {
      var a = attente().length, s = S.gestion.sansPersonne.length, l = [];
      if (a) l.push(a + (a > 1 ? ' demandes d\'accès' : ' demande d\'accès'));
      if (s) l.push(s + (s > 1 ? ' dates sans personne' : ' date sans personne'));
      html += '<button class="dossier gestion" data-va="gestion"><b>Gestion</b><span' + (l.length ? ' class="alerte"' : '') + '>' + (l.join(', ') || 'Accès, rappels, messages et planning') + '</span></button>';
    }
    html += '</div>';
    if (!S.notifs || !(window.Notification && Notification.permission === 'granted')) html += '<h2>Recevoir les notifications</h2><p class="doux">' + (S.moi.admin ? 'Demandes d\'accès, dates sans personne, rappels et sortie du planning.' : 'Un rappel avant la date limite, et un message à la sortie du planning.') + '</p>' + boutonNotif();
    if (S.messages.length) html += '<p><button class="lien" data-va="messages">Tous les messages</button></p>';
    return html + '</main>';
  }
  function boutonNotif() {
    if (iOS && !installee) return '<button class="btn clair large" data-va="installer">Installer l\'application</button>';
    if (!('PushManager' in window)) return '<p class="doux">Ce navigateur ne gère pas les notifications. Sur téléphone, mettez-le à jour (iOS 16.4 minimum).</p>';
    if (Notification.permission === 'denied') return '<p class="doux">Les notifications sont bloquées : autorisez « Gardes SAU » dans les réglages de votre téléphone.</p>';
    return '<button class="btn clair large" data-a="notifs">Activer les notifications</button>';
  }
  function installer() {
    return '<main>' + retour('', 'Accueil') + '<h1>Installer l\'application</h1><p>Dans Safari, sans quitter cette page :</p><div class="carte"><ol><li>Touchez le bouton <b>Partager</b> (carré avec une flèche vers le haut).</li><li>Choisissez <b>Sur l\'écran d\'accueil</b>, puis <b>Ajouter</b>.</li><li>Ouvrez « Gardes SAU » depuis l\'écran d\'accueil et touchez <b>Activer les notifications</b>.</li></ol></div>' +
      '<p class="doux">' + (codeInstall ? 'Page prête : vous n\'aurez pas à refaire de demande d\'accès si vous ouvrez l\'application aujourd\'hui. Ne partagez pas cette page.' : 'Préparation en cours…') + '</p></main>';
  }
  function messages() {
    return '<main>' + retour('', 'Accueil') + '<h1>Messages</h1>' + (S.messages.map(function (m) { return '<div class="carte"><p class="doux">' + h(dateLibre(m.cree)) + '</p><p class="message">' + h(m.texte) + '</p></div>'; }).join('') || '<p class="doux">Aucun message.</p>') + '</main>';
  }
  function voeuxPeriodes() {
    if (!S.moi.actif) return '<main>' + retour('', 'Accueil') + '<h1>Mes désidératas</h1><div class="carte"><p>Vous n\'avez pas de désidératas à remplir pour l\'instant.</p><p class="doux">Le planning de garde reste consultable.</p></div></main>';
    return '<main>' + retour('', 'Accueil') + '<h1>Mes désidératas</h1><p class="doux">Vous pouvez revoir et modifier vos choix tant que le planning n\'est pas publié.</p><div class="liste">' + C.periodes.map(function (p) {
      var l = C.datesDe(p.id), n = l.filter(function (x) { return voeu(x.d); }).length, q = per(p.id), j = q.limite ? reste(q.limite) : null;
      return '<button class="ligne" data-va="voeux/' + p.id + '"><span>' + p.nom + (q.limite && !q.publie ? '<small' + (j <= 7 && n < l.length ? ' class="alerte"' : '') + '>Avant le ' + h(dateLibre(q.limite)) + '</small>' : '') + '</span><span class="etat num' + (n === l.length ? ' fait' : '') + '">' + (q.publie ? 'Planning publié' : n === l.length ? 'Rempli' : n + ' / ' + l.length) + '</span></button>';
    }).join('') + '</div></main>';
  }
  function voeuxPeriode(p) {
    if (!S.moi.actif) return voeuxPeriodes();
    var q = per(p), l = C.datesDe(p);
    return '<main>' + retour('voeux', 'Mes désidératas') + '<h1>' + C.periode(p).nom + '</h1>' +
      (q.publie ? '<p class="doux">Le planning est publié : les désidératas ne sont plus modifiables.</p>' : '<p class="doux">' + (q.limite ? 'À remplir avant le ' + h(dateLibre(q.limite)) + '. ' : '') + 'Modifiable à tout moment (enregistrement automatique).</p>') +
      '<div class="statut num"><span id="compte">' + l.filter(function (x) { return voeu(x.d); }).length + ' / ' + l.length + ' dates remplies</span><span id="envoi">' + envoi + '</span></div>' +
      parMois(p, function (x) {
        return '<div class="date"><strong>' + JOURS[x.jour] + ' ' + numero(x.d) + '</strong>' + (x.ferie ? ' <span class="ferie">' + x.ferie + '</span>' : '') + '<div class="choix" role="group" aria-label="' + jourLong(x) + '">' +
          CHOIX.map(function (c) { return '<button style="--k:var(' + c[1] + ')" data-a="voeu" data-d="' + x.d + '" data-c="' + c[0] + '" aria-pressed="' + (voeu(x.d) === c[0]) + '"' + (q.publie ? ' disabled' : '') + '>' + c[0] + '</button>'; }).join('') + '</div></div>';
      }) + '</main>';
  }
  function planningPeriodes() {
    return '<main>' + retour('', 'Accueil') + '<h1>Planning de garde</h1><div class="liste">' + C.periodes.map(function (p) {
      var pub = per(p.id).publie, n = C.datesDe(p.id).filter(function (x) { return S.planning[x.d] && S.planning[x.d].id === S.moi.id; }).length;
      return '<button class="ligne" data-va="planning/' + p.id + '"' + (pub ? '' : ' disabled') + '><span>' + p.nom + '</span><span class="etat' + (pub && n ? ' fait' : '') + '">' + (!pub ? 'À venir' : n ? n + (n > 1 ? ' gardes pour moi' : ' garde pour moi') : 'Publié') + '</span></button>';
    }).join('') + '</div></main>';
  }
  function planningPeriode(p) {
    if (!per(p).publie) return planningPeriodes();
    return '<main>' + retour('planning', 'Planning de garde') + '<h1>' + C.periode(p).nom + '</h1><p class="doux">Gardes de 9h à 21h</p>' + parMois(p, function (x) {
      var g = S.planning[x.d], moi = g && g.id === S.moi.id;
      return '<div class="ligne' + (moi ? ' moi' : '') + '"><span>' + JOURS[x.jour] + ' ' + numero(x.d) + (x.ferie ? '<small>' + x.ferie + '</small>' : '') + '</span><span class="etat' + (g ? '' : ' alerte') + '" style="' + (g ? 'color:var(--encre)' : '') + '">' + (g ? h(g.nom) : 'À pourvoir') + '</span></div>';
    }) + '</main>';
  }

  /* ---------- gestion (Marie) ---------- */
  function gestion() {
    var a = attente().length, co = S.gestion.medecins.filter(function (m) { return m.connecte; }).length;
    return '<main>' + retour('', 'Accueil') + '<h1>Gestion</h1><div class="liste">' +
      '<button class="ligne" data-va="gestion/acces"><span>Demandes d\'accès</span><span class="etat' + (a ? ' alerte' : '') + '">' + (a ? a + ' à valider' : 'Aucune') + '</span></button>' +
      '<button class="ligne" data-va="gestion/medecins"><span>Médecins</span><span class="etat num">' + co + ' / ' + S.gestion.medecins.length + ' connectés</span></button>' +
      '<button class="ligne" data-a="ecrire"><span>Écrire à tout le monde</span><span class="etat">›</span></button></div>' +
      '<h2>Désidératas et planning</h2><div class="liste">' + C.periodes.map(function (p) {
        var s = C.datesDe(p.id).filter(function (x) { return S.gestion.sansPersonne.indexOf(x.d) >= 0; }).length, n = actifs().length;
        return '<button class="ligne" data-va="gestion/' + p.id + '"><span>' + p.nom + (s ? '<small class="alerte">' + s + (s > 1 ? ' dates' : ' date') + ' sans personne</small>' : '') + '</span><span class="etat num' + (per(p.id).publie ? ' fait' : '') + '">' + (per(p.id).publie ? 'Publié' : (n - manquants(p.id).length) + ' / ' + n + ' ont fini') + '</span></button>';
      }).join('') + '</div></main>';
  }
  function gestionAcces() {
    var l = attente(), ok = S.gestion.acces.filter(function (a) { return a.statut === 'ok' && !a.moi; });
    var actifsNotifs = S.notifs && window.Notification && Notification.permission === 'granted';
    return '<main>' + retour('gestion', 'Gestion') + '<h1>Demandes d\'accès</h1>' + (l.map(function (a) {
      var deja = ok.some(function (x) { return x.medecin === a.propose; });
      return '<div class="carte"><b>' + h(a.prenom + ' ' + a.nom) + '</b><p class="doux">' + (!a.propose ? 'Ce nom n\'est pas dans la liste : choisissez le médecin correspondant.' : deja ? 'Déjà connecté sur un autre appareil. En cas de doute, demandez-lui confirmation.' : 'Reconnu dans la liste des médecins.') + '</p>' +
        '<label for="s' + a.id + '">Médecin</label><select class="champ" id="s' + a.id + '"><option value="">Choisir</option>' + S.gestion.medecins.filter(function (m) { return !m.responsable; }).map(function (m) { return '<option value="' + h(m.id) + '"' + (m.id === a.propose ? ' selected' : '') + '>' + h(nom(m)) + '</option>'; }).join('') + '<option value="nouveau">Ajouter comme nouveau médecin</option></select>' +
        '<div class="rangee"><button class="btn" data-a="accepter" data-id="' + a.id + '">Accepter</button><button class="btn clair" data-a="refuser" data-id="' + a.id + '">Refuser</button></div></div>';
    }).join('') || '<p class="doux">Aucune demande en attente.</p>') +
      '<h2>Notifications</h2><div class="carte">' + (actifsNotifs ?
        '<p class="doux">Vous recevez une notification sur cet appareil à chaque nouvelle demande d\'accès.</p><button class="btn clair large" data-a="testerNotif">Envoyer une notification de test</button>' :
        '<p class="doux">Activez les notifications pour être prévenue tout de suite sur cet appareil à chaque demande d\'accès (sinon vous recevez un e-mail).</p>' + boutonNotif()) + '</div>' +
      (ok.length ? '<h2>Appareils connectés</h2><div class="liste">' + ok.map(function (a) { var c = med(a.medecin), moiM = med(S.moi.id), prot = c && c.responsable && !(moiM && moiM.responsable); return '<div class="ligne"><span>' + h(nom(c) || a.prenom + ' ' + a.nom) + '<small>Depuis le ' + h(dateLibre(a.cree)) + '</small></span>' + (prot ? '' : '<button class="lien" data-a="retirer" data-id="' + a.id + '">Retirer</button>') + '</div>'; }).join('') + '</div>' : '') + '</main>';
  }
  function gestionMedecins() {
    return '<main>' + retour('gestion', 'Gestion') + '<h1>Médecins</h1><p class="doux">« En pause » : sans désidératas ni garde. « 50 % » : 2× moins de gardes. « Gestion » : accès à la gestion du planning. Visible uniquement en gestion.</p><div class="liste">' + S.gestion.medecins.map(function (m) {
      var n = m.avant + Object.keys(S.gestion.gardes).filter(function (d) { return S.gestion.gardes[d] === m.id; }).length;
      return '<div class="date"><strong>' + h(nom(m)) + '</strong><div class="noms">' + h([m.gestion ? 'gestion du planning' : '', !m.actif ? 'ne fait pas de garde' : m.part < 1 ? '50 % (2× moins de gardes)' : '', (m.actif || n > 0) ? n + (n > 1 ? ' gardes' : ' garde') + ' depuis novembre 2026' : '', m.joint ? 'notifications actives' : m.connecte ? 'connecté, sans notifications' : 'pas encore connecté'].filter(Boolean).join(', ')) + '</div>' +
        '<div class="choix" style="grid-template-columns:1fr 1.25fr .9fr 1.15fr">' + [['statut', 'actif', 'Actif', m.actif, false], ['statut', 'pause', 'En pause', !m.actif, false], ['part', m.part < 1 ? '1' : '0.5', '50 %', m.part < 1, false], ['gestion', m.gestion ? '' : 'oui', 'Gestion', m.gestion, m.responsable || m.id === S.moi.id]].map(function (b) { return '<button style="--k:var(--accent)" data-a="medecin" data-id="' + h(m.id) + '" data-k="' + b[0] + '" data-v="' + b[1] + '" aria-pressed="' + b[3] + '"' + (b[4] ? ' disabled' : '') + '>' + b[2] + '</button>'; }).join('') + '</div></div>';
    }).join('') + '</div><h2>Ajouter un médecin</h2><form id="f-medecin" class="carte"><label for="mp">Prénom</label><input class="champ" id="mp" required maxlength="40" autocomplete="off"><label for="mn">Nom</label><input class="champ" id="mn" required maxlength="40" autocomplete="off"><label class="radio" style="margin-top:12px"><input type="checkbox" id="mp50">Assistante partagée 50 % (2× moins de gardes)</label><p></p><button class="btn large">Ajouter</button></form></main>';
  }
  function gestionPeriode(p) {
    var q = per(p), m = manquants(p), sans = C.datesDe(p).filter(function (x) { return S.gestion.sansPersonne.indexOf(x.d) >= 0; }), G = S.gestion, vides = C.datesDe(p).filter(function (x) { return !G.gardes[x.d]; }).length;
    function rappel(n) { var e = q['rappel' + n]; return '<button class="btn clair" data-a="rappel" data-n="' + n + '" data-p="' + p + '">Rappel ' + n + ' jours' + (e ? ' (envoyé)' : '') + '</button>'; }
    var html = '<main>' + retour('gestion', 'Gestion') + '<h1>' + C.periode(p).nom + '</h1>';
    if (sans.length) html += '<div class="carte bandeau"><b class="alerte">Personne n\'est disponible</b><p>' + sans.map(function (x) { return h(jourLong(x)); }).join('<br>') + '</p><button class="btn large" data-a="ecrireSans" data-p="' + p + '">Écrire à tout le monde</button></div>';
    html += '<h2>Désidératas</h2><div class="carte"><label for="limite">Date limite pour remplir</label><input class="champ" type="date" id="limite" data-p="' + p + '" value="' + h(q.limite) + '">' +
      (q.limite ? '<p class="doux">' + (reste(q.limite) > 1 ? 'Dans ' + reste(q.limite) + ' jours' : reste(q.limite) === 1 ? 'Demain' : reste(q.limite) === 0 ? 'Aujourd\'hui' : 'Passée') + '</p>' : '') +
      '<p>' + (m.length ? '<b>Pas encore fini (' + m.length + ') :</b> ' + h(m.map(nom).join(', ')) : 'Tout le monde a rempli cette période.') + '</p>' + (m.length && !q.publie ? '<div class="rangee">' + rappel(7) + rappel(2) + '</div>' : '') + '</div>' +
      '<h2>Planning</h2><div class="carte"><p class="doux">« Proposer » remplit les dates vides à partir des désidératas, avec au plus ' + (function () { var tp = actifs().reduce(function (a, y) { return a + y.part; }, 0), c = tp > 0 ? Math.ceil(C.datesDe(p).length / tp - 1e-9) : 0; return c + (c > 1 ? ' gardes' : ' garde'); })() + ' par médecin sur cette période (2× moins pour les 50 % sur l\'année), puis équilibre l\'année. Vous pouvez ensuite changer chaque date.</p><div class="rangee"><button class="btn' + (vides ? '' : ' clair') + '" data-a="proposer" data-p="' + p + '">Proposer un planning</button>' +
      '<button class="btn' + (vides || q.publie ? ' clair' : '') + '" data-a="publier" data-p="' + p + '">' + (q.publie ? 'Dépublier' : 'Publier') + '</button></div><p class="doux num">' + (vides ? vides + (vides > 1 ? ' dates à pourvoir' : ' date à pourvoir') : 'Toutes les dates sont pourvues') + (q.publie ? '. En ligne : vos changements sont visibles tout de suite.' : '. Visible uniquement en gestion avant publication.') + '</p>' +
      (vides < C.datesDe(p).length && !q.publie ? '<button class="lien" data-a="vider" data-p="' + p + '">Effacer et recommencer</button>' : '') + '</div>';
    html += parMois(p, function (x) {
      var v = G.voeux[x.d] || {}, g = { 'Je veux': [], 'Disponible': [], '': [], 'Indisponible': [] }, c = G.gardes[x.d];
      G.medecins.forEach(function (y) { if (y.actif || y.id === c) g[v[y.id] || ''].push(y); });
      return '<div class="date"><strong>' + JOURS[x.jour] + ' ' + numero(x.d) + '</strong>' + (x.ferie ? ' <span class="ferie">' + x.ferie + '</span>' : '') +
        '<div class="noms">' + (g['Je veux'].length ? '<b>Veut : ' + h(g['Je veux'].map(nom).join(', ')) + '</b><br>' : '') + (g.Disponible.length ? 'Disponible : ' + h(g.Disponible.map(nom).join(', ')) : g['Je veux'].length ? '' : sans.indexOf(x) >= 0 ? '<span class="alerte">Personne</span>' : 'Pas encore de volontaire') + '</div>' +
        '<select class="champ" data-garde="' + x.d + '" data-p="' + p + '" aria-label="Garde du ' + jourLong(x).toLowerCase() + '"><option value="">À pourvoir</option>' +
        [['Je veux', 'Veut la garde'], ['Disponible', 'Disponible'], ['', 'Sans réponse'], ['Indisponible', 'Indisponible']].map(function (k) { return g[k[0]].length ? '<optgroup label="' + k[1] + '">' + g[k[0]].map(function (y) { return '<option value="' + h(y.id) + '"' + (y.id === c ? ' selected' : '') + '>' + h(nom(y)) + '</option>'; }).join('') + '</optgroup>' : ''; }).join('') + '</select></div>';
    });
    return html + '</main>';
  }
  function ecrire() {
    if (dernierEnvoi) return '<main>' + retour('gestion', 'Gestion') + '<h1>Message envoyé</h1><p>' + (dernierEnvoi.recus ? 'Notification envoyée à ' + dernierEnvoi.recus + (dernierEnvoi.recus > 1 ? ' personnes.' : ' personne.') : 'Personne n\'a encore activé les notifications.') + ' Le message est aussi affiché sur la page d\'accueil des destinataires.</p><p class="doux">Pour joindre aussi ceux qui n\'ont pas activé les notifications :</p><a class="btn large" target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(dernierEnvoi.texte + '\n' + location.origin + adresse()) + '">Partager sur WhatsApp</a></main>';
    var b = brouillon = brouillon || { texte: '', cible: 'tous' };
    return '<main>' + retour(b.periode ? 'gestion/' + b.periode : 'gestion', b.periode ? C.periode(b.periode).nom : 'Gestion') + '<h1>' + (b.rappel ? 'Rappel ' + b.rappel + ' jours' : 'Écrire un message') + '</h1><form id="f-message"><label for="texte">Message</label><textarea class="champ" id="texte" maxlength="900" required>' + h(b.texte) + '</textarea>' +
      (b.rappel ? '<label class="radio" style="margin-top:12px"><input type="radio" name="cible" value="' + b.periode + '"' + (b.cible !== 'tous' ? ' checked' : '') + '>À ceux qui n\'ont pas fini (' + manquants(b.periode).length + ')</label><label class="radio"><input type="radio" name="cible" value="tous"' + (b.cible === 'tous' ? ' checked' : '') + '>À tout le monde</label>' : '<p class="doux">Envoyé à tout le monde.</p>') +
      (b.rappel && !per(b.periode).limite ? '<p class="doux">Aucune date limite n\'est fixée : elle sera mise dans ' + b.rappel + ' jours.</p>' : '') + '<p></p><button class="btn large">Envoyer</button></form></main>';
  }

  /* ---------- affichage ---------- */
  var ecran = null;
  function dessiner(doux) {
    if (!cle) { reserve(); return; }
    var r = location.hash.slice(1).split('/'), y = scrollY, html;
    if (!jeton || !S) html = connexion(false);
    else if (S.statut !== 'ok') html = patienter();
    else {
      var p = C.periode(r[1]) ? r[1] : null;
      if (r[0] === 'voeux') html = p ? voeuxPeriode(p) : voeuxPeriodes();
      else if (r[0] === 'planning') html = p ? planningPeriode(p) : planningPeriodes();
      else if (r[0] === 'messages') html = messages();
      else if (r[0] === 'installer') html = installer();
      else if (r[0] === 'gestion' && S.moi.admin) html = p ? gestionPeriode(p) : r[1] === 'acces' ? gestionAcces() : r[1] === 'medecins' ? gestionMedecins() : r[1] === 'ecrire' ? ecrire() : gestion();
      else html = accueil();
      if (r[0] === 'installer' && !codeInstall && iOS && !installee) preparerInstall();
      if (r[0] !== 'installer' && codeInstall) { codeInstall = ''; history.replaceState(null, '', adresse() + location.hash); }
    }
    app.innerHTML = html;
    scrollTo(0, doux === true || ecran === location.hash ? y : 0);
    ecran = location.hash;
  }
  function preparerInstall() {
    if (preparerInstall.k) return; preparerInstall.k = true;
    api({ action: 'installer' }).then(function (r) {
      if (location.hash !== '#installer') return;
      codeInstall = r.code; history.replaceState(null, '', adresse(r.code) + '#installer'); dessiner(true);
    }).catch(function (e) { info(e.message); }).then(function () { preparerInstall.k = false; });
  }

  /* ---------- désidératas : enregistrement automatique ---------- */
  function etatEnvoi(t) { envoi = t; var e = document.getElementById('envoi'); if (e) e.textContent = t; }
  function pousserVoeux() {
    clearTimeout(pousserVoeux.t);
    if (pousserVoeux.k || !Object.keys(file).length || !jeton) return;
    var lot = Object.assign({}, file); pousserVoeux.k = true; etatEnvoi('Enregistrement…');
    api({ action: 'voeux', voeux: lot }).then(function (r) {
      Object.keys(lot).forEach(function (d) { if (r.refus.indexOf(d) < 0) { S.voeux[d] = lot[d]; if (S.gestion) (S.gestion.voeux[d] = S.gestion.voeux[d] || {})[S.moi.id] = lot[d]; } if (file[d] === lot[d]) delete file[d]; });
      garde('file', file); garde('etat', S); etatEnvoi('Enregistré'); pousserVoeux.k = false;
      if (r.refus.length) { info('Planning déjà publié : ces dates ne sont plus modifiables.'); charger(); }
      if (Object.keys(file).length) pousserVoeux();
    }).catch(function (e) {
      pousserVoeux.k = false;
      if (e.reseau) { etatEnvoi('En attente de connexion'); pousserVoeux.t = setTimeout(pousserVoeux, 15000); }
      else { file = {}; garde('file', file); etatEnvoi('Non enregistré'); info(e.message); charger(); }
    });
  }

  /* ---------- planning (Marie) : les changements partent l'un après l'autre ---------- */
  var planEnCours = 0, chaine = Promise.resolve();
  function enregistrerPlan(p, publie) {
    var g = {}; C.datesDe(p).forEach(function (x) { if (S.gestion.gardes[x.d]) g[x.d] = S.gestion.gardes[x.d]; });
    planEnCours++;
    chaine = chaine.then(function () { return api({ action: 'planning', periode: p, gardes: g, publie: publie }); })
      .then(function (r) { planEnCours--; if (!planEnCours) { recevoir(r); dessinerDoux(); } info(publie === true ? 'Planning publié' : publie === false ? 'Planning retiré' : 'Enregistré'); },
        function (e) { planEnCours--; info('Non enregistré. ' + e.message); if (!planEnCours) charger(); });
  }

  function cleOctets(s) {
    s = s.replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    var b = atob(s);
    return Uint8Array.from(b, function (c) { return c.charCodeAt(0); });
  }
  function abonner() {
    return navigator.serviceWorker.ready.then(function (r) {
      return r.pushManager.getSubscription().then(function (s) {
        var creer = function () { return r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: cleOctets(S.vapid) }); };
        if (s && !S.notifs) return s.unsubscribe().catch(function () {}).then(creer);
        return s || creer();
      });
    }).then(function (s) { return api({ action: 'abonner', abonnement: s.toJSON() }); })
      .then(function () { S.notifs = true; garde('etat', S); });
  }
  function faire(b, o, ok) { if (b) b.disabled = true; return api(o).then(function (r) { recevoir(r); if (document.activeElement) document.activeElement.blur(); if (ok) ok(r); else dessiner(true); }).catch(function (e) { if (b) b.disabled = false; info(e.message); }); }

  /* ---------- gestes ---------- */
  document.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b || b.disabled) return;
    var d = b.dataset, p = d.p;
    if (d.va !== undefined) { dernierEnvoi = null; aller(d.va); return; }
    switch (d.a) {
      case 'recharger': charger(); break;
      case 'recommencer': jeton = null; S = null; garde('jeton', null); dessiner(); break;
      case 'forcer': envoyerDemande(document.getElementById('f-entrer'), true); break;
      case 'vu': garde('vu', d.id); dessiner(true); break;
      case 'voeu':
        var v = voeu(d.d) === d.c ? '' : d.c; file[d.d] = v; garde('file', file);
        b.parentNode.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', x.dataset.c === v); });
        var l = C.datesDe(C.parDate[d.d].p); document.getElementById('compte').textContent = l.filter(function (x) { return voeu(x.d); }).length + ' / ' + l.length + ' dates remplies';
        etatEnvoi('Enregistrement…'); clearTimeout(pousserVoeux.t); pousserVoeux.t = setTimeout(pousserVoeux, 900); break;
      case 'notifs':
        Notification.requestPermission().then(function (r) { if (r !== 'granted') { dessiner(true); return; } b.disabled = true; return abonner().then(function () { info('Notifications activées'); dessiner(true); }); }).catch(function (x) { b.disabled = false; info(x.message || 'Activation impossible'); }); break;
      case 'testerNotif':
        b.disabled = true;
        api({ action: 'testerNotif' }).then(function () { b.disabled = false; info('Notification envoyée'); })
          .catch(function (x) { b.disabled = false; info(x.message); charger(); }); break;
      case 'accepter':
        var m = document.getElementById('s' + d.id).value; if (!m) { info('Choisissez le médecin correspondant'); break; }
        faire(b, { action: 'decider', id: d.id, ok: true, medecin: m }); break;
      case 'refuser': faire(b, { action: 'decider', id: d.id, ok: false }); break;
      case 'retirer': if (confirm('Retirer l\'accès de cet appareil ?')) faire(b, { action: 'decider', id: d.id, ok: false }); break;
      case 'medecin': var x = { id: d.id }; x[d.k] = d.v; faire(b, { action: 'medecin', medecin: x }); break;
      case 'ecrire': dernierEnvoi = null; brouillon = { texte: '', cible: 'tous' }; aller('gestion/ecrire'); break;
      case 'rappel':
        var lim = per(p).limite, n = +d.n;
        dernierEnvoi = null; brouillon = { rappel: n, periode: p, cible: p, texte: 'Il ne vous reste que ' + n + ' jours pour remplir vos désidératas (' + C.periode(p).nom.toLowerCase().replace(' - ', '-') + ').' + (lim ? ' Date limite : ' + dateLibre(lim) + '.' : '') };
        aller('gestion/ecrire'); break;
      case 'ecrireSans':
        var s = C.datesDe(p).filter(function (y) { return S.gestion.sansPersonne.indexOf(y.d) >= 0; }).map(function (y) { return jourLong(y).toLowerCase(); });
        dernierEnvoi = null; brouillon = { periode: p, cible: 'tous', texte: 'Bonjour à tous,\nPersonne n\'est disponible pour ' + (s.length > 1 ? 'ces gardes' : 'cette garde') + ' (9h-21h) : ' + s.join(', ') + '.\nSi vous pouvez vous libérer, merci de modifier vos désidératas sur le site.' };
        aller('gestion/ecrire'); break;
      case 'proposer':
        var dates = C.datesDe(p).map(function (y) { return y.d; }), g = S.gestion, avant = dates.filter(function (y) { return g.gardes[y]; }).length, plan = repartir(dates, g.medecins, g.voeux, g.gardes, g.gardes);
        var rest = dates.length - Object.keys(plan).length, tp = actifs().reduce(function (a, y) { return a + y.part; }, 0), cap = tp > 0 ? Math.ceil(dates.length / tp - 1e-9) : 0;
        if (Object.keys(plan).length === avant) { info(rest ? 'Aucune date de plus sans dépasser ' + cap + (cap > 1 ? ' gardes' : ' garde') + ' par médecin.' : 'Toutes les dates sont déjà pourvues.'); break; }
        Object.assign(g.gardes, plan); dessiner(true); enregistrerPlan(p); break;
      case 'vider': if (confirm('Effacer toutes les gardes de cette période ?')) { C.datesDe(p).forEach(function (y) { delete S.gestion.gardes[y.d]; }); dessiner(true); enregistrerPlan(p); } break;
      case 'publier':
        var pub = per(p).publie, vides = C.datesDe(p).filter(function (y) { return !S.gestion.gardes[y.d]; }).length;
        if (confirm(pub ? 'Retirer ce planning du site ? Les désidératas redeviendront modifiables.' : (vides ? vides + ' date(s) encore à pourvoir. ' : '') + 'Publier le planning et prévenir tout le monde ?')) { b.disabled = true; enregistrerPlan(p, !pub); } break;
    }
  });
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t.dataset.garde) { if (t.value) S.gestion.gardes[t.dataset.garde] = t.value; else delete S.gestion.gardes[t.dataset.garde]; t.blur(); enregistrerPlan(t.dataset.p); }
    if (t.id === 'limite') faire(null, { action: 'limite', periode: t.dataset.p, limite: t.value }, function () { dessiner(true); info('Date limite enregistrée'); });
    if (t.name === 'cible') brouillon.cible = t.value;
  });
  document.addEventListener('input', function (e) { if (e.target.id === 'texte') brouillon.texte = e.target.value; });
  function envoyerDemande(f, forcer) {
    if (!f || (f.reportValidity && !f.reportValidity())) return;
    var b = f.querySelector('button'), fb = app.querySelector('[data-a="forcer"]'), v = function (i) { var x = document.getElementById(i); return x ? x.value.trim() : ''; };
    var o = { action: 'demander', prenom: v('prenom'), nom: v('nom'), code: v('code'), jeton: nouveauJeton(), forcer: !!forcer };
    if (b) b.disabled = true; if (fb) fb.disabled = true;
    api(o).then(function (r) {
      if (r.statut === 'code') { app.innerHTML = connexion(true, o); document.getElementById('code').focus(); return; }
      if (r.statut === 'proche') { app.innerHTML = connexion(false, o, true); document.getElementById('nom').focus(); return; }
      jeton = o.jeton; garde('jeton', jeton); file = {}; garde('file', file); S = { statut: r.statut, prenom: o.prenom }; document.activeElement.blur();
      if (r.statut === 'ok') return charger(); dessiner();
    }).catch(function (x) { if (b) b.disabled = false; if (fb) fb.disabled = false; info(x.message); });
  }
  document.addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target, b = f.querySelector('button'), v = function (i) { var x = document.getElementById(i); return x ? x.value.trim() : ''; };
    if (f.id === 'f-entrer') envoyerDemande(f, false);
    if (f.id === 'f-medecin') faire(b, { action: 'medecin', medecin: { prenom: v('mp'), nom: v('mn'), part: document.getElementById('mp50').checked ? '0.5' : '1' } });
    if (f.id === 'f-message') { var t = v('texte'); faire(b, { action: 'message', texte: t, cible: brouillon.cible, periode: brouillon.periode, rappel: brouillon.rappel }, function (r) { dernierEnvoi = { texte: t, recus: r.recus || 0 }; garde('vu', r.messages[0].id); brouillon = null; dessiner(); scrollTo(0, 0); }); }
  });
  addEventListener('hashchange', function () { dessiner(); });
  addEventListener('online', pousserVoeux);

  /* ---------- mises à jour, retour dans l'app ---------- */
  function nouvelleVersion() {
    return fetch('index.html', { cache: 'no-store' }).then(function (r) { return r.text(); }).then(function (t) {
      var m = t.match(/app\.js\?v=(\d+)/); if (m && +m[1] > VERSION && lit('maj') !== +m[1]) { garde('maj', +m[1]); location.reload(); }
    }).catch(function () {});
  }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && jeton) { charger(); nouvelleVersion(); } else pousserVoeux(); });
  setInterval(function () { if (document.visibilityState === 'visible' && S && S.statut === 'attente' && jeton) charger(); }, 15000);

  /* ---------- tirer pour rafraîchir ---------- */
  (function () {
    var y0 = null, d = 0, e = document.getElementById('ptr');
    addEventListener('touchstart', function (t) { y0 = scrollY <= 0 && t.touches.length === 1 ? t.touches[0].clientY : null; d = 0; }, { passive: true });
    addEventListener('touchmove', function (t) { if (y0 === null) return; d = t.touches[0].clientY - y0; e.style.opacity = scrollY <= 0 ? Math.max(0, Math.min(1, d / 80)) : 0; }, { passive: true });
    addEventListener('touchend', function () {
      if (y0 === null) return; y0 = null;
      if (d > 80 && scrollY <= 0) { e.className = 'tourne'; Promise.all([charger(), nouvelleVersion()]).then(function () { e.className = ''; e.style.opacity = 0; }); } else e.style.opacity = 0;
    });
  })();

  /* ---------- démarrage ---------- */
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js');
    navigator.serviceWorker.addEventListener('message', function (e) { if (e.data && typeof e.data.lien === 'string') { aller(e.data.lien.replace(/^#/, '')); charger(); } });
  }
  if (cle && !/[?&]cle=/.test(location.search)) history.replaceState(null, '', adresse() + location.hash);
  var i = location.search.match(/[?&]i=([a-f0-9]+)/);
  if (!cle) reserve();
  else if (i && !jeton) {
    var j = nouveauJeton();
    api({ action: 'appairer', code: i[1], jeton: j }).then(function () { jeton = j; garde('jeton', j); location.hash = ''; return charger(); }).catch(function () { location.hash = ''; dessiner(); });
  } else {
    if (installee && location.hash === '#installer') location.hash = '';
    S = jeton ? lit('etat') : null;
    if (S || !jeton) dessiner();
    charger();
  }
})();
