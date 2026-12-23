const test = require('node:test'), assert = require('node:assert/strict'), C = require('../src/core.js'), S = require('../src/sync.js'), n = C.num;
const T = C.RULES.Thailand.tax, UK = 'United Kingdom', TH = 'Thailand';
const fl = (id, leave, arrive, from, to, people) => ({ id, leave, arrive, from, to, people, status: 'Booked' });
const base = () => ({
  Settings: [['me', 'a'], ['spouse', 'Yes'], ['rate', '40'], ['statementsFrom', '2027-01']].map(([id, value]) => ({ id, value })), Statements: [], Limits: [], Spending: [], Cash: [], Checklist: [], 'Regular Payments': [],
  People: [{ id: 'b', name: 'Bo', start: UK, stay: 60, extend: 30, report: 'No' }, { id: 'a', name: 'Al', start: UK, stay: 180, report: 'Yes' }],
  Accounts: [{ id: 'x', name: 'X', where: 'Inside', statements: 'Every month' }, { id: 'o', name: 'O', where: 'Outside', statements: 'Every month' }],
  'Budget Lines': [{ id: 'd', name: 'Day', where: 'Inside', amount: 1000, currency: 'THB', per: 'Day' }, { id: 'r', name: 'Rent', where: 'Inside', amount: 20000, currency: 'THB', per: 'Month', from: '2027-08-01' }],
  Flights: [fl('f', '2027-01-31', '2027-02-01', UK, TH, 'a, b')] });
