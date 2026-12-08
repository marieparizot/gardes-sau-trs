const t = require('node:test'), A = require('node:assert'), r = require('../assets/repartir.js');
const M = (id, o) => ({ id, actif: true, part: 1, avant: 0, ...o });
const D = Array.from({ length: 8 }, (_, i) => new Date(Date.UTC(2027, 0, 2 + 7 * i)).toISOString().slice(0, 10));
const tous = (l, c) => Object.fromEntries(D.map(d => [d, Object.fromEntries(l.map(i => [i, c]))]));
const nb = (p, i) => Object.values(p).filter(x => x === i).length;
t('équilibre', () => { const p = r(D, ['a', 'b', 'c', 'd'].map(i => M(i)), tous(['a', 'b', 'c', 'd'], 'Disponible'), {}, {}); for (const i of 'abcd') A.equal(nb(p, i), 2); });
t('mi-temps et gardes déjà faites', () => {
  const p = r(D, [M('a'), M('b'), M('c', { part: 0.5 }), M('d', { avant: 3 })], tous(['a', 'b', 'c', 'd'], 'Disponible'), {}, {});
  A.ok(nb(p, 'c') < nb(p, 'a') && nb(p, 'd') < nb(p, 'a')); A.equal(Object.keys(p).length, 8);
});
t('« je veux » prioritaire, jamais un indisponible ni un médecin en pause, choix manuels gardés', () => {
  const v = tous(['a', 'b'], 'Disponible'); v[D[0]] = { a: 'Je veux', b: 'Disponible', z: 'Je veux' }; v[D[1]] = { a: 'Indisponible', b: 'Indisponible' };
  const p = r(D, [M('a'), M('b'), M('z', { actif: false })], v, { [D[2]]: 'b' }, {});
  A.equal(p[D[0]], 'a'); A.equal(p[D[1]], undefined); A.equal(p[D[2]], 'b'); A.equal(nb(p, 'z'), 0);
});
t('même nombre de gardes même avec beaucoup plus de disponibilités chez certains', () => {
  const dates = ['2027-01-01', '2027-01-02', '2027-01-03', '2027-01-09', '2027-01-10', '2027-01-16', '2027-01-17', '2027-01-23'];
  const meds = ['a', 'b', 'c', 'd'].map(i => M(i));
  // a et b disponibles partout (8 dates), c dispo seulement 2 jours collés (2-3 jan), d dispo 2 jours (9-10 jan)
  const v = Object.fromEntries(dates.map((d, idx) => [d, {
    a: 'Disponible', b: 'Disponible',
    c: idx === 1 || idx === 2 ? 'Disponible' : 'Indisponible',
    d: idx === 3 || idx === 4 ? 'Disponible' : 'Indisponible'
  }]));
  const p = r(dates, meds, v, {}, {});
  for (const i of 'abcd') A.equal(nb(p, i), 2);
});
t('mettre « Je veux » partout ne donne pas plus de gardes que les autres', () => {
  const v = Object.fromEntries(D.map(d => [d, { a: 'Je veux', b: 'Disponible', c: 'Disponible', d: 'Disponible' }]));
  const p = r(D, ['a', 'b', 'c', 'd'].map(i => M(i)), v, {}, {});
  for (const i of 'abcd') A.equal(nb(p, i), 2);
});
t('chaîne de transfert multi-étapes pour atteindre l\'équilibre global', () => {
  const d4 = D.slice(0, 4), meds = ['a', 'b', 'c', 'd'].map(i => M(i));
  const v = {
    [d4[0]]: { a: 'Disponible', b: 'Je veux' },
    [d4[1]]: { b: 'Disponible', c: 'Je veux' },
    [d4[2]]: { c: 'Disponible', d: 'Je veux' },
    [d4[3]]: { d: 'Disponible' }
  };
  const p = r(d4, meds, v, {}, {});
  for (const i of 'abcd') A.equal(nb(p, i), 1);
});
