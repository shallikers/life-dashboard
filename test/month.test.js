// One month, line by line: what counts as brought in, the home banks, the house, regular payments and payslips.
const { test } = require('node:test'), assert = require('node:assert'), C = require('../src/core.js');
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.006, a + ' is not ' + b);
let n = 0;
const sp = (date, name, amount, o) => Object.assign({ id: 's' + ++n, date, name, amount: String(amount), currency: 'THB', where: 'Inside', group: 'Food shopping', kind: 'Everyday', account: 'card', part: '', paid: '' }, o);
const home = o => Object.assign({ currency: 'GBP', where: 'Outside', account: 'bank' }, o);
const base = () => { const s = {}; Object.keys(C.TABLES).forEach(t => { s[t] = []; }); return Object.assign(s, {
  Settings: Object.entries({ home: 'United Kingdom', live: 'Thailand', homeMoney: 'GBP', liveMoney: 'THB', rate: '40', first: '2027-01-01', statementsFrom: '2027-01', me: 'a', budget: 'Yes' }).map(([id, value]) => ({ id, value })),
  People: [{ id: 'a', name: 'Alex', start: 'Thailand', stay: '180' }],
  Accounts: [{ id: 'bank', name: 'Bank', where: 'Outside', currency: 'GBP', statements: 'Every month', due: '3' }, { id: 'card', name: 'Card', where: 'Inside', currency: 'THB', statements: 'Every month', due: '3' }, { id: 'local', name: 'Local', where: 'Inside', currency: 'THB', statements: 'Only if used', due: '3', local: 'Yes' }] }); };

