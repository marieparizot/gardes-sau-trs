/* Proposition de planning : une personne par date, parmi « Je veux » puis « Disponible »,
   en équilibrant le nombre de gardes sur l'année (mi-temps = moitié) et en espaçant les gardes.
   Ne touche pas aux gardes déjà choisies à la main. */
function repartir(dates, medecins, voeux, gardes, autres) {
  var actifs = medecins.filter(function (m) { return m.actif; }), plan = {}, libres = [], cand = {};
  var ids = {}; dates.forEach(function (d) { ids[d] = true; });
  Object.keys(autres).forEach(function (d) { if (!ids[d] && autres[d]) plan[d] = autres[d]; });
  dates.forEach(function (d) {
    if (gardes[d]) { plan[d] = gardes[d]; return; }
    cand[d] = actifs.filter(function (m) { var c = (voeux[d] || {})[m.id]; return c === 'Je veux' || c === 'Disponible'; });
    if (cand[d].length) libres.push(d);
  });
  libres.sort(function (a, b) { return cand[a].length - cand[b].length || (a < b ? -1 : 1); });
  function cout(m, sauf) {           // coût de toutes les gardes d'un médecin
    var l = Object.keys(plan).filter(function (d) { return plan[d] === m.id && sauf !== d; }).sort(), n = m.avant + l.length, c = n * n / m.part;
    for (var i = 0; i < l.length; i++) {
      if (cand[l[i]] && (voeux[l[i]] || {})[m.id] === 'Je veux') c -= 4;
      if (i) { var e = (Date.parse(l[i]) - Date.parse(l[i - 1])) / 864e5; c += e < 7 ? 8 : e < 14 ? 2 : 0; }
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
  libres.forEach(meilleur);
  for (var tour = 0, bouge = true; bouge && tour < 30; tour++) { bouge = false; libres.forEach(function (d) { if (meilleur(d)) bouge = true; }); }
  var out = {};
  dates.forEach(function (d) { if (plan[d]) out[d] = plan[d]; });
  return out;
}
if (typeof module !== 'undefined') module.exports = repartir;
