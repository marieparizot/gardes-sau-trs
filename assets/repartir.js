/* Proposition de planning : une personne par date, parmi « Je veux » puis « Disponible ».
   Priorité 1 : équilibrer le nombre de gardes sur l'année (mi-temps = moitié), même si
   certains médecins mettent beaucoup plus de disponibilités que d'autres.
   Priorité 2 : espacer les gardes et respecter les « Je veux » sans casser l'équilibre.
   Ne touche pas aux gardes déjà choisies à la main. */
function repartir(dates, medecins, voeux, gardes, autres) {
  var actifs = medecins.filter(function (m) { return m.actif; }), parId = {}, plan = {}, libres = [], cand = {};
  actifs.forEach(function (m) { parId[m.id] = m; });
  var ids = {}; dates.forEach(function (d) { ids[d] = true; });
  Object.keys(autres).forEach(function (d) { if (!ids[d] && autres[d]) plan[d] = autres[d]; });
  dates.forEach(function (d) {
    if (gardes[d]) { plan[d] = gardes[d]; return; }
    cand[d] = actifs.filter(function (m) { var c = (voeux[d] || {})[m.id]; return c === 'Je veux' || c === 'Disponible'; });
    if (cand[d].length) libres.push(d);
  });
  libres.sort(function (a, b) { return cand[a].length - cand[b].length || (a < b ? -1 : 1); });

  function compte(id) {
    var n = parId[id].avant;
    Object.keys(plan).forEach(function (d) { if (plan[d] === id) n++; });
    return n;
  }
  function cout(m, sauf) {           // coût des gardes d'un médecin (équité >> espacement et « Je veux »)
    var l = Object.keys(plan).filter(function (d) { return plan[d] === m.id && sauf !== d; }).sort(), n = m.avant + l.length;
    var c = 10000 * n * n / m.part;
    for (var i = 0; i < l.length; i++) {
      if (cand[l[i]] && (voeux[l[i]] || {})[m.id] === 'Je veux') c -= 25;
      if (i) { var e = (Date.parse(l[i]) - Date.parse(l[i - 1])) / 864e5; c += e <= 2 ? 80 : e < 7 ? 35 : e < 14 ? 12 : 0; }
    }
    return c;
  }
  function delta(d, m) { var a = cout(m, d), v = plan[d]; plan[d] = m.id; var b = cout(m); plan[d] = v; return b - a; }
  function meilleur(d) {
    var v = plan[d]; delete plan[d];
    var b = null, bc = Infinity;
    cand[d].forEach(function (m) { var c = delta(d, m) - (m.id === v ? 1e-6 : 0); if (c < bc) { bc = c; b = m.id; } });
    plan[d] = b; return b !== v;
  }

  /* 1. Placement initial (dates les plus contraintes d'abord) */
  libres.forEach(meilleur);

  /* 2. Équilibrage global par chaînes de transfert (u0 -> u1 -> ... -> uk) :
        garantit le minimum global de sum(n² / part) même si un seul déplacement ne suffit pas. */
  for (var iter = 0; iter < libres.length * 2 + 10; iter++) {
    var nb = {}, parMed = {};
    actifs.forEach(function (m) { nb[m.id] = compte(m.id); parMed[m.id] = []; });
    libres.forEach(function (d) { if (parMed[plan[d]]) parMed[plan[d]].push(d); });

    var bestGain = 1e-9, bestCout = Infinity, bestChaine = null;
    actifs.forEach(function (src) {
      if (!parMed[src.id].length) return;
      var save = (2 * nb[src.id] - 1) / src.part;
      var vu = {}, parent = {}, file = [src.id];
      vu[src.id] = true;
      for (var fi = 0; fi < file.length; fi++) {
        var u = file[fi], ds = parMed[u];
        for (var i = 0; i < ds.length; i++) {
          var d = ds[i], cs = cand[d];
          for (var j = 0; j < cs.length; j++) {
            var v = cs[j].id;
            if (vu[v]) continue;
            vu[v] = true;
            parent[v] = { u: u, d: d };
            file.push(v);
            var gain = save - (2 * nb[v] + 1) / parId[v].part;
            if (gain > bestGain - 1e-9) {
              var ch = [], cur = v;
              while (cur !== src.id) { ch.push({ d: parent[cur].d, v: cur }); cur = parent[cur].u; }
              var old = {}; ch.forEach(function (s) { old[s.d] = plan[s.d]; plan[s.d] = s.v; });
              var tot = 0; actifs.forEach(function (m) { tot += cout(m); });
              ch.forEach(function (s) { plan[s.d] = old[s.d]; });
              if (gain > bestGain + 1e-9 || (Math.abs(gain - bestGain) <= 1e-9 && tot < bestCout - 1e-6)) {
                bestGain = gain; bestCout = tot; bestChaine = ch;
              }
            }
          }
        }
      }
    });
    if (!bestChaine) break;
    bestChaine.forEach(function (s) { plan[s.d] = s.v; });
  }

  /* 3. Finition (espacement et « Je veux ») par déplacements simples et échanges de paires */
  for (var tour = 0, bouge = true; bouge && tour < 30; tour++) {
    bouge = false;
    libres.forEach(function (d) { if (meilleur(d)) bouge = true; });
    for (var i = 0; i < libres.length; i++) {
      for (var j = i + 1; j < libres.length; j++) {
        var d1 = libres[i], d2 = libres[j], u = plan[d1], v = plan[d2];
        if (u === v) continue;
        if (cand[d2].indexOf(parId[u]) < 0 || cand[d1].indexOf(parId[v]) < 0) continue;
        var avantC = cout(parId[u]) + cout(parId[v]);
        plan[d1] = v; plan[d2] = u;
        var apresC = cout(parId[u]) + cout(parId[v]);
        if (apresC < avantC - 1e-6) bouge = true;
        else { plan[d1] = u; plan[d2] = v; }
      }
    }
  }

  var out = {};
  dates.forEach(function (d) { if (plan[d]) out[d] = plan[d]; });
  return out;
}
if (typeof module !== 'undefined') module.exports = repartir;
