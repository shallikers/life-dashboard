const test = require('node:test'), assert = require('node:assert'), C = require('../src/core.js');
global.Core = C; const P = require('../src/plan.js'), Sync = require('../src/sync.js');
const near = (a, b, d = 1) => assert.ok(Math.abs(a - b) < d, a + ' is not ' + b), T = C.num('2026-12-24');
const made = (o = {}, need = 24000) => { const v = P.blank(); [['pen', 'Pension', 240000, 'Every quarter'], ['isa', 'ISA', 48000, 'Every quarter'], ['cash', 'Savings', 10000, 'No'], ['home', 'House', 200000, 'No'], ['loan', 'Mortgage', 50000, 'No']].forEach(([id, kind, a, ask]) => { v.Holdings.push({ id, name: id, kind, ask, note: '' }); v.Values.push({ id: id + 1, holding: id, date: '2026-12-24', amount: String(a) }); });
  v.Plan = Object.entries(Object.assign({ born: '1970-04-06', retire: '2027-01' }, o)).map(([id, value]) => ({ id, value: String(value) })); v['Yearly Spending'] = [{ id: 'a', name: 'Living', amount: String(need + 6000) }, { id: 'b', name: 'Rent in', amount: '-6000' }]; return v; };
test('the total takes the mortgage off', () => { const t = P.totals(made()); near(t.liquid, 298000); near(t.all, 448000); });
test('the newest balance counts, and an older month uses what was known then', () => {
  const v = made(); v.Values.push({ id: 'n', holding: 'isa', date: '2027-04-02', amount: '60000' }); near(P.totals(v).ISA, 60000); near(P.totals(v, '2027-03-31').ISA, 48000);
  assert.deepEqual(P.past(v).map(x => x.month), ['2027-04', '2026-12']); near(P.past(v)[0].t.all - P.past(v)[1].t.all, 12000);
});
test('something not counted stays out of the total', () => { const v = made(); v.Holdings.push({ id: 's', name: 's', kind: 'Not counted' }); v.Values.push({ id: 's1', holding: 's', date: '2026-12-24', amount: '900' }); near(P.totals(v).all, 448000); });
test('updates are asked for each quarter, and a balance just before one counts for it', () => {
  const v = made(); assert.equal(P.due(v, C.num('2027-01-01')).length, 0); assert.equal(C.iso(P.nextDue(v)), '2027-04-01'); assert.equal(P.due(v, C.num('2027-03-31')).length, 0);
  assert.deepEqual(P.due(v, C.num('2027-04-01')).map(x => x.id), ['pen', 'isa']);
  v.Values.push({ id: 'p2', holding: 'pen', date: '2027-04-03', amount: '1' }); assert.deepEqual(P.due(v, C.num('2027-04-04')).map(x => x.id), ['isa']);
  const w = made(); w.Values[0].date = '2026-12-01'; assert.equal(C.iso(P.dueOn(w, 'pen')), '2027-01-01');
});
test('something with no balance yet is asked for now', () => { const v = made(); v.Values = v.Values.filter(r => r.holding !== 'pen'); assert.equal(P.due(v, T).length, 1); });
test('what savings must cover is the spending less money coming in', () => { near(P.need(made()), 24000); assert.ok(P.ready(made())); assert.ok(!P.ready(P.blank())); });
test('with no growth the money lasts as long as simple division says', () => {
  const r = P.project(made(), T); near(r.pot, 240000); assert.equal(r.freeEnd, '2029-06'); assert.equal(r.isaEnd, '2031-06'); assert.equal(r.end, '2039-01'); assert.equal(r.endAge, 68);
});
test('growth, an inheritance and a State Pension each make it last longer', () => {
  const base = P.project(made(), T).end, more = o => P.project(made(o), T).end; assert.ok(P.project(made(), T, { growth: 2 }).end > base); assert.ok(more({ state: 6000, stateFrom: '2030-04' }) > base);
  const v = made({ inherit: 24000, inheritOn: '2030-01' }); assert.equal(P.project(v, T).end, '2040-01'); assert.equal(P.project(v, T, { inheritance: false }).end, base);
});
test('a State Pension that doesn’t go up is worth less each year', () => { const o = { state: 6000, stateFrom: '2030-04' }; assert.ok(P.project(made(Object.assign({ stateRises: 'No' }, o)), T).end < P.project(made(o), T).end); });
test('tax where you live is only added once taxable money is used', () => { const r = P.project(made({ liveTax: 2400 }), T); assert.equal(r.isaEnd, '2031-06'); assert.ok(r.end < '2039-01'); });
test('paying in and the mortgage', () => {
  const r = P.project(made({ retire: '2028-01', payIn: 1000, payUntil: '2027-03', payThen: 500, mortPay: 1000, mortOver: 20000, mortOverIn: 7 }), T); near(r.pot, 240000 + 3000 + 4500); assert.equal(r.cleared, '2028-07');
});
test('trying a figure doesn’t change the plan', () => { const v = made(), was = JSON.stringify(v); assert.ok(P.project(v, T, { need: 12000 }).end > P.project(v, T).end); assert.equal(JSON.stringify(v), was); });
test('its tables join and check like the others', () => {
  const a = [{ id: 'x', holding: 'isa', date: '2026-12-24', amount: '5' }], b = [{ id: 'y', holding: 'pen', date: '2026-12-24', amount: '6' }]; assert.equal(Sync.merge('Values', [], a, b).rows.length, 2);
  assert.equal(C.check('Values', a).length, 0); assert.ok(C.check('Values', [{ id: 'x', holding: 'isa', date: 'soon', amount: 'lots' }]).length === 2); assert.ok(!C.TABLES.Values);
});
