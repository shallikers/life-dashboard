// Rules for days, visa dates, limits, statements and the plan.
// Pure functions: no Google, no screen, no clock. Shared by the page and the tests.
var Core = (function () {
  var MS = 86400000;
  var ISO = /^\d{4}-\d{2}-\d{2}$/;

  // ---- What the sheet holds. One entry per tab. ----
  var STATUS = ['Booked', 'Caught it', 'Missed it', 'Cancelled'];
  var GROUPS = ['Food shopping', 'Eating out', 'Transport', 'Home', 'Health', 'Phones', 'Travel', 'Clothes', 'Fun', 'Fees', 'Rent', 'Bills', 'Family', 'Other'];
  var KINDS = ['Everyday', 'Regular', 'One-off', 'Paid ahead', 'Leave out', 'Ask me'];
  var TABLES = {
    'People': { one: 'person', cols: [
      { key: 'id', label: 'Id', type: 'id' },
      { key: 'name', label: 'Name', type: 'text', need: true },
      { key: 'start', label: 'Starts in', type: 'country', need: true, help: 'Where they are on the first day tracked' },
      { key: 'stay', label: 'Days allowed each visit', type: 'number', help: 'In the country you live in now. Leave empty for no limit' },
      { key: 'leaveBy', label: 'Must leave by', type: 'date', help: 'From the passport stamp. Leave empty to estimate it' },
      { key: 'report', label: '90-day reports', type: 'yesno' },
      { key: 'reportBy', label: 'Next report date', type: 'date', help: 'From the last receipt. Leave empty to work it out' },
      { key: 'leaveFor', label: 'Leave date is for the visit from', type: 'auto' },
      { key: 'reportFor', label: 'Report date is for the visit from', type: 'auto' }
    ] },
    'Limits': { one: 'day limit', cols: [
      { key: 'id', label: 'Id', type: 'id' },
      { key: 'person', label: 'Person', type: 'person', need: true },
      { key: 'country', label: 'Country', type: 'country', need: true },
      { key: 'from', label: 'From', type: 'date', need: true },
      { key: 'to', label: 'To', type: 'date', need: true },
      { key: 'kind', label: 'Rule', type: 'choice', options: ['No more than', 'At least'], need: true },
      { key: 'days', label: 'Days', type: 'number', need: true },
      { key: 'count', label: 'Counting', type: 'choice', options: ['Every day', 'Weekdays'], need: true }
    ] },
    'Accounts': { one: 'account', cols: [
      { key: 'id', label: 'Id', type: 'id' },
      { key: 'name', label: 'Bank or card', type: 'text', need: true },
      { key: 'owner', label: 'Whose', type: 'personOrAll' },
      { key: 'where', label: 'Used', type: 'choice', options: ['Inside', 'Outside', 'Both'], need: true, help: 'Inside or outside the country you live in now' },
      { key: 'currency', label: 'Currency', type: 'text', need: true },
      { key: 'statements', label: 'Statements', type: 'choice', options: ['Every month', 'Only if used', 'None'], need: true },
      { key: 'due', label: 'Ready by day', type: 'number', help: 'Day of the next month' }
    ] },
    'Budget Lines': { one: 'budget line', cols: [
      { key: 'id', label: 'Id', type: 'id' },
      { key: 'name', label: 'What', type: 'text', need: true },
      { key: 'where', label: 'Spent', type: 'choice', options: ['Inside', 'Outside'], need: true },
      { key: 'amount', label: 'Amount', type: 'number', need: true },
      { key: 'currency', label: 'Currency', type: 'currency', need: true },
      { key: 'per', label: 'Every', type: 'choice', options: ['Day', 'Month', 'Year'], need: true },
      { key: 'from', label: 'From', type: 'date' },
      { key: 'to', label: 'Until', type: 'date' }
    ] },
    'Flights': { one: 'flight', cols: [
      { key: 'id', label: 'Id', type: 'id' },
      { key: 'leave', label: 'Leaves', type: 'date', need: true },
      { key: 'arrive', label: 'Arrives', type: 'date', need: true },
      { key: 'from', label: 'From', type: 'country', need: true },
      { key: 'to', label: 'To', type: 'country', need: true },
      { key: 'people', label: 'Who', type: 'people', need: true },
      { key: 'flight', label: 'Flight', type: 'text' },
      { key: 'status', label: 'Status', type: 'choice', options: STATUS, need: true }
    ] },
    'Statements': { one: 'statement', cols: [
      { key: 'id', label: 'Id', type: 'id' },
      { key: 'account', label: 'Account', type: 'text', need: true },
      { key: 'month', label: 'Month', type: 'month', need: true },
      { key: 'added', label: 'Added', type: 'date' }
    ] },
    'Cash': { one: 'withdrawal', cols: [
      { key: 'id', label: 'Id', type: 'id' },
      { key: 'date', label: 'Date', type: 'date', need: true },
      { key: 'amount', label: 'Amount', type: 'number', need: true, help: 'What you took out, without the fee' },
      { key: 'account', label: 'From', type: 'account' },
      { key: 'spread', label: 'Spread', type: 'choice', options: ['', 'On its own', 'With the next'], help: 'Leave empty to be asked if it looks wrong' }
    ] },
    'Spending': { one: 'payment', cols: [
      { key: 'id', label: 'Id', type: 'id' },
      { key: 'date', label: 'Date', type: 'date', need: true },
      { key: 'name', label: 'What', type: 'text', need: true },
      { key: 'amount', label: 'Amount', type: 'number', need: true, help: 'Money back is a minus' },
      { key: 'currency', label: 'Currency', type: 'currency', need: true },
      { key: 'where', label: 'Spent', type: 'choice', options: ['Inside', 'Outside'], need: true },
      { key: 'group', label: 'Group', type: 'choice', options: GROUPS, need: true },
      { key: 'kind', label: 'Kind', type: 'choice', options: KINDS, need: true, help: 'One-offs are kept out of the monthly comparison' },
      { key: 'account', label: 'From', type: 'account' }
    ] },
    'Regular Payments': { one: 'regular payment', cols: [
      { key: 'id', label: 'Id', type: 'id' },
      { key: 'name', label: 'Name on the statement', type: 'text', need: true },
      { key: 'amount', label: 'Amount', type: 'number', need: true },
      { key: 'currency', label: 'Currency', type: 'currency', need: true },
      { key: 'per', label: 'Every', type: 'choice', options: ['Month', 'Year'], need: true },
      { key: 'account', label: 'From', type: 'account' },
      { key: 'status', label: 'Is it yours?', type: 'choice', options: ['Yes', 'Ask me', 'Not mine', 'Not regular'], need: true },
      { key: 'seen', label: 'First seen', type: 'date' }
    ] },
    'Settings': { one: 'setting', cols: [
      { key: 'id', label: 'Setting', type: 'id' },
      { key: 'value', label: 'Value', type: 'text' }
    ] }
  };
  var SETTINGS = [
    { key: 'home', label: 'Home country', type: 'country', def: 'United Kingdom' },
    { key: 'live', label: 'Country you live in now', type: 'country', def: 'Thailand' },
    { key: 'first', label: 'Track days from', type: 'date', def: '2027-01-01' },
    { key: 'homeMoney', label: 'Home currency', type: 'text', def: 'GBP' },
    { key: 'liveMoney', label: 'Currency where you live', type: 'text', def: 'THB' },
    { key: 'rate', label: 'How many of it to one of home', type: 'number', def: '43.6' },
    { key: 'budget', label: 'Use the budget', type: 'yesno', def: 'Yes' },
    { key: 'statementsFrom', label: 'First month of statements', type: 'month', def: '2027-01' },
    { key: 'warn', label: 'Warn this many days before a visa date', type: 'number', def: '14' },
    { key: 'setup', label: 'Set-up budget for one-offs', type: 'number', def: '' },
    { key: 'bring', label: 'Money you expect to bring in this year', type: 'number', def: '' },
    { key: 'tax', label: 'Tax to expect on it', type: 'number', def: '' }
  ];

  // ---- Dates are whole-day numbers inside, yyyy-mm-dd text outside. ----
  function num(iso) {
    if (!ISO.test(iso || '')) return null;
    var p = iso.split('-').map(Number), t = Date.UTC(p[0], p[1] - 1, p[2]);
    return new Date(t).getUTCDate() === p[2] ? Math.round(t / MS) : null;
  }
  function iso(n) { return new Date(n * MS).toISOString().slice(0, 10); }
  function weekday(n) { return ((n + 4) % 7 + 7) % 7; } // 0 is Sunday
  function monthDays(m) { var p = m.split('-').map(Number); return new Date(Date.UTC(p[0], p[1], 0)).getUTCDate(); }
  function nextMonth(m) { var p = m.split('-').map(Number); return new Date(Date.UTC(p[0], p[1], 1)).toISOString().slice(0, 7); }
  function same(a, b) { return String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase(); }
  function yes(v) { return same(v, 'yes'); }

  function setting(s, key) {
    var row = (s.Settings || []).filter(function (r) { return r.id === key; })[0];
    var def = SETTINGS.filter(function (x) { return x.key === key; })[0];
    return row && row.value !== '' && row.value != null ? String(row.value) : def ? def.def : '';
  }
  function people(f) { return String(f.people || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean); }

  // ---- Where someone is ----
  // A booked flight counts as taken unless you say it was missed or cancelled.
  function legs(s, id) {
    return (s.Flights || []).filter(function (f) {
      return people(f).indexOf(id) >= 0 && f.status !== 'Missed it' && f.status !== 'Cancelled' && num(f.leave) !== null;
    }).map(function (f) {
      var a = num(f.leave), b = num(f.arrive);
      return { a: a, b: b === null || b < a ? a : b, to: f.to, id: f.id };
    }).sort(function (x, y) { return x.a - y.a || x.b - y.b; });
  }
  // The place counted for a day is where they are at the end of it. null means in the air.
  function placeFrom(start, ls, n) {
    var at = start;
    for (var i = 0; i < ls.length && ls[i].a <= n; i++) at = ls[i].b > n ? null : ls[i].to;
    return at;
  }
  function person(s, id) { return (s.People || []).filter(function (p) { return p.id === id; })[0]; }
  function place(s, id, n) { return placeFrom(person(s, id).start, legs(s, id), n); }

  // Visits to a country: [{ in, out }], out is the day they leave, or null if none is booked.
  function visits(s, id, country) {
    var p = person(s, id), at = p.start, list = [], first = num(setting(s, 'first'));
    if (same(at, country)) list.push({ in: first, out: null });
    legs(s, id).forEach(function (l) {
      var was = same(at, country), now = same(l.to, country);
      if (was && !now) list[list.length - 1].out = l.a;
      if (!was && now) list.push({ in: l.b, out: null });
      at = l.to;
    });
    return list;
  }

  function visitNow(s, id, today) {
    var v = visits(s, id, setting(s, 'live')).filter(function (x) { return x.in <= today && (x.out === null || x.out >= today); }).pop();
    return v ? iso(v.in) : '';
  }

  // ---- Visa dates. The day of arrival is day 1. ----
  function visaDates(s, today) {
    var live = setting(s, 'live'), out = [];
    (s.People || []).forEach(function (p) {
      visits(s, p.id, live).forEach(function (v) {
        if (v.out !== null && v.out < today) return;
        var stamp = num(p.leaveBy), stay = Number(p.stay), rep = num(p.reportBy);
        // A typed date belongs to one visit. The page notes which when you save it. A few days' slack lets you correct a flight.
        var mine = function (d, visit) { return d !== null && v.in <= today && d >= v.in && (num(visit) === null || Math.abs(num(visit) - v.in) <= 3); };
        var st = mine(stamp, p.leaveFor), rp = mine(rep, p.reportFor);
        var end = st ? stamp : stay > 0 ? v.in + stay - 1 : null;
        if (end !== null) out.push({ who: p.id, name: p.name, kind: 'leave', date: end, est: !st, in: v.in, out: v.out, covered: v.out !== null && v.out <= end });
        if (yes(p.report)) {
          var d = rp ? rep : v.in + 89;
          if (!rp) while (d + 7 < today) d += 90;
          if (end === null || d <= end) out.push({ who: p.id, name: p.name, kind: 'report', date: d, open: d - 15, close: d + 7, est: !rp, in: v.in, out: v.out, covered: v.out !== null && v.out <= d });
        }
      });
    });
    out.forEach(function (d) { d.days = d.date - today; });
    return out.sort(function (a, b) { return a.date - b.date; });
  }

  // ---- Day limits ----
  function limits(s, today) {
    return (s.Limits || []).filter(function (l) { return person(s, l.person) && num(l.from) !== null && num(l.to) !== null; }).map(function (l) {
      var p = person(s, l.person), ls = legs(s, l.person), a = Math.max(num(l.from), num(setting(s, 'first'))), b = num(l.to), used = 0, planned = 0;
      for (var n = a; n <= b; n++) {
        if (l.count === 'Weekdays' && (weekday(n) === 0 || weekday(n) === 6)) continue;
        if (!same(placeFrom(p.start, ls, n), l.country)) continue;
        if (n <= today) used++; else planned++;
      }
      var most = l.kind !== 'At least', total = used + planned, max = Number(l.days);
      return { id: l.id, name: p.name, country: l.country, from: a, to: b, most: most, days: max, weekdays: l.count === 'Weekdays',
        used: used, total: total, left: max - total, state: b < today ? 'over' : a > today ? 'later' : 'now',
        ok: most ? total <= max : total >= max };
    });
  }

  // Flights whose day has passed and which nobody has answered.
  function toConfirm(s, today) {
    return (s.Flights || []).filter(function (f) { return f.status === 'Booked' && num(f.leave) !== null && num(f.leave) < today; });
  }

  // ---- Statements ----
  function statements(s, today) {
    var out = [], first = setting(s, 'statementsFrom'), now = iso(today).slice(0, 7);
    (s.Accounts || []).filter(function (a) { return a.statements === 'Every month'; }).forEach(function (a) {
      for (var m = first; /^\d{4}-\d{2}$/.test(m) && m < now; m = nextMonth(m)) {
        var after = nextMonth(m), due = num(after + '-01') + Math.min(Math.max(Number(a.due) || 3, 1), monthDays(after)) - 1;
        var got = (s.Statements || []).some(function (x) { return x.account === a.id && x.month === m; });
        out.push({ account: a.id, name: a.name, month: m, due: due, state: got ? 'in' : today < due ? 'waiting' : today < due + 7 ? 'missing' : 'late' });
      }
    });
    return out;
  }

  // ---- The plan for a month, in home money ----
  function plan(s, month) {
    var a = num(month + '-01'), days = monthDays(month), b = a + days - 1, rate = Number(setting(s, 'rate')) || 1, live = setting(s, 'liveMoney');
    var rows = (s['Budget Lines'] || []).map(function (l) {
      var f = num(l.from), t = num(l.to), from = f === null ? a : Math.max(a, f), to = t === null ? b : Math.min(b, t), n = Math.max(0, to - from + 1);
      var amt = Number(l.amount) || 0, own = l.per === 'Day' ? amt * n : (l.per === 'Year' ? amt / 12 : amt) * n / days;
      return { id: l.id, name: l.name, where: l.where, own: own, currency: l.currency, home: same(l.currency, live) ? own / rate : own, starts: f !== null && f > b ? l.from : null };
    });
    var sum = function (w) { return rows.reduce(function (x, r) { return x + (!w || r.where === w ? r.home : 0); }, 0); };
    return { month: month, days: days, rows: rows, inside: sum('Inside'), outside: sum('Outside'), total: sum() };
  }

  // ---- Cash ----
  // Each withdrawal is spread over the days from the day it was taken out until the day of the next one.
  // The newest is still being spent, so it uses the usual daily figure until another is noted.
  function median(a) { a = a.slice().sort(function (x, y) { return x - y; }); var k = a.length >> 1; return a.length % 2 ? a[k] : (a[k - 1] + a[k]) / 2; }
  function dailyBudget(s) { return (s['Budget Lines'] || []).reduce(function (x, l) { return l.where === 'Inside' && l.per === 'Day' && same(l.currency, setting(s, 'liveMoney')) ? x + (Number(l.amount) || 0) : x; }, 0); }
  function cash(s, today) {
    var live = setting(s, 'live'), days = {}, all = {}, flights = (s.People || []).map(function (p) { return [p.start, legs(s, p.id)]; });
    var here = function (a, b) { // days with someone there, so a trip away isn't counted as spending
      var out = []; for (var n = a; n < b; n++) if (flights.some(function (f) { return same(placeFrom(f[0], f[1], n), live); })) out.push(n);
      if (!out.length) for (n = a; n < Math.max(b, a + 1); n++) out.push(n);
      return out;
    };
    (s.Cash || []).forEach(function (c) { var d = num(c.date); if (d === null || d > today) return; (all[d] = all[d] || { date: d, amount: 0, ids: [], spread: '' }); all[d].amount += Number(c.amount) || 0; all[d].ids.push(c.id); all[d].spread = c.spread || all[d].spread; });
    var list = Object.keys(all).map(Number).sort(function (a, b) { return a - b; }).map(function (d) { return all[d]; });
    var parts = [], cur = null;
    list.forEach(function (w, i) {
      if (!cur) { cur = { from: w.date, amount: 0, items: [] }; parts.push(cur); }
      cur.amount += w.amount; cur.items.push(w);
      var next = list[i + 1];
      if (next && w.spread !== 'With the next') { cur.to = next.date; cur = null; }
    });
    parts.forEach(function (p) { p.open = p.to == null; if (!p.open) { p.on = here(p.from, p.to); p.daily = p.amount / p.on.length; } });
    var shut = parts.filter(function (p) { return !p.open; }), plan = dailyBudget(s);
    shut.forEach(function (p) {
      var rest = shut.filter(function (q) { return q !== p; }).map(function (q) { return q.daily; });
      p.usual = rest.length >= 2 ? median(rest) : plan;
      var last = p.items[p.items.length - 1];
      p.ask = !last.spread && p.usual > 0 && (p.daily > 2 * p.usual || rest.length >= 2 && p.daily < p.usual / 2) ? last.ids : null;
    });
    var add = function (f) { return shut.reduce(function (x, p) { return x + f(p); }, 0); };
    var normal = shut.length ? add(function (p) { return p.amount; }) / add(function (p) { return p.on.length; }) : plan;
    parts.forEach(function (p) {
      if (p.open) { p.on = here(p.from, today + 1); p.daily = normal > 0 ? Math.min(normal, p.amount / p.on.length) : p.amount / p.on.length; p.left = Math.max(0, p.amount - p.daily * p.on.length); p.usual = normal; p.ask = null; }
      p.on.forEach(function (n) { days[n] = (days[n] || 0) + p.daily; });
    });
    return { parts: parts, daily: normal, month: function (m) { var a = num(m + '-01'), t = 0; for (var n = a; n < a + monthDays(m); n++) t += days[n] || 0; return t; } };
  }

  // ---- What was spent ----
  function ownMoney(s, r) { return (Number(r.amount) || 0) * (same(r.currency, setting(s, 'liveMoney')) ? 1 : Number(setting(s, 'rate')) || 1); }
  function homeMoney(s, r) { return (Number(r.amount) || 0) / (same(r.currency, setting(s, 'liveMoney')) ? Number(setting(s, 'rate')) || 1 : 1); }
  function daysThere(s, a, b) {
    var live = setting(s, 'live'), f = (s.People || []).map(function (p) { return [p.start, legs(s, p.id)]; }), n = 0;
    for (var d = a; d <= b; d++) if (f.some(function (x) { return same(placeFrom(x[0], x[1], d), live); })) n++;
    return n;
  }
  function hasSpending(s, month) { return (s.Spending || []).some(function (r) { return String(r.date).slice(0, 7) === month; }); }
  // One month: day-to-day spending where you live, in groups, with cash spread over the days; then everything else.
  function spend(s, month, today) {
    var a = num(month + '-01'), b = Math.min(a + monthDays(month) - 1, today), rate = Number(setting(s, 'rate')) || 1, p = plan(s, month), daily = dailyBudget(s);
    var rows = (s.Spending || []).filter(function (r) { return String(r.date).slice(0, 7) === month; }), there = daysThere(s, a, b), sum = {};
    var pick = function (where, kinds) { return rows.filter(function (r) { return r.where === where && kinds.indexOf(r.kind) >= 0; }); };
    var home = function (list) { return list.reduce(function (x, r) { return x + homeMoney(s, r); }, 0); };
    pick('Inside', ['Everyday']).forEach(function (r) { sum[r.group] = (sum[r.group] || 0) + ownMoney(s, r); });
    var c = cash(s, today).month(month); if (c > 0.5) sum.Cash = c;
    var groups = Object.keys(sum).map(function (g) { return { name: g, own: sum[g] }; }).sort(function (x, y) { return y.own - x.own; });
    var day = groups.reduce(function (x, g) { return x + g.own; }, 0);
    var perDayPlan = (s['Budget Lines'] || []).filter(function (l) { return l.where === 'Inside' && l.per === 'Day'; }).map(function (l) { return l.id; });
    var fixed = p.rows.filter(function (r) { return r.where === 'Inside' && perDayPlan.indexOf(r.id) < 0; }).reduce(function (x, r) { return x + r.home; }, 0);
    var lines = [
      { name: 'Day to day', plan: daily * there / rate, actual: day / rate },
      { name: 'Rent and bills', inside: true, plan: fixed, actual: home(pick('Inside', ['Regular'])) },
      { name: 'outside', plan: p.outside, actual: home(pick('Outside', ['Everyday', 'Regular'])) }];
    var got = (s.Statements || []).filter(function (x) { return x.month === month; }).map(function (x) { return x.account; });
    var gone = (s.Accounts || []).filter(function (x) { return x.statements === 'Every month' && got.indexOf(x.id) < 0; });
    // A line can only be compared once every statement that feeds it is in.
    var known = function (w) { return !gone.some(function (x) { return x.where !== (w === 'Inside' ? 'Outside' : 'Inside'); }); };
    lines[0].known = lines[1].known = known('Inside'); lines[2].known = known('Outside');
    return { month: month, rows: rows, there: there, groups: groups, day: day, perDay: there ? day / there : 0, daily: daily, lines: lines,
      plan: lines.reduce(function (x, l) { return x + l.plan; }, 0), actual: lines.reduce(function (x, l) { return x + l.actual; }, 0),
      ask: rows.filter(function (r) { return r.kind === 'Ask me'; }), oneOff: rows.filter(function (r) { return r.kind === 'One-off'; }), ahead: rows.filter(function (r) { return r.kind === 'Paid ahead'; }),
      trial: month < setting(s, 'statementsFrom'), complete: !gone.length, missing: gone.map(function (x) { return x.name; }) };
  }
  // Months that count, from January or the first month of statements, up to this one.
  function yearSoFar(s, month, today) {
    var m = month.slice(0, 4) + '-01', first = setting(s, 'statementsFrom'), out = { plan: 0, actual: 0, months: 0, oneOff: 0, complete: true }; if (m < first) m = first;
    for (; m <= month; m = nextMonth(m)) { if (!hasSpending(s, m)) continue; var x = spend(s, m, today); out.plan += x.plan; out.actual += x.actual; out.months++; if (!x.complete) out.complete = false; out.oneOff += x.oneOff.reduce(function (t, r) { return t + ownMoney(s, r); }, 0); }
    return out;
  }
  // Money used in the country in a year: everything paid there, and cash on the day it was taken out.
  function broughtIn(s, year) {
    var t = 0; (s.Spending || []).forEach(function (r) { if (r.where === 'Inside' && r.kind !== 'Leave out' && String(r.date).slice(0, 4) === year) t += ownMoney(s, r); });
    (s.Cash || []).forEach(function (c) { if (String(c.date).slice(0, 4) === year) t += Number(c.amount) || 0; });
    return t;
  }
  // Payments to ask about: ones marked "Ask me", and any that turn up once a month for about the same amount and aren't on the list.
  function plainName(x) { return String(x || '').toLowerCase().replace(/[^a-z]+/g, ' ').trim(); }
  function newRegular(s) {
    var known = (s['Regular Payments'] || []), out = known.filter(function (r) { return r.status === 'Ask me'; }).map(function (r) { return { row: r, name: r.name, amount: r.amount, currency: r.currency, account: r.account, seen: r.seen, per: r.per }; });
    var near = function (a, b) { return Math.abs(a - b) <= Math.max(Math.abs(a), Math.abs(b)) * 0.1; }, by = {};
    (s.Spending || []).forEach(function (r) { if (r.kind === 'Leave out' || r.kind === 'Paid ahead' || Number(r.amount) <= 0 || /^(Food shopping|Eating out|Transport)$/.test(r.group)) return; var k = r.account + '|' + plainName(r.name); (by[k] = by[k] || []).push(r); });
    Object.keys(by).forEach(function (k) {
      var l = by[k].sort(function (x, y) { return x.date < y.date ? -1 : 1; }), last = l[l.length - 1], hit = l.filter(function (r) { return near(Number(r.amount), Number(last.amount)); }), ms = {};
      hit.forEach(function (r) { ms[r.date.slice(0, 7)] = (ms[r.date.slice(0, 7)] || 0) + 1; });
      if (Object.keys(ms).length < 2 || Object.keys(ms).some(function (m) { return ms[m] > 1; })) return;
      if (known.some(function (r) { return plainName(r.name) === plainName(last.name) && near(Number(r.amount), Number(last.amount)); })) return;
      out.push({ row: null, name: last.name, amount: last.amount, currency: last.currency, account: last.account, seen: hit[0].date, per: 'Month' });
    });
    return out;
  }

  // ---- Checks before anything is saved. Returns plain sentences. ----
  function check(table, rows, s) {
    var t = TABLES[table], errs = [], seen = {};
    if (!t) return ['There is no tab called ' + table + '.'];
    var ids = ((table === 'People' ? rows : s && s.People) || []).map(function (p) { return p.id; });
    rows.forEach(function (r, i) {
      var name = r.name || r.flight || t.one + ' ' + (i + 1);
      if (!r.id || seen[r.id]) errs.push(name + ': it needs its own id.');
      seen[r.id] = 1;
      t.cols.forEach(function (c) {
        var v = r[c.key] == null ? '' : String(r[c.key]).trim();
        if (!v) { if (c.need) errs.push(name + ': fill in “' + c.label + '”.'); return; }
        if (c.type === 'date' && num(v) === null) errs.push(name + ': “' + c.label + '” is not a date.');
        if (c.type === 'month' && !/^\d{4}-(0[1-9]|1[0-2])$/.test(v)) errs.push(name + ': “' + c.label + '” is not a month.');
        if (c.type === 'number' && !isFinite(Number(v))) errs.push(name + ': “' + c.label + '” is not a number.');
        if (table === 'Cash' && c.key === 'amount' && !(Number(v) > 0)) errs.push(name + ': the amount needs to be above 0.');
        if (c.type === 'choice' && c.options.indexOf(v) < 0) errs.push(name + ': choose “' + c.label + '” from the list.');
        if (c.type === 'person' && ids.indexOf(v) < 0) errs.push(name + ': that person is not in the list.');
        if (c.type === 'people' && people(r).some(function (x) { return ids.indexOf(x) < 0; })) errs.push(name + ': someone on it is not in the list.');
      });
      if (table === 'Flights' && num(r.leave) !== null && num(r.arrive) !== null && num(r.arrive) < num(r.leave)) errs.push(name + ': it arrives before it leaves.');
      if ((table === 'Limits' || table === 'Budget Lines') && num(r.from) !== null && num(r.to) !== null && num(r.to) < num(r.from)) errs.push(name + ': the end is before the start.');
      if (table === 'Settings') SETTINGS.forEach(function (d) {
        if (d.key !== r.id || r.value === '' || r.value == null) return;
        var v = String(r.value);
        if (d.type === 'number' && !(Number(v) > 0)) errs.push('“' + d.label + '” needs a number above 0.');
        if (d.type === 'date' && num(v) === null) errs.push('“' + d.label + '” is not a date.');
        if (d.type === 'month' && !/^\d{4}-(0[1-9]|1[0-2])$/.test(v)) errs.push('“' + d.label + '” is not a month.');
      });
    });
    if (table === 'People' && !rows.length) errs.push('Keep at least one person.');
    if (table === 'People' && s) (s.People || []).forEach(function (p) {
      if (ids.indexOf(p.id) >= 0) return;
      var used = (s.Flights || []).some(function (f) { return people(f).indexOf(p.id) >= 0; }) || (s.Limits || []).some(function (l) { return l.person === p.id; });
      if (used) errs.push(p.name + ' still has flights or day limits. Remove those first.');
    });
    return errs;
  }

  return { TABLES: TABLES, SETTINGS: SETTINGS, STATUS: STATUS, num: num, iso: iso, weekday: weekday, monthDays: monthDays, nextMonth: nextMonth, same: same, yes: yes,
    setting: setting, people: people, person: person, place: place, visits: visits, visitNow: visitNow, visaDates: visaDates, limits: limits, toConfirm: toConfirm, statements: statements, plan: plan, cash: cash, GROUPS: GROUPS, KINDS: KINDS, ownMoney: ownMoney, homeMoney: homeMoney, hasSpending: hasSpending, spend: spend, yearSoFar: yearSoFar, broughtIn: broughtIn, newRegular: newRegular, check: check };
})();
if (typeof module !== 'undefined') module.exports = Core;
