const test = require('node:test'), assert = require('node:assert/strict'), C = require('../src/core.js'), n = C.num;
const base = () => { const d = {}; for (const t in C.TABLES) d[t] = []; d.Settings = [['runsAim', '3'], ['runKmAim', '15'], ['swimsAim', '2'], ['swimMAim', '1000'], ['stepsAim', '100']].map(([id, value]) => ({ id, value })); return d; };
let k = 0; const R = (date, metres, kind = 'Run', seconds = 1800) => ({ id: 'r' + k++, date, kind, metres: String(metres), seconds: String(seconds) });
test('weeks run Monday to Sunday', () => { assert.equal(C.iso(C.monday(n('2027-03-07'))), '2027-03-01'); assert.equal(C.iso(C.monday(n('2027-03-08'))), '2027-03-08'); assert.equal(C.weekday(C.monday(n('2026-12-23'))), 1); });
test('a week needs both the number and the distance, and each sport stands alone', () => {
  const s = base(); s['Runs and Swims'] = [R('2027-03-01', 5000), R('2027-03-03', 5000), R('2027-03-07', 5000), R('2027-03-08', 20000), R('2027-03-02', 1200, 'Swim'), R('2027-03-08', 500, 'Swim'), R('2027-03-14', 500, 'Swim')];
  const w = C.weeks(s, n('2027-03-14'), 3).list; assert.deepEqual(w.map(x => [x.runs, x.runM, x.run, x.swim]), [[0, 0, false, false], [3, 15000, true, false], [1, 20000, false, true]]);
});
test('weeks in a row: this week adds to it but never ends it', () => {
  const s = base(); for (const d of ['2027-02-22', '2027-03-01', '2027-03-08']) s['Runs and Swims'].push(R(d, 6000), R(d, 6000), R(d, 6000));
  assert.equal(C.weeks(s, n('2027-03-14')).inRow.run, 3); assert.equal(C.weeks(s, n('2027-03-17')).inRow.run, 3); assert.equal(C.weeks(s, n('2027-03-24')).inRow.run, 0);
  s['Runs and Swims'].push(R('2027-03-15', 6000), R('2027-03-15', 6000), R('2027-03-16', 6000)); assert.equal(C.weeks(s, n('2027-03-17')).inRow.run, 4); assert.equal(C.weeks(s, n('2027-03-17')).hit.run, 4);
});
test('no target means no score', () => { const s = base(); s.Settings = []; s['Runs and Swims'] = [R('2027-03-01', 50000)]; const w = C.weeks(s, n('2027-03-02')); assert.equal(w.hit.run, 0); assert.equal(w.inRow.run, 0); });
test('steps: today is left out, the rest of the year follows the last 30 days', () => {
  const s = base(); for (let d = n('2027-01-01'); d <= n('2027-03-01'); d++) s.Daily.push({ id: 'd' + d, date: C.iso(d), steps: d < n('2027-01-30') ? '50' : '80' });
  const x = C.steps(s, n('2027-03-01'), '2027'); assert.equal(x.days, 59); assert.equal(x.left, 306); assert.equal(x.average, (29 * 50 + 30 * 80) / 59); assert.equal(x.heading, (29 * 50 + 336 * 80) / 365);
  assert.ok(Math.abs(x.need - (36500 - 3850) / 306) < 1e-9); assert.equal(C.steps(s, n('2027-03-01'), '2026'), null); assert.equal(C.steps(s, n('2028-01-05'), '2027').left, 0);
});
test('months, and segments with their best and last', () => {
  const s = base(); s['Runs and Swims'] = [R('2027-01-05', 5000), R('2027-01-09', 7000, 'Run', 2400), R('2027-01-06', 800, 'Swim')]; s.Daily = [{ id: 'a', date: '2027-01-05', rest: '50', vo2: '44' }, { id: 'b', date: '2027-01-06', rest: '54' }];
  const m = C.fitMonths(s, n('2027-02-02'), '2027'); assert.equal(m.length, 2); assert.deepEqual([m[0].runs, m[0].runM, m[0].runS, m[0].swims, m[0].rest, m[0].vo2, m[0].sleep], [2, 12000, 4200, 1, 52, 44, null]);
  s.Segments = [{ id: 'g', name: 'Bay' }, { id: 'h', name: 'Hill' }]; s['Segment Times'] = [['2027-01-09', 500], ['2027-01-05', 480], ['2027-01-12', 490]].map(([date, seconds], i) => ({ id: 't' + i, segment: 'g', date, seconds: String(seconds) }));
  const g = C.segments(s); assert.deepEqual([g[0].best.date, g[0].last.date, g[0].count, g[1].best], ['2027-01-05', '2027-01-12', 3, null]);
});
test('the UK tax year turns on 6 April', () => {
  const s = base(); assert.equal(C.homeYear(s, n('2027-04-05')).name, '2026 to 2027'); assert.equal(C.homeYear(s, n('2027-04-06')).name, '2027 to 2028'); assert.equal(C.iso(C.homeYear(s, n('2027-04-06')).to), '2028-04-05');
  s.Settings.push({ id: 'home', value: 'Canada' }); assert.equal(C.homeYear(s, n('2027-04-05')).name, '2027');
});
test('the house and the tax taken', () => {
  const s = base(), y = C.homeYear(s, n('2027-05-01')); let i = 0; const H = (date, kind, amount) => s.House.push({ id: 'h' + i++, date, kind, amount: String(amount) });
  H('2027-04-05', 'Rent', 900); H('2027-04-06', 'Rent', 900); H('2027-05-05', 'Rent', 900); H('2027-05-05', 'Agent fee', 90); H('2027-05-05', 'Tax held back', 162); H('2027-05-06', 'Repairs', 40.5);
  const h = C.house(s, y); assert.deepEqual([h.rent, h.held, h.costs, h.left], [1800, 162, 130.5, 1507.5]);
  s['Pay and Interest'] = [{ id: '1', date: '2027-04-30', kind: 'Pay', amount: '1000', tax: '200' }, { id: '2', date: '2028-04-05', kind: 'Savings interest', amount: '50', tax: '' }, { id: '3', date: '2028-04-06', kind: 'Pay', amount: '9', tax: '9' }];
  const t = C.homeTax(s, y); assert.deepEqual(t.kinds.map(k => [k.name, k.amount, k.tax]), [['Pay', 1000, 200], ['Rent', 1800, 162], ['Savings interest', 50, 0]]); assert.deepEqual([t.amount, t.tax], [2850, 362]);
  s['Budget Lines'] = [{ id: 'a', name: 'Rent', where: 'Outside', amount: '-900', currency: 'GBP', per: 'Month', from: '2027-08-15', part: 'House' }, { id: 'b', name: 'Mortgage', where: 'Outside', amount: '1200', currency: 'GBP', per: 'Year', part: 'House' }, { id: 'c', name: 'Food', where: 'Outside', amount: '5', currency: 'GBP', per: 'Month' }];
  const p = C.housePlan(s, n('2027-05-01')); assert.deepEqual([p.month, p.rows.length, p.total], ['2027-09', 2, -800]);
});
test('days worked, dates, and a year on', () => {
  const s = base(), y = C.homeYear(s, n('2027-05-01')); s['Days Worked'] = [{ id: '1', date: '2027-04-05' }, { id: '2', date: '2027-04-06' }]; assert.equal(C.worked(s, y), 1);
  s['Key Dates'] = [{ id: 'b', name: 'B', date: '2027-06-01', area: 'Tax' }, { id: 'a', name: 'A', date: '2027-05-03', area: 'House' }]; assert.deepEqual(C.keyDates(s, n('2027-05-01')).map(d => [d.row.id, d.days]), [['a', 2], ['b', 31]]);
  assert.equal(C.yearOn('2027-02-18'), '2028-02-18'); assert.equal(C.yearOn('2028-02-29'), '2029-02-28');
});
test('days in each country always add up to the whole time', () => {
  const s = base(); s.People = [{ id: 'a', name: 'Al', start: 'United Kingdom' }]; s.Flights = [{ id: 'f', leave: '2027-01-31', arrive: '2027-02-01', from: 'United Kingdom', to: 'Thailand', people: 'a', status: 'Booked' }];
  const d = C.daysIn(s, 'a', n('2027-01-01'), n('2027-12-31')); assert.deepEqual(d.list, [{ country: 'Thailand', days: 334 }, { country: 'United Kingdom', days: 30 }]); assert.equal(d.air + 364, d.all);
});
