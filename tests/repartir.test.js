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
