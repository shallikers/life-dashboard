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

test('flight times and terminals: added to an older sheet, read however they are typed', () => {
  const Co = require('../src/core.js'), Sy = require('../src/sync.js');
  const heads = Co.TABLES.Flights.cols.filter(c => !c.late).map(c => c.label), row = ['f1', '2027-01-31', '2027-02-01', 'A', 'B', 'al', 'XX1', 'Booked'];
  assert.deepEqual(Sy.fromCells('Flights', [heads, row]).add.map(x => x.label), ['Leaves at', 'Leaves from terminal', 'Lands at', 'Lands at terminal']);
  const all = heads.concat('Leaves at', 'Leaves from terminal', 'Lands at', 'Lands at terminal'), read = (a, b) => Sy.fromCells('Flights', [all, row.concat(a, 2, b, 'Main')]).rows[0];
  let r = read(0.892361111, '9:05'); assert.deepEqual([r.leaveAt, r.leaveFrom, r.arriveAt, r.arriveTo], ['21:25', '2', '09:05', 'Main']);
  r = read('21:25:00', 0); assert.deepEqual([r.leaveAt, r.arriveAt], ['21:25', '00:00']);
  const s = { People: [{ id: 'al', name: 'Al', start: 'A' }] };
  assert.deepEqual(Co.check('Flights', [read('21:25', '')], s), []); assert.equal(Co.check('Flights', [read('9pm', '25:00')], s).length, 2);
});
test('two flights on one day count in the order they leave', () => {
  const Co = require('../src/core.js'), f = (id, from, to, leaveAt) => ({ id, leave: '2027-01-10', arrive: '2027-01-10', from, to, people: 'al', status: 'Booked', leaveAt });
  const s = { People: [{ id: 'al', name: 'Al', start: 'A' }], Flights: [f('2', 'B', 'C', '15:00'), f('1', 'A', 'B', '08:00')] };
  assert.equal(Co.place(s, 'al', Co.num('2027-01-10')), 'C');
});
test('your own aim sits inside the days allowed', () => {
  const Co = require('../src/core.js'), n = Co.num, L = o => Object.assign({ id: 'l', person: 'al', country: 'A', from: '2027-01-01', to: '2027-12-31', kind: 'No more than', days: '90', count: 'Every day' }, o);
  const at = (o, d) => Co.limits({ People: [{ id: 'al', name: 'Al', start: 'A' }], Settings: [{ id: 'first', value: '2027-01-01' }], Flights: [{ id: 'f', leave: '2027-02-20', arrive: '2027-02-20', from: 'A', to: 'B', people: 'al', status: 'Caught it' }], Limits: [L(o)] }, n(d))[0];
  let x = at({ aim: '45' }, '2027-06-01'); assert.deepEqual([x.total, x.aim, x.aimLeft, x.left, x.ok], [50, 45, -5, 40, true]);
  for (const aim of ['', '90', undefined]) assert.equal(at({ aim }, '2027-06-01').aim, null);
  assert.equal(at({ kind: 'At least', aim: '45' }, '2027-06-01').aim, null);
  assert.equal(Co.check('Limits', [L({ aim: '95' })], { People: [{ id: 'al', name: 'Al', start: 'A' }] }).length, 1);
});
