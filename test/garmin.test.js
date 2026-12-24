// The Garmin script, run against a stand-in Garmin and a stand-in Google Sheet.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), vm = require('vm'), C = require('../src/core.js');
const code = fs.readFileSync(__dirname + '/../garmin/Code.gs', 'utf8');
// A small FIT file: a header, one definition for "record", then a time and place each second.
function fit(points, big) {
  const b = [], u32 = x => { const d = new DataView(new ArrayBuffer(4)); d.setInt32(0, x | 0, !big); return [0, 1, 2, 3].map(i => d.getUint8(i)); };
  b.push(0x40, 0, big ? 1 : 0, ...(big ? [0, 20] : [20, 0]), 4, 253, 4, 0x86, 0, 4, 0x85, 1, 4, 0x85, 3, 1, 2);
  points.forEach(([t, la, lo]) => b.push(0, ...u32(t), ...u32(la === null ? 0x7fffffff : la * 2147483648 / 180), ...u32(lo === null ? 0x7fffffff : lo * 2147483648 / 180), 140));
  const n = b.length; return Int8Array.from([14, 0x10, 0, 0, n & 255, n >> 8 & 255, n >> 16 & 255, 0, 46, 70, 73, 84, 0, 0, ...b, 0, 0]);
}
const run = (from, to, secs, t0 = 1000) => Array.from({ length: secs + 1 }, (_, i) => [t0 + i, from + (to - from) * i / secs, 100.001]);
function world(o = {}) {
  const tabs = {}, props = {}, w = { tabs, props, calls: [], triggers: [], now: Date.parse('2027-02-20T09:00:00Z'), auth: 0, files: 0, ...o };
  for (const n of ['Daily', 'Runs and Swims', 'Segment Times', 'Segments']) tabs[n] = [C.TABLES[n].cols.map(c => c.label)];
  const sheet = n => tabs[n] && { getDataRange: () => ({ getDisplayValues: () => tabs[n].map(r => r.slice()) }), getMaxRows: () => 1000, insertRowsAfter() {}, getRange: (r, c, h, k) => { const g = { setNumberFormat: f => (assert.equal(f, '@'), g), setValues: v => { assert.equal(v.length, h); v.forEach((l, i) => { assert.equal(l.length, k); while (tabs[n].length < r + i) tabs[n].push(tabs[n][0].map(() => '')); tabs[n][r - 1 + i] = l; }); } }; return g; } };
  const answer = (c, body) => ({ getResponseCode: () => c, getContentText: () => typeof body === 'string' ? body : JSON.stringify(body), getBlob: () => ({ setContentType() {}, body }) });
  const D = class extends Date { static now() { return w.now; } };
  const env = { console, JSON, Math, Date: D, DataView, Uint8Array, module: { exports: {} },
    SpreadsheetApp: { getActive: () => ({ getSheetByName: sheet }) }, LockService: { getScriptLock: () => ({ tryLock: () => !w.busy, releaseLock() {} }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => k in props ? props[k] : null, setProperty: (k, v) => { assert.ok(String(v).length < 9000, k); props[k] = String(v); }, deleteProperty: k => delete props[k] }) },
    Utilities: { sleep() {}, unzip: b => [{ getName: () => 'x_ACTIVITY.fit', getBytes: () => b.body }] },
    UrlFetchApp: { fetch: (url, q) => {
      const u = new URL(url); w.calls.push(u.pathname + u.search); assert.equal(u.origin, 'https://personal.connectapi.garmin.com');
      if (u.pathname.endsWith('/token')) { w.auth++; if (q.headers.Accept !== '*/*') return answer(406, ''); return q.headers.Authorization === 'ApiKey GOOD' ? answer(200, 'aa.bb.cc') : answer(401, ''); }
      assert.equal(q.headers.Authorization, 'Bearer aa.bb.cc'); if (w.expire) { w.expire = false; return answer(401, ''); }
      assert.equal(q.headers.Accept, u.pathname.includes('/download') ? 'application/zip, application/x-zip-compressed, application/octet-stream' : 'application/json'); if (w.down && u.pathname.includes(w.down)) return answer(500, '');
      const span = u.pathname.match(/(\d{4}-\d\d-\d\d)\/(\d{4}-\d\d-\d\d)/) || [0, u.searchParams.get('startDate'), u.searchParams.get('endDate')], days = f => { const l = []; for (let d = C.num(span[1]); d <= C.num(span[2]); d++) l.push(f(C.iso(d), d)); return l; };
      if (span[1] && !u.pathname.includes('activitylist')) assert.ok(C.num(span[2]) - C.num(span[1]) < 28);
      if (u.pathname.includes('/steps/')) return answer(200, days((d, n) => ({ calendarDate: d, totalSteps: (w.unsynced || []).includes(d) ? null : 9000 + n % 10, stepGoal: 5 })));
      if (u.pathname.includes('Sleep')) return answer(200, days(d => ({ calendarDate: d, sleepTimeSeconds: 25560 })));
      if (u.pathname.includes('dailyHeartRate')) { w.rest = (w.rest || 0) + 1; w.now += w.restSlow || 0; return answer(200, { calendarDate: u.searchParams.get('date'), maxHeartRate: 140, restingHeartRate: u.searchParams.get('date') === '2026-05-05' ? null : 51, lastSevenDaysAvgRestingHeartRate: 53 }); }
      if (u.pathname.includes('maxmet')) return answer(200, days(d => ({ generic: { calendarDate: d, vo2MaxPreciseValue: 44.26 }, cycling: null })));
      if (u.pathname.includes('/activities')) { const s = +u.searchParams.get('start'), l = w.acts.filter(a => a.startTimeLocal.slice(0, 10) >= span[1] && a.startTimeLocal.slice(0, 10) <= span[2]); return answer(200, l.slice(s, s + 100)); }
      if (u.pathname.includes('/download')) { w.files++; w.now += w.slow || 0; return answer(200, w.fits[u.pathname.split('/').pop()]); }
      throw new Error(url);
    } } };
  w.acts = w.acts || []; w.fits = w.fits || {}; props.key = props.key || 'GOOD'; vm.createContext(env); vm.runInContext(code, env); w.api = env.module.exports; w.go = () => w.api.collect(); w.rows = n => tabs[n].slice(1).map(r => Object.fromEntries(tabs[n][0].map((h, i) => [h, r[i]]))); return w;
}
const act = (id, date, m, type = 'running') => ({ activityId: id, startTimeLocal: date + ' 07:00:00', activityType: { typeKey: type }, distance: m, duration: 1900.4, movingDuration: 1800.6, averageHR: 140.4 });
const line = (id, a, b) => [id, id, '1000', a + ',100.0 ' + a + ',100.01', b + ',100.0 ' + b + ',100.01'];
test('reads time and place from a FIT file, either byte order, and skips points with no place', () => {
  const g = world().api, p = [[1000, 12.5, 100.25], [1001, null, null], [1002, 12.6, 100.26]]; for (const big of [false, true]) { const t = g.fitTrack(fit(p, big)); assert.equal(t.length, 2); assert.equal(t[1][0], 1002); assert.ok(Math.abs(t[1][1] - 12.6) < 1e-6 && Math.abs(t[0][2] - 100.25) < 1e-6); }
  assert.equal(g.fitTrack(Int8Array.from([14, 0, 0, 0, 1, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0])).length, 0);
});
test('times a segment one way only, takes the best lap, and starts again at the start line', () => {
  const g = world().api, A = g.gate('12.010,100.0 12.010,100.01'), B = g.gate('12.020,100.0 12.020,100.01'), out = run(12.000, 12.030, 300), back = run(12.030, 12.000, 150, 1300);
  assert.ok(Math.abs(g.timeOn(out, A, B) - 100) < 0.01); assert.equal(g.timeOn(out, B, A), null); assert.ok(Math.abs(g.timeOn(out.concat(back.slice(1)), B, A) - 50) < 0.01);
  assert.ok(Math.abs(g.timeOn(run(12.000, 12.015, 150).concat(run(12.015, 12.005, 100, 1150).slice(1), run(12.005, 12.030, 250, 1250).slice(1)), A, B) - 100) < 0.01, 'turning back over the start begins again');
  assert.equal(g.timeOn(run(12.000, 12.015, 150), A, B), null); assert.equal(g.gate('nonsense'), null); assert.equal(g.timeOn(out, null, B), null);
});
test('the first collection: days, new runs, and nothing twice from Strava', () => {
  const w = world({ acts: [act(3, '2027-02-19', 5000), act(2, '2027-02-18', 900, 'lap_swimming'), act(9, '2027-02-17', 30000, 'cycling'), { ...act(8, '2027-02-16', 18748), movingDuration: 16266 }, act(1, '2026-12-11', 5070)], fits: { 3: fit(run(12.000, 12.030, 300)) } });
  w.tabs['Runs and Swims'].push(['s77', '2026-12-11', 'Run', '5064', '1717', '']); w.tabs.Segments.push(line('up', 12.01, 12.02)); w.tabs['Segment Times'].push(['s77-up', 'up', 's77', '2026-12-11', '111']);
  const said = w.go(); assert.match(said, /2 new runs and swims/); assert.match(said, /1 time added/);
  const d = w.rows('Daily'); assert.equal(d.length, C.num('2027-02-20') - C.num('2026-01-01') + 1); assert.deepEqual([d[0].Date, d[0]['Hours slept'], d[0]['Resting heart rate'], d[0]['VO2 max']], ['2026-01-01', '7.1', '51', '44.3']); assert.ok(+d[0].Steps >= 9000);
  assert.deepEqual(w.rows('Runs and Swims').map(r => [r.Id, r.Kind, r.Metres, r['Average heart rate']]), [['s77', 'Run', '5064', '140'], ['g3', 'Run', '5000', '140'], ['g2', 'Swim', '900', '140']]);
  assert.deepEqual(w.rows('Segment Times').map(r => [r.Id, r.Seconds]), [['s77-up', '111'], ['g3-up', '100']]); assert.equal(w.files, 1, 'old runs already timed are left alone');
  for (const n of ['Daily', 'Runs and Swims', 'Segment Times']) { const S = require('../src/sync.js'), r = S.fromCells(n, w.tabs[n]); assert.equal(r.fixed, false); assert.deepEqual(C.check(n, r.rows, {}), []); }
  const before = JSON.stringify(w.tabs); w.calls.length = 0; w.go(); assert.equal(JSON.stringify(w.tabs), before, 'a second go changes nothing'); assert.ok(w.calls.length < 10, w.calls.length + ' calls'); assert.equal(w.auth, 1);
});
test('a new segment is timed on past runs too, and carries on next time if it runs out of time', () => {
  const acts = Array.from({ length: 5 }, (_, i) => act(10 + i, '2027-01-1' + i, 5000 + i * 700)), fits = Object.fromEntries(acts.map((a, i) => [a.activityId, fit(run(12.000, 12.030, 300 + 30 * i))])), w = world({ acts, fits });
  w.go(); assert.equal(w.files, 0); w.tabs.Segments.push(line('up', 12.01, 12.02)); w.slow = 100000; assert.match(w.go(), /2 more to check/); assert.equal(w.rows('Segment Times').length, 3); w.slow = 0; w.go(); assert.deepEqual(w.rows('Segment Times').map(r => +r.Seconds), [100, 110, 120, 130, 140]);
  w.go(); assert.equal(w.files, 5); w.tabs.Segments[1] = line('up', 12.01, 12.025); w.go(); assert.equal(w.files, 10, 'moving a line times them again'); assert.equal(w.rows('Segment Times').length, 5); assert.equal(w.rows('Segment Times')[0].Seconds, '150');
});
test('when things go wrong', () => {
  let w = world(); w.props.key = 'BAD'; assert.throws(() => w.go(), /wrong, or it has expired/); assert.equal(w.rows('Daily').length, 0);
  w = world({ down: 'maxmet', acts: [act(3, '2027-02-19', 5000)] }); assert.match(w.go(), /Not collected:\nVO2 max/); assert.ok(w.rows('Daily').length > 400); assert.equal(w.rows('Runs and Swims').length, 1);
  w = world({ expire: true }); w.go(); assert.equal(w.auth, 2); w = world({ busy: true }); assert.match(w.go(), /already running/);
  w = world(); delete w.tabs.Daily; assert.throws(() => w.go(), /tab is missing/);
});
test('resting heart rate is filled in newest first, over several goes, and asks once about a day without one', () => {
  const w = world({ restSlow: 1000 }), got = () => w.rows('Daily').filter(r => r['Resting heart rate']).map(r => r.Date).sort(); w.go(); const a = got(); assert.ok(a.length > 100 && a.length < 130); assert.equal(a[a.length - 1], '2027-02-20');
  for (let i = 0; i < 4; i++) w.go(); const all = w.rows('Daily').length; assert.equal(got().length, all - 1); const asked = w.rest; assert.equal(asked, all); w.go(); assert.equal(w.rest, asked);
});
test('days the watch hands over late are still collected', () => {
  const late = ['2027-02-05', '2027-02-06', '2027-02-07'], w = world({ unsynced: late }), has = d => w.rows('Daily').some(r => r.Date === d && r.Steps); w.go(); assert.ok(!has(late[0]) && has('2027-02-19')); w.unsynced = []; w.go(); assert.ok(late.every(has));
});
