// Rules for days, visa dates, limits, statements and the plan.
// Pure functions: no Google, no screen, no clock. Shared by the page and the tests.
var Core = (function () {
  var MS = 86400000;
  var ISO = /^\d{4}-\d{2}-\d{2}$/;

  // ---- What the sheet holds. One entry per tab. ----
  var STATUS = ['Booked', 'Caught it', 'Missed it', 'Cancelled'];
  var GROUPS = ['Food shopping', 'Eating out', 'Transport', 'Home', 'Health', 'Phones', 'Travel', 'Clothes', 'Fun', 'Fees', 'Rent', 'Bills', 'Family', 'Subscriptions', 'Health cover', 'Car and insurance', 'Stops when you move', 'Other', 'Between your accounts'];
  var KINDS = ['Everyday', 'Regular', 'One-off', 'Paid ahead', 'Top-up', 'Leave out', 'Ask me'];
  var HOW = ['', 'Direct Debit', 'Standing order', 'Card'];
  var HOUSE = ['Rent', 'Agent fee', 'Tax held back', 'Mortgage interest', 'Mortgage repayment', 'Consent to let', 'Insurance', 'Repairs', 'Broadband', 'TV licence', 'Other cost'];
  // Budget lines the letting agent settles before the rent reaches your bank: the rent itself, their fee, and tax they hold back.
  var THROUGH = 'House, through the agent';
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
      { key: 'reportFor', label: 'Report date is for the visit from', type: 'auto' },
      { key: 'extend', label: 'Days an extension adds', type: 'number', late: true, help: 'If the stay can be extended without leaving. Leave empty if not' },
      { key: 'visaBy', label: 'Visa must be used by', type: 'date', late: true, help: 'The last day to enter on it' }
    ] },
    'Limits': { one: 'day limit', cols: [
      { key: 'id', label: 'Id', type: 'id' },
      { key: 'person', label: 'Person', type: 'person', need: true },
      { key: 'country', label: 'Country', type: 'country', need: true },
      { key: 'from', label: 'From', type: 'date', need: true },
      { key: 'to', label: 'To', type: 'date', need: true },
      { key: 'kind', label: 'Rule', type: 'choice', options: ['No more than', 'At least'], need: true },
      { key: 'days', label: 'Days', type: 'number', need: true },
      { key: 'aim', label: 'Your own aim', type: 'number', late: true, help: 'If you’re keeping to fewer days than you’re allowed. Leave empty if not' },
      { key: 'count', label: 'Counting', type: 'choice', options: ['Every day', 'Weekdays'], need: true }
    ] },
    'Accounts': { one: 'account', cols: [
      { key: 'id', label: 'Id', type: 'id' },
      { key: 'name', label: 'Bank or card', type: 'text', need: true },
      { key: 'owner', label: 'Whose', type: 'personOrAll' },
      { key: 'where', label: 'Used', type: 'choice', options: ['Inside', 'Outside', 'Both'], need: true, help: 'Inside or outside the country you live in now' },
      { key: 'currency', label: 'Currency', type: 'text', need: true },
      { key: 'statements', label: 'Statements', type: 'choice', options: ['Every month', 'Only if used', 'None'], need: true },
      { key: 'due', label: 'Ready by day', type: 'number', help: 'Day of the next month' },
      { key: 'local', label: 'Held in the country you live in', type: 'choice', late: true, options: ['', 'Yes'], empty: 'No', help: 'Money counts as brought in on the day it reaches this account' }
    ] },
    'Budget Lines': { one: 'budget line', cols: [
      { key: 'id', label: 'Id', type: 'id' },
      { key: 'name', label: 'What', type: 'text', need: true },
      { key: 'where', label: 'Spent', type: 'choice', options: ['Inside', 'Outside'], need: true },
      { key: 'amount', label: 'Amount', type: 'number', need: true },
      { key: 'currency', label: 'Currency', type: 'currency', need: true },
      { key: 'per', label: 'Every', type: 'choice', options: ['Day', 'Month', 'Year'], need: true },
      { key: 'from', label: 'From', type: 'date' },
      { key: 'to', label: 'Until', type: 'date' },
      { key: 'part', label: 'Part of', type: 'choice', late: true, options: ['', 'House', THROUGH], empty: 'Nothing special', help: 'For the house you let. Choose “through the agent” for the rent, as a minus, and for anything taken off it' },
      { key: 'group', label: 'Group', type: 'choice', late: true, options: [''].concat(GROUPS), empty: 'Other', help: 'So it can be set against what you spend' }
    ] },
    'Flights': { one: 'flight', cols: [
      { key: 'id', label: 'Id', type: 'id' },
      { key: 'leave', label: 'Leaves', type: 'date', need: true },
      { key: 'leaveAt', label: 'Leaves at', type: 'time', late: true, help: 'Local time' },
      { key: 'leaveFrom', label: 'Leaves from terminal', type: 'text', late: true },
      { key: 'arrive', label: 'Arrives', type: 'date', need: true },
      { key: 'arriveAt', label: 'Lands at', type: 'time', late: true, help: 'Local time' },
      { key: 'arriveTo', label: 'Lands at terminal', type: 'text', late: true },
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
      { key: 'spread', label: 'Spread', type: 'choice', options: ['', 'On its own', 'With the next'], help: 'Leave empty to be asked if it looks wrong' },
      { key: 'note', label: 'Where', type: 'text', late: true },
      { key: 'paid', label: 'Exact cost in home money', type: 'number', late: true, help: 'From the statement, if it shows one' }
    ] },
    'Spending': { one: 'payment', cols: [
      { key: 'id', label: 'Id', type: 'id' },
      { key: 'date', label: 'Date', type: 'date', need: true },
      { key: 'name', label: 'What', type: 'text', need: true },
      { key: 'amount', label: 'Amount', type: 'number', need: true, help: 'Money back is a minus' },
      { key: 'currency', label: 'Currency', type: 'currency', need: true },
      { key: 'where', label: 'Spent', type: 'choice', options: ['Inside', 'Outside'], need: true },
      { key: 'group', label: 'Group', type: 'choice', options: GROUPS, need: true },
      { key: 'kind', label: 'Kind', type: 'choice', options: KINDS, need: true, help: 'One-offs are kept out of the monthly comparison. A top-up is money sent to your own account where you live' },
      { key: 'account', label: 'From', type: 'account' },
      { key: 'part', label: 'Part of', type: 'choice', late: true, options: ['', 'House'], empty: 'Nothing special' },
      { key: 'paid', label: 'Exact cost in home money', type: 'number', late: true, help: 'From the statement, if it shows one' }
    ] },
    'Regular Payments': { one: 'regular payment', cols: [
      { key: 'id', label: 'Id', type: 'id' },
      { key: 'name', label: 'Name on the statement', type: 'text', need: true },
      { key: 'amount', label: 'Amount', type: 'number', need: true },
      { key: 'currency', label: 'Currency', type: 'currency', need: true },
      { key: 'per', label: 'Every', type: 'choice', options: ['Month', 'Year'], need: true },
      { key: 'account', label: 'From', type: 'account' },
      { key: 'status', label: 'Is it yours?', type: 'choice', options: ['Yes', 'Ask me', 'Not mine', 'Not regular'], need: true },
      { key: 'seen', label: 'First seen', type: 'date' },
      { key: 'how', label: 'Paid by', type: 'choice', late: true, options: HOW, empty: 'Not sure' },
      { key: 'starts', label: 'Starts', type: 'date', late: true, help: 'If it hasn’t started yet' },
      { key: 'next', label: 'What happens next', type: 'text', late: true, help: 'Such as “Stops in February”, or “Changes each month”' }
    ] },
    'Checklist': { one: 'tick', cols: [
      { key: 'id', label: 'Id', type: 'id' },
      { key: 'what', label: 'What', type: 'choice', options: ['card', 'home'], need: true },
      { key: 'person', label: 'Person', type: 'person', need: true },
      { key: 'visit', label: 'Visit from', type: 'date', need: true },
      { key: 'done', label: 'Done', type: 'date' }
    ] },
    'Runs and Swims': { one: 'run or swim', cols: [
      { key: 'id', label: 'Id', type: 'id' },
      { key: 'date', label: 'Date', type: 'date', need: true },
      { key: 'kind', label: 'Kind', type: 'choice', options: ['Run', 'Swim'], need: true },
      { key: 'metres', label: 'Metres', type: 'number', need: true },
      { key: 'seconds', label: 'Seconds', type: 'number' },
      { key: 'heart', label: 'Average heart rate', type: 'number' }
    ] },
    'Segments': { one: 'segment', cols: [
      { key: 'id', label: 'Id', type: 'id' },
      { key: 'name', label: 'Name', type: 'text', need: true },
      { key: 'metres', label: 'Metres', type: 'number' },
      { key: 'start', label: 'Start line', type: 'text' },
      { key: 'end', label: 'Finish line', type: 'text' }
    ] },
    'Segment Times': { one: 'segment time', cols: [
      { key: 'id', label: 'Id', type: 'id' },
      { key: 'segment', label: 'Segment', type: 'text', need: true },
      { key: 'run', label: 'Run', type: 'text' },
      { key: 'date', label: 'Date', type: 'date', need: true },
      { key: 'seconds', label: 'Seconds', type: 'number', need: true }
    ] },
    'Daily': { one: 'day', cols: [
      { key: 'id', label: 'Id', type: 'id' },
      { key: 'date', label: 'Date', type: 'date', need: true },
      { key: 'steps', label: 'Steps', type: 'number' },
      { key: 'sleep', label: 'Hours slept', type: 'number' },
      { key: 'rest', label: 'Resting heart rate', type: 'number' },
      { key: 'vo2', label: 'VO2 max', type: 'number' }
    ] },
    'House': { one: 'house payment', cols: [
      { key: 'id', label: 'Id', type: 'id' },
      { key: 'date', label: 'Date', type: 'date', need: true },
      { key: 'kind', label: 'What', type: 'choice', options: HOUSE, need: true },
      { key: 'amount', label: 'Amount', type: 'number', need: true, help: 'The rent before anything is taken off it' },
      { key: 'note', label: 'Note', type: 'text' }
    ] },
    'Pay and Interest': { one: 'payment to you', cols: [
      { key: 'id', label: 'Id', type: 'id' },
      { key: 'date', label: 'Date', type: 'date', need: true },
      { key: 'kind', label: 'What', type: 'choice', options: ['Pay', 'Pension', 'Savings interest', 'Dividends', 'Other'], need: true },
      { key: 'amount', label: 'Amount before tax', type: 'number', need: true },
      { key: 'tax', label: 'Tax taken', type: 'number' },
      { key: 'note', label: 'Note', type: 'text' },
      { key: 'net', label: 'Take-home pay', type: 'number', late: true },
      { key: 'ni', label: 'National Insurance', type: 'number', late: true },
      { key: 'nest', label: 'Pension', type: 'number', late: true },
      { key: 'basic', label: 'Basic pay', type: 'number', late: true },
      { key: 'extra', label: 'Extra days', type: 'number', late: true, help: 'The amount, not the number of days' },
      { key: 'allow', label: 'Allowances', type: 'number', late: true },
      { key: 'many', label: 'Payslips it covers', type: 'number', late: true, help: 'Leave empty for one' }
    ] },
    'Days Worked': { one: 'day worked', cols: [
      { key: 'id', label: 'Id', type: 'id' },
      { key: 'date', label: 'Date', type: 'date', need: true },
      { key: 'note', label: 'Note', type: 'text' }
    ] },
    'Key Dates': { one: 'date', cols: [
      { key: 'id', label: 'Id', type: 'id' },
      { key: 'name', label: 'What', type: 'text', need: true },
      { key: 'date', label: 'Date', type: 'date', need: true },
      { key: 'area', label: 'About', type: 'choice', options: ['House', 'Tax', 'Other'], need: true },
      { key: 'again', label: 'Comes round again', type: 'choice', options: ['Every year', 'No'], need: true },
      { key: 'note', label: 'Note', type: 'text' }
    ] },
    'Settings': { one: 'setting', cols: [
      { key: 'id', label: 'Setting', type: 'id' },
      { key: 'value', label: 'Value', type: 'text' }
    ] }
  };
  var SETTINGS = [
    { key: 'home', group: 'Countries', label: 'Home country', type: 'country', def: 'United Kingdom' },
    { key: 'live', group: 'Countries', label: 'Country you live in now', type: 'country', def: 'Thailand' },
    { key: 'homeMoney', group: 'Money', label: 'Home currency', type: 'text', def: 'GBP' },
    { key: 'liveMoney', group: 'Money', label: 'Currency where you live', type: 'text', def: 'THB' },
    { key: 'rate', group: 'Money', label: 'How many of it to one of home', type: 'number', def: '43.6' },
    { key: 'me', group: 'Tracking', label: 'Which person is you', type: 'person', def: '' },
    { key: 'first', group: 'Tracking', label: 'Track days from', type: 'date', def: '2027-01-01' },
    { key: 'warn', group: 'Tracking', label: 'Warn this many days before a visa date', type: 'number', def: '14' },
    { key: 'budget', group: 'Budget', label: 'Use the budget', type: 'yesno', def: 'Yes' },
    { key: 'statementsFrom', group: 'Budget', label: 'First month of statements', type: 'month', def: '2027-01' },
    { key: 'setup', group: 'Budget', label: 'Set-up budget for one-offs', type: 'number', def: '' },
    { key: 'spouse', group: 'Budget', label: 'Claim the tax allowance for a husband or wife', type: 'yesno', def: 'No', only: 'tax' },
    { key: 'workMost', group: 'Budget', label: 'Most days to work in your home country in a tax year', type: 'number', def: '' },
    { key: 'taxFiles', group: 'Budget', label: 'Link to your accountant’s files', type: 'text', def: '', help: 'Such as a Google Drive folder. It shows in the pack for the country you live in' },
    { key: 'wealth', group: 'Wealth', label: 'Show the wealth page', type: 'yesno', def: 'No', help: 'Kept behind a PIN, and in a Google Sheet of its own' },
    { key: 'fitness', group: 'Fitness', label: 'Show the fitness page', type: 'yesno', def: 'No' },
    { key: 'stepsAim', group: 'Fitness', label: 'Steps a day', type: 'number', def: '10000' },
    { key: 'runsAim', group: 'Fitness', label: 'Runs a week', type: 'number', def: '' },
    { key: 'runKmAim', group: 'Fitness', label: 'Kilometres run a week', type: 'number', def: '' },
    { key: 'swimsAim', group: 'Fitness', label: 'Swims a week', type: 'number', def: '' },
    { key: 'swimMAim', group: 'Fitness', label: 'Metres swum a week', type: 'number', def: '' }
  ];
  // Rules that belong to one country. Tax: Thai Revenue Department rates as set out by PwC, reviewed 24 August 2026.
  var RULES = {
    Thailand: {
      tax: { checked: '2026-08-24', days: 180, bands: [[150000, 0], [300000, 0.05], [500000, 0.1], [750000, 0.15], [1000000, 0.2], [2000000, 0.25], [5000000, 0.3], [Infinity, 0.35]], work: 0.5, workMost: 100000, self: 60000, spouse: 60000 },
      arrive: { cardFrom: 2, card: 'https://tdac.immigration.go.th' }
    }
  };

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
  function rules(s) { var live = setting(s, 'live'), k = Object.keys(RULES).filter(function (x) { return same(x, live); })[0]; return k ? RULES[k] : {}; }
  function people(f) { return String(f.people || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean); }

  // ---- Where someone is ----
  // A booked flight counts as taken unless you say it was missed or cancelled.
  function legs(s, id) {
    return (s.Flights || []).filter(function (f) {
      return people(f).indexOf(id) >= 0 && f.status !== 'Missed it' && f.status !== 'Cancelled' && num(f.leave) !== null;
    }).map(function (f) {
      var a = num(f.leave), b = num(f.arrive);
      return { a: a, b: b === null || b < a ? a : b, to: f.to, id: f.id, at: f.leaveAt || '' };
    }).sort(function (x, y) { return x.a - y.a || (x.at && y.at ? x.at.localeCompare(y.at) : 0) || x.b - y.b; });
  }
  // The place counted for a day is where they are at the end of it. null means in the air.
  function placeFrom(start, ls, n) {
    var at = start;
    for (var i = 0; i < ls.length && ls[i].a <= n; i++) at = ls[i].b > n ? null : ls[i].to;
    return at;
  }
  function person(s, id) { return (s.People || []).filter(function (p) { return p.id === id; })[0]; }
  // The person the page talks to. Falls back to the first one.
  function lead(s) { return person(s, setting(s, 'me')) || (s.People || [])[0]; }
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
        // An extension is offered until the stamp shows it has been used.
        var more = Number(p.extend) > 0 && !(st && stay > 0 && end > v.in + stay + 1) ? end + Number(p.extend) : null;
        if (end !== null) out.push({ who: p.id, name: p.name, kind: 'leave', date: end, est: !st, in: v.in, out: v.out, more: more, covered: v.out !== null && v.out <= end });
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

  // ---- Arriving: what to do from two weeks before landing until 30 days after ----
  function arrivals(s, today) {
    var live = setting(s, 'live'), rule = rules(s).arrive, out = [];
    (s.People || []).forEach(function (p) {
      visits(s, p.id, live).forEach(function (v) {
        // Someone who was there when tracking began didn't arrive then.
        if (!legs(s, p.id).some(function (l) { return l.b === v.in && same(l.to, live); })) return;
        if (today < v.in - 14 || today > v.in + 30 || v.out !== null && v.out < today) return;
        var tick = function (what) { return (s.Checklist || []).some(function (c) { return c.what === what && c.person === p.id && num(c.visit) === v.in && c.done; }); };
        var use = num(p.visaBy), add = function (what, done, extra) { out.push(Object.assign({ what: what, who: p.id, name: p.name, in: v.in, done: done }, extra)); };
        if (use !== null && today <= v.in) add('visa', v.in <= use, { by: use, auto: true });
        if (rule && today <= v.in) add('card', tick('card'), { from: v.in - rule.cardFrom, link: rule.card, now: today >= v.in - rule.cardFrom });
        if (today >= v.in && Number(p.stay) > 0) add('stamp', num(p.leaveBy) !== null && num(p.leaveBy) >= v.in && num(p.leaveFor) !== null && Math.abs(num(p.leaveFor) - v.in) <= 3, { auto: true });
        if (rule && today >= v.in) add('home', tick('home'));
      });
    });
    return out;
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
      var most = l.kind !== 'At least', total = used + planned, max = Number(l.days), aim = most && l.aim !== '' && l.aim != null && Number(l.aim) < max ? Number(l.aim) : null;
      return { id: l.id, who: p.id, name: p.name, country: l.country, from: a, to: b, most: most, days: max, weekdays: l.count === 'Weekdays',
        used: used, total: total, left: max - total, aim: aim, aimLeft: aim === null ? null : aim - total, state: b < today ? 'over' : a > today ? 'later' : 'now',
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
  function homeMoney(s, r) { if (Number(r.paid)) return Number(r.paid); return (Number(r.amount) || 0) / (same(r.currency, setting(s, 'liveMoney')) ? Number(setting(s, 'rate')) || 1 : 1); }
  // Money counts as brought in when it is spent there from an account held elsewhere, or when it reaches an account held there.
  function heldThere(s, id) { return (s.Accounts || []).some(function (a) { return a.id === id && yes(a.local); }); }
  // A fee kept by the card or bank abroad never arrives. A cash machine's fee does.
  var MACHINE = /\b(atm|cash machine|cashpoint)\b/i;
  function remits(s, r) { return r.kind === 'Top-up' || r.where === 'Inside' && r.kind !== 'Leave out' && !(r.group === 'Fees' && !MACHINE.test(r.name)) && !heldThere(s, r.account); }
  function daysThere(s, a, b) {
    var live = setting(s, 'live'), f = (s.People || []).map(function (p) { return [p.start, legs(s, p.id)]; }), n = 0;
    for (var d = a; d <= b; d++) if (f.some(function (x) { return same(placeFrom(x[0], x[1], d), live); })) n++;
    return n;
  }
  function hasSpending(s, month) { return (s.Spending || []).some(function (r) { return String(r.date).slice(0, 7) === month; }); }
  // Which line of the month a payment there belongs to. Empty means it isn't on that page's total.
  var DAY = ['Cash', 'Food shopping', 'Eating out', 'Transport', 'Home', 'Clothes', 'Phones', 'Health', 'Fun', 'Travel', 'Other'];
  function lineOf(r) {
    if (r.kind === 'Top-up') return 'Top-up'; if (r.where !== 'Inside' || r.kind === 'Leave out' || r.group === 'Fees' && !MACHINE.test(r.name)) return '';
    if (r.kind === 'One-off' || r.kind === 'Paid ahead' || r.kind === 'Ask me') return r.kind;
    if (r.group === 'Rent') return 'Rent'; if (r.kind === 'Regular' || r.group === 'Bills') return 'Bills';
    return r.group === 'Fees' ? 'Cash' : DAY.indexOf(r.group) >= 0 ? r.group : 'Other';
  }
  // The month where you live. Every line is the sum of its payments, so the lines add up to the money brought in.
  function ledger(s, month, today) {
    var a = num(month + '-01'), there = daysThere(s, a, Math.min(a + monthDays(month) - 1, today)), daily = dailyBudget(s), rate = Number(setting(s, 'rate')) || 1, by = {}, local = 0, all = 0, want = { Rent: 0, Bills: 0 };
    moves(s, month).forEach(function (r) { if (!r.line) return; by[r.line] = (by[r.line] || 0) + r.own; all += r.own; if (r.local) local += r.own; });
    var bud = s['Budget Lines'] || []; plan(s, month).rows.forEach(function (r) { var l = bud.filter(function (b) { return b.id === r.id; })[0]; if (r.where === 'Inside' && l.per !== 'Day') want[l.group === 'Bills' ? 'Bills' : 'Rent'] += r.home * rate; });
    var day = sum(DAY, function (k) { return by[k]; });
    return { month: month, there: there, daily: daily, by: by, day: day, dayPlan: daily * there, perDay: there ? day / there : 0, plan: want, local: local, total: all - local, any: all !== 0 };
  }
  // Day to day against the budget over the last 12 months. A month waits for its statements, and only finished months count in the year so far.
  function variance(s, year, today) {
    var first = setting(s, 'statementsFrom'), out = { year: year, list: [], there: 0, day: 0, plan: 0 };
    months(s, today, 12).forEach(function (q) { var m = q.month, L = ledger(s, m, today); if (!L.any) return; var x = { month: m, there: L.there, day: L.day, plan: L.dayPlan, perDay: L.perDay, daily: L.daily, trial: m < first, waiting: !spend(s, m, today).lines[0].known }; out.list.unshift(x); if (!x.trial && !x.waiting && m.slice(0, 4) === year) { out.there += x.there; out.day += x.day; out.plan += x.plan; } });
    out.perDay = out.there ? out.day / out.there : 0; out.daily = out.there ? out.plan / out.there : 0; return out;
  }
  // Whole numbers that still add up to the rounded total.
  function whole(l) { var t = Math.round(sum(l, function (v) { return v; })), f = l.map(Math.floor), n = t - sum(f, function (v) { return v; }); l.map(function (v, i) { return [v - f[i], i]; }).sort(function (a, b) { return b[0] - a[0]; }).slice(0, n).forEach(function (x) { f[x[1]]++; }); return f; }
  // One month: day-to-day spending where you live, in groups; then everything else.
  function spend(s, month, today) {
    var a = num(month + '-01'), b = Math.min(a + monthDays(month) - 1, today), rate = Number(setting(s, 'rate')) || 1, p = plan(s, month), daily = dailyBudget(s);
    var rows = (s.Spending || []).filter(function (r) { return String(r.date).slice(0, 7) === month; }), there = daysThere(s, a, b), L = ledger(s, month, today);
    var pick = function (where, kinds) { return rows.filter(function (r) { return r.where === where && kinds.indexOf(r.kind) >= 0; }); };
    var home = function (list) { return list.reduce(function (x, r) { return x + homeMoney(s, r); }, 0); };
    var groups = DAY.filter(function (g) { return L.by[g]; }).map(function (g) { return { name: g, own: L.by[g] }; }), day = L.day;
    var perDayPlan = (s['Budget Lines'] || []).filter(function (l) { return l.where === 'Inside' && l.per === 'Day'; }).map(function (l) { return l.id; });
    var fixed = p.rows.filter(function (r) { return r.where === 'Inside' && perDayPlan.indexOf(r.id) < 0; }).reduce(function (x, r) { return x + r.home; }, 0);
    var lines = [
      { name: 'Day to day', plan: daily * there / rate, actual: day / rate },
      { name: 'Rent and bills', inside: true, plan: fixed, actual: ((L.by.Rent || 0) + (L.by.Bills || 0)) / rate },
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
  // Money used in the country in a year or a month: everything paid there, and cash on the day it was taken out.
  function broughtIn(s, when) {
    var hit = function (d) { return String(d).slice(0, when.length) === when; }, t = 0;
    (s.Spending || []).forEach(function (r) { if (hit(r.date) && remits(s, r)) t += ownMoney(s, r); });
    (s.Cash || []).forEach(function (c) { if (hit(c.date) && !heldThere(s, c.account)) t += Number(c.amount) || 0; });
    return t;
  }
  // The last months with anything in them, oldest first, for the list on the Budget page.
  function months(s, today, most) {
    var seen = {}; (s.Spending || []).forEach(function (r) { var m = String(r.date).slice(0, 7); if (/^\d{4}-\d{2}$/.test(m) && num(m + '-01') <= today) seen[m] = 1; });
    return Object.keys(seen).sort().slice(-(most || 12)).map(function (m) { var x = spend(s, m, today); return { month: m, perDay: x.perDay, there: x.there, daily: x.daily, trial: x.trial, complete: x.complete }; });
  }

  // ---- One month, line by line ----
  function newestFirst(l) { return l.map(function (r, i) { return [r, i]; }).sort(function (a, b) { return a[0].date < b[0].date ? 1 : a[0].date > b[0].date ? -1 : a[1] - b[1]; }).map(function (x) { return x[0]; }); }
  // Every payment and withdrawal, newest first. The cash machine's fee joins its withdrawal.
  function moves(s, month) {
    var live = setting(s, 'liveMoney'), hit = function (r) { return String(r.date).slice(0, 7) === month; }, used = {};
    var fees = (s.Spending || []).filter(function (r) { return hit(r) && r.group === 'Fees' && MACHINE.test(r.name); });
    var out = (s.Cash || []).filter(hit).map(function (c) {
      var f = fees.filter(function (r) { return !used[r.id] && r.date === c.date && r.account === c.account; })[0]; if (f) used[f.id] = 1;
      var row = { amount: c.amount, currency: live, paid: c.paid };
      return { table: 'Cash', id: c.id, date: c.date, name: 'Cash' + (c.note ? ', ' + c.note : ' withdrawal'), group: 'Cash', kind: 'Cash', account: c.account, inside: true, part: '', currency: live, own: ownMoney(s, row) + (f ? ownMoney(s, f) : 0), home: homeMoney(s, row) + (f ? homeMoney(s, f) : 0), fee: f ? ownMoney(s, f) : 0, sent: !heldThere(s, c.account), line: 'Cash', local: heldThere(s, c.account) };
    });
    (s.Spending || []).filter(function (r) { return hit(r) && !used[r.id]; }).forEach(function (r) {
      out.push({ table: 'Spending', id: r.id, date: r.date, name: r.name, group: r.group, kind: r.kind, account: r.account, inside: r.where === 'Inside', part: r.part || '', currency: r.currency, own: ownMoney(s, r), home: homeMoney(s, r), fee: 0, sent: remits(s, r), line: lineOf(r), local: heldThere(s, r.account) });
    });
    return newestFirst(out);
  }
  function takeHome(s, month) {
    var l = (s['Pay and Interest'] || []).filter(function (r) { return r.kind === 'Pay' && !(Number(r.many) > 1) && String(r.date).slice(0, 7) === month && Number(r.net); });
    return l.length ? sum(l, function (r) { return r.net; }) : null;
  }
  // The house in one month: the agent's statement, then what is paid from your own bank.
  var AGENT = ['Agent fee', 'Tax held back', 'Repairs', 'Other cost'], ONLYTAX = ['Mortgage interest', 'Mortgage repayment'];
  function houseMonth(s, month) {
    var l = (s.House || []).filter(function (r) { return String(r.date).slice(0, 7) === month; }), by = {}; l.forEach(function (r) { by[r.kind] = (by[r.kind] || 0) + (Number(r.amount) || 0); });
    var off = AGENT.filter(function (k) { return by[k]; }).map(function (k) { return { name: k, amount: by[k] }; }), rent = by.Rent || 0, sent = rent - sum(off, function (x) { return x.amount; });
    var paid = moves(s, month).filter(function (r) { return r.part === 'House' && r.kind !== 'Leave out'; }).map(function (r) { return { name: r.name, amount: r.home, row: r }; });
    l.forEach(function (r) { if (r.kind !== 'Rent' && AGENT.indexOf(r.kind) < 0 && ONLYTAX.indexOf(r.kind) < 0) paid.push({ name: r.kind, amount: Number(r.amount) || 0, row: { table: 'House', id: r.id, date: r.date } }); });
    var ids = (s['Budget Lines'] || []).filter(isHouse).map(function (x) { return x.id; }), p = plan(s, month).rows.filter(function (r) { return ids.indexOf(r.id) >= 0; });
    var all = sum(paid, function (x) { return x.amount; });
    return { month: month, list: l, rent: rent, off: off, sent: sent, paid: paid, out: all, cost: all - sent, any: !!(l.length || paid.length), planRows: p, plan: sum(p, function (r) { return r.home; }) };
  }
  // Everything that leaves the home banks in a month, by group, against the plan. The country you live in is one group.
  // What reached the home banks in a month: take-home pay, pensions, interest and dividends after tax, and the rent once the agent has taken theirs. Moves between your own accounts are never in here.
  function moneyIn(s, month) {
    var rows = (s['Pay and Interest'] || []).filter(function (r) { return !(Number(r.many) > 1) && (r.kind !== 'Pay' || Number(r.net)); }), of = function (r) { return String(r.date).slice(0, 7); };
    var l = rows.filter(function (r) { return of(r) === month; }).map(function (r) { return { table: 'Pay and Interest', id: r.id, date: r.date, name: r.kind, amount: r.kind === 'Pay' ? Number(r.net) : (Number(r.amount) || 0) - (Number(r.tax) || 0) }; });
    var H = houseMonth(s, month), rent = H.list.filter(function (r) { return r.kind === 'Rent' || AGENT.indexOf(r.kind) >= 0; })[0]; if (rent) l.push({ table: 'House', id: rent.id, date: rent.date, name: 'Rent', amount: H.sent });
    // With pay the month before but none this month, a payslip is probably missing, so there is no total yet.
    var pay = l.some(function (r) { return r.name === 'Pay'; }), last = iso(num(month + '-01') - 1).slice(0, 7), due = !pay && rows.some(function (r) { return r.kind === 'Pay' && of(r) === last; });
    return { list: newestFirst(l), total: l.length && !due ? sum(l, function (r) { return r.amount; }) : null };
  }
  function isHouse(x) { return x.part === 'House' || x.part === THROUGH; }
  // Which line of the home page a payment belongs to. Every payment is in one line only.
  function homeLine(s, r) {
    if (r.local || r.kind === 'Leave out' || r.kind === 'Ask me') return '';
    if (r.part === 'House') return 'House';
    if (r.kind === 'One-off' || r.kind === 'Paid ahead') return r.kind;
    return r.inside || r.kind === 'Top-up' ? setting(s, 'live') : r.kind === 'Everyday' ? 'Everyday' : r.group || 'Other';
  }
  // Normal costs against the budget, month by month, with what was left.
  function homeVariance(s, year, today) {
    var first = setting(s, 'statementsFrom'), out = { year: year, list: [], count: 0, spent: 0, plan: 0, extra: 0, came: 0, left: 0, known: true };
    months(s, today, 12).forEach(function (q) { var f = flow(s, q.month, today); if (!f.has) return; var x = { month: q.month, spent: f.spent, plan: f.plan, extra: f.oneOff + f.ahead, came: f.came, left: f.left, trial: q.month < first, waiting: !f.complete }; out.list.unshift(x); if (x.trial || x.waiting || q.month.slice(0, 4) !== year) return; out.count++; out.spent += x.spent; out.plan += x.plan; out.extra += x.extra; if (x.left === null) out.known = false; else { out.left += x.left; out.came += x.came; } });
    if (!out.known) out.left = out.came = null; return out;
  }
  function flow(s, month, today) {
    var x = spend(s, month, today), lines = s['Budget Lines'] || [], live = setting(s, 'live'), g = {}, order = [], one = 0, ahead = 0, H = houseMonth(s, month), rent = 0, I = moneyIn(s, month);
    var add = function (name, k, v) { if (!g[name]) { g[name] = { name: name, plan: 0, spent: 0 }; order.push(name); } g[name][k] += v; };
    add(live, 'plan', x.lines[0].plan + x.lines[1].plan);
    plan(s, month).rows.forEach(function (r) { if (r.where !== 'Outside') return; var l = lines.filter(function (b) { return b.id === r.id; })[0]; if (l.part === THROUGH || l.part === 'House' && r.home < 0) { rent -= r.home; return; } add(l.part === 'House' ? 'House' : l.group || 'Other', 'plan', r.home); });
    moves(s, month).forEach(function (r) {
      if (r.kind === 'Leave out' || r.kind === 'Ask me' || r.local) return;
      if (r.part === 'House') return;
      if (r.kind === 'One-off') one += r.home; else if (r.kind === 'Paid ahead') ahead += r.home;
      else add(r.inside || r.kind === 'Top-up' ? live : r.kind === 'Everyday' ? 'Everyday' : r.group, 'spent', r.home);
    });
    if (H.paid.length) add('House', 'spent', H.out);
    var list = order.map(function (n) { return g[n]; }).filter(function (r) { return Math.abs(r.plan) >= 0.5 || Math.abs(r.spent) >= 0.005; }), rank = function (r) { return r.name === live ? 0 : r.name === 'House' ? 1 : r.name === 'Everyday' ? 3 : 2; };
    list.sort(function (a, b) { return rank(a) - rank(b) || b.plan - a.plan || b.spent - a.spent; });
    var tp = sum(list, function (r) { return r.plan; }), ts = sum(list, function (r) { return r.spent; }), came = I.total;
    return { month: month, groups: list, plan: tp, spent: ts, oneOff: one, ahead: ahead, out: ts + one + ahead, came: came, rent: rent, left: came === null ? null : came - ts - one - ahead, has: hasSpending(s, month), trial: x.trial, complete: x.complete, missing: x.missing };
  }
  // The payments you know about, matched to what the month's statements show.
  function debits(s, month, hows) {
    var rows = (s.Spending || []).filter(function (r) { return String(r.date).slice(0, 7) === month && Number(r.amount) > 0; }), used = {}, end = num(month + '-01') + monthDays(month) - 1;
    var got = (s.Statements || []).filter(function (x) { return x.month === month; }).map(function (x) { return x.account; });
    var l = (s['Regular Payments'] || []).filter(function (r) { return r.status === 'Yes' && hows.indexOf(r.how) >= 0; }).map(function (r) {
      var later = num(r.starts) !== null && num(r.starts) > end, m = later ? [] : rows.filter(function (x) { return !used[x.id] && x.account === r.account && plainName(x.name) === plainName(r.name); }).sort(function (a, b) { return Math.abs(a.amount - r.amount) - Math.abs(b.amount - r.amount); });
      if (m[0]) used[m[0].id] = 1;
      return { reg: r, row: m[0] || null, later: later, date: m[0] ? m[0].date : '', amount: Number(m[0] ? m[0].amount : r.amount), changed: !!m[0] && !/^changes/i.test(r.next || '') && Math.abs(m[0].amount - r.amount) >= 0.01, missing: !m[0] && !later && r.per === 'Month' && got.indexOf(r.account) >= 0 };
    }).filter(function (x) { return x.row || x.later || x.missing; });
    var rank = function (x) { return x.missing || x.changed ? 0 : x.later ? 1 : 2; };
    l = l.map(function (x, i) { return [x, i]; }).sort(function (a, b) { return rank(a[0]) - rank(b[0]) || (a[0].date < b[0].date ? 1 : a[0].date > b[0].date ? -1 : b[0].amount - a[0].amount || a[1] - b[1]); }).map(function (x) { return x[0]; });
    return { list: l, total: sum(l, function (x) { return x.row ? x.amount : 0; }) };
  }
  // Payslips for a tax year, one line a month, newest first. One row can stand for several that are missing.
  function payslips(s, y, today) {
    var l = newestFirst(within(s['Pay and Interest'], y).filter(function (r) { return r.kind === 'Pay'; })), one = l.filter(function (r) { return !(Number(r.many) > 1); }), many = l.filter(function (r) { return Number(r.many) > 1; }); if (!l.length) return null;
    var now = iso(today).slice(0, 7), last = l[0].date.slice(0, 7), end = iso(y.to).slice(0, 7), first = l[l.length - 1], out = [], m = iso(y.from).slice(0, 7), stop = last > now ? last : now; if (stop > end) stop = end;
    if (!many.length && first.date.slice(0, 7) > m) m = first.date.slice(0, 7);
    for (; m <= stop; m = nextMonth(m)) { var got = one.filter(function (r) { return r.date.slice(0, 7) === m; }); if (got.length) got.reverse().forEach(function (r) { out.unshift({ month: m, row: r }); }); else if (m < now) out.unshift({ month: m, row: null }); }
    var t = function (k) { return sum(l, function (r) { return r[k]; }); };
    return { list: out, together: many, missing: out.filter(function (x) { return !x.row; }).length, amount: t('amount'), tax: t('tax'), ni: t('ni') };
  }

  // ---- Running, swimming and steps ----
  function sum(l, f) { return l.reduce(function (x, r) { return x + (Number(f(r)) || 0); }, 0); }
  function monday(n) { return n - (weekday(n) + 6) % 7; }
  // Each sport is scored by itself, and needs both the number of sessions and the distance.
  function weeks(s, today, count) {
    var aim = { runs: Number(setting(s, 'runsAim')) || 0, runM: (Number(setting(s, 'runKmAim')) || 0) * 1000, swims: Number(setting(s, 'swimsAim')) || 0, swimM: Number(setting(s, 'swimMAim')) || 0 }, by = {};
    (s['Runs and Swims'] || []).forEach(function (r) { var d = num(r.date); if (d === null || d > today) return; d = monday(d); (by[d] = by[d] || []).push(r); });
    var one = function (a) {
      var l = by[a] || [], of = function (k) { return l.filter(function (r) { return r.kind === k; }); }, w = { from: a, runs: of('Run').length, runM: sum(of('Run'), function (r) { return r.metres; }), swims: of('Swim').length, swimM: sum(of('Swim'), function (r) { return r.metres; }) };
      w.run = !!(aim.runs || aim.runM) && w.runs >= aim.runs && w.runM >= aim.runM; w.swim = !!(aim.swims || aim.swimM) && w.swims >= aim.swims && w.swimM >= aim.swimM; return w;
    };
    var now = monday(today), list = [], i; for (i = (count || 12) - 1; i >= 0; i--) list.push(one(now - 7 * i));
    // This week only ever adds to a run of weeks. It can't end one until it's over.
    var row = function (k) { var n = one(now)[k] ? 1 : 0, a = now - 7; while (one(a)[k]) { n++; a -= 7; } return n; };
    return { aim: aim, list: list, inRow: { run: row('run'), swim: row('swim') }, hit: { run: list.filter(function (w) { return w.run; }).length, swim: list.filter(function (w) { return w.swim; }).length } };
  }
  // Steps for a year. Today isn't finished, so it isn't counted yet.
  function steps(s, today, year) {
    var a = num(year + '-01-01'), b = num(year + '-12-31'), aim = Number(setting(s, 'stepsAim')) || 0, l = (s.Daily || []).filter(function (r) { var d = num(r.date); return d !== null && d >= a && d <= b && d < today && Number(r.steps) > 0; });
    if (!l.length) return null;
    var tot = sum(l, function (r) { return r.steps; }), near = l.filter(function (r) { return num(r.date) >= today - 30; }), left = Math.max(0, b - Math.max(today, a) + 1), pace = near.length ? sum(near, function (r) { return r.steps; }) / near.length : tot / l.length;
    return { days: l.length, average: tot / l.length, aim: aim, left: left, heading: left ? (tot + pace * left) / (l.length + left) : tot / l.length, need: left && aim ? Math.max(0, (aim * (l.length + left) - tot) / left) : null };
  }
  function fitMonths(s, today, year) {
    var out = [], m = year + '-01', i;
    for (i = 0; i < 12; i++, m = nextMonth(m)) {
      if (num(m + '-01') > today) break;
      var hit = function (r) { return String(r.date).slice(0, 7) === m; }, l = (s['Runs and Swims'] || []).filter(hit).sort(function (x, y) { return x.date < y.date ? 1 : -1; }), d = (s.Daily || []).filter(hit);
      var run = l.filter(function (r) { return r.kind === 'Run'; }), swim = l.filter(function (r) { return r.kind === 'Swim'; }), avg = function (k) { var h = d.filter(function (r) { return Number(r[k]) > 0 && (k !== 'steps' || num(r.date) < today); }); return h.length ? sum(h, function (r) { return r[k]; }) / h.length : null; };
      out.push({ month: m, list: l, runs: run.length, runM: sum(run, function (r) { return r.metres; }), runS: sum(run, function (r) { return r.seconds; }), swims: swim.length, swimM: sum(swim, function (r) { return r.metres; }), swimS: sum(swim, function (r) { return r.seconds; }), steps: avg('steps'), sleep: avg('sleep'), rest: avg('rest'), vo2: avg('vo2') });
    }
    return out;
  }
  function segments(s) {
    return (s.Segments || []).map(function (g) {
      var l = (s['Segment Times'] || []).filter(function (t) { return t.segment === g.id && Number(t.seconds) > 0; }).sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; }), best = l.reduce(function (b, t) { return !b || Number(t.seconds) < Number(b.seconds) ? t : b; }, null);
      return { id: g.id, name: g.name, metres: Number(g.metres) || 0, count: l.length, best: best, last: l[l.length - 1] || null, list: l };
    });
  }

  // ---- Home: the tax year, the house, and tax already taken ----
  // In the UK the tax year runs from 6 April to 5 April. Elsewhere this uses the calendar year.
  function homeYear(s, n) {
    var y = +iso(n).slice(0, 4), uk = same(setting(s, 'home'), 'United Kingdom'); if (uk && n < num(y + '-04-06')) y--;
    return uk ? { year: y, from: num(y + '-04-06'), to: num(y + 1 + '-04-05'), name: y + ' to ' + (y + 1) } : { year: y, from: num(y + '-01-01'), to: num(y + '-12-31'), name: String(y) };
  }
  function within(l, y) { return (l || []).filter(function (r) { var d = num(r.date); return d !== null && d >= y.from && d <= y.to; }); }
  function house(s, y) {
    var l = within(s.House, y), by = {}; l.forEach(function (r) { by[r.kind] = (by[r.kind] || 0) + (Number(r.amount) || 0); });
    var rent = by.Rent || 0, held = by['Tax held back'] || 0, costs = sum(l.filter(function (r) { return r.kind !== 'Rent' && r.kind !== 'Tax held back'; }), function (r) { return r.amount; });
    return { list: l, by: by, rent: rent, held: held, costs: costs, left: rent - held - costs };
  }
  // The usual month, from the budget lines marked as part of the house. A month when everything has started.
  function housePlan(s, today) {
    var l = (s['Budget Lines'] || []).filter(isHouse); if (!l.length) return null;
    var m = l.reduce(function (x, r) { var f = String(r.from || '').slice(0, 7); return f > x ? f : x; }, iso(today).slice(0, 7)), day = num(m + '-01'), ids = l.map(function (x) { return x.id; });
    if (l.some(function (r) { return num(r.from) !== null && num(r.from) > day; })) m = nextMonth(m);
    var rows = plan(s, m).rows.filter(function (r) { return ids.indexOf(r.id) >= 0; }); return { month: m, rows: rows, total: sum(rows, function (r) { return r.home; }) };
  }
  function homeTax(s, y) {
    var h = house(s, y), l = within(s['Pay and Interest'], y), kinds = ['Pay', 'Pension', 'Savings interest', 'Dividends', 'Other'].map(function (k) { var m = l.filter(function (r) { return r.kind === k; }); return { name: k, count: m.length, amount: sum(m, function (r) { return r.amount; }), tax: sum(m, function (r) { return r.tax; }) }; });
    if (h.rent || h.held) kinds.splice(1, 0, { name: 'Rent', count: h.list.filter(function (r) { return r.kind === 'Rent'; }).length, amount: h.rent, tax: h.held });
    kinds = kinds.filter(function (k) { return k.count; });
    return { list: l, kinds: kinds, amount: sum(kinds, function (k) { return k.amount; }), tax: sum(kinds, function (k) { return k.tax; }) };
  }
  function worked(s, y) { return within(s['Days Worked'], y).length; }
  function keyDates(s, today, areas) {
    return (s['Key Dates'] || []).filter(function (r) { return num(r.date) !== null && (!areas || areas.indexOf(r.area) >= 0); }).map(function (r) { return { row: r, date: num(r.date), days: num(r.date) - today }; }).sort(function (a, b) { return a.date - b.date; });
  }
  // The same day next year. 29 February becomes the 28th.
  function yearOn(d) { var y = +d.slice(0, 4) + 1, n = num(y + d.slice(4)); return iso(n === null ? num(y + '-02-28') : n); }

  // ---- For the accountant: where somebody was each day between two dates ----
  function daysIn(s, id, a, b) {
    var p = person(s, id), ls = legs(s, id), by = {}, air = 0; for (var n = a; n <= b; n++) { var at = placeFrom(p.start, ls, n); if (at === null) air++; else by[at] = (by[at] || 0) + 1; }
    return { list: Object.keys(by).map(function (k) { return { country: k, days: by[k] }; }).sort(function (x, y) { return y.days - x.days; }), air: air, all: b - a + 1 };
  }

  // ---- Tax where you live ----
  function taxOn(rule, income, spouse) {
    var work = Math.min(income * rule.work, rule.workMost), own = rule.self, both = spouse ? rule.spouse : 0, taxed = Math.max(0, income - work - own - both), low = 0, tax = 0;
    rule.bands.forEach(function (b) { if (taxed > low) tax += (Math.min(taxed, b[0]) - low) * b[1]; low = b[0]; });
    return { income: income, work: work, self: own, spouse: both, taxed: taxed, tax: tax };
  }
  // The whole calendar year: what has been used so far, then what's expected for the rest of it.
  // Until three full months are in, the rest comes from the budget. After that it comes from the real daily figure.
  function taxYear(s, today) {
    var rule = rules(s).tax, p = lead(s); if (!rule || !p) return null;
    var first = setting(s, 'statementsFrom'), now = iso(today).slice(0, 7), y = now.slice(0, 4); if (first.slice(0, 4) > y) y = first.slice(0, 4);
    var a = num(y + '-01-01'), b = num(y + '-12-31'), ls = legs(s, p.id), live = setting(s, 'live'), days = 0, n;
    for (n = a; n <= b; n++) if (same(placeFrom(p.start, ls, n), live)) days++;
    var full = [], real = 0, on = 0, m = y + '-01', i;
    for (i = 0; i < 12; i++, m = nextMonth(m)) {
      if (m >= now || m < first || !hasSpending(s, m)) continue;
      var x = spend(s, m, today); if (!x.lines[0].known) continue;
      full.push(m); if (!x.there) continue;
      real += x.day; on += x.there;
    }
    var known = full.length >= 3 && on > 0, daily = known ? real / on : dailyBudget(s), dayLines = (s['Budget Lines'] || []).filter(function (l) { return l.per === 'Day'; }).map(function (l) { return l.id; });
    var so = 0, rest = 0;
    for (m = y + '-01', i = 0; i < 12; i++, m = nextMonth(m)) {
      var used = broughtIn(s, m); so += used;
      if (full.indexOf(m) >= 0) continue;
      var from = num(m + '-01'), will = daily * daysThere(s, from, from + monthDays(m) - 1);
      plan(s, m).rows.forEach(function (r) { if (r.where === 'Inside' && dayLines.indexOf(r.id) < 0) will += r.home * (Number(setting(s, 'rate')) || 1); });
      rest += Math.max(0, will - used);
    }
    var sp = yes(setting(s, 'spouse')), all = taxOn(rule, so + rest, sp);
    return Object.assign(all, { year: y, so: so, rest: rest, soTax: taxOn(rule, so, sp).tax, days: days, need: rule.days, resident: days >= rule.days, daily: daily, real: known, full: full.length, checked: rule.checked });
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
  // Tables that live in a file of their own are added by the part of the app that uses them.
  var MORE = {};
  function addTables(t) { Object.keys(t).forEach(function (k) { MORE[k] = t[k]; }); }
  function tableOf(t) { return TABLES[t] || MORE[t]; }
  function check(table, rows, s) {
    var t = tableOf(table), errs = [], seen = {};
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
        if (c.type === 'time' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) errs.push(name + ': “' + c.label + '” needs a time like 21:25.');
        if (c.type === 'number' && !isFinite(Number(v))) errs.push(name + ': “' + c.label + '” is not a number.');
        if (table === 'Cash' && c.key === 'amount' && !(Number(v) > 0)) errs.push(name + ': the amount needs to be above 0.');
        if (c.type === 'choice' && c.options.indexOf(v) < 0) errs.push(name + ': choose “' + c.label + '” from the list.');
        if (c.type === 'person' && ids.indexOf(v) < 0) errs.push(name + ': that person is not in the list.');
        if (c.type === 'people' && people(r).some(function (x) { return ids.indexOf(x) < 0; })) errs.push(name + ': someone on it is not in the list.');
      });
      if (table === 'Flights' && num(r.leave) !== null && num(r.arrive) !== null && num(r.arrive) < num(r.leave)) errs.push(name + ': it arrives before it leaves.');
      if ((table === 'Limits' || table === 'Budget Lines') && num(r.from) !== null && num(r.to) !== null && num(r.to) < num(r.from)) errs.push(name + ': the end is before the start.');
      if (table === 'Limits' && r.kind === 'No more than' && r.aim && Number(r.aim) > Number(r.days)) errs.push(name + ': your aim is more than the days allowed.');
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
    RULES: RULES, setting: setting, rules: rules, lead: lead, arrivals: arrivals, months: months, taxOn: taxOn, taxYear: taxYear, HOUSE: HOUSE, monday: monday, weeks: weeks, steps: steps, fitMonths: fitMonths, segments: segments, homeYear: homeYear, house: house, housePlan: housePlan, homeTax: homeTax, worked: worked, keyDates: keyDates, yearOn: yearOn, daysIn: daysIn, within: within, people: people, person: person, place: place, visits: visits, visitNow: visitNow, visaDates: visaDates, limits: limits, toConfirm: toConfirm, statements: statements, plan: plan, cash: cash, dailyBudget: dailyBudget, GROUPS: GROUPS, KINDS: KINDS, moves: moves, ledger: ledger, moneyIn: moneyIn, homeLine: homeLine, homeVariance: homeVariance, addTables: addTables, table: tableOf, variance: variance, whole: whole, DAY: DAY, takeHome: takeHome, houseMonth: houseMonth, flow: flow, debits: debits, payslips: payslips, remits: remits, newestFirst: newestFirst, sum: sum, plain: plainName, ownMoney: ownMoney, homeMoney: homeMoney, hasSpending: hasSpending, spend: spend, yearSoFar: yearSoFar, broughtIn: broughtIn, newRegular: newRegular, check: check };
})();
if (typeof module !== 'undefined') module.exports = Core;
