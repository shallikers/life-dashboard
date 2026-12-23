const test = require('node:test'), assert = require('node:assert/strict'), S = require('../src/sync.js'), C = require('../src/core.js');
const c = (id, amount, date = '2027-02-01') => ({ id, date, amount, account: '', spread: '' });
const go = (b, m, t) => { const r = S.merge('Cash', b, m, t); return [r.rows.map(x => x.id + x.amount).join(' '), r.clashes.map(x => x.id).join(' ')]; };
test('changes on different rows are both kept', () => {
  assert.deepEqual(go([c('a', '1'), c('b', '2')], [c('a', '9'), c('b', '2'), c('m', '3')], [c('a', '1'), c('b', '8'), c('t', '4')]), ['a9 b8 t4 m3', '']);
});
test('deletes travel both ways', () => { const b = [c('a', '1'), c('b', '2'), c('d', '3')]; assert.deepEqual(go(b, [c('b', '2'), c('d', '3')], [c('a', '1'), c('b', '2')]), ['b2', '']); });
test('the same change twice is no clash', () => assert.deepEqual(go([c('a', '1')], [c('a', '5')], [c('a', '5')]), ['a5', '']));
test('two different changes to one row clash, and so does a delete against a change', () => {
  assert.equal(go([c('a', '1')], [c('a', '5')], [c('a', '6')])[1], 'a'); assert.equal(go([c('a', '1')], [], [c('a', '6')])[1], 'a'); assert.equal(go([c('a', '1')], [c('a', '6')], [])[1], 'a');
});
test('spaces and missing cells are not changes', () => { assert.equal(S.changes('Cash', [c('a', '1')], [{ id: 'a', date: '2027-02-01', amount: ' 1 ' }]), 0); assert.equal(S.changes('Cash', [c('a', '1'), c('b', '1')], [c('a', '2'), c('n', '1')]), 3); });
test('cells: real dates, moved and extra columns, rows typed by hand', () => {
  const heads = ['My notes', ...C.TABLES.Cash.cols.map(x => x.label)];
  const r = S.fromCells('Cash', [heads, ['x', 'a', C.num('2027-02-03') + 25569, 17000], [], ['', '', '2027-02-09', '500']]);
  assert.deepEqual(r.rows.map(x => [x.date, x.amount]), [['2027-02-03', '17000'], ['2027-02-09', '500']]); assert.ok(r.fixed && r.rows[1].id);
  const w = S.toCells('Cash', [r.rows[0]], r.at, r.height); assert.equal(w[0].range, "'Cash'!B2:B4"); assert.deepEqual(w[0].values, [['a'], [''], ['']]);
  assert.throws(() => S.fromCells('Cash', [['Id', 'Date']]), /lost its/);
});
test('column letters', () => assert.deepEqual([0, 25, 26, 51, 52].map(S.letter), ['A', 'Z', 'AA', 'AZ', 'BA']));
test('the demo passes its own checks on any day', () => {
  global.Core = C; const demo = require('../src/demo.js');
  for (const day of ['2026-12-23', '2027-01-01', '2028-02-29', '2027-03-31']) { const d = demo(C.num(day)); for (const t in C.TABLES) assert.deepEqual(C.check(t, d[t], d), [], day + ' ' + t); assert.equal(C.toConfirm(d, C.num(day)).length, 1); }
});