const pay = (date, amount, kind = 'Everyday', where = 'Inside', currency = 'THB') => ({ id: date + amount + kind, date, name: 'p', amount: String(amount), currency, where, group: 'Other', kind, account: 'x' });
test('bands, each edge worked by hand', () => {
  const only = x => C.taxOn({ ...T, work: 0, workMost: 0, self: 0 }, x, false).tax;
  assert.deepEqual([0, 150000, 300000, 500000, 750000, 1000000, 2000000, 5000000, 6000000].map(only), [0, 0, 7500, 27500, 65000, 115000, 365000, 1265000, 1615000]);
});
test('allowances: half of a small amount, never below nothing, partner only if claimed', () => {
  assert.deepEqual([C.taxOn(T, 1610000, true).taxed, C.taxOn(T, 1610000, true).tax, C.taxOn(T, 1610000, false).taxed], [1390000, 212500, 1450000]);
  assert.equal(C.taxOn(T, 100000, true).work, 50000); assert.equal(C.taxOn(T, 100000, true).taxed, 0);
});
test('before the year starts it is all from the budget', () => {
  const y = C.taxYear(base(), n('2026-12-23')); assert.deepEqual([y.year, y.so, y.rest, y.days, y.resident, y.real], ['2027', 0, 334 * 1000 + 5 * 20000, 334, true, false]);
});
test('finished months use what was spent, the rest the budget; after three it uses the real daily figure', () => {
  const s = base(); const done = m => s.Statements.push({ id: m, account: 'x', month: m });
  s.Spending.push(pay('2027-02-10', 14000), pay('2027-02-11', 5000, 'One-off'), pay('2027-02-12', 9999, 'Leave out'), pay('2027-02-13', 10, 'Everyday', 'Inside', 'GBP')); done('2027-02');
  let y = C.taxYear(s, n('2027-03-05')); assert.equal(y.so, 14000 + 5000 + 400); assert.equal(y.rest, 306 * 1000 + 100000); assert.equal(y.full, 1); assert.equal(y.real, false);
  s.Spending.push(pay('2027-03-10', 15500), pay('2027-04-10', 15000)); done('2027-03'); done('2027-04');
  y = C.taxYear(s, n('2027-05-05')); assert.equal(y.full, 3); assert.ok(y.real); assert.ok(Math.abs(y.daily - (14400 + 15500 + 15000) / 89) < 1e-9);
  assert.ok(Math.abs(y.rest - (y.daily * 245 + 100000)) < 1e-6);
});
test('a month still waiting for a statement never goes below what is already in', () => {
  const s = base(); s.Spending.push(pay('2027-02-10', 90000)); const y = C.taxYear(s, n('2027-03-05')); assert.equal(y.so, 90000); assert.equal(y.rest, 306 * 1000 + 100000);
});
test('under 180 days is not a tax resident, and other countries have no estimate', () => {
  const s = base(); s.Flights.push(fl('g', '2027-07-30', '2027-07-30', TH, UK, 'a')); assert.equal(C.taxYear(s, n('2026-12-23')).days, 179); assert.equal(C.taxYear(s, n('2026-12-23')).resident, false);
  s.Settings.push({ id: 'live', value: 'Japan' }); assert.equal(C.taxYear(s, n('2026-12-23')), null); assert.equal(C.arrivals(s, n('2027-02-02')).length, 0);
});
test('arrival list: shows from two weeks before to 30 days after, and ticks stick to one visit', () => {
  const s = base(), at = d => C.arrivals(s, n(d)).map(x => x.what + x.who + (x.done ? '+' : ''));
  assert.deepEqual(at('2027-01-17'), []); assert.deepEqual(at('2027-01-18'), ['cardb', 'carda']); assert.equal(C.arrivals(s, n('2027-01-29'))[0].now, false); assert.equal(C.arrivals(s, n('2027-01-30'))[0].now, true);
  s.Checklist.push({ id: '1', what: 'card', person: 'a', visit: '2027-02-01', done: '2027-01-30' }); assert.deepEqual(at('2027-01-30'), ['cardb', 'carda+']);
  assert.deepEqual(at('2027-02-02'), ['stampb', 'homeb', 'stampa', 'homea']); s.People[1].leaveBy = '2027-07-30'; s.People[1].leaveFor = '2027-02-01'; assert.deepEqual(at('2027-02-02'), ['stampb', 'homeb', 'stampa+', 'homea']);
  assert.deepEqual(at('2027-03-03').length, 4); assert.deepEqual(at('2027-03-04'), []);
  s.People[1].visaBy = '2027-01-31'; assert.deepEqual(C.arrivals(s, n('2027-01-20')).filter(x => x.what === 'visa').map(x => x.done), [false]); s.People[1].visaBy = '2027-02-01'; assert.deepEqual(C.arrivals(s, n('2027-01-20')).filter(x => x.what === 'visa').map(x => x.done), [true]);
});
test('an extension is offered until the stamp shows it was used', () => {
  const s = base(), d = t => C.visaDates(s, n(t)).filter(x => x.who === 'b' && x.kind === 'leave')[0]; assert.deepEqual([C.iso(d('2027-02-05').date), C.iso(d('2027-02-05').more)], ['2027-04-01', '2027-05-01']);
  Object.assign(s.People[0], { leaveBy: '2027-04-01', leaveFor: '2027-02-01' }); assert.equal(C.iso(d('2027-02-05').more), '2027-05-01'); s.People[0].leaveBy = '2027-05-01'; assert.equal(d('2027-02-05').more, null);
});
test('the person the page talks to', () => { const s = base(); assert.equal(C.lead(s).id, 'a'); s.Settings[0].value = 'gone'; assert.equal(C.lead(s).id, 'b'); });
test('a sheet from an older version gets the new headings, and keeps any extra columns', () => {
  const heads = C.TABLES.People.cols.filter(c => !c.late).map(c => c.label).concat('My notes'), r = S.fromCells('People', [heads, ['a', 'Al', UK]]);
  assert.deepEqual(r.add, [{ at: 10, label: 'Days an extension adds' }, { at: 11, label: 'Visa must be used by' }]); assert.equal(r.rows[0].extend, ''); assert.equal(S.toCells('People', r.rows, r.at, 1)[9].range, "'People'!K2:K2");
  assert.throws(() => S.fromCells('People', [heads.slice(1)]), /lost its “Id”/);
});
