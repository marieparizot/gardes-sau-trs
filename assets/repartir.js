/* Proposition de planning : une personne par date, parmi « Je veux » puis « Disponible ».
   Priorité 1 : respecter le plafond par période (au plus ceil(dates × part / totalPart) par médecin ;
   ex. 16 dates pour 16 équivalents temps plein = 1 garde maximum chacun) et pourvoir un maximum de dates.
   Priorité 2 : équilibrer la période, puis le cumul de l'année (mi-temps = moitié).
   Priorité 3 : espacer les gardes et respecter les « Je veux » sans casser l'équilibre.
   Ne touche pas aux gardes déjà choisies à la main. */
function repartir(dates, medecins, voeux, gardes, autres) {
  var actifs = medecins.filter(function (m) { return m.actif; }), parId = {}, plan = {}, libres = [], cand = {}, cap = {};
  var totalPart = 0;
  actifs.forEach(function (m) { parId[m.id] = m; totalPart += m.part; });
  actifs.forEach(function (m) { cap[m.id] = totalPart > 0 ? Math.ceil(dates.length * m.part / totalPart - 1e-9) : 0; });
  var ids = {};
  dates.forEach(function (d) { ids[d] = true; });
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
  function comptePeriode(id) {
    var n = 0;
    dates.forEach(function (d) { if (plan[d] === id) n++; });
    return n;
  }
  function cout(m, sauf) {           // équité période >> équité annuelle >> espacement et « Je veux »
    var l = Object.keys(plan).filter(function (d) { return plan[d] === m.id && sauf !== d; }).sort();
    var n = m.avant + l.length, np = 0;
    for (var k = 0; k < l.length; k++) if (ids[l[k]]) np++;
    var c = (1e8 * np * np + 1e4 * n * n) / m.part;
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
    cand[d].forEach(function (m) {
      if (comptePeriode(m.id) >= cap[m.id]) return;
      var c = delta(d, m) - (m.id === v ? 1e-6 : 0);
      if (c < bc) { bc = c; b = m.id; }
    });
    if (b) plan[d] = b; else if (v) plan[d] = v;
    return b !== v && b !== null;
  }
  function placerAvecChaine(d0) {
    if (meilleur(d0)) return true;
    var vuM = {}, vuD = {}, parentM = {}, file = [d0];
    vuD[d0] = true;
    for (var fi = 0; fi < file.length; fi++) {
      var d = file[fi], cs = cand[d];
      for (var i = 0; i < cs.length; i++) {
        var m = cs[i].id;
        if (vuM[m]) continue;
        vuM[m] = true; parentM[m] = d;
        if (comptePeriode(m) < cap[m]) {
          var curM = m, curD = d;
          while (curD) {
            var prevM = plan[curD];
            plan[curD] = curM;
            curM = prevM;
            curD = curM ? parentM[curM] : null;
          }
          return true;
        }
        for (var j = 0; j < libres.length; j++) {
          var d2 = libres[j];
          if (plan[d2] === m && !vuD[d2]) { vuD[d2] = true; file.push(d2); }
        }
      }
    }
    return false;
  }

  /* 1. Placement initial par couplage maximal (respecte le plafond de chaque médecin) */
  libres.forEach(placerAvecChaine);

  /* 2. Équilibrage global par chaînes de transfert (u0 -> u1 -> ... -> uk), sans dépasser le plafond :
        les nœuds intermédiaires gardent le même nombre de gardes, seul uk doit être sous son plafond. */
  for (var iter = 0; iter < libres.length * 2 + 10; iter++) {
    var nb = {}, nbp = {}, parMed = {};
    actifs.forEach(function (m) { nb[m.id] = compte(m.id); nbp[m.id] = comptePeriode(m.id); parMed[m.id] = []; });
    libres.forEach(function (d) { if (plan[d] && parMed[plan[d]]) parMed[plan[d]].push(d); });

    var bestGain = 1e-9, bestCout = Infinity, bestChaine = null;
    actifs.forEach(function (src) {
      if (!parMed[src.id].length) return;
      var save = (1e4 * (2 * nbp[src.id] - 1) + (2 * nb[src.id] - 1)) / src.part;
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
            if (nbp[v] >= cap[v]) continue;
            var gain = save - (1e4 * (2 * nbp[v] + 1) + (2 * nb[v] + 1)) / parId[v].part;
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
    libres.forEach(function (d) { if (plan[d] && meilleur(d)) bouge = true; });
    for (var i = 0; i < libres.length; i++) {
      for (var j = i + 1; j < libres.length; j++) {
        var d1 = libres[i], d2 = libres[j], u = plan[d1], v = plan[d2];
        if (!u || !v || u === v) continue;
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
