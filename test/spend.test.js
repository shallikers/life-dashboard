const test = require('node:test'), assert = require('node:assert/strict'), C = require('../src/core.js'), n = C.num;
const A = 'Canada', B = 'Vietnam', J = 'Japan';
let k = 0; const P = (date, name, amount, group, kind = 'Everyday', where = 'Inside', currency = 'VND', account = 'l') => ({ id: 'p' + k++, date, name, amount: String(amount), group, kind, where, currency, account });
const fl = (leave, arrive, from, to) => ({ id: 'f' + k++, leave, arrive, from, to, people: 'a', status: 'Caught it' });
const base = () => ({ Settings: [['home', A], ['live', B], ['first', '2030-01-01'], ['homeMoney', 'CAD'], ['liveMoney', 'VND'], ['rate', '100'], ['statementsFrom', '2030-02']].map(([id, value]) => ({ id, value })),
  People: [{ id: 'a', name: 'Al', start: A }], Limits: [], Statements: [{ id: '1', account: 'l', month: '2030-01' }], Accounts: [{ id: 'l', name: 'Lotus', statements: 'Every month' }, { id: 'm', name: 'Maple', statements: 'Every month' }],
  'Budget Lines': [{ id: 'd', name: 'Day', where: 'Inside', amount: 1000, currency: 'VND', per: 'Day' }, { id: 'r', name: 'Flat', where: 'Inside', amount: 5000, currency: 'VND', per: 'Month' }, { id: 'o', name: 'Bills', where: 'Outside', amount: 40, currency: 'CAD', per: 'Month' }],
  Flights: [fl('2030-01-05', '2030-01-06', A, B), fl('2030-01-15', '2030-01-15', B, J), fl('2030-01-20', '2030-01-20', J, B)],
  Cash: [{ id: 'c1', date: '2030-01-06', amount: '9000' }, { id: 'c2', date: '2030-01-25', amount: '7000' }], 'Regular Payments': [],
  Spending: [P('2030-01-08', 'Shop', 2000, 'Food shopping'), P('2030-01-09', 'Shop', -500, 'Food shopping'), P('2030-01-10', 'Bistro', 3000, 'Eating out'), P('2030-01-11', 'Desk', 8000, 'Home', 'One-off'), P('2030-01-12', 'Gadget', 6000, 'Other', 'Ask me'), P('2030-01-12', 'Flat', 5000, 'Rent', 'Regular'),
    P('2030-01-13', 'Next six months', 30000, 'Rent', 'Paid ahead'), P('2030-01-14', 'Savings', 9999, 'Other', 'Leave out'), P('2030-01-14', 'Phone', 12, 'Phones', 'Regular', 'Outside', 'CAD', 'm'), P('2030-01-14', 'Book', 5, 'Fun', 'Everyday', 'Outside', 'CAD', 'm')] });
test('a month: days there, groups, cash spread, everything in its place', () => {
  const x = C.spend(base(), '2030-01', n('2030-02-10'));
  assert.equal(x.there, 21); // 6 to 14 and 20 to 31
  const g = Object.fromEntries(x.groups.map(y => [y.name, Math.round(y.own)]));
  assert.equal(g['Food shopping'], 1500); assert.equal(g['Eating out'], 3000); assert.equal(g.Home, undefined);
  // 9000 over 14 days there (6 to 14, 20 to 24), then the open one at the usual 643 a day, capped, for 25 to 31
  assert.equal(g.Cash, Math.round(9000 + 7 * Math.min(9000 / 14, 7000 / 17)));
  assert.equal(x.lines[0].plan, 210); assert.equal(x.lines[1].actual, 50); assert.equal(x.lines[1].plan, 50); assert.equal(x.lines[2].actual, 17); assert.equal(x.lines[2].plan, 40);
  assert.equal(x.ask.length, 1); assert.equal(x.oneOff.length, 1); assert.equal(x.ahead.length, 1); assert.equal(x.trial, true); assert.deepEqual(x.missing, ['Maple']); assert.equal(x.complete, false);
  const s = base(); s.Accounts[0].where = 'Inside'; s.Accounts[1].where = 'Outside'; assert.deepEqual(C.spend(s, '2030-01', n('2030-02-10')).lines.map(l => l.known), [true, true, false]);
  s.Accounts[1].where = 'Both'; assert.deepEqual(C.spend(s, '2030-01', n('2030-02-10')).lines.map(l => l.known), [false, false, false]);
});
test('nothing is lost: every inside payment is in exactly one place', () => {
  const s = base(), x = C.spend(s, '2030-01', n('2030-02-10')), own = l => l.reduce((t, r) => t + C.ownMoney(s, r), 0), all = own(x.rows.filter(r => r.where === 'Inside' && r.kind !== 'Leave out'));
  const cash = x.groups.find(g => g.name === 'Cash').own; assert.ok(Math.abs(x.day - cash + x.lines[1].actual * 100 + own(x.ask) + own(x.oneOff) + own(x.ahead) - all) < 1e-6);
});
test('the year only counts from the first month of statements', () => { const s = base(); assert.equal(C.yearSoFar(s, '2030-01', n('2030-02-10')).months, 0); s.Spending.push(P('2030-02-03', 'Shop', 100, 'Food shopping')); assert.equal(C.yearSoFar(s, '2030-02', n('2030-03-10')).months, 1); });
test('money brought in: everything paid there, and cash when taken out', () => assert.equal(C.broughtIn(base(), '2030'), 1500 + 3000 + 8000 + 6000 + 5000 + 30000 + 16000));
test('new regular payments: twice, about the same, not already known, not shopping', () => {
  const s = base(), q = (d, a) => P(d, 'Cloud Storage 12' + d.slice(5, 7), a, 'Bills', 'Everyday', 'Outside', 'CAD', 'm'); assert.equal(C.newRegular(s).length, 0);
  s.Spending.push(q('2030-01-02', 9.99), q('2030-02-02', 10.49), P('2030-01-03', 'Cafe', 50, 'Eating out'), P('2030-02-03', 'Cafe', 50, 'Eating out'));
  let r = C.newRegular(s); assert.equal(r.length, 1); assert.equal(r[0].seen, '2030-01-02');
  s['Regular Payments'].push({ id: 'z', name: 'Cloud storage', amount: '10.49', status: 'Yes' }); assert.equal(C.newRegular(s).length, 0);
  s['Regular Payments'][0].amount = '20'; assert.equal(C.newRegular(s).length, 1, 'a changed price asks again');
  s['Regular Payments'].push({ id: 'y', name: 'Gym', amount: '30', status: 'Ask me' }); assert.equal(C.newRegular(s).length, 2);
});
