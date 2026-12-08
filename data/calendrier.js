/* Samedis, dimanches et jours fériés, de janvier à novembre 2027.
   Fichier commun au site et au serveur Google (outils/deployer.py l'envoie aussi à Google). */
var CALENDRIER = (function () {
  var ANNEE = 2027;
  var FERIES = {
    '2027-01-01': "Jour de l'an", '2027-03-28': 'Pâques', '2027-03-29': 'Lundi de Pâques', '2027-05-01': 'Fête du Travail',
    '2027-05-06': 'Ascension', '2027-05-08': 'Victoire 1945', '2027-05-16': 'Pentecôte', '2027-05-17': 'Lundi de Pentecôte',
    '2027-07-14': 'Fête nationale', '2027-08-15': 'Assomption', '2027-11-01': 'Toussaint', '2027-11-11': 'Armistice 1918'
  };
  var PERIODES = [
    { id: 'p1', nom: 'Janvier - février', mois: [1, 2] }, { id: 'p2', nom: 'Mars - avril', mois: [3, 4] },
    { id: 'p3', nom: 'Mai - juin', mois: [5, 6] }, { id: 'p4', nom: 'Juillet - août', mois: [7, 8] },
    { id: 'p5', nom: 'Septembre - octobre', mois: [9, 10] }, { id: 'p6', nom: 'Novembre', mois: [11] }
  ];
  var dates = [];
  for (var t = Date.UTC(ANNEE, 0, 1); t <= Date.UTC(ANNEE, 10, 30); t += 864e5) {
    var d = new Date(t), iso = d.toISOString().slice(0, 10), j = d.getUTCDay();
    if (j === 0 || j === 6 || FERIES[iso]) {
      var m = d.getUTCMonth() + 1;
      dates.push({ d: iso, jour: j, mois: m, ferie: FERIES[iso] || '', p: PERIODES.filter(function (p) { return p.mois.indexOf(m) >= 0; })[0].id });
    }
  }
  var parDate = {};
  dates.forEach(function (x) { parDate[x.d] = x; });
  return {
    annee: ANNEE, periodes: PERIODES, dates: dates, parDate: parDate,
    periode: function (id) { return PERIODES.filter(function (p) { return p.id === id; })[0]; },
    datesDe: function (id) { return dates.filter(function (x) { return x.p === id; }); }
  };
})();
