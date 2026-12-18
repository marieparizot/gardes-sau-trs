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
t('assistantes partagées 50 % : exactement 2 fois moins de gardes que les autres', () => {
  const d12 = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(2027, 0, 9 + 7 * i)).toISOString().slice(0, 10));
  const meds = [M('a'), M('b'), M('c', { part: 0.5 }), M('d', { part: 0.5 })];
  const v = Object.fromEntries(d12.map(d => [d, { a: 'Disponible', b: 'Disponible', c: 'Je veux', d: 'Je veux' }]));
  const p = r(d12, meds, v, {}, {});
  A.equal(nb(p, 'a'), 4); A.equal(nb(p, 'b'), 4);
  A.equal(nb(p, 'c'), 2); A.equal(nb(p, 'd'), 2);
});
t('assistantes partagées 50 % : reste à moitié même avec beaucoup plus de disponibilités sur toute l\'année', () => {
  const d30 = Array.from({ length: 30 }, (_, i) => new Date(Date.UTC(2027, 0, 9 + 7 * i)).toISOString().slice(0, 10));
  const meds = [M('a'), M('b'), M('c'), M('d'), M('e', { part: 0.5 }), M('f', { part: 0.5 })];
  // e et f (50%) mettent « Je veux » partout ; a..d (100%) n'ont que la moitié des dates dispo
  const v = Object.fromEntries(d30.map((d, i) => [d, {
    a: i % 2 === 0 ? 'Disponible' : 'Indisponible',
    b: i % 2 === 1 ? 'Disponible' : 'Indisponible',
    c: i % 3 !== 0 ? 'Disponible' : 'Indisponible',
    d: i % 3 !== 1 ? 'Disponible' : 'Indisponible',
    e: 'Je veux', f: 'Je veux'
  }]));
  const p = r(d30, meds, v, {}, {});
  for (const i of 'abcd') A.equal(nb(p, i), 6);
  for (const i of 'ef') A.equal(nb(p, i), 3);
});
t('16 dates pour 16 médecins : au plus 1 garde chacun, même avec des gardes antérieures inégales', () => {
  const d16 = Array.from({ length: 16 }, (_, i) => new Date(Date.UTC(2027, 0, 9 + i)).toISOString().slice(0, 10));
  const meds = Array.from({ length: 16 }, (_, i) => M('m' + i, { avant: i === 0 ? 0 : i < 4 ? 2 : 1 }));
  const v = Object.fromEntries(d16.map(d => [d, Object.fromEntries(meds.map(m => [m.id, 'Disponible']))]));
  const p = r(d16, meds, v, {}, {});
  A.equal(Object.keys(p).length, 16);
  for (const m of meds) A.equal(nb(p, m.id), 1);
});
t('16 dates pour 15 temps plein + 2 à 50 % (16 ETP) avec réponses partielles : jamais 2 gardes dans la période', () => {
  const d16 = Array.from({ length: 16 }, (_, i) => new Date(Date.UTC(2027, 0, 9 + i)).toISOString().slice(0, 10));
  const meds = [
    ...Array.from({ length: 15 }, (_, i) => M('t' + i, { part: 1, avant: i === 0 ? 0 : 1 })),
    M('h0', { part: 0.5, avant: 1 }),
    M('h1', { part: 0.5, avant: 1 })
  ];
  // 13 temps plein ont répondu, 2 temps plein + 2 mi-temps n'ont pas encore répondu
  const repondus = new Set(meds.slice(0, 13).map(m => m.id));
  const v = Object.fromEntries(d16.map(d => [d, Object.fromEntries(meds.filter(m => repondus.has(m.id)).map(m => [m.id, 'Disponible']))]));
  const p = r(d16, meds, v, {}, {});
  A.equal(Object.keys(p).length, 13);
  for (const m of meds) A.ok(nb(p, m.id) <= 1);
});