test('cash counts in full on the day, with the machine’s fee', () => {
  const s = base(); s.Cash = [{ id: 'c', date: '2027-02-10', amount: '10000', account: 'card' }]; s.Spending = [sp('2027-02-10', 'ATM fee', 250, { group: 'Fees' })];
  near(C.broughtIn(s, '2027-02'), 10250); const m = C.moves(s, '2027-02'); assert.equal(m.length, 1); near(m[0].own, 10250); near(m[0].fee, 250); assert.equal(m[0].table, 'Cash');
});
test('a cash machine fee from another card or day stays on its own line', () => {
  const s = base(); s.Cash = [{ id: 'c', date: '2027-02-10', amount: '10000', account: 'card' }]; s.Spending = [sp('2027-02-10', 'ATM fee', 250, { group: 'Fees', account: 'bank' }), sp('2027-02-11', 'ATM fee', 220, { group: 'Fees' })];
  assert.equal(C.moves(s, '2027-02').length, 3); near(C.broughtIn(s, '2027-02'), 10470);
});
test('a transfer fee, and anything left out, isn’t brought in', () => {
  const s = base(); s.Spending = [sp('2027-02-01', 'Transfer fees', 190, { group: 'Fees' }), sp('2027-02-02', 'Crypto', 300, { kind: 'Leave out' }), sp('2027-02-03', 'Shop', 100)];
  near(C.broughtIn(s, '2027-02'), 100); near(C.sum(C.moves(s, '2027-02').filter(r => r.sent), r => r.own), 100);
});
test('money sent to an account held there counts once, on arrival', () => {
  const s = base(); s.Spending = [sp('2027-02-01', 'To my local account', 500, home({ kind: 'Top-up', group: 'Other' })), sp('2027-02-05', 'Market', 3000, { account: 'local' })]; s.Cash = [{ id: 'c', date: '2027-02-06', amount: '2000', account: 'local' }];
  near(C.broughtIn(s, '2027-02'), 20000); near(C.sum(C.moves(s, '2027-02').filter(r => r.sent), r => r.own), 20000);
  const f = C.flow(s, '2027-02', C.num('2027-03-10')); near(f.out, 500);
});
test('the home banks add up, with the country you live in as one group', () => {
  const s = base(); s['Budget Lines'] = [{ id: 'd', name: 'Day', where: 'Inside', amount: '1000', currency: 'THB', per: 'Day' }, { id: 'm', name: 'Mortgage', where: 'Outside', amount: '800', currency: 'GBP', per: 'Month', part: 'House' }, { id: 'f', name: 'Family', where: 'Outside', amount: '300', currency: 'GBP', per: 'Month', group: 'Family' }];
  s.Spending = [sp('2027-02-03', 'Shop', 4000), sp('2027-02-04', 'Fee', 40, { group: 'Fees' }), sp('2027-02-01', 'Mortgage', 800, home({ group: 'Bills', kind: 'Regular', part: 'House' })), sp('2027-02-01', 'Family', 300, home({ group: 'Family', kind: 'Regular' })), sp('2027-02-07', 'Cinema', 20, home({ group: 'Fun' })), sp('2027-02-09', 'Sofa', 400, home({ group: 'Home', kind: 'One-off' })), sp('2027-02-10', 'Rent', 40000, { group: 'Rent', kind: 'Paid ahead' }), sp('2027-02-11', 'To savings', 99, home({ kind: 'Leave out' }))];
  s['Pay and Interest'] = [{ id: 'p', date: '2027-02-28', kind: 'Pay', amount: '5000', tax: '900', net: '3700' }];
  const f = C.flow(s, '2027-02', C.num('2027-03-10')), g = k => f.groups.find(x => x.name === k);
  near(g('Thailand').spent, 101); near(g('Thailand').plan, 28 * 25); near(g('House').spent, 800); near(g('Everyday').spent, 20); near(g('Family').plan, 300);
  near(f.oneOff, 400); near(f.ahead, 1000); near(f.spent, 1221); near(f.out, 2621); near(f.came, 3700); near(f.left, 1079);
  near(f.out, C.sum(C.moves(s, '2027-02').filter(r => r.kind !== 'Leave out'), r => r.home));
});
test('one payslip row for several months isn’t taken for a month’s pay', () => {
  const s = base(); s['Pay and Interest'] = [{ id: 'p', date: '2027-02-28', kind: 'Pay', amount: '30000', tax: '900', net: '20000', many: '6' }]; assert.equal(C.takeHome(s, '2027-02'), null);
});
test('the house: the agent’s statement, then what you pay', () => {
  const s = base(); s.House = [['Rent', 900], ['Agent fee', 90], ['Tax held back', 162], ['Mortgage interest', 500]].map(([kind, amount], i) => ({ id: 'h' + i, date: '2027-02-05', kind, amount: String(amount) }));
  s.Spending = [sp('2027-02-01', 'Mortgage', 1800, home({ part: 'House', kind: 'Regular' })), sp('2027-02-01', 'Broadband', 25, home({ part: 'House', kind: 'Regular' }))];
  const h = C.houseMonth(s, '2027-02'); near(h.sent, 648); near(h.out, 1825); near(h.cost, 1177);
  near(C.flow(s, '2027-02', C.num('2027-03-10')).groups.find(x => x.name === 'House').spent, 1825);
  assert.equal(C.houseMonth(s, '2027-03').any, false);
});
test('regular payments are matched to the month, newest first', () => {
  const s = base(), reg = (id, name, amount, o) => Object.assign({ id, name, amount: String(amount), currency: 'GBP', per: 'Month', account: 'bank', status: 'Yes', how: 'Direct Debit', starts: '', next: '' }, o);
  s['Regular Payments'] = [reg('a', 'Water', 50), reg('b', 'Water', 70), reg('c', 'Power', 100), reg('d', 'Gym', 30), reg('e', 'Helper', 800, { starts: '2027-06-01' }), reg('f', 'Music', 10, { how: 'Card' }), reg('g', 'Visa bill', 20, { next: 'Changes each month' })];
  s.Spending = [sp('2027-02-02', 'WATER 1', 70, home()), sp('2027-02-03', 'Water 2', 50, home()), sp('2027-02-09', 'Power', 120, home()), sp('2027-02-12', 'Visa bill', 35, home()), sp('2027-02-08', 'Music', 10, home())];
  let d = C.debits(s, '2027-02', ['Direct Debit', 'Standing order']); assert.deepEqual(d.list.map(x => x.reg.id), ['c', 'e', 'g', 'a', 'b']); near(d.total, 275); assert.equal(d.list[0].changed, true); assert.equal(d.list[2].changed, false);
  s.Statements = [{ id: 'x', account: 'bank', month: '2027-02' }]; d = C.debits(s, '2027-02', ['Direct Debit']); assert.equal(d.list.find(x => x.reg.id === 'd').missing, true); near(d.total, 275);
  assert.equal(C.debits(s, '2027-02', ['Card']).list.length, 1);
});
test('payslips run by the home tax year, newest first, with gaps shown', () => {
  const s = base(), y = C.homeYear(s, C.num('2027-08-01')), p = (id, date, o) => Object.assign({ id, date, kind: 'Pay', amount: '1000', tax: '200', ni: '50', many: '' }, o);
  s['Pay and Interest'] = [p('a', '2027-06-30', { many: '3', amount: '3000', tax: '600', ni: '150' }), p('b', '2027-08-31'), { id: 'i', date: '2027-07-01', kind: 'Savings interest', amount: '9', tax: '0' }, p('old', '2027-03-31')];
  const r = C.payslips(s, y, C.num('2027-09-10')); assert.deepEqual(r.list.map(x => x.month), ['2027-08', '2027-07', '2027-06', '2027-05', '2027-04']); assert.equal(r.missing, 4); near(r.amount, 4000); near(r.tax, 800); near(r.ni, 200);
  s['Pay and Interest'] = [p('b', '2027-08-31')]; assert.deepEqual(C.payslips(s, y, C.num('2027-09-10')).list.map(x => x.month), ['2027-08']);
  s['Pay and Interest'] = []; assert.equal(C.payslips(s, y, C.num('2027-09-10')), null);
});
test('the lines of the month add up to the list of payments, whatever is in it', () => {
  const s = base(); s['Budget Lines'] = [{ id: 'd', name: 'Day', where: 'Inside', amount: '1000', currency: 'THB', per: 'Day' }, { id: 'r', name: 'Rent', where: 'Inside', amount: '20000', currency: 'THB', per: 'Month', group: 'Rent' }];
  s.Cash = [{ id: 'c', date: '2027-02-10', amount: '9000', account: 'card' }, { id: 'c2', date: '2027-02-27', amount: '1000', account: 'local' }];
  s.Spending = [sp('2027-02-10', 'ATM fee', 250, { group: 'Fees' }), sp('2027-02-12', 'ATM fee', 150, { group: 'Fees' }), sp('2027-02-01', 'Transfer fee', 30, { group: 'Fees' }), sp('2027-02-02', 'Shop', 499.25), sp('2027-02-02', 'Shop', -99.25), sp('2027-02-03', 'Flat', 20000, { group: 'Rent', kind: 'Regular' }), sp('2027-02-04', 'Power', 900, { group: 'Bills', kind: 'Regular' }), sp('2027-02-05', 'Chair', 3000, { group: 'Home', kind: 'One-off' }), sp('2027-02-06', 'Flat, March', 20000, { group: 'Rent', kind: 'Paid ahead' }), sp('2027-02-07', 'What is it', 77, { kind: 'Ask me' }), sp('2027-02-08', 'Odd', 5, { group: 'Family' }), sp('2027-02-09', 'Round-ups', 332, { kind: 'Leave out' }), sp('2027-02-11', 'To local', 100, home({ kind: 'Top-up' })), sp('2027-02-14', 'Market', 600, { account: 'local' })];
  const L = C.ledger(s, '2027-02', C.num('2027-03-10')), m = C.moves(s, '2027-02').filter(r => r.line);
  for (const k of Object.keys(L.by)) near(L.by[k], C.sum(m.filter(r => r.line === k), r => r.own));
  near(L.by.Cash, 10400); near(L.by['Food shopping'], 1000); near(L.by.Other, 5); near(L.day, 11405); near(L.dayPlan, 28000); near(L.plan.Rent, 20000); near(L.perDay, 11405 / 28); near(L.local, 1600);
  near(L.total, C.sum(m.filter(r => r.sent), r => r.own)); near(L.total, C.broughtIn(s, '2027-02'));
  near(L.total, C.sum(Object.values(L.by), v => v) - L.local); near(C.spend(s, '2027-02', C.num('2027-03-10')).day, L.day);
});
test('variance over time: newest first, trial and unfinished months left out of the year so far', () => {
  const s = base(), on = C.num('2027-04-10'); s.Settings.find(x => x.id === 'statementsFrom').value = '2027-02'; s['Budget Lines'] = [{ id: 'd', name: 'Day', where: 'Inside', amount: '100', currency: 'THB', per: 'Day' }];
  s.Spending = [sp('2027-01-05', 'Shop', 3100), sp('2027-02-05', 'Shop', 3080), sp('2027-02-06', 'Chair', 900, { kind: 'One-off' }), sp('2027-03-05', 'Shop', 2480), sp('2027-04-05', 'Shop', 50)]; s.Cash = [{ id: 'c', date: '2027-05-01', amount: '500', account: 'card' }];
  s.Accounts = s.Accounts.filter(a => a.id === 'card'); s.Statements = ['01', '02', '03'].map(m => ({ id: m, account: 'card', month: '2027-' + m }));
  const V = C.variance(s, '2027', on); assert.deepEqual(V.list.map(x => [x.month, x.trial, x.waiting]), [['2027-04', false, true], ['2027-03', false, false], ['2027-02', false, false], ['2027-01', true, false]]);
  near(V.day, 5560); near(V.plan, 5900); assert.equal(V.there, 59); near(V.perDay, 5560 / 59); near(V.list[2].perDay, 110); near(V.list[1].day - V.list[1].plan, -620);
  assert.equal(C.variance(s, '2028', on).there, 0);
});
test('whole numbers still add up to the rounded total', () => {
  for (const l of [[58450, 7807.25, 3598, 2443, 534, 375], [2783.33, 371.77, 171.33, 116.33, 25.43, 17.86], [0.4, 0.4, 0.4], [-5.5, 10.25], []]) assert.equal(C.whole(l).reduce((a, b) => a + b, 0), Math.round(l.reduce((a, b) => a + b, 0)));
  assert.deepEqual(C.whole([2783.33, 371.77, 171.33, 116.33, 25.43, 17.86]), [2783, 372, 171, 116, 26, 18]);
});

test('rent is money in, and the house line is only what leaves your bank', () => {
  const s = base(), b = (id, amount, part) => ({ id, name: id, where: 'Outside', amount: String(amount), currency: 'GBP', per: 'Month', part });
  s['Budget Lines'] = [b('mortgage', 1800, 'House'), b('rent', -900, 'House, through the agent'), b('agent', 90, 'House, through the agent'), b('tax', 162, 'House, through the agent')];
  s.House = [['Rent', 900], ['Agent fee', 90], ['Tax held back', 162]].map(([kind, amount], i) => ({ id: 'h' + i, date: '2027-02-05', kind, amount: String(amount) }));
  s.Spending = [sp('2027-02-01', 'Mortgage', 1800, home({ part: 'House', kind: 'Regular' })), sp('2027-02-02', 'To my other account', 5000, home({ kind: 'Leave out', group: 'Between your accounts' }))];
  s['Pay and Interest'] = [{ id: 'p', date: '2027-02-25', kind: 'Pay', amount: '5000', tax: '900', net: '3700' }, { id: 'q', date: '2027-02-03', kind: 'Pension', amount: '209', tax: '9' }];
  const f = C.flow(s, '2027-02', C.num('2027-03-10')), h = f.groups.find(x => x.name === 'House');
  near(h.plan, 1800); near(h.spent, 1800); near(f.rent, 648); near(f.came, 4548); near(f.left, 2748);
  assert.deepEqual(C.moneyIn(s, '2027-02').list.map(r => r.name), ['Pay', 'Rent', 'Pension']);
});
test('every home payment is in one line, and the lines add up to what went out', () => {
  const s = base(); s.Spending = [sp('2027-02-03', 'Shop', 4000), sp('2027-02-01', 'Sofa', 400, home({ kind: 'One-off' })), sp('2027-02-04', 'Rent', 40000, { kind: 'Paid ahead' }), sp('2027-02-05', 'Cinema', 20, home()), sp('2027-02-06', 'Power', 60, home({ kind: 'Regular', group: 'Bills' })), sp('2027-02-07', 'To savings', 99, home({ kind: 'Leave out' }))];
  const f = C.flow(s, '2027-02', C.num('2027-03-10')), by = {}; C.moves(s, '2027-02').forEach(r => { const l = C.homeLine(s, r); if (l) by[l] = (by[l] || 0) + r.home; });
  f.groups.forEach(g => near(g.spent, by[g.name])); near(by['One-off'], f.oneOff); near(by['Paid ahead'], f.ahead); near(C.sum(Object.values(by), v => v), f.out);
});
test('a month with no payslip after one that had it has no total for money in', () => {
  const s = base(); s['Pay and Interest'] = [{ id: 'p', date: '2027-02-25', kind: 'Pay', amount: '5000', net: '3700' }, { id: 'i', date: '2027-03-31', kind: 'Savings interest', amount: '50' }];
  assert.equal(C.moneyIn(s, '2027-03').total, null); near(C.moneyIn(s, '2027-04').total === null ? 0 : 1, 0); near(C.moneyIn(s, '2027-02').total, 3700);
});
test('variance at home leaves the trial and incomplete months out of the year', () => {
  const s = base(); s.Spending = [sp('2027-02-05', 'Cinema', 20, home())]; const V = C.homeVariance(s, '2027', C.num('2027-03-10'));
  assert.equal(V.list.length, 1); assert.equal(V.list[0].left, null); near(V.list[0].spent, 20);
});
