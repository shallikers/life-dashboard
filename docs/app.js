'use strict';
var VERSION = '0.8.1';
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

// Joining changes made on this device with changes made in the sheet.
// Pure functions: no Google, no screen. "base" is what both sides agreed on last time.
var Sync = (function () {
  var C = typeof Core !== 'undefined' ? Core : require('./core.js');
  var EPOCH = 25569; // what Google Sheets calls 1 January 1970

  function norm(table, r) { var o = {}; C.table(table).cols.forEach(function (c) { o[c.key] = r[c.key] == null ? '' : String(r[c.key]).trim(); }); return o; }
  function same(table, a, b) { if (!a || !b) return !a === !b; return JSON.stringify(norm(table, a)) === JSON.stringify(norm(table, b)); }
  function byId(rows) { var m = Object.create(null); (rows || []).forEach(function (r) { m[r.id] = r; }); return m; }

  // Row by row: whichever side changed wins. If both changed the same row differently, it is a clash and a person decides.
  function merge(table, base, mine, theirs) {
    var b = byId(base), m = byId(mine), t = byId(theirs), out = [], clashes = [];
    var pick = function (id) {
      if (same(table, m[id], t[id]) || same(table, m[id], b[id])) return t[id];
      if (same(table, t[id], b[id])) return m[id];
      clashes.push({ table: table, id: id, mine: m[id] || null, theirs: t[id] || null });
      return m[id];
    };
    (theirs || []).forEach(function (r) { var x = pick(r.id); if (x) out.push(x); });
    (mine || []).forEach(function (r) { if (!t[r.id]) { var x = pick(r.id); if (x) out.push(x); } });
    // Something both sides deleted, or one deleted and the other changed, has been handled above.
    return { rows: out, clashes: clashes };
  }
  function changes(table, base, mine) {
    var b = byId(base), m = byId(mine), n = 0;
    Object.keys(m).forEach(function (id) { if (!same(table, m[id], b[id])) n++; });
    Object.keys(b).forEach(function (id) { if (!m[id]) n++; });
    return n;
  }

  // The sheet's cells to rows. Columns are matched by heading, so they can be moved or added to.
  function fromCells(table, cells) {
    cells = cells || [];
    var cols = C.table(table).cols, heads = (cells[0] || []).map(function (x) { return String(x).trim(); }), at = cols.map(function (c) { return heads.indexOf(c.label); });
    if (!heads.length) return { rows: [], at: cols.map(function (_, i) { return i; }), blank: true, height: 0 };
    // Headings added by a newer version of the app are put in for you. Any other missing one is a mistake to fix by hand.
    var add = [], end = heads.length; at.forEach(function (x, i) { if (x < 0 && cols[i].late) { at[i] = end; add.push({ at: end++, label: cols[i].label }); } });
    at.forEach(function (x, i) { if (x < 0) throw new Error('The “' + table + '” tab has lost its “' + cols[i].label + '” heading. Put it back, then try again.'); });
    var rows = [], used = {}, fixed = false;
    cells.slice(1).forEach(function (line, n) {
      var r = {}, any = false;
      cols.forEach(function (c, i) {
        var v = line[at[i]];
        if (typeof v === 'number' && (c.type === 'date' || c.type === 'month' || c.type === 'auto')) v = C.iso(Math.floor(v) - EPOCH).slice(0, c.type === 'month' ? 7 : 10);
        // Google Sheets holds a time as part of a day, and people type 9:05 for 09:05.
        if (c.type === 'time' && typeof v === 'number') { v = Math.round((v - Math.floor(v)) * 1440) % 1440; v = ('0' + Math.floor(v / 60)).slice(-2) + ':' + ('0' + v % 60).slice(-2); }
        r[c.key] = v == null ? '' : String(v).trim();
        if (c.type === 'time') r[c.key] = r[c.key].replace(/^(\d):/, '0$1:').replace(/^(\d\d:\d\d):00$/, '$1');
        if (r[c.key]) any = true;
      });
      if (!any) return;
      if (!r.id || used[r.id]) { r.id = 'sheet' + (n + 2) + '-' + rows.length; fixed = true; }
      used[r.id] = 1; rows.push(r);
    });
    return { rows: rows, at: at, add: add, fixed: fixed, height: cells.length - 1 };
  }
  function letter(i) { var s = ''; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; }
  // Rows to cells, one column at a time, so extra columns in the sheet are left alone. Old rows underneath are emptied.
  function toCells(table, rows, at, height) {
    var high = Math.max(rows.length, height || 0), name = "'" + table + "'!";
    if (!high) return [];
    return C.table(table).cols.map(function (c, i) {
      var vals = []; for (var n = 0; n < high; n++) vals.push([rows[n] ? norm(table, rows[n])[c.key] : '']);
      return { range: name + letter(at[i]) + '2:' + letter(at[i]) + (high + 1), majorDimension: 'ROWS', values: vals };
    });
  }
  return { same: same, merge: merge, changes: changes, fromCells: fromCells, toCells: toCells, letter: letter };
})();
if (typeof module !== 'undefined') module.exports = Sync;

// The app's own registration with Google. These are public names, not secrets: Google only accepts them from this site's address.
// The key works on this site only, and only for the file chooser.
var CONFIG = { clientId: '229450142744-edmi3irsumajhvpre7qnl297f5jsl8mm.apps.googleusercontent.com', apiKey: 'AIzaSyBlWv3rzbm5Bc6el9FT6m4PDsOE6WOV9KA', project: '229450142744' };

// Talking to Google: signing in, choosing one sheet, reading and writing it.
// The only permission asked for is "drive.file": files the person picks or this app makes. The pass lasts about an hour and is never saved.
var Google = (function () {
  var SCOPE = 'https://www.googleapis.com/auth/drive.file', API = 'https://sheets.googleapis.com/v4/spreadsheets';
  var pass = null, ends = 0, asking = null, loads = {};

  function ready() { return !!(CONFIG.clientId && CONFIG.apiKey && CONFIG.project); }
  function signedIn() { return !!pass && Date.now() < ends; }
  function script(src) {
    return loads[src] = loads[src] || new Promise(function (ok, no) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = function () { delete loads[src]; no(new Error('Google couldn’t be reached. Check your connection.')); }; document.head.appendChild(s); });
  }
  // Fetched early, so the sign-in window opens straight from the tap and isn't blocked.
  function warm() { return ready() ? script('https://accounts.google.com/gsi/client') : Promise.resolve(); }
  function signIn(choose) {
    if (signedIn() && !choose) return Promise.resolve();
    if (asking) return asking;
    asking = warm().then(function () {
      return new Promise(function (ok, no) {
        var client = google.accounts.oauth2.initTokenClient({
          client_id: CONFIG.clientId, scope: SCOPE,
          callback: function (r) {
            if (r.error) return no(new Error('Google didn’t sign you in.'));
            if (!google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) return no(new Error('The box to let the app use your chosen sheet wasn’t ticked. Try again and tick it.'));
            pass = r.access_token; ends = Date.now() + (Number(r.expires_in) - 60) * 1000; ok();
          },
          error_callback: function (e) { no(new Error(e && e.type === 'popup_closed' ? 'The sign-in window was closed.' : 'The sign-in window was blocked. Allow pop-ups for this page and try again.')); }
        });
        client.requestAccessToken({ prompt: choose ? 'select_account' : '' });
      });
    });
    var done = function () { asking = null; }; asking.then(done, done);
    return asking;
  }
  function call(url, method, body) {
    return fetch(url, { method: method || 'GET', headers: Object.assign({ Authorization: 'Bearer ' + pass }, body ? { 'Content-Type': 'application/json' } : {}), body: body ? JSON.stringify(body) : undefined }).catch(function () { throw new Error('You’re offline, or Google couldn’t be reached.'); }).then(function (r) {
      if (r.ok) return r.json();
      if (r.status === 401) { pass = null; throw new Error('Google has signed you out. Tap to sign in again.'); }
      if (r.status === 403 || r.status === 404) throw new Error('This Google account can’t open that sheet. Choose the right account, or ask its owner to share it with you as an Editor.');
      if (r.status === 429) throw new Error('Google is busy. Try again in a minute.');
      throw new Error('Google reported a problem (' + r.status + '). Nothing was lost.');
    });
  }
  function at(id, rest) { return API + '/' + encodeURIComponent(id) + (rest || ''); }

  function pick(title) {
    return signIn().then(function () { return script('https://apis.google.com/js/api.js'); }).then(function () { return new Promise(function (ok) { gapi.load('picker', ok); }); }).then(function () {
      return new Promise(function (ok) {
        var P = google.picker, own = new P.DocsView(P.ViewId.SPREADSHEETS).setMode(P.DocsViewMode.LIST), shared = new P.DocsView(P.ViewId.SPREADSHEETS).setMode(P.DocsViewMode.LIST).setOwnedByMe(false).setLabel('Shared with me');
        new P.PickerBuilder().addView(own).addView(shared).setOAuthToken(pass).setDeveloperKey(CONFIG.apiKey).setAppId(CONFIG.project).setTitle(title || 'Choose your Life Dashboard sheet').setCallback(function (d) {
          if (d.action === P.Action.PICKED) ok({ id: d.docs[0].id, name: d.docs[0].name }); else if (d.action === P.Action.CANCEL) ok(null);
        }).build().setVisible(true);
      });
    });
  }
  function make(title) { return signIn().then(function () { return call(API, 'POST', { properties: { title: title || 'Life Dashboard' } }); }).then(function (r) { return { id: r.spreadsheetId, name: r.properties.title }; }); }

  // Reads every tab, making any that are missing. With must, a file without that tab is left alone.
  function read(id, names, must) {
    names = names || Object.keys(Core.TABLES); var tabs = {};
    var look = function () { return call(at(id, '?fields=' + encodeURIComponent('sheets.properties(sheetId,title,gridProperties)'))).then(function (r) { tabs = {}; r.sheets.forEach(function (s) { tabs[s.properties.title] = { id: s.properties.sheetId, rows: (s.properties.gridProperties || {}).rowCount || 0, cols: (s.properties.gridProperties || {}).columnCount || 0 }; }); }); };
    return look().then(function () {
      var gone = names.filter(function (n) { return !tabs[n]; });
      if (must && gone.indexOf(must) >= 0) throw new Error('That file isn’t the right one: it has no “' + must + '” tab. Nothing in it was changed.');
      if (!gone.length) return;
      return call(at(id, ':batchUpdate'), 'POST', { requests: gone.map(function (n) { return { addSheet: { properties: { title: n, gridProperties: { rowCount: 200, columnCount: Core.table(n).cols.length, frozenRowCount: 1 } } } }; }) }).then(look).then(function () {
        return call(at(id, '/values:batchUpdate'), 'POST', { valueInputOption: 'RAW', data: gone.map(function (n) { return { range: "'" + n + "'!A1", values: [Core.table(n).cols.map(function (c) { return c.label; })] }; }) });
      });
    }).then(function () {
      return call(at(id, '/values:batchGet?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER&' + names.map(function (n) { return 'ranges=' + encodeURIComponent("'" + n + "'"); }).join('&')));
    }).then(function (r) { var out = {}; names.forEach(function (n, i) { out[n] = Sync.fromCells(n, r.valueRanges[i].values); out[n].tab = tabs[n]; });
      // A newer version may keep something extra. Its column is added at the end of the tab.
      var heads = [], wide = []; names.forEach(function (n) { (out[n].add || []).forEach(function (h) { heads.push({ range: "'" + n + "'!" + Sync.letter(h.at) + '1', values: [[h.label]] }); }); var need = Math.max.apply(null, out[n].at) + 1; if (out[n].add && out[n].add.length && need > tabs[n].cols) wide.push({ appendDimension: { sheetId: tabs[n].id, dimension: 'COLUMNS', length: need - tabs[n].cols } }); });
      if (!heads.length) return out;
      return (wide.length ? call(at(id, ':batchUpdate'), 'POST', { requests: wide }) : Promise.resolve()).then(function () { return call(at(id, '/values:batchUpdate'), 'POST', { valueInputOption: 'RAW', data: heads }); }).then(function () { return out; });
    });
  }
  // Writes the given tabs. RAW keeps everything as plain text, so nothing typed can turn into a formula.
  function write(id, rows, seen) {
    var data = [], grow = [];
    Object.keys(rows).forEach(function (n) {
      var need = Math.max(rows[n].length, seen[n].height) + 1;
      if (need > seen[n].tab.rows) grow.push({ appendDimension: { sheetId: seen[n].tab.id, dimension: 'ROWS', length: need - seen[n].tab.rows + 50 } });
      data = data.concat(Sync.toCells(n, rows[n], seen[n].at, seen[n].height));
    });
    if (!data.length) return Promise.resolve();
    return (grow.length ? call(at(id, ':batchUpdate'), 'POST', { requests: grow }) : Promise.resolve()).then(function () { return call(at(id, '/values:batchUpdate'), 'POST', { valueInputOption: 'RAW', data: data }); });
  }
  return { ready: ready, warm: warm, signedIn: signedIn, signIn: signIn, pick: pick, make: make, read: read, write: write };
})();

// What you own and owe, and how long it lasts. Pure functions: no Google, no screen, no storage.
// It has tables of its own, kept in a file apart from the main sheet.
var Plan = (function () {
  var C = typeof Core !== 'undefined' ? Core : require('./core.js');
  var KINDS = ['Pension', 'ISA', 'Savings', 'House', 'Mortgage', 'Not counted'];
  var TABLES = {
    'Holdings': { one: 'thing you own or owe', cols: [
      { key: 'id', label: 'Id', type: 'id' },
      { key: 'name', label: 'What', type: 'text', need: true },
      { key: 'kind', label: 'Kind', type: 'choice', options: KINDS, need: true },
      { key: 'ask', label: 'Ask for an update', type: 'choice', options: ['Every quarter', 'No'] },
      { key: 'note', label: 'Note', type: 'text' }
    ] },
    'Values': { one: 'balance', cols: [
      { key: 'id', label: 'Id', type: 'id' },
      { key: 'holding', label: 'For', type: 'text', need: true },
      { key: 'date', label: 'Date', type: 'date', need: true },
      { key: 'amount', label: 'Amount', type: 'number', need: true }
    ] },
    'Funds': { one: 'fund', cols: [
      { key: 'id', label: 'Id', type: 'id' },
      { key: 'holding', label: 'For', type: 'text', need: true },
      { key: 'date', label: 'Date', type: 'date', need: true },
      { key: 'name', label: 'Fund', type: 'text', need: true },
      { key: 'paid', label: 'Put in', type: 'number' },
      { key: 'amount', label: 'Worth', type: 'number', need: true }
    ] },
    'Yearly Spending': { one: 'line of yearly spending', cols: [
      { key: 'id', label: 'Id', type: 'id' },
      { key: 'name', label: 'What', type: 'text', need: true },
      { key: 'amount', label: 'A year once retired', type: 'number', need: true },
      { key: 'note', label: 'How it’s worked out', type: 'text' }
    ] },
    'Plan': { one: 'plan setting', cols: [
      { key: 'id', label: 'Id', type: 'id' },
      { key: 'value', label: 'Value', type: 'text' }
    ] },
    'Assumptions': { one: 'assumption', cols: [
      { key: 'id', label: 'Id', type: 'id' },
      { key: 'name', label: 'What the plan assumes', type: 'text', need: true }
    ] }
  };
  if (C.addTables) C.addTables(TABLES);
  var FIELDS = [
    { key: 'born', label: 'Your date of birth', type: 'date', def: '' },
    { key: 'retire', label: 'Month you retire', type: 'month', def: '' },
    { key: 'liveTax', label: 'Tax a year where you live, once you use taxable money', type: 'number', def: '0' },
    { key: 'free', label: 'Share of pensions that is tax-free, %', type: 'number', def: '25' },
    { key: 'state', label: 'State Pension a year', type: 'number', def: '0' },
    { key: 'stateFrom', label: 'State Pension starts', type: 'month', def: '' },
    { key: 'stateRises', label: 'State Pension goes up each year', type: 'yesno', def: 'Yes' },
    { key: 'inflation', label: 'Inflation, %', type: 'number', def: '2.5' },
    { key: 'payIn', label: 'Into pensions a month now', type: 'number', def: '0' },
    { key: 'payUntil', label: 'Last month of that', type: 'month', def: '' },
    { key: 'payThen', label: 'Into pensions a month after that', type: 'number', def: '0' },
    { key: 'mortPay', label: 'Mortgage payment a month', type: 'number', def: '0' },
    { key: 'mortRate', label: 'Mortgage interest, %', type: 'number', def: '0' },
    { key: 'mortOver', label: 'Mortgage overpayment a year', type: 'number', def: '0' },
    { key: 'mortOverIn', label: 'Month of the overpayment, 1 to 12', type: 'number', def: '7' },
    { key: 'inherit', label: 'Possible inheritance', type: 'number', def: '0' },
    { key: 'inheritOn', label: 'When it might come', type: 'month', def: '' },
    { key: 'last', label: 'Plan up to age', type: 'number', def: '95' }
  ];
  function setting(v, k) { var r = (v.Plan || []).filter(function (x) { return x.id === k; })[0], f = FIELDS.filter(function (x) { return x.key === k; })[0]; return r && r.value !== '' && r.value != null ? r.value : f ? f.def : ''; }

  // ---- Balances ----
  function history(v, id) { return (v.Values || []).filter(function (r) { return r.holding === id; }).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; }); }
  function latest(v, id, on) { return history(v, id).filter(function (r) { return !on || r.date <= on; })[0] || null; }
  function totals(v, on) {
    var t = { Pension: 0, ISA: 0, Savings: 0, House: 0, Mortgage: 0 }, rows = (v.Holdings || []).map(function (x) { var l = latest(v, x.id, on), a = l ? Math.abs(Number(l.amount) || 0) : null; if (a && t[x.kind] != null) t[x.kind] += a; return { row: x, amount: a, date: l ? l.date : '' }; });
    t.liquid = t.Pension + t.ISA + t.Savings; t.all = t.liquid + t.House - t.Mortgage; t.rows = rows; return t;
  }
  // The last day of each month that has a balance in it, newest first.
  function past(v) {
    var seen = {}; (v.Values || []).forEach(function (r) { seen[String(r.date).slice(0, 7)] = 1; });
    return Object.keys(seen).sort().map(function (m) { return { month: m, t: totals(v, m + '-31') }; }).reverse();
  }

  // ---- Asking for updates: from the first day of each quarter. A balance from the two weeks before counts for it. ----
  function quarter(n) { var p = C.iso(n).split('-').map(Number); return C.num(p[0] + '-' + ('0' + (Math.floor((p[1] - 1) / 3) * 3 + 1)).slice(-2) + '-01'); }
  function nextQuarter(n) { return quarter(quarter(n) + 95); }
  function dueOn(v, id) { var l = latest(v, id); if (!l) return 0; var n = C.num(l.date), q = nextQuarter(n); return n >= q - 14 ? nextQuarter(q) : q; }
  function asks(v) { return (v.Holdings || []).filter(function (x) { return x.ask === 'Every quarter'; }); }
  function due(v, today) { return asks(v).filter(function (x) { return dueOn(v, x.id) <= today; }); }
  function nextDue(v) { var l = asks(v).map(function (x) { return dueOn(v, x.id); }); return l.length ? Math.min.apply(null, l) : null; }

  // ---- The years ahead, month by month, in today's money ----
  // Order of use once retired: the tax-free part of the pensions, then the ISA, the rest of the pensions, and any inheritance.
  // Savings and the house are left alone.
  function months(m) { return /^\d{4}-\d{2}/.test(m || '') ? +m.slice(0, 4) * 12 + (+m.slice(5, 7) - 1) : null; }
  function name(t) { return Math.floor(t / 12) + '-' + ('0' + (t % 12 + 1)).slice(-2); }
  // What savings have to cover in a year: the spending, less any money coming in, which is entered as a minus.
  function need(v) { return C.sum(v['Yearly Spending'] || [], function (r) { return Number(r.amount) || 0; }); }
  function ready(v) { return !!(setting(v, 'born') && setting(v, 'retire') && need(v) > 0); }
  function project(v, today, o) {
    o = o || {}; var now = totals(v), num = function (k) { return o[k] != null ? Number(o[k]) || 0 : Number(setting(v, k)) || 0; }, at = function (k) { return months(o[k] != null ? o[k] : setting(v, k)); };
    var g = Math.pow(1 + (o.growth || 0) / 100, 1 / 12), rise = 1 + num('inflation') / 100, retire = at('retire'), until = at('payUntil'), sfrom = at('stateFrom'), inhOn = at('inheritOn'), born = C.num(setting(v, 'born'));
    var age = function (t) { var n = C.num(name(t + 1) + '-01') - 1, b = C.iso(born).split('-').map(Number), d = C.iso(n).split('-').map(Number); return d[0] - b[0] - (d[1] < b[1] || d[1] === b[1] && d[2] < b[2] ? 1 : 0); };
    var pen = now.Pension, isa = now.ISA, cash = now.Savings, house = o.house != null ? Number(o.house) || 0 : now.House, mort = now.Mortgage, free = 0, taxed = 0, inh = 0, need_ = o.need != null ? Number(o.need) || 0 : need(v), start = months(C.iso(today)), T, x;
    var R = { list: [], end: null, freeEnd: null, isaEnd: null, cleared: null, pot: null, inherit: null, age: age };
    var push = function (t) { x = { month: name(t), age: age(t), pen: pen, free: free, taxed: taxed, isa: isa, cash: cash, inh: inh, house: Math.max(0, house - mort) }; x.all = pen + free + taxed + isa + cash + inh + x.house; R.list.push(x); };
    push(start);
    for (T = start + 1; age(T) <= num('last') && T < start + 1200; T++) {
      if (T % 12 === 3) push(T);
      pen *= g; free *= g; taxed *= g; isa *= g; inh *= g;
      if (T < retire) pen += until !== null && T <= until ? num('payIn') : num('payThen');
      if (mort > 0) { mort = mort * (1 + num('mortRate') / 1200) - num('mortPay'); if (T % 12 === num('mortOverIn') - 1) mort -= num('mortOver'); if (mort <= 0) { mort = 0; R.cleared = name(T); } }
      if (o.inheritance !== false && inhOn === T && num('inherit')) { inh += num('inherit'); R.inherit = name(T); }
      if (T === retire) { R.pot = pen; free = pen * num('free') / 100; taxed = pen - free; pen = 0; }
      if (T < retire) continue;
      var state = sfrom !== null && T >= sfrom ? num('state') / 12 / (C.yes(setting(v, 'stateRises')) ? 1 : Math.pow(rise, (T - sfrom) / 12)) : 0, gap = Math.max(0, need_ / 12 - state), full = gap, d;
      d = Math.min(free, gap); free -= d; gap -= d; if (!R.freeEnd && free < 1) R.freeEnd = name(T);
      d = Math.min(isa, gap); isa -= d; gap -= d; if (R.freeEnd && !R.isaEnd && isa < 1) R.isaEnd = name(T);
      if (gap > 0.5) { gap += num('liveTax') / 12 * gap / full; d = Math.min(taxed, gap); taxed -= d; gap -= d; d = Math.min(inh, gap); inh -= d; gap -= d; if (gap > 1 && !R.end) { R.end = name(T); R.endAge = age(T); } }
    }
    return R;
  }
  function blank() { var d = {}; Object.keys(TABLES).forEach(function (t) { d[t] = []; }); return d; }
  return { TABLES: TABLES, KINDS: KINDS, FIELDS: FIELDS, setting: setting, history: history, latest: latest, totals: totals, past: past, due: due, dueOn: dueOn, nextDue: nextDue, need: need, ready: ready, project: project, blank: blank, months: months, name: name };
})();
if (typeof module !== 'undefined') module.exports = Plan;

// Made-up people for trying the app. Dates move with today, so there is always something to see.
function demoData(today) {
  var d = function (n) { return Core.iso(today + n); }, m = d(0).slice(0, 7), last = Core.iso(Core.num(m + '-01') - 1).slice(0, 7), before = Core.iso(Core.num(last + '-01') - 1).slice(0, 7), y = +d(0).slice(0, 4);
  var CA = 'Canada', VN = 'Vietnam', JP = 'Japan', line = function (id, name, where, amount, currency, per) { return { id: id, name: name, where: where, amount: String(amount), currency: currency, per: per, from: '', to: '', part: '', group: id === 'b3' ? 'Bills' : id === 'b4' ? 'Health cover' : '' }; };
  return {
    Settings: [['home', CA], ['live', VN], ['first', d(-120)], ['homeMoney', 'CAD'], ['liveMoney', 'VND'], ['rate', '18500'], ['budget', 'Yes'], ['statementsFrom', before], ['warn', '14'], ['me', 'alex'], ['wealth', 'Yes'], ['fitness', 'Yes'], ['stepsAim', '9000'], ['runsAim', '2'], ['runKmAim', '10'], ['swimsAim', '1'], ['swimMAim', '1000']].map(function (x) { return { id: x[0], value: x[1] }; }),
    People: [{ id: 'alex', name: 'Alex', start: CA, stay: '90', leaveBy: '', report: 'No', reportBy: '', leaveFor: '', reportFor: '', extend: '', visaBy: '' }, { id: 'priya', name: 'Priya', start: CA, stay: '90', leaveBy: '', report: 'No', reportBy: '', leaveFor: '', reportFor: '', extend: '', visaBy: '' }],
    Checklist: [], House: [], 'Pay and Interest': [{ id: 'pay1', date: last + '-25', kind: 'Pay', amount: '4100', tax: '820', note: '', net: '3080', ni: '', nest: '200', basic: '4100', extra: '', allow: '', many: '' }], 'Days Worked': [], 'Key Dates': [],
    'Runs and Swims': (function () { var l = [], k = 0; for (var n = -100; n < 0; n++) { if ((n * 7 + 700) % 3 === 1 && n % 5) l.push({ id: 'r' + ++k, date: d(n), kind: 'Run', metres: String(4200 + (k * 737) % 3900), seconds: String(1500 + (k * 311) % 1300), heart: String(138 + k % 14) }); if (n % 7 === -3) l.push({ id: 'r' + ++k, date: d(n), kind: 'Swim', metres: String(700 + (k * 97) % 600), seconds: String(1500 + (k * 53) % 500), heart: '' }); } return l; })(),
    Segments: [{ id: 'river', name: 'River Loop', metres: '2100', start: '', end: '' }],
    'Segment Times': [[-60, 702], [-41, 688], [-22, 671], [-6, 683]].map(function (x, i) { return { id: 't' + i, segment: 'river', run: '', date: d(x[0]), seconds: String(x[1]) }; }),
    Daily: (function () { var l = []; for (var n = -100; n < 0; n++) l.push({ id: 'day' + d(n), date: d(n), steps: String(6500 + Math.abs(n * 1931) % 5200), sleep: (6.2 + Math.abs(n * 7) % 19 / 10).toFixed(1), rest: String(58 - Math.floor((n + 100) / 25)), vo2: String(41 + Math.floor((n + 100) / 50)) }); return l; })(),
    Limits: [{ id: 'l1', person: 'alex', country: CA, from: y + '-01-01', to: y + '-12-31', kind: 'No more than', days: '182', count: 'Every day' }, { id: 'l2', person: 'priya', country: VN, from: y + '-01-01', to: y + '-12-31', kind: 'At least', days: '30', count: 'Every day' }],
    Accounts: [{ id: 'maple', name: 'Maple Bank', owner: 'alex', where: 'Outside', currency: 'CAD', statements: 'Every month', due: '1' }, { id: 'lotus', name: 'Lotus Card', owner: '', where: 'Inside', currency: 'VND', statements: 'Every month', due: '1' }],
    'Budget Lines': [line('b1', 'Day to day', 'Inside', 900000, 'VND', 'Day'), line('b2', 'Flat', 'Inside', 14000000, 'VND', 'Month'), line('b3', 'Storage unit', 'Outside', 120, 'CAD', 'Month'), line('b4', 'Health cover', 'Outside', 2400, 'CAD', 'Year')],
    Flights: [
      { id: 'f1', leave: d(-60), arrive: d(-59), from: CA, to: VN, people: 'alex, priya', flight: 'MP 101', status: 'Caught it' },
      { id: 'f2', leave: d(-9), arrive: d(-9), from: VN, to: JP, people: 'priya', flight: 'MP 220', status: 'Caught it' },
      { id: 'f3', leave: d(-1), arrive: d(-1), from: JP, to: VN, people: 'priya', flight: 'MP 221', status: 'Booked' },
      { id: 'f4', leave: d(24), arrive: d(24), from: VN, to: JP, people: 'alex, priya', flight: 'MP 224', status: 'Booked', leaveAt: '09:40', leaveFrom: '1', arriveAt: '16:55', arriveTo: '3' },
      { id: 'f5', leave: d(38), arrive: d(38), from: JP, to: VN, people: 'alex, priya', flight: 'MP 225', status: 'Booked', leaveAt: '18:20', leaveFrom: '3', arriveAt: '22:10', arriveTo: '1' }],
    Statements: [{ id: 's1', account: 'maple', month: before, added: d(-30) }, { id: 's2', account: 'lotus', month: before, added: d(-30) }, { id: 's3', account: 'maple', month: last, added: d(-1) }],
    Spending: (function () {
      var i = 0, p = function (day, name, amt, group, kind, where, cur, acc) { return { id: 'p' + ++i, date: last + '-' + ('0' + day).slice(-2), name: name, amount: String(amt), currency: cur || 'VND', where: where || 'Inside', group: group, kind: kind || 'Everyday', account: acc || 'lotus' }; };
      return [p(2, 'Green Market', 820000, 'Food shopping'), p(5, 'Noodle House', 410000, 'Eating out'), p(6, 'City Cabs', 180000, 'Transport'), p(9, 'Green Market', 1150000, 'Food shopping'), p(11, 'Harbour Grill', 1320000, 'Eating out'), p(13, 'Corner Pharmacy', 260000, 'Health'), p(16, 'Green Market', 940000, 'Food shopping'), p(19, 'City Cabs', 210000, 'Transport'), p(23, 'Lantern Cafe', 530000, 'Eating out'), p(1, 'Flat', 14000000, 'Rent', 'Regular'), p(8, 'Office chair', 5200000, 'Home', 'One-off'), p(20, 'Metro Electronics', 3900000, 'Other', 'Ask me'), p(3, 'Storage unit', 120, 'Bills', 'Regular', 'Outside', 'CAD', 'maple'), p(14, 'Cloud Photos', 4.99, 'Fun', 'Everyday', 'Outside', 'CAD', 'maple')];
    })(),
    'Regular Payments': [{ id: 'r1', name: 'Storage unit', amount: '120', currency: 'CAD', per: 'Month', account: 'maple', status: 'Yes', seen: '', how: 'Direct Debit', starts: '', next: 'Stays' }, { id: 'r2', name: 'Example Insurance', amount: '24.50', currency: 'CAD', per: 'Month', account: 'maple', status: 'Ask me', seen: last + '-24' }],
    Cash: [{ id: 'c1', date: d(-30), amount: '6000000', account: 'lotus', spread: '' }, { id: 'c2', date: d(-18), amount: '6000000', account: 'lotus', spread: '' }, { id: 'c3', date: d(-7), amount: '6000000', account: 'lotus', spread: '' }]
  };
}
function demoWealth(today) {
  var d = function (n) { return Core.iso(today + n); }, y = +Core.iso(today).slice(0, 4), v = function (holding, date, amount) { return { id: holding + date, holding: holding, date: date, amount: String(amount) }; }, hold = function (id, name, kind, ask, note) { return { id: id, name: name, kind: kind, ask: ask || 'No', note: note || '' }; };
  return {
    Holdings: [hold('pen', 'Workplace pension', 'Pension', 'Every quarter'), hold('isa', 'Shares account', 'ISA', 'Every quarter'), hold('cash', 'Savings', 'Savings'), hold('home', 'House in Canada', 'House', 'No', 'Estimate'), hold('loan', 'Mortgage', 'Mortgage'), hold('biz', 'Company shares', 'Not counted')],
    Values: [v('pen', d(-95), 402000), v('isa', d(-95), 88000), v('cash', d(-95), 30000), v('home', d(-95), 500000), v('loan', d(-95), 64000), v('pen', d(-9), 410000), v('isa', d(-9), 91500), v('cash', d(-9), 31000), v('loan', d(-9), 61000)],
    Funds: [{ id: 'f1', holding: 'isa', date: d(-9), name: 'World shares', paid: '52000', amount: '66500' }, { id: 'f2', holding: 'isa', date: d(-9), name: 'Bonds', paid: '26000', amount: '25000' }],
    'Yearly Spending': [['rent', 'Flat', 21600, 'About 1,800 a month'], ['day', 'Day to day', 24000, 'About 2,000 a month'], ['health', 'Health cover', 4800, 'Likely to rise with age'], ['let', 'Rent from the house', -9000, 'After costs']].map(function (r) { return { id: r[0], name: r[1], amount: String(r[2]), note: r[3] }; }),
    Plan: [['born', (y - 58) + '-03-12'], ['retire', (y + 3) + '-04'], ['state', 9000], ['stateFrom', (y + 7) + '-04'], ['payIn', 1200], ['payUntil', (y + 1) + '-03'], ['payThen', 800], ['mortPay', 1500], ['mortRate', 4.5], ['inherit', 150000], ['inheritOn', (y + 10) + '-12'], ['liveTax', 3000]].map(function (r) { return { id: r[0], value: String(r[1]) }; }),
    Assumptions: [{ id: 'a1', name: 'The house is kept, and its value only keeps up with inflation' }]
  };
}
if (typeof module !== 'undefined') module.exports = demoData;

// The wealth page: its own store, its own Google file and its own lock.
// On this device everything is encrypted with a key made from the PIN. The PIN itself is never kept.
var Wealth = (function () {
  var KEY = 'life-dashboard-wealth', ROUNDS = 600000, IDLE = 3e5, AWAY = 6e4;
  var W = null, key = null, K = null, busy = false, err = '', note = '', open_ = '', growth = 0, withInh = true, sel = null, trial = {}, form = '', sure = '', clash = null, changing = false, saving = Promise.resolve(), timer = 0, left = 0, demo = false;
  var MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var h = function (v) { return K.h(v); }, p = function (v) { return (v < 0 ? '−' : '') + K.p0(Math.abs(v)); };

  // ---- Kept on this device ----
  function box() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }
  function putBox(b) { try { localStorage.setItem(KEY, JSON.stringify(b)); return true; } catch (e) { note = 'This browser won’t keep changes.'; return false; } }
  function b64(a) { var s = ''; new Uint8Array(a).forEach(function (x) { s += String.fromCharCode(x); }); return btoa(s); }
  function raw(s) { return Uint8Array.from(atob(s), function (c) { return c.charCodeAt(0); }); }
  function derive(pin, salt) {
    return crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey']).then(function (k) { return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salt, iterations: ROUNDS }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); });
  }
  // One save at a time, always of the newest details. The date of the next update is outside the lock, so the app can ask for it.
  function keep() {
    if (demo || !W || !key) return Promise.resolve();
    var k = key, b = box(); if (!b) return Promise.resolve();
    var text = JSON.stringify(W), n = Plan.nextDue(W.data), due = n === null ? '' : n ? Core.iso(n) : Core.iso(K.today());
    return saving = saving.then(function () { var iv = crypto.getRandomValues(new Uint8Array(12)); return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, k, new TextEncoder().encode(text)).then(function (x) { var now = box(); if (!now || now.salt !== b.salt) return; putBox(Object.assign(now, { iv: b64(iv), data: b64(x), due: due })); }); }).catch(function () { note = 'That couldn’t be saved on this device.'; K.draw(); });
  }
  function lock() { if (demo) return; W = null; key = null; open_ = ''; form = ''; trial = {}; clash = null; err = ''; note = ''; changing = false; if (K.showing()) K.draw(); }
  function wipe() { try { localStorage.removeItem(KEY); } catch (e) {} demo = false; W = null; key = null; err = ''; }
  function wait(b) { return Math.max(0, Math.ceil(((b && b.until || 0) - Date.now()) / 1000)); }
  function unlock(pin) {
    var b = box(); if (!b) return; if (wait(b)) { err = 'Too many tries. Wait ' + wait(b) + ' seconds.'; return K.draw(); }
    busy = true; K.draw();
    return derive(pin, raw(b.salt)).then(function (k) {
      return crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw(b.iv) }, k, raw(b.data)).then(function (x) {
        busy = false; key = k; W = JSON.parse(new TextDecoder().decode(x)); fill(); err = ''; var now = box(); delete now.tries; delete now.until; putBox(now); awake(); K.draw();
        if (W.sheet && (unsent() || Date.now() - (W.synced || 0) > 18e5)) sync(true);
      }, function () { busy = false; var now = box(); now.tries = (now.tries || 0) + 1; if (now.tries >= 5) now.until = Date.now() + 3e4 * Math.pow(2, Math.min(7, now.tries - 5)); putBox(now); err = 'That PIN isn’t right.' + (wait(now) ? ' Wait ' + wait(now) + ' seconds before trying again.' : ''); K.draw(); focus(); });
    });
  }
  function fill() { Object.keys(Plan.TABLES).forEach(function (t) { if (!Array.isArray(W.data[t])) W.data[t] = []; if (!Array.isArray(W.base[t])) W.base[t] = []; }); }
  function setPin(o) {
    err = !/^\d{4,12}$/.test(o.pin) ? 'Use 4 to 12 numbers for the PIN.' : o.pin !== o.again ? 'The two PINs don’t match.' : o.clue && o.clue.indexOf(o.pin) >= 0 ? 'The clue can’t have the PIN in it.' : '';
    if (err) return K.draw();
    busy = true; K.draw(); var salt = crypto.getRandomValues(new Uint8Array(16));
    return derive(o.pin, salt).then(function (k) { busy = false; key = k; if (!W) W = { data: Plan.blank(), base: Plan.blank(), sheet: null, synced: 0 }; changing = false; putBox({ v: 1, salt: b64(salt), clue: o.clue || '', due: '' }); awake(); return keep().then(K.draw); }).catch(function () { busy = false; err = 'This browser can’t lock the page, so nothing was kept.'; K.draw(); });
  }
  function focus() { var f = document.getElementById('w-pin'); if (f) f.focus(); }
  // Locks itself after five minutes without a tap, or a minute out of sight.
  function awake() { clearTimeout(timer); if (W && !demo) timer = setTimeout(function () { if (busy) awake(); else lock(); }, IDLE); }
  document.addEventListener('visibilitychange', function () { if (document.hidden) left = Date.now(); else if (W && !busy && left && Date.now() - left > AWAY) lock(); });
  document.addEventListener('pointerdown', awake); document.addEventListener('keydown', awake);

  // ---- Its own Google file ----
  function names() { return Object.keys(Plan.TABLES); }
  function unsent() { return W && W.sheet ? names().reduce(function (n, t) { return n + Sync.changes(t, W.base[t], W.data[t]); }, 0) : 0; }
  function copy(x) { return JSON.parse(JSON.stringify(x)); }
  function sync(quiet, side) {
    if (busy || !W || !W.sheet) return Promise.resolve();
    busy = true; note = ''; K.draw(); var mine = W, start = copy(W.data), id = W.sheet.id, seen;
    return Google.signIn().then(function () { return Google.read(id, names(), 'Holdings'); }).then(function (r) {
      seen = r; var out = {}, all = {}, found = [], bad = [];
      names().forEach(function (t) {
        var m = Sync.merge(t, mine.base[t], start[t], r[t].rows), rows = m.rows;
        // The person has already said which side to keep for anything changed in both.
        if (side === 'file') m.clashes.forEach(function (c) { rows = rows.filter(function (x) { return x.id !== c.id; }).concat(c.theirs || []); });
        if (!side) found = found.concat(m.clashes);
        all[t] = rows; if (r[t].fixed || Sync.changes(t, r[t].rows, rows)) out[t] = rows; bad = bad.concat(Core.check(t, rows));
      });
      if (found.length) { clash = found.length; return null; }
      if (bad.length) throw new Error(bad[0]);
      return Google.write(id, out, seen).then(function () { return all; });
    }).then(function (all) {
      busy = false; if (W !== mine) return;
      if (all) { clash = null; names().forEach(function (t) { W.data[t] = Sync.merge(t, start[t], W.data[t], all[t]).rows; W.base[t] = copy(all[t]); }); W.synced = Date.now(); }
      return keep().then(function () { if (!typing()) K.draw(); });
    }).catch(function (e) { busy = false; if (!quiet) note = e && e.message || 'Something went wrong. Nothing was lost.'; K.draw(); });
  }
  function typing() { var a = document.activeElement; return !!(a && a.closest && a.closest('[data-wf],[data-wt]')); }
  function connect(how) {
    note = ''; busy = true; var mine = W;
    return (how === 'make' ? Google.make('Life Dashboard Wealth') : Google.pick('Choose your wealth file')).then(function (f) {
      busy = false; if (!f || W !== mine) return K.draw();
      if (f.id === K.mainSheet()) { note = 'That’s your main Life Dashboard sheet. Choose the wealth file.'; return K.draw(); }
      busy = true; K.draw();
      // Looked at first, so a wrong file is never changed.
      return Google.read(f.id, names(), how === 'make' ? '' : 'Holdings').then(function () { busy = false; W.sheet = f; W.base = Plan.blank(); return sync(); });
    }).catch(function (e) { busy = false; note = e && e.message || 'That didn’t work. Nothing was lost.'; K.draw(); });
  }
  function put(t, rows) { var bad = Core.check(t, rows); if (bad.length) { err = bad[0]; K.draw(); return false; } err = ''; W.data[t] = rows; keep(); if (W.sheet && Google.signedIn()) sync(true); return true; }
  function newId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  // ---- The page ----
  function mm(m) { return m ? MON[+m.slice(5, 7) - 1] + ' ' + m.slice(0, 4) : ''; }
  function when(d) { var a = d.split('-').map(Number); return a[2] + '\u00a0' + MON[a[1] - 1].slice(0, 3) + (Math.abs(Core.num(d) - K.today()) > 300 ? '\u00a0' + a[0] : ''); }
  function button(w, t, cls, more) { return '<button type="button" data-w="' + w + '"' + (cls ? ' class="' + cls + '"' : '') + (more || '') + '>' + t + '</button>'; }
  function field(n, l, v, type, more) { return '<label>' + h(l) + '<input name="' + n + '" value="' + h(v == null ? '' : v) + '"' + (type === 'date' ? ' type="date"' : type === 'month' ? ' type="month"' : type === 'number' ? ' inputmode="decimal"' : type === 'pin' ? ' type="password" inputmode="numeric" autocomplete="off"' : '') + ' ' + (more || '') + '></label>'; }
  function pick(n, l, v, opts) { return '<label>' + h(l) + '<select name="' + n + '">' + opts.map(function (x) { return '<option' + (x === v ? ' selected' : '') + '>' + h(x) + '</option>'; }).join('') + '</select></label>'; }
  function wrong() { return (err ? '<div class="err" role="alert"><p>' + h(err) + '</p></div>' : ''); }
  function head() { return '<div class="row" style="justify-content:space-between"><h1>Wealth</h1>' + (W && !demo ? button('lock', 'Lock') : '') + '</div>' + (W ? '<div class="notes">All in today’s money, so inflation is already taken off.</div>' : ''); }
  function pinForm() {
    return '<section class="pinbox"><h2>' + (changing ? 'Change the PIN' : 'Set a PIN for this page') + '</h2><p>It locks this page on this device. It locks again after five minutes, or when you leave the app.</p><form data-wf="set" novalidate>' + wrong() + field('pin', 'PIN, 4 to 12 numbers', '', 'pin', 'id="w-pin" maxlength="12"') + field('again', 'The same PIN again', '', 'pin', 'maxlength="12"') + field('clue', 'A clue, in case you forget it', '', 'text', 'maxlength="60" autocomplete="off"') + '<small>Anyone who picks up this device can see the clue.</small><div class="row"><button class="main"' + (busy ? ' disabled' : '') + '>' + (busy ? 'One moment…' : 'Set the PIN') + '</button>' + (changing ? button('cancel', 'Cancel') : '') + '</div></form></section>';
  }
  function locked() {
    var b = box();
    return '<section class="pinbox"><h2>Enter your PIN</h2><form data-wf="open" novalidate>' + wrong() + field('pin', 'PIN', '', 'pin', 'id="w-pin" maxlength="12"' + (busy ? ' disabled' : '')) + (b.clue ? '<p class="soft">Clue: ' + h(b.clue) + '</p>' : '') + '<div class="row"><button class="main"' + (busy ? ' disabled' : '') + '>' + (busy ? 'Opening…' : 'Open') + '</button>' + button('forgot', sure === 'forgot' ? 'Tap again to remove it from this device' : 'Forgotten it?', 'plain') + '</div>' + (sure === 'forgot' ? '<p class="soft">This removes the wealth details from this device, so you can set a new PIN and choose your file again. Your Google file isn’t touched. Anything not yet sent to it is lost.</p>' : '') + '</form></section>';
  }
  function message() {
    return (note ? '<div class="err" role="alert"><p>' + h(note) + '</p></div>' : '') + (clash ? '<section><h2>Changed in two places</h2><p>' + (clash === 1 ? 'One thing was' : clash + ' things were') + ' changed here and in your wealth file. Which should I keep?</p><div class="row">' + button('mine', 'Keep this device’s') + button('file', 'Keep the file’s') + '</div></section>' : '');
  }
  function page() {
    if (!demo && !(window.crypto && crypto.subtle)) return '<section><p>This browser can’t lock the page, so it won’t show it.</p></section>';
    if (!W) return box() && box().data ? locked() : pinForm();
    if (changing) return pinForm();
    if (!W.data.Holdings.length) return message() + (W.sheet ? '' : '<section><h2>Your wealth file</h2><p>These figures are kept in a Google Sheet of their own, apart from the rest.</p><div class="row">' + (Google.ready() ? button('pick', busy ? 'Opening Google…' : 'Choose my wealth file', 'main') + button('make', 'Make a new one for me') : '') + '</div></section>') + addForm();
    var t = Plan.totals(W.data), ok = Plan.ready(W.data);
    return message() + askFor() + '<div class="pair">' + have(t) + (ok ? long_() : '<section><h2>How long the money lasts</h2><p class="soft">Fill in your plan below to see this.</p></section>') + '</div>' + past() +
      (ok ? '<section><h2>Your wealth each April, to age ' + h(Plan.setting(W.data, 'last')) + '</h2><div class="ctl"><div>Growth above inflation<div class="pick">' + [0, 2, 4].map(function (g) { return '<button data-w="grow" data-v="' + g + '" aria-pressed="' + (g === growth) + '">' + (g ? g + '%' : 'None') + '</button>'; }).join('') + '</div></div>' + (Number(Plan.setting(W.data, 'inherit')) ? '<div>Inheritance<div class="pick"><button data-w="inh" data-v="1" aria-pressed="' + withInh + '">With it</button><button data-w="inh" data-v="" aria-pressed="' + !withInh + '">Without it</button></div></div>' : '') + '</div><div id="w-chart">' + chart() + '</div></section><hr><div class="pair"><div class="stack"><section><h2>Your plan, step by step</h2><div id="w-steps">' + steps() + '</div></section>' + assumed() + '</div><div class="stack">' + spending() + tryOut() + '</div></div>' : '<hr>' + spending() + assumed()) + planForm() + (ok ? '<section><details><summary>Year by year</summary><div id="w-years">' + years() + '</div></details></section>' : '') + keeping();
  }
  function opts(o) { return Object.assign({ growth: growth, inheritance: withInh }, trial, o || {}); }
  function run(o) { return Plan.project(W.data, K.today(), opts(o)); }

  function askFor() {
    var l = Plan.due(W.data, K.today()); if (!l.length) return '';
    return '<section class="ask"><h2>Time to update your pensions and ISA</h2><p>Send Claude a screenshot of each, or type them in here.</p><form data-wf="due" novalidate>' + wrong() + '<div class="flds">' + l.map(function (x) { var v = Plan.latest(W.data, x.id); return field(x.id, x.name + (v ? ', last ' + p(Number(v.amount)) : ''), '', 'number'); }).join('') + '</div><div class="row"><button class="main">Save</button></div></form></section>';
  }
  function have(t) {
    var part = function (x) {
      var r = x.row, v = x.amount, tag = r.kind === 'Not counted' ? K.tg('Not counted') : r.note ? K.tg(r.note) : '', on = open_ === r.id, line = { cls: on ? 'cur' : '', c: ['<button class="cell" data-w="see" data-id="' + h(r.id) + '" aria-expanded="' + on + '">' + h(r.name) + '</button>' + tag, x.date ? when(x.date) : '', v === null ? '–' : (r.kind === 'Mortgage' ? '−' : '') + p(v)] };
      return on ? [line, '<tr><td colspan="3" class="formcell">' + detail(r) + '</td></tr>'] : [line];
    };
    var a = t.rows.filter(function (x) { return ['Pension', 'ISA', 'Savings'].indexOf(x.row.kind) >= 0; }), b = t.rows.filter(function (x) { return a.indexOf(x) < 0; }), join = function (l) { return l.map(part).reduce(function (q, x) { return q.concat(x); }, []); };
    return '<section id="w-have"><h2>What you have today</h2>' + K.tb(['What', '#Checked', '#Amount'], join(a).concat(a.length && b.length ? [{ cls: 'sum', c: ['Pensions and savings', '', p(t.liquid)] }] : [], join(b)), ['Total wealth', '', p(t.all)]) + '<p class="soft" style="font-size:14px">Tap a line to update it or see what’s behind it.</p>' + (form === 'add' ? addForm() : '<div>' + button('add', 'Add something') + '</div>') + '</section>';
  }
  function detail(r) {
    var l = Plan.history(W.data, r.id), f = W.data.Funds.filter(function (x) { return x.holding === r.id; }), last = f.reduce(function (m, x) { return x.date > m ? x.date : m; }, ''), up = function (v) { return '<span class="' + (v < 0 ? 'over' : 'under') + '">' + (v < 0 ? '−' : '+') + K.p0(Math.abs(v)) + '</span>'; }; f = f.filter(function (x) { return x.date === last; });
    var S = function (k) { return Core.sum(f, function (x) { return Number(x[k]) || 0; }); };
    return '<form data-wf="value" data-id="' + h(r.id) + '" novalidate>' + wrong() + '<div class="flds">' + field('amount', 'New amount', '', 'number') + field('date', 'Date', Core.iso(K.today()), 'date') + '</div><div class="row"><button class="main">Save</button>' + button('see', 'Close', '', ' data-id=""') + button('gone', sure === r.id ? 'Tap again to remove it' : 'Remove', 'plain', ' data-id="' + h(r.id) + '"') + '</div></form>' +
      (f.length ? K.tb(['Fund, ' + when(last), '#Put in', '#Worth', '#Return'], f.map(function (x) { return [h(x.name), p(Number(x.paid) || 0), p(Number(x.amount)), up(Number(x.amount) - (Number(x.paid) || 0))]; }), ['Total', p(S('paid')), p(S('amount')), up(S('amount') - S('paid'))]) : '') +
      (l.length > 1 ? K.tb(['Earlier balances', '#Amount', '#Change'], l.map(function (x, i) { var was = l[i + 1]; return [when(x.date), p(Number(x.amount)), was ? up(Number(x.amount) - Number(was.amount)) : '–']; })) : '');
  }
  function addForm() { return '<section><h2>Add something you own or owe</h2><form data-wf="add" novalidate>' + wrong() + '<div class="flds">' + field('name', 'What', '') + pick('kind', 'Kind', 'Pension', Plan.KINDS) + field('amount', 'Amount now', '', 'number') + field('date', 'Date', Core.iso(K.today()), 'date') + pick('ask', 'Ask for an update', 'Every quarter', ['Every quarter', 'No']) + '</div><div class="row"><button class="main">Save</button>' + button('cancel', 'Cancel') + '</div></form></section>'; }
  function past() {
    var l = Plan.past(W.data); if (l.length < 2) return '';
    return '<section><h2>How it has changed</h2>' + K.tb(['Month', '#Pensions', '#ISA', '>#Savings', '>#House, less the mortgage', '#Total', '#Change'], l.map(function (x, i) { var was = l[i + 1], d = was ? x.t.all - was.t.all : 0; return [MON[+x.month.slice(5) - 1].slice(0, 3) + ' ' + x.month.slice(0, 4), p(x.t.Pension), p(x.t.ISA), p(x.t.Savings), p(x.t.House - x.t.Mortgage), p(x.t.all), was ? '<span class="' + (d < 0 ? 'over' : 'under') + '">' + (d < 0 ? '−' : '+') + K.p0(Math.abs(d)) + '</span>' : '–']; })) + '</section>';
  }
  function ends(r) { return r.end ? 'Age ' + r.endAge : 'Past ' + Plan.setting(W.data, 'last'); }
  function long_() {
    var i = Number(Plan.setting(W.data, 'inherit')), c = function (g, w) { return '<button class="cell" data-w="both" data-v="' + g + '" data-i="' + (w ? 1 : '') + '"' + (g === growth && (!i || w === withInh) ? ' aria-pressed="true"' : '') + '>' + ends(run({ growth: g, inheritance: w })) + '</button>'; };
    return '<section id="w-long"><h2>How long the money lasts</h2>' + K.tb(i ? ['Growth above inflation', '#Without the inheritance', '#With it'] : ['Growth above inflation', '#Lasts until'], [0, 2, 4].map(function (g) { return [g ? g + '% a year' : 'None'].concat(i ? [c(g, false), c(g, true)] : [c(g, false)]); })) + '<p class="soft" style="font-size:14px">Tap one to see it in the chart. The house and savings aren’t used in any of these.</p></section>';
  }
  var BITS = [['house', 'House, less the mortgage', '#aab7bf'], ['cash', 'Savings', '#6a4ce2'], ['pen', 'Pensions', '#257de0'], ['taxed', 'Pensions, taxable part', '#257de0'], ['free', 'Pensions, tax-free part', '#00b894'], ['isa', 'ISA', '#f2a600'], ['inh', 'Inheritance', '#f47230']];
  function chart() {
    var R = run(), l = R.list, hi = Math.max.apply(null, l.map(function (x) { return x.all; }).concat(1)), at = function (m) { var n = Plan.months(m); for (var i = 0; i < l.length; i++) if (Plan.months(l[i].month) >= n) return i; return -1; }, small = innerWidth < 761;
    var bars = l.map(function (x, i) { var y = 0; return '<button data-w="year" data-v="' + i + '" class="' + (sel === i ? 'on' : '') + '" aria-label="' + h(tell(x, i)) + '">' + BITS.map(function (b) { var v = x[b[0]] / hi * 100, o = v > 0.05 ? '<i style="bottom:' + y.toFixed(2) + '%;height:' + v.toFixed(2) + '%;background:' + b[2] + '"></i>' : ''; y += v; return o; }).join('') + '</button>'; }).join('');
    var marks = [[Plan.setting(W.data, 'retire'), 'Retire'], [Number(Plan.setting(W.data, 'state')) ? Plan.setting(W.data, 'stateFrom') : '', small ? '' : 'State Pension'], [R.inherit, 'Inheritance'], [R.end, 'Runs out']].filter(function (m) { return m[0] && at(m[0]) > 0; }).map(function (m) { return [(at(m[0]) / l.length * 100).toFixed(2), m[1]]; });
    return '<div class="evs">' + marks.map(function (m) { return '<span style="left:' + m[0] + '%">' + m[1] + '</span>'; }).join('') + '</div><div class="wc">' + bars + marks.map(function (m) { return '<div class="ev" style="left:' + m[0] + '%"></div>'; }).join('') + '</div><div class="wx">' + l.map(function (x, i) { return i && +x.month.slice(0, 4) % 5 === 0 ? '<span style="left:' + ((i + 0.5) / l.length * 100).toFixed(2) + '%">' + x.month.slice(0, 4) + '<br>' + x.age + '</span>' : ''; }).join('') + '</div><div class="key">' + BITS.filter(function (b) { return b[0] !== 'taxed' && l.some(function (x) { return x[b[0]] > 0; }); }).map(function (b) { return '<span><i style="background:' + b[2] + '"></i>' + b[1] + '</span>'; }).join('') + '</div><p class="soft" id="w-tip" aria-live="polite">' + h(tell(l[sel] || l[0], l[sel] ? sel : 0)) + '</p>';
  }
  function tell(x, i) { return (i ? mm(x.month) : 'Today') + ', age ' + x.age + ': ' + p(x.all) + ' in all. ' + BITS.filter(function (b) { return x[b[0]] >= 1; }).map(function (b) { return b[1] + ' ' + p(x[b[0]]); }).join('. ') + '.'; }
  function steps() {
    var R = run(), g = function (k) { return Plan.setting(W.data, k); }, n = function (k) { return Number(g(k)) || 0; }, l = [], add = function (m, a, b, from) { if (m) l.push([m, (from ? 'From ' : '') + mm(m), a, b || '']); };
    if (n('payIn') !== n('payThen')) add(g('payUntil'), 'Last month of paying ' + p(n('payIn')) + ' a month into pensions. After that it’s', p(n('payThen')) + ' a month');
    add(R.cleared, 'Mortgage cleared' + (n('mortOver') ? ', with ' + p(n('mortOver')) + ' off it each ' + MON[n('mortOverIn') - 1] : ''), p(0) + ' owed');
    add(g('retire'), 'You retire at ' + R.age(Plan.months(g('retire'))) + '. Pensions by then', p(R.pot || 0));
    if (n('free')) add(g('retire'), 'The tax-free part is used first' + (R.freeEnd ? ', until ' + mm(R.freeEnd) : ''), p((R.pot || 0) * n('free') / 100), true);
    if (R.freeEnd && W.data.Holdings.some(function (x) { return x.kind === 'ISA'; })) add(R.freeEnd, 'Then the ISA' + (R.isaEnd ? ', until ' + mm(R.isaEnd) : ''), '', true);
    if (n('state')) add(g('stateFrom'), 'State Pension starts, at ' + R.age(Plan.months(g('stateFrom'))) + (Core.yes(g('stateRises')) ? '' : '. It doesn’t go up each year'), p(n('state')) + ' a year');
    if (R.inherit) add(R.inherit, 'Inheritance, not certain', p(trial.inherit != null ? trial.inherit : n('inherit')));
    if (R.isaEnd) add(R.isaEnd, 'The taxable part of the pensions' + (R.inherit ? ', then the inheritance' : '') + (n('liveTax') ? '. Tax where you live is added' : ''), n('liveTax') ? p(n('liveTax')) + ' a year' : '', true);
    l = l.map(function (x, i) { return [x, i]; }).sort(function (a, b) { return a[0][0] < b[0][0] ? -1 : a[0][0] > b[0][0] ? 1 : a[1] - b[1]; }).map(function (x) { return x[0]; });
    l.push(R.end ? ['', mm(R.end), 'The money runs out. The house and savings are still there', 'Age ' + R.endAge] : ['', 'Past ' + g('last'), 'There’s still money left', '']);
    return K.tb(['When', 'What happens', '#'], l.map(function (x) { return [x[1], h(x[2]), x[3]]; }));
  }
  function spending() {
    var l = W.data['Yearly Spending'], out = l.filter(function (r) { return Number(r.amount) >= 0; }), in_ = l.filter(function (r) { return Number(r.amount) < 0; }), row = function (r) {
      if (form === 'spend-' + r.id) return '<tr><td colspan="2" class="formcell">' + spendForm(r) + '</td></tr>';
      return ['<button class="cell" data-w="spend" data-id="' + h(r.id) + '">' + h(r.name) + '</button>' + (r.note ? '<small class="all">' + h(r.note) + '</small>' : ''), p(Number(r.amount))]; };
    return '<section id="w-spend"><h2>What you’ll spend a year, once retired</h2>' + (l.length ? K.tb(['In today’s prices', '#A year'], out.map(row).concat(in_.length ? [{ cls: 'sum', c: ['Spending', p(Core.sum(out, function (r) { return Number(r.amount); }))] }] : [], in_.map(row)), ['Needed from savings', p(Plan.need(W.data))]) : '') + '<p class="soft" style="font-size:14px">Tap a line to change it. The chart follows.</p>' + (form === 'spend-new' ? spendForm({ id: 'new' }) : '<div>' + button('spend', 'Add a line', '', ' data-id="new"') + '</div>') + '</section>';
  }
  function spendForm(r) { return '<form data-wf="spend" data-id="' + h(r.id) + '" novalidate>' + wrong() + '<div class="flds">' + field('name', 'What', r.name) + field('amount', 'A year, with a minus for money coming in', r.amount, 'text', 'inputmode="text"') + field('note', 'How it’s worked out', r.note) + '</div><div class="row"><button class="main">Save</button>' + button('cancel', 'Cancel') + (r.id === 'new' ? '' : button('unspend', sure === r.id ? 'Tap again to delete it' : 'Delete', 'plain', ' data-id="' + h(r.id) + '"')) + '</div></form>'; }
  function tryOut() {
    var t = Plan.totals(W.data), g = function (k) { return Plan.setting(W.data, k); }, v = function (k, d) { return trial[k] != null ? trial[k] : d; }, inh = Number(g('inherit')), f = function (k, l, x, type) { return '<label>' + l + '<input data-wt="' + k + '" ' + (type === 'month' ? 'type="month"' : 'inputmode="decimal"') + ' value="' + h(x) + '"></label>'; }, big = function (x) { return type_(x); }, type_ = function (x) { return Math.round(Number(x) || 0).toLocaleString('en-GB'); };
    return '<section><h2>Try different figures</h2><div class="flds">' + f('need', 'Needed a year from savings', big(v('need', Plan.need(W.data)))) + (t.House ? f('house', 'House value', big(v('house', t.House))) : '') + f('retire', 'Month you retire', v('retire', g('retire')), 'month') + (inh ? f('inherit', 'Inheritance', big(v('inherit', inh))) + f('inheritOn', 'When it might come', v('inheritOn', g('inheritOn')), 'month') : '') + '</div><p class="soft" style="font-size:14px">These only change this page while you look. Your saved plan stays as it is.</p><div>' + button('reset', 'Put them back') + '</div></section>';
  }
  function assumed() { var l = W.data.Assumptions; return l.length ? '<section><h2>What the plan assumes</h2>' + K.tb(['', ''].slice(0, 1), l.map(function (r) { return '<tr><td>' + h(r.name) + '</td></tr>'; })) + '<p class="soft" style="font-size:14px">This is an estimate to plan with, not financial advice.</p></section>' : ''; }
  function planForm() {
    if (form !== 'plan') return '<div>' + button('plan', 'Change the plan’s dates and figures') + '</div>';
    return '<section id="w-plan"><h2>Your plan’s dates and figures</h2><form data-wf="plan" novalidate>' + wrong() + '<div class="flds">' + Plan.FIELDS.map(function (f) { var v = Plan.setting(W.data, f.key); return f.type === 'yesno' ? pick(f.key, f.label, Core.yes(v) ? 'Yes' : 'No', ['Yes', 'No']) : field(f.key, f.label, v, f.type); }).join('') + '</div><div class="row"><button class="main">Save</button>' + button('cancel', 'Cancel') + '</div></form></section>';
  }
  function years() {
    var k = function (v) { return v >= 1e6 ? K.p0(1).replace('1', (v / 1e6).toFixed(2)) + 'm' : p(v / 1000) + 'k'; }, l = run().list.slice(1), inh = l.some(function (x) { return x.inh > 0; });
    return K.tb(['April', '#Age', '#Pensions', '#ISA'].concat(inh ? ['#Inheritance'] : [], ['>#House and savings', '#Total']), l.map(function (x) { return [x.month.slice(0, 4), x.age, k(x.pen + x.free + x.taxed), k(x.isa)].concat(inh ? [k(x.inh)] : [], [k(x.house + x.cash), k(x.all)]); }));
  }
  function keeping() {
    if (demo) return ''; var n = unsent(), d = W.synced ? new Date(W.synced) : null, t = busy ? 'Checking your wealth file…' : !W.sheet ? 'Only on this device, locked with your PIN.' : n ? (n === 1 ? '1 change' : n + ' changes') + ' not sent to your wealth file yet.' : d ? 'Matched your wealth file at ' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2) + (d.toDateString() === new Date().toDateString() ? '' : ' on ' + d.getDate() + ' ' + MON[d.getMonth()]) + '.' : 'Not checked with your wealth file yet.';
    return '<section><h2>Where this is kept</h2><p class="soft" id="w-line">' + t + '</p><div class="row">' + (W.sheet ? button('sync', n ? 'Send now' : 'Check now') + '<a href="https://docs.google.com/spreadsheets/d/' + encodeURIComponent(W.sheet.id) + '" target="_blank" rel="noopener">Open the file</a>' : Google.ready() ? button('pick', 'Choose my wealth file') + button('make', 'Make a new one for me') : '') + button('newpin', 'Change the PIN') + '</div></section>';
  }

  // ---- Taps ----
  function redraw(ids) { ids.forEach(function (x) { var e = document.getElementById(x[0]); if (e) e.innerHTML = x[1](); }); var l = document.getElementById('w-long'); if (l) l.outerHTML = long_(); }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-w]'); if (!b || !K) return; var d = b.dataset, w = d.w, was = sure; sure = '';
    if (w === 'forgot') { if (was !== 'forgot') sure = 'forgot'; else wipe(); return K.draw(); }
    if (w === 'cancel') { form = ''; err = ''; changing = false; return K.draw(); }
    if (!W) return;
    if (w === 'lock') return lock();
    if (w === 'grow') growth = +d.v; else if (w === 'inh') withInh = !!d.v; else if (w === 'both') { growth = +d.v; if (Number(Plan.setting(W.data, 'inherit'))) withInh = !!d.i; }
    else if (w === 'year') { sel = +d.v; var c = document.getElementById('w-chart'); if (c) c.innerHTML = chart(); return; }
    else if (w === 'see') { open_ = open_ === d.id ? '' : d.id; err = ''; form = ''; } else if (w === 'add' || w === 'plan') { form = w; err = ''; open_ = ''; } else if (w === 'spend') { form = 'spend-' + d.id; err = ''; open_ = ''; }
    else if (w === 'reset') trial = {}; else if (w === 'newpin') { changing = true; err = ''; }
    else if (w === 'pick' || w === 'make') return connect(w); else if (w === 'sync') return sync(); else if (w === 'mine' || w === 'file') { clash = null; return sync(false, w); }
    else if (w === 'gone') { if (was !== d.id) sure = d.id; else { open_ = ''; ['Values', 'Funds'].forEach(function (t) { W.data[t] = W.data[t].filter(function (r) { return r.holding !== d.id; }); }); put('Holdings', W.data.Holdings.filter(function (r) { return r.id !== d.id; })); } }
    else if (w === 'unspend') { if (was !== d.id) sure = d.id; else { form = ''; put('Yearly Spending', W.data['Yearly Spending'].filter(function (r) { return r.id !== d.id; })); } }
    K.draw(); if (w === 'newpin') focus(); if (w === 'plan') { var f = document.getElementById('w-plan'); if (f) f.scrollIntoView({ block: 'start' }); }
  });
  document.addEventListener('mouseover', function (e) { var b = e.target.closest && e.target.closest('[data-w=year]'), t = document.getElementById('w-tip'); if (b && t) t.textContent = b.getAttribute('aria-label'); });
  document.addEventListener('input', function (e) {
    var k = e.target.dataset && e.target.dataset.wt; if (!k || !W) return; var v = e.target.value.trim();
    if (e.target.type === 'month') { if (v) trial[k] = v; else delete trial[k]; } else { v = v.replace(/[^0-9.]/g, ''); if (v) trial[k] = Number(v); else delete trial[k]; }
    redraw([['w-chart', chart], ['w-steps', steps], ['w-years', years]]);
  });
  function clean(v) { return String(v || '').replace(/[£$€,\s]/g, '').replace('−', '-'); }
  document.addEventListener('submit', function (e) {
    var f = e.target, k = f.dataset.wf; if (!k || !K) return; e.preventDefault(); if (busy && k !== 'value') return;
    var o = {}; [].forEach.call(f.elements, function (x) { if (x.name) o[x.name] = x.value.trim(); }); err = '';
    if (k === 'open') return unlock(o.pin); if (k === 'set') return setPin(o); if (!W) return;
    var add = function (id, amount, date) { return { id: newId(), holding: id, date: date, amount: clean(amount) }; }, vals = W.data.Values, with_ = function (n) { return vals.filter(function (r) { return !n.some(function (x) { return x.holding === r.holding && x.date === r.date; }); }).concat(n); };
    if (k === 'value') { if (put('Values', with_([add(f.dataset.id, o.amount, o.date)]))) open_ = ''; }
    else if (k === 'due') { var n = Object.keys(o).filter(function (x) { return o[x]; }).map(function (x) { return add(x, o[x], Core.iso(K.today())); }); if (n.length) put('Values', with_(n)); }
    else if (k === 'add') { var id = newId(), row = { id: id, name: o.name, kind: o.kind, ask: o.ask, note: '' }, val = o.amount ? with_([add(id, o.amount, o.date)]) : vals, bad = Core.check('Values', val); if (bad.length) err = bad[0]; else if (put('Holdings', W.data.Holdings.concat(row))) { put('Values', val); form = ''; } }
    else if (k === 'spend') { var sid = f.dataset.id, l = W.data['Yearly Spending'], r = { id: sid === 'new' ? newId() : sid, name: o.name, amount: clean(o.amount), note: o.note }; if (put('Yearly Spending', sid === 'new' ? l.concat(r) : l.map(function (x) { return x.id === sid ? r : x; }))) form = ''; }
    else if (k === 'plan') { var wrong_ = Plan.FIELDS.filter(function (x) { var v = clean(o[x.key]); return v && (x.type === 'number' && !isFinite(Number(v)) || x.type === 'date' && Core.num(v) === null); })[0]; if (wrong_) err = '“' + wrong_.label + '” doesn’t look right.'; else if (put('Plan', Plan.FIELDS.map(function (x) { return { id: x.key, value: x.type === 'number' ? clean(o[x.key]) : o[x.key] }; }))) { form = ''; trial = {}; } }
    K.draw();
  });
  return {
    start: function (kit) { K = kit; }, head: head, page: page, wipe: wipe, focus: focus,
    // Whether an update is due, known without the PIN.
    due: function (today) { if (demo) return Plan.due(W.data, today).length > 0; if (W) return Plan.due(W.data, today).length > 0; var b = box(); return !!(b && b.data && b.due && Core.num(b.due) !== null && Core.num(b.due) <= today); },
    // Made-up figures, never locked or kept.
    demoIf: function (on, make) { if (on === demo) return; demo = on; W = on ? { data: make(), base: Plan.blank(), sheet: null, synced: 0 } : null; if (W) fill(); key = null; trial = {}; open_ = ''; form = ''; }
  };
})();

// The page. Everything is kept on this device first, so it opens at once and works offline.
// If a Google Sheet is connected, changes go there when you're signed in.
(function () {
  var KEY = 'life-dashboard-1', D = null, S = null, view = 'now', edit = {}, errs = {}, busy = false, clashes = [], note = '', can = true, shown = '', wide = {}, fitYear = '', taxAt = null, packYear = '', packKind = 'uk', filt = {}, chartBy = 'day', homeBy = 'cost';
  var $ = function (id) { return document.getElementById(id); };
  var MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var INSIDE = ['Inside', 'Outside', 'Both'];

  function h(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function today() { if (window.TODAY) return Core.num(window.TODAY); var d = new Date(); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); }
  function date(n, full) { var p = Core.iso(n).split('-').map(Number); return (full ? DAY[Core.weekday(n)] + ' ' : '') + p[2] + ' ' + MON[p[1] - 1] + (full || Math.abs(n - today()) > 300 ? ' ' + p[0] : ''); }
  function span(a, b) { var y = function (n) { return Core.iso(n).slice(0, 4); }; return y(a) === y(b) ? date(a).replace(/ \d{4}$/, '') + ' to ' + date(b).replace(/ \d{4}$/, '') + ' ' + y(b) : date(a).replace(/ \d{4}$/, '') + ' ' + y(a) + ' to ' + date(b).replace(/ \d{4}$/, '') + ' ' + y(b); }
  function month(m) { return MON[+m.slice(5) - 1] + ' ' + m.slice(0, 4); }
  function days(n) { return n + (n === 1 ? ' day' : ' days'); }
  function set(k) { return Core.setting(S, k); }
  function money(v, cur) { try { return new Intl.NumberFormat('en-GB', { style: 'currency', currency: cur, currencyDisplay: 'narrowSymbol', maximumFractionDigits: 0 }).format(v).replace('-', '−'); } catch (e) { return Math.round(v).toLocaleString('en-GB') + ' ' + cur; } }
  function own(v) { return Math.round(v).toLocaleString('en-GB') + ' ' + (set('liveMoney') === 'THB' ? 'baht' : set('liveMoney')); }
  function names(ids) { var a = ids.map(function (i) { var p = Core.person(S, i); return p ? p.name : i; }); return a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : a[0] || ''; }
  // On the home page the app talks to one person: "You", and everyone else by name.
  function mine(id) { return !!set('me') && id === set('me'); }
  function cap(t) { return t.charAt(0).toUpperCase() + t.slice(1); }
  function who(ids) { var a = ids.filter(mine).map(function () { return 'you'; }).concat(ids.filter(function (i) { return !mine(i); }).map(function (i) { return names([i]); })); return a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : a[0] || ''; }
  function whose(id) { return mine(id) ? 'your' : names([id]) + '’s'; }
  function land(c) { return /^(United Kingdom|UK)$/i.test(c) ? 'the UK' : /^(United States|Philippines|Netherlands|United Arab Emirates|Maldives)/i.test(c) ? 'the ' + c : c; }
  function price(v, cur) { v = Number(v) || 0; if (Core.same(cur, set('liveMoney'))) return own(v); try { return new Intl.NumberFormat('en-GB', { style: 'currency', currency: cur, currencyDisplay: 'narrowSymbol', minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 }).format(v).replace('-', '−'); } catch (e) { return v.toLocaleString('en-GB') + ' ' + cur; } }
  function where(w) { return w === 'Both' ? 'Inside and outside ' + set('live') : w + ' ' + set('live'); }
  function newId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function copy(x) { return JSON.parse(JSON.stringify(x)); }
  function say(t) { $('say').textContent = t; clearTimeout(say.t); say.t = setTimeout(function () { $('say').textContent = ''; }, 4000); }

  // ---- Kept on this device ----
  // D is { data, base, sheet: {id, name}, synced, demo }. base is what the sheet held when we last agreed with it.
  function blankData() { var d = {}; Object.keys(Core.TABLES).forEach(function (t) { d[t] = []; }); return d; }
  function freshData() { var d = blankData(), t = Core.iso(today()); d.Settings = Core.SETTINGS.map(function (c) { return { id: c.key, value: c.key === 'first' ? t.slice(0, 4) + '-01-01' : c.key === 'statementsFrom' ? t.slice(0, 7) : c.def }; }); return d; }
  function open() {
    try { var x = JSON.parse(localStorage.getItem(KEY) || 'null'); if (x && x.data) { Object.keys(Core.TABLES).forEach(function (t) { if (!Array.isArray(x.data[t])) x.data[t] = []; if (!x.base) x.base = {}; if (!Array.isArray(x.base[t])) x.base[t] = []; }); D = x; S = D.data; } } catch (e) { can = false; }
  }
  function keepIt() { try { localStorage.setItem(KEY, JSON.stringify(D)); can = true; } catch (e) { can = false; } }
  function store(table, rows, done) {
    var bad = Core.check(table, rows, S);
    if (bad.length) { errs[table] = bad; draw(); return; }
    S[table] = rows; keepIt(); delete errs[table]; delete edit[table]; if (done) done();
    say(can ? 'Saved' : 'This browser won’t keep changes'); draw();
    if (D.sheet && Google.signedIn()) sync();
  }
  function unsent() { return D && D.sheet ? Object.keys(Core.TABLES).reduce(function (n, t) { return n + Sync.changes(t, D.base[t], S[t]); }, 0) : 0; }

  // ---- The Google Sheet ----
  function fail(e) { busy = false; note = e && e.message || 'Something went wrong. Nothing was lost.'; draw(); seeNote(); }
  // Messages sit at the top, so bring one into view when it appears.
  function seeNote() { var n = document.querySelector('#app .err[role=alert]'); $('say').textContent = ''; if (n) n.scrollIntoView({ block: 'center' }); }
  function sync(self) {
    if (busy || !D.sheet) return Promise.resolve();
    busy = true; note = ''; draw();
    var start = copy(S), id = D.sheet.id, seen, found = [];
    return Google.signIn().then(function () { return Google.read(id); }).then(function (r) {
      seen = r; var out = {}, all = {};
      Object.keys(Core.TABLES).forEach(function (t) { var m = Sync.merge(t, D.base[t], start[t], r[t].rows); all[t] = m.rows; found = found.concat(m.clashes); if (r[t].fixed || Sync.changes(t, r[t].rows, m.rows)) out[t] = m.rows; });
      if (found.length) { clashes = found; return null; }
      clashes = [];
      var bad = []; Object.keys(out).forEach(function (t) { bad = bad.concat(Core.check(t, out[t], all)); });
      if (bad.length) throw new Error('Your changes and the sheet’s don’t fit together: ' + bad[0]);
      return Google.write(id, out, seen).then(function () { return all; });
    }).then(function (all) {
      busy = false;
      if (all && D.sheet && D.sheet.id === id) {
        // Anything changed here while we were waiting is kept, and goes next time.
        Object.keys(all).forEach(function (t) { S[t] = Sync.merge(t, start[t], S[t], all[t]).rows; D.base[t] = copy(all[t]); });
        D.synced = Date.now(); keepIt();
      }
      quiet();
    }).catch(function (e) { if (self !== true) return fail(e); busy = false; quiet(); });
  }
  // The first tap after a while away also checks the sheet, so nobody looks at old details without knowing.
  // Google only lets its window open from a tap. If it fails, the line at the top still says when the sheet was last matched.
  var tried = 0;
  function checkSelf(e) {
    var now = Date.now();
    if (!D || !D.sheet || busy || clashes.length || navigator.onLine === false || now - (D.synced || 0) < 18e5 || now - tried < 6e5 || !Google.ready()) return;
    if (document.querySelector('#app form') || e.target.closest('a,[data-sync],[data-do],[data-settle]')) return;
    tried = now; sync(true);
  }
  function settle(i, mine) {
    var c = clashes[i], put = function (rows, row) { var hit = false; rows = rows.map(function (x) { if (x.id !== c.id) return x; hit = true; return row; }).filter(Boolean); if (!hit && row) rows.push(row); return rows; };
    D.base[c.table] = put(D.base[c.table], c.theirs); if (!mine) S[c.table] = put(S[c.table], c.theirs);
    clashes.splice(i, 1); keepIt(); draw(); if (!clashes.length) sync();
  }
  function connect(how) {
    note = ''; say('Opening Google…'); Google[how]().then(function (f) {
      if (!f) return;
      busy = true; draw();
      return Google.read(f.id).then(function (r) {
        busy = false; var full = r.People.rows.length > 0, mine = S && S.People.length && !D.demo;
        if (full && mine && !connect.sure) { connect.sure = true; note = 'That sheet already has people in it. Connect again to use the sheet and replace what’s on this device. To keep this device’s copy, use “Save a copy” first.'; draw(); return seeNote(); }
        connect.sure = false;
        D = { data: full ? blankData() : mine ? S : freshData(), base: blankData(), sheet: f, synced: 0, demo: false }; S = D.data;
        if (full) Object.keys(r).forEach(function (t) { S[t] = r[t].rows; D.base[t] = copy(r[t].rows); });
        keepIt(); edit = {}; view = S.People.length ? 'now' : 'setup'; return sync();
      });
    }).catch(fail);
  }
  function linkLine() {
    if (!D.sheet) return '';
    var n = unsent(), when = D.synced ? new Date(D.synced) : null, day = when && when.toDateString() === new Date().toDateString() ? '' : when ? ' on ' + when.getDate() + ' ' + MON[when.getMonth()] : '';
    var t = busy ? 'Checking your sheet…' : n ? (n === 1 ? '1 change' : n + ' changes') + ' not sent to your sheet yet' : when ? 'Matched your sheet at ' + ('0' + when.getHours()).slice(-2) + ':' + ('0' + when.getMinutes()).slice(-2) + day : 'Not checked with your sheet yet';
    return '<div class="link"><div class="in row"><span id="linkline">' + h(t) + '</span><button data-sync="1"' + (busy ? ' disabled' : '') + '>' + (n ? 'Send now' : 'Check now') + '</button></div></div>';
  }
  function clashList() {
    if (!clashes.length) return '';
    var show = function (t, r, o) {
      if (!r) return '<b>Deleted</b>';
      var diff = Core.TABLES[t].cols.filter(function (c) { return c.type !== 'id' && c.type !== 'auto' && (!o || String(r[c.key] || '') !== String(o[c.key] || '')); });
      return '<b>' + h(rowName(t, r)) + '</b>' + diff.map(function (c) { var v = r[c.key]; return '<br>' + h(c.label) + ': ' + h(!v ? 'empty' : c.type === 'people' ? names(Core.people(r)) : c.type === 'person' ? names([v]) : c.type === 'date' ? date(Core.num(v)) : v); }).join('');
    };
    return '<main class="in" style="padding-bottom:0"><section><h2>Changed in two places</h2><p>This was changed here and in the sheet. Which should I keep?</p>' + clashes.map(function (c, i) { return '<div class="item"><div class="two" style="gap:16px"><div><div class="soft">This device</div>' + show(c.table, c.mine, c.theirs) + '</div><div><div class="soft">The sheet</div>' + show(c.table, c.theirs, c.mine) + '</div></div><div class="row"><button data-settle="' + i + '" data-mine="1">Keep this device’s</button><button data-settle="' + i + '">Keep the sheet’s</button></div></div>'; }).join('') + '</section></main>';
  }
  function rowName(t, r) { return t === 'Settings' ? (Core.SETTINGS.filter(function (x) { return x.key === r.id; })[0] || { label: r.id }).label : t === 'Flights' ? r.from + ' to ' + r.to : t === 'Limits' ? names([r.person]) + ', ' + r.country : t === 'Cash' ? 'Withdrawal' : r.name || (Core.TABLES[t].one + (r.date ? ', ' + r.date : '')); }
  function errors(t) { return errs[t] ? '<div class="err" role="alert">' + errs[t].map(function (e) { return '<p>' + h(e) + '</p>'; }).join('') + '</div>' : ''; }

  // ---- The strip: what is missing ----
  function strip() {
    var t = today(), bits = [], level = 0, st = yesBudget() ? Core.statements(S, t) : [];
    var gone = st.filter(function (x) { return x.state === 'missing' || x.state === 'late'; });
    if (gone.length) { level = gone.some(function (x) { return x.state === 'late'; }) ? 2 : 1; bits.push(['uk', gone.length === 1 ? gone[0].name + ', ' + month(gone[0].month) + ': statement missing' : gone.length + ' statements missing', 'statements']); }
    var ask = Core.toConfirm(S, t); if (ask.length) { level = Math.max(level, 1); bits.push(['now', ask.length === 1 ? '1 flight to confirm' : ask.length + ' flights to confirm']); }
    if (yesBudget()) { var ask_ = S.Spending.filter(function (r) { return r.kind === 'Ask me'; }), q = ask_.length, nr = Core.newRegular(S).length, nm = S['Regular Payments'].filter(function (r) { return r.status === 'Not mine'; }).length;
      if (nm) { level = 2; bits.push(['uk', nm === 1 ? 'A payment you didn’t recognise' : nm + ' payments you didn’t recognise']); }
      if (nr) { level = Math.max(level, 1); bits.push(['uk', nr === 1 ? '1 new regular payment to confirm' : nr + ' new regular payments to confirm']); }
      if (q) { level = Math.max(level, 1); bits.push([ask_.some(function (r) { return r.where === 'Inside'; }) ? 'live' : 'uk', q === 1 ? '1 payment to sort' : q + ' payments to sort']); } }
    var lim = Core.limits(S, t).filter(function (l) { return l.state === 'now' && !l.ok && (l.most || l.to - t < 60) || l.state !== 'over' && l.most && !l.ok; });
    if (lim.length) { level = 2; bits.push(['trips', cap(who([lim[0].who])) + ' would go over a day limit', 'limits']); }
    var soon = Core.visaDates(S, t).filter(function (d) { return !d.covered && d.days <= Number(set('warn')) && d.in <= t; });
    if (soon.length) { level = Math.max(level, soon[0].days <= 3 ? 2 : 1); bits.push(['now', soon[0].kind === 'report' ? cap(whose(soon[0].who)) + ' 90-day report is due by ' + date(soon[0].date) : cap(who([soon[0].who])) + ' must leave or extend by ' + date(soon[0].date)]); }
    if (shows('wealth') && Wealth.due(t)) { level = Math.max(level, 1); bits.push(['wealth', 'Pensions and ISA to update']); }
    if (shows('fitness') && S.Daily.length) { var fresh = S.Daily.reduce(function (m, r) { return r.date > m ? r.date : m; }, ''); if (t - Core.num(fresh) > 3) { level = Math.max(level, 1); bits.push(['fitness', 'Nothing from your watch since ' + date(Core.num(fresh))]); } }
    if (yesBudget()) { var kd = Core.keyDates(S, t).filter(function (d) { return d.days <= Number(set('warn')); }); if (kd.length) { level = Math.max(level, 1); bits.push([kd[0].row.area === 'House' && shows('house') ? 'house' : 'uk', kd.length === 1 ? kd[0].row.name + ': ' + date(kd[0].date) : kd.length + ' dates to deal with', 'dates']); } }
    var card = Core.arrivals(S, t).filter(function (x) { return x.what === 'card' && x.now && !x.done; }); if (card.length) { level = Math.max(level, 1); bits.push(['now', 'Arrival card to file']); }
    return '<div class="strip ' + ['', 'amber', 'red'][level] + '" role="status"><div class="in row">' + (bits.length ? bits.map(function (b) { return '<button data-go="' + b[0] + '"' + (b[2] ? ' data-to="' + b[2] + '"' : '') + '>' + h(b[1]) + '</button>'; }).join('') : 'Nothing missing') + '</div></div>';
  }
  function yesBudget() { return Core.yes(set('budget')); }

  // ---- Now ----
  function live() { return set('live'); }
  function nextIn(id) { var t = today(); return Core.visits(S, id, live()).filter(function (v) { return v.in > t; })[0]; }
  function top() {
    var t = today(), ps = S.People, me = Core.lead(S), at = ps.map(function (p) { return Core.place(S, p.id, t); }), mineAt = at[ps.indexOf(me)], here = Core.same(mineAt, live());
    var say = function (x) { return x === null ? 'in the air' : 'in ' + land(x); }, next = nextIn(me.id), known = !!set('me');
    if (mineAt !== null && !here && next) {
      var f = S.Flights.filter(function (x) { return Core.num(x.arrive) === next.in && Core.same(x.to, live()) && Core.people(x).indexOf(me.id) >= 0 && x.status !== 'Missed it' && x.status !== 'Cancelled'; })[0], a = f && Core.num(f.leave), with_ = ps.filter(function (p) { var v = nextIn(p.id); return v && v.in === next.in; }).map(function (p) { return p.id; });
      var out = ps.filter(function (p, i) { return p !== me && at[i] !== mineAt; }).map(function (p) { return names([p.id]) + ' is ' + say(at[ps.indexOf(p)]) + '.'; }).join(' ');
      return '<div><h1>' + days(next.in - t) + ' until ' + h(live()) + '</h1><p style="margin-top:8px;color:var(--sky)">' + (f ? h(cap(who(known ? [me.id] : with_))) + (known || with_.length > 1 ? ' fly' : ' flies') + ' on ' + date(a, true).replace(/ \d{4}$/, '') + (f.leaveAt ? ' at ' + h(f.leaveAt) : '') + (f.flight ? ', ' + h(f.flight) : '') + (f.leaveFrom ? ' from ' + h(terminal(f.leaveFrom)) : '') + (f.arrive !== f.leave || f.arriveAt ? ', and land' + (f.arrive !== f.leave ? ' on ' + date(next.in) : '') + (f.arriveAt ? ' at ' + h(f.arriveAt) : '') : '') + '.' : '') + (out ? ' ' + h(out) : '') + '</p></div>';
    }
    var same = at.every(function (x) { return x === at[0]; }), head;
    if (!known) head = ps.length === 1 ? me.name + ' is ' + say(at[0]) : same ? (ps.length === 2 ? 'You’re both ' : 'You’re all ') + say(at[0]) : ps.map(function (p, i) { return p.name + ' is ' + say(at[i]); }).join(', ');
    else head = same && ps.length > 1 ? (ps.length === 2 ? 'You’re both ' : 'You’re all ') + say(at[0]) : 'You’re ' + say(mineAt);
    var rest = known && !same ? ps.filter(function (p) { return p !== me; }).map(function (p) { return p.name + ' is ' + say(at[ps.indexOf(p)]) + '.'; }) : [];
    var v = Core.visits(S, me.id, live()).filter(function (x) { return x.in <= t && (x.out === null || x.out > t); })[0];
    if (here && v) rest.unshift('Day ' + (t - v.in + 1) + (known || ps.length === 1 ? ' of this visit.' : ' of ' + me.name + '’s visit.'));
    return '<div class="row" style="align-items:baseline"><h1>' + h(head) + '</h1><span style="color:var(--sky)">' + h(rest.join(' ')) + '</span></div>';
  }
  function timeline() {
    var t = today(), m0 = Core.iso(t).slice(0, 7), y = +m0.slice(0, 4), k = +m0.slice(5) - 2, i;
    if (k < 0) { k += 12; y--; }
    var a = Core.num(y + '-' + ('0' + (k + 1)).slice(-2) + '-01'), first = Core.num(set('first'));
    if (first > a) { a = Core.num(set('first').slice(0, 7) + '-01'); }
    if (a > t) a = Core.num(m0 + '-01');
    var ms = [], m = Core.iso(a).slice(0, 7), b = a;
    for (i = 0; i < 8; i++) { ms.push([b, m]); b += Core.monthDays(m); m = Core.nextMonth(m); }
    var pc = function (n) { return ((n - a) / (b - a) * 100).toFixed(2) + '%'; };
    var pal = {}, cols = ['#e9b8f0', '#ffd9a8', '#c5d0ff', '#f7b7b0'], c = 0;
    pal[set('home')] = '#a9d3ee'; pal[set('live')] = '#7fe0d2';
    var out = '<div></div><div class="months">' + ms.map(function (x) { return '<span style="left:' + pc(x[0]) + '">' + MON[+x[1].slice(5) - 1].slice(0, 3) + '</span>'; }).join('') + '</div>';
    S.People.forEach(function (p) {
      var seg = [], n = a, bars = '';
      for (; n < b; n++) { var at = Core.place(S, p.id, n), l = seg[seg.length - 1]; if (l && l.at === at && (l.b !== t)) l.b = n + 1; else seg.push({ at: at, a: n, b: n + 1 }); }
      seg.forEach(function (s) {
        if (s.at === null) return;
        if (!pal[s.at]) pal[s.at] = cols[c++ % cols.length];
        var w = (s.b - s.a) / (b - a);
        bars += '<i class="' + (s.a >= t ? 'soon' : '') + '" title="' + h(s.at) + '" style="left:' + pc(s.a) + ';width:' + (w * 100).toFixed(2) + '%;background:' + pal[s.at] + '">' + (w * 640 > (s.at === 'United Kingdom' ? 2 : s.at.length) * 9 + 14 && !(s.a === t && seg.some(function (q) { return q.b === t && q.at === s.at && q.b - q.a > 9; })) ? h(s.at === 'United Kingdom' ? 'UK' : s.at) : '') + '</i>';
      });
      Core.visaDates(S, t).forEach(function (d) { if (d.who === p.id && !d.covered && d.date < b) bars += '<u title="' + h(date(d.date)) + '" style="left:' + pc(d.date) + '"></u>'; });
      if (t >= a) bars += '<em title="Today" style="left:' + pc(t) + '"></em>';
      out += '<b>' + h(p.name) + '</b><div class="bar">' + bars + '</div>';
    });
    return '<div><div class="scroll" tabindex="0" role="region" aria-label="Where everyone is, by month"><div class="years">' + out + '</div></div><p style="margin-top:10px;color:var(--sky);font-size:14px">White line: today. Yellow line: a visa date. Paler colours are plans. Trips too short to label are on the Trips page.</p></div>';
  }
  function extra(d) { return d.more ? ' An extension could take ' + h(mine(d.who) ? 'you' : d.name) + ' to ' + date(d.more) + '.' : ''; }
  function visa() {
    var t = today(), me = Core.lead(S), here = Core.same(Core.place(S, me.id, t), live()), open = Core.visaDates(S, t).filter(function (d) { return !d.covered; });
    var now = open.filter(function (d) { return here || d.in <= t; }).slice(0, 4), then = here ? [] : open.filter(function (d) { return d.in > t; }).slice(0, 5), next = nextIn(me.id);
    if (!now.length && !then.length) return here ? '<p>No visa dates to watch.</p>' : '';
    return (now.length ? '<div class="dates">' + now.map(function (d) {
      var hot = d.days <= Number(set('warn')) && d.in <= t, late = d.out !== null && d.out > d.date, x;
      if (d.kind === 'report') x = cap(h(whose(d.who))) + ' 90-day report, by ' + date(d.date) + '. ' + (t >= d.open ? 'It can be filed now.' : 'It can be filed from ' + date(d.open) + '.');
      else x = cap(h(who([d.who]))) + ' must leave or extend by ' + date(d.date) + '.' + (late ? ' <b>The flight out is too late.</b>' : '');
      return '<div><div class="big ' + (hot || late ? 'warn' : '') + '">' + (d.days < 0 ? 'Overdue' : days(d.days)) + '</div><div>' + x + '<span style="color:var(--sky)">' + extra(d) + (d.est ? ' Estimate' + (d.kind === 'leave' && d.in <= t ? ', until you add the stamp date.' : '.') : '') + '</span></div></div>';
    }).join('') + '</div>' : '') + (then.length ? '<div class="then"><h2>Once ' + (set('me') ? 'you’re' : h(me.name) + ' is') + ' there' + (next ? ', if ' + (set('me') ? 'you land' : h(me.name) + ' lands') + ' on ' + date(next.in) : '') + '</h2><dl>' + then.map(function (d) {
      var own = next && d.in === next.in ? '' : 'This is if ' + h(mine(d.who) ? 'you land' : d.name + ' lands') + ' on ' + date(d.in) + '.';
      return '<div><dt>' + date(d.date) + '</dt><dd>' + (d.kind === 'report' ? cap(h(whose(d.who))) + ' 90-day report. <span>It can be filed from ' + date(d.open) + '. Flying out before then restarts the count.' : cap(h(who([d.who]))) + ' must leave or extend. <span>') + own.trim() + (d.kind === 'report' ? '' : extra(d)) + '</span></dd></div>';
    }).join('') + '</dl></div>' : '');
  }
  // ---- Arriving ----
  function arriving() {
    var t = today(), list = Core.arrivals(S, t), by = {};
    list.forEach(function (x) { (by[x.in] = by[x.in] || []).push(x); });
    return Object.keys(by).map(Number).filter(function (n) { return by[n].some(function (x) { return !x.done; }); }).map(function (n) {
      return '<section><div><h2>' + (n > t ? 'Before you land on ' : 'After landing on ') + date(n) + '</h2></div><div class="list">' + by[n].map(function (x) {
        var a, b = '', act = '<button data-tick="' + x.what + '" data-who="' + h(x.who) + '" data-in="' + Core.iso(x.in) + '" aria-pressed="' + x.done + '"' + (x.done ? ' class="main"' : '') + '>' + (x.done ? 'Done' : 'Mark as done') + '</button>';
        if (x.what === 'card') { a = cap(whose(x.who)) + ' arrival card'; b = 'Free, on the <a href="' + x.link + '" target="_blank" rel="noopener">official site</a>. ' + (x.now ? 'File it now, by the day of landing.' : 'It can be filed from ' + date(x.from) + '.'); if (!x.now && !x.done) act = '<span class="tag">From ' + date(x.from) + '</span>'; }
        else if (x.what === 'stamp') { a = 'The date stamped in ' + whose(x.who) + ' passport'; b = x.done ? 'Added.' : 'Send Claude a photo or the date, or type it in here.'; act = x.done ? '<span class="tag ok">Done</span>' : '<button data-open="People" data-id="' + h(x.who) + '" data-view="setup">Add the date</button>'; }
        else if (x.what === 'home') { a = 'Proof that the landlord registered ' + (mine(x.who) ? 'you' : names([x.who])) + ' (TM30)'; b = 'The landlord does this within 24 hours. Ask for the receipt. Immigration may want to see it.'; }
        else { a = cap(whose(x.who)) + ' visa must be used by ' + date(x.by); b = x.done ? 'You land in time.' : '<b>This flight lands too late.</b>'; if (!mine(x.who)) b = b.replace('You land', h(names([x.who])) + ' lands'); act = '<span class="tag ' + (x.done ? 'ok">In time' : 'red">Too late') + '</span>'; }
        return '<div><div style="flex:1 1 260px"><h3>' + h(a) + '</h3><div class="soft">' + b + '</div></div>' + act + '</div>';
      }).join('') + '</div></section>';
    }).join('');
  }
  // ---- One line for each other page. Each opens its page. ----
  function facts() {
    var t = today(), yr = Core.iso(t).slice(0, 4), out = [], fact = function (go, to, title, big, text) { out.push('<button class="fact" data-go="' + go + '"' + (to ? ' data-to="' + to + '"' : '') + '><h2>' + title + '</h2><b>' + big + '</b><span>' + text + '</span></button>'); };
    var me = Core.lead(S), mine = Core.limits(S, t).filter(function (z) { return z.who === me.id && z.state !== 'over'; }).sort(function (a, b) { return a.from - b.from; }), l = mine.filter(function (z) { return z.most; });
    var title = function (z) { return (set('me') ? 'Days in ' : h(me.name) + '’s days in ') + h(land(z.country)); }, range = function (z) { var y = Core.iso(z.from).slice(0, 4); return Core.iso(z.from).slice(4) === '-01-01' && Core.iso(z.to) === y + '-12-31' ? 'in ' + y : 'from ' + span(z.from, z.to); };
    // Both read the same way: days so far, out of the number that matters.
    var main = l.filter(function (z) { return z.days > 0 && !z.weekdays; })[0];
    if (main) {
      var wk = l.filter(function (z) { return z.weekdays && z.country === main.country && z.from === main.from; })[0], none = l.filter(function (z) { return z.days === 0 && z.country === main.country && z.from < main.from; })[0], aim = main.aim !== null, top = aim ? main.aim : main.days;
      fact('trips', 'limits', title(main), main.used + ' of ' + top,
        (aim ? main.days + ' are allowed, ' : 'The most allowed ') + range(main) + '.' + (main.total > main.used ? ' ' + main.total + ' with your plans.' : '') + (main.left < 0 ? ' <b>' + -main.left + ' too many.</b>' : aim && main.aimLeft < 0 ? ' ' + -main.aimLeft + ' over your aim, ' + main.left + ' left before the limit.' : '') + (wk ? ' ' + (wk.left < 0 ? '<b>' + -wk.left + ' weekdays too many.</b>' : 'Up to ' + wk.left + ' of them can be weekdays.') : '') + (none ? ' ' + (none.ok ? 'None' : '<b>None') + ' allowed ' + (none.state === 'now' ? 'until ' : 'from ' + date(none.from) + ' to ') + date(none.to) + '.' + (none.ok ? '' : '</b>') : ''));
    }
    var least = mine.filter(function (z) { return !z.most && !z.weekdays; })[0];
    if (least) fact('trips', 'limits', title(least), least.used + ' of ' + least.days, 'At least ' + least.days + ' ' + range(least) + '. ' + (least.used >= least.days ? 'You’ve done them.' : (least.total > least.used ? 'Your plans make it ' + least.total + (least.ok ? ', so you’re on course.' : '.') : '') + (least.ok ? '' : ' <b>That’s ' + least.left + ' short.</b>')));
    if (yesBudget()) {
      var m = monthNow(), F = Core.flow(S, m, t), x = Core.spend(S, m, t), name = MON[+m.slice(5) - 1], plan = Core.dailyBudget(S), note = F.trial ? ' Trial month.' : F.has && !F.complete ? ' Some statements are still missing.' : '';
      if (F.has) fact('uk', '', label('uk') + ' banks', F.left === null ? p0(F.out) + ' out' : p0(F.left) + ' left', (F.left === null ? 'In ' + name + ', against a plan of ' + p0(F.plan) + '.' : p0(F.came) + ' in and ' + p0(F.out) + ' out in ' + name + '.') + note);
      else fact('uk', '', label('uk') + ' banks', p0(F.plan), 'The plan for ' + name + '.');
      if (F.has && x.perDay) fact('live', '', h(titled(live())), own(x.perDay) + ' a day', 'In ' + name + (x.daily ? ', against ' + n0(x.daily) : '') + '.' + note);
      else if (plan) fact('live', '', h(titled(live())), own(plan) + ' a day', 'That’s the plan. Statements will show how it’s going.');
      if (shows('house')) { var H = Core.houseMonth(S, m); if (H.any || H.plan) { var c = H.any ? H.cost : H.plan; fact('house', '', 'House', (c < 0 ? 'Earns you ' : 'Costs you ') + p0(Math.abs(c)), (H.any ? 'In ' : 'Planned for ') + name + (H.any && H.rent ? ', after ' + p0(H.rent) + ' rent' : '') + '.'); } }
    }
    if (shows('fitness')) {
      var st = Core.steps(S, t, yr), w = Core.weeks(S, t), wn = w.list[w.list.length - 1], g = [w.aim.runs ? wn.runs + ' of ' + w.aim.runs + ' runs' : '', w.aim.swims ? wn.swims + ' of ' + w.aim.swims + ' swims' : ''].filter(Boolean).join(' and ');
      if (st || g) fact('fitness', '', 'Fitness', st ? n0(st.average) + ' steps a day' : g, (st ? 'This year' + (st.aim ? ', against ' + n0(st.aim) : '') + '.' + (g ? ' ' + cap(g) + ' this week.' : '') : 'This week.'));
    }
    return out.length ? '<div class="facts">' + out.join('') + '</div>' : '';
  }
  function taxName() { return live() === 'Thailand' ? 'Thai tax' : 'Tax in ' + live(); }
  function asks() {
    return Core.toConfirm(S, today()).map(function (f) {
      return '<div class="ask"><h2>Did ' + h(who(Core.people(f))) + ' catch this flight?</h2><div>' + h(cap(land(f.from))) + ' to ' + h(land(f.to)) + (f.flight ? ', ' + h(f.flight) : '') + ', ' + date(Core.num(f.leave), true) + '</div><div class="row"><button class="main" data-status="Caught it" data-id="' + h(f.id) + '">Yes</button><button data-status="Missed it" data-id="' + h(f.id) + '">No</button><button class="plain" data-edit="' + h(f.id) + '">It changed</button></div></div>';
    }).join('');
  }
  function limitList() {
    var l = Core.limits(S, today()).filter(function (x) { return x.state !== 'over'; });
    if (!l.length) return '';
    return '<section id="limits"><h2>Day limits</h2><div class="two">' + l.map(function (x) {
      var top = Math.max(x.days, x.total, 1), word = x.weekdays ? ' weekdays' : ' days';
      return '<div style="display:grid;gap:8px"><h3>' + h(cap(who([x.who]))) + ' in ' + h(land(x.country)) + ': ' + (x.most && !x.days ? 'no' + word + ' allowed' : x.aim !== null ? 'aim for ' + x.aim + word + ', ' + x.days + ' allowed' : (x.most ? 'up to ' : 'at least ') + x.days + word) + '</h3><div class="meter ' + (x.most && !x.ok ? 'bad' : '') + '"><i class="plan" style="width:' + x.total / top * 100 + '%"></i><i style="width:' + x.used / top * 100 + '%"></i></div><div>' + (x.state === 'later' ? 'Starts ' + date(x.from) + '. ' : x.days || x.used ? x.used + ' so far. ' : '') + (x.total > x.used ? x.total + ' with your plans. ' : '') + (x.most ? (x.left < 0 ? '<b>' + -x.left + ' too many.</b>' : x.aim !== null ? (x.aimLeft < 0 ? -x.aimLeft + ' over your aim, ' + x.left + ' left before the limit' : x.aimLeft + ' left') : x.days ? x.left + ' left' : x.state === 'later' ? '' : 'None used') : x.ok ? 'On course' : '<b>' + x.left + ' short on current plans.</b>') + '</div><div class="soft">' + span(x.from, x.to) + '</div></div>';
    }).join('') + '</div></section>';
  }

  // ---- Trips ----
  function terminal(x) { return !x ? '' : /^[a-z]?\d+[a-z]?$|^[a-z]$/i.test(x) ? 'Terminal\u00a0' + x.toUpperCase() : x; }
  // Without times or terminals this is one line. With them, leaving and landing get a line each.
  function flightWhen(x) {
    var a = Core.num(x.leave), b = Core.num(x.arrive), side = function (word, n, at, t, full) { return '<div class="soft">' + word + date(n, full) + (at ? ' at ' + h(at) : '') + (t ? ', ' + h(terminal(t)) : '') + '</div>'; };
    if (!x.leaveAt && !x.leaveFrom && !x.arriveAt && !x.arriveTo) return '<div class="soft">' + date(a, true) + (x.arrive !== x.leave ? ', arriving ' + date(b) : '') + '</div>';
    return side('Leaves ', a, x.leaveAt, x.leaveFrom, true) + side('Lands ', b, x.arriveAt, x.arriveTo);
  }
  function flightOrder(a, b) { return a.leave + (a.leaveAt || '') < b.leave + (b.leaveAt || '') ? -1 : 1; }
  function trips() {
    var f = S.Flights.slice().sort(flightOrder).reverse(), t = today(), row = function (x) {
      var tone = x.status === 'Caught it' ? 'ok' : x.status === 'Missed it' ? 'red' : '';
      return '<div><div><h3>' + h(cap(land(x.from))) + ' to ' + h(land(x.to)) + '</h3><div>' + h(cap(who(Core.people(x)))) + (x.flight ? ', ' + h(x.flight) : '') + '</div>' + flightWhen(x) + '</div><div class="row"><span class="tag ' + tone + '">' + h(x.status) + '</span><button data-edit="' + h(x.id) + '">Change</button></div></div>';
    };
    var next = f.filter(function (x) { return Core.num(x.leave) >= t; }).reverse(), past = f.filter(function (x) { return Core.num(x.leave) < t; });
    return '<section><div class="row" style="justify-content:space-between"><h2>Flights and moves</h2><button class="main" data-edit="new">Add a flight</button></div>' + (edit.Flights ? flightForm() : errors('Flights')) + '</section>' +
      '<section><h3>Coming up</h3><div class="list">' + (next.map(row).join('') || '<p class="soft">Nothing booked.</p>') + '</div></section>' + limitList() + workedPart() + (past.length ? '<section id="done"><h2>Done</h2>' + tb(['Date', 'From and to', '>Who', '>Flight', ''], past.map(function (x) { return { cls: 'tap', at: 'data-row="Flights" data-id="' + h(x.id) + '"', c: [day3(x.leave), '<button class="nm" data-edit="' + h(x.id) + '">' + h(cap(land(x.from))) + ' to ' + h(land(x.to)) + '</button><small>' + h(cap(who(Core.people(x)))) + (x.flight ? ', ' + h(x.flight) : '') + '</small>', h(cap(who(Core.people(x)))), h(x.flight), tg(x.status, x.status === 'Missed it' ? 'r' : '')] }; })) + '</section>' : '');
  }
  function workedPart() {
    if (!yesBudget() || !Core.same(set('home'), 'United Kingdom')) return '';
    var y = homeAt(), W = Core.worked(S, y), most = Number(set('workMost')), l = Core.newestFirst(Core.within(S['Days Worked'], y)), open = edit['Days Worked'];
    return '<section id="worked"><div class="row" style="justify-content:space-between"><h2>Days worked in ' + h(land(set('home'))) + '</h2><button data-open="Days Worked" data-id="new">Add a day</button></div><div><b>' + W + (most ? ' of ' + most : '') + '</b>' + (most ? ', ' + (W > most ? '<b>' + (W - most) + ' over your limit</b>' : most - W + ' left') : '') + ' in tax year ' + h(y.name) + '. <span class="soft">Any day with more than 3 hours of work counts.</span></div>' + (most ? '<div class="meter' + (W > most ? ' bad' : '') + '"><i style="width:' + Math.min(100, W / most * 100) + '%"></i></div>' : '') + (open && open.isNew ? rowForm('Days Worked', open) : open ? '' : errors('Days Worked')) +
      (l.length ? tb(['Date', 'Note'], l.map(function (r) { return open && !open.isNew && open.id === r.id ? '<tr><td colspan="2" class="formcell">' + rowForm('Days Worked', open) + '</td></tr>' : { cls: 'tap', at: 'data-row="Days Worked" data-id="' + h(r.id) + '"', c: ['<button class="nm" data-open="Days Worked" data-id="' + h(r.id) + '">' + dm(r.date) + '</button>', h(r.note)] }; })) : '') + '</section>';
  }
  function flightForm() {
    var x = edit.Flights;
    return '<form class="item" data-form="flight" novalidate><h3>' + (x.isNew ? 'Add a flight, or a move by land' : 'Change this flight') + '</h3>' + errors('Flights') + '<div class="fields">' + Core.TABLES.Flights.cols.filter(function (c) { return c.type !== 'id'; }).map(function (c) { return field(c, x[c.key], 'f-' + c.key); }).join('') + '</div><div class="row"><button class="main"' + '>Save</button><button type="button" data-cancel="Flights">Cancel</button>' + (x.isNew ? '' : '<button type="button" class="plain" data-drop="' + h(x.id) + '">' + (edit.sure ? 'Tap again to delete it' : 'Delete') + '</button>') + '</div></form>';
  }

  // ---- Money pages: the UK, the country you live in, and the house. All three show the same month. ----
  function firstMonth() { return S.Spending.reduce(function (m, x) { var y = String(x.date).slice(0, 7); return y < m ? y : m; }, set('statementsFrom')); }
  function monthNow() {
    if (shown) return shown;
    var now = Core.iso(today()).slice(0, 7), last = S.Spending.reduce(function (m, x) { var y = String(x.date).slice(0, 7); return y > m && y <= now ? y : m; }, '');
    return last || (now < set('statementsFrom') ? set('statementsFrom') : now);
  }
  function p2(v) { return price(Math.round(v * 100) / 100, set('homeMoney')); }
  function p0(v) { return money(v, set('homeMoney')); }
  function n0(v) { return Math.round(v).toLocaleString('en-GB'); }
  function dm(d) { var p = String(d).split('-').map(Number); return p[2] + '\u00a0' + MON[p[1] - 1].slice(0, 3); }
  function accName(id) { var a = S.Accounts.filter(function (x) { return x.id === id; })[0]; return a ? a.name : ''; }
  function titled(c) { return land(c).replace(/^the /, ''); }
  // A tight table. '#' is a figure, '>' only shows on a wide screen. A row is a list of cells, or a whole row already made.
  function tb(cols, rows, foot, cls) {
    var k = cols.map(function (c) { return (c.indexOf('#') >= 0 ? 'n' : '') + (c.indexOf('>') >= 0 ? ' wide' : ''); }), cell = function (tag, x, i) { return '<' + (i || tag === 'td' && !i ? 'td' : 'th scope="row"') + (k[i] ? ' class="' + k[i].trim() + '"' : '') + '>' + x + '</' + (i ? 'td' : 'th') + '>'; };
    var line_ = function (r) { return typeof r === 'string' ? r : '<tr' + (r.cls ? ' class="' + r.cls + '"' : '') + (r.at ? ' ' + r.at : '') + '>' + (r.c || r).map(function (x, i) { return cell('th', x, i); }).join('') + '</tr>'; };
    return '<table class="x' + (cls ? ' ' + cls : '') + '"><thead><tr>' + cols.map(function (c, i) { return '<th scope="col"' + (k[i] ? ' class="' + k[i].trim() + '"' : '') + '>' + c.replace(/[#>]/g, '') + '</th>'; }).join('') + '</tr></thead><tbody>' + rows.map(line_).join('') + '</tbody>' + (foot ? '<tfoot>' + [].concat(foot[0] && foot[0].c || Array.isArray(foot[0]) ? foot : [foot]).map(line_).join('') + '</tfoot>' : '') + '</table>';
  }
  function tg(t, k) { return ' <span class="tg' + (k ? ' ' + k : '') + '">' + h(t) + '</span>'; }
  function gap(a, b) { var d = a - b; return Math.abs(d) < 0.5 ? '–' : '<span' + (d > 0 ? ' class="over"' : '') + '>' + (d > 0 ? '+' : '−') + p0(Math.abs(d)) + '</span>'; }
  function monthPick() {
    var m = monthNow(), a = firstMonth(), now = Core.iso(today()).slice(0, 7), b = now > set('statementsFrom') ? now : set('statementsFrom'), l = [], x = a; if (m > b) b = m; if (m < a) x = m;
    for (; x <= b; x = Core.nextMonth(x)) l.unshift(x);
    return '<div class="mo"><button data-month="-1"' + (m <= a ? ' disabled' : '') + '>‹ Earlier</button><select id="mpick" aria-label="Month">' + l.map(function (y) { return '<option value="' + y + '"' + (y === m ? ' selected' : '') + '>' + month(y) + '</option>'; }).join('') + '</select><button data-month="1">Later ›</button></div>';
  }
  function moneyHead(title, sums, notes) {
    return '<div class="ttl"><h1>' + h(title) + ' in ' + MON[+monthNow().slice(5) - 1] + '</h1>' + monthPick() + '</div>' + (notes ? '<div class="notes">' + notes + '</div>' : '') + (sums.length ? '<div class="sums">' + sums.map(function (x) { return '<div><span>' + x[0] + '</span><b>' + x[1] + '</b>' + (x[2] ? '<span>' + x[2] + '</span>' : '') + '</div>'; }).join('') + '</div>' : '');
  }
  function state(x, has) { return !has ? 'Nothing is in for this month yet, so this is the plan.' : [x.trial ? 'Trial month, so it doesn’t count.' : '', x.missing.length ? 'Not complete: no ' + h(x.missing.join(' or ')) + ' statement yet.' : ''].filter(Boolean).join(' '); }
  // One line for each payment. Tapping it opens it.
  function txTable(m, side) {
    var home = side === 'uk', all_ = Core.moves(S, m).filter(function (r) { return home ? !r.local : r.inside || r.kind === 'Top-up'; }), pick = filt[side] || '', only = pick.slice(0, 5) === 'line:' ? pick.slice(5) : '', test = home ? function (r) { return r.inside || r.kind === 'Top-up'; } : function (r) { return r.sent; };
    if (home) all_ = Core.newestFirst(all_.concat(Core.moneyIn(S, m).list.map(function (r) { return { table: r.table, id: r.id, date: r.date, name: inName(r), home: r.amount, came: true, kind: 'In' }; }), Core.houseMonth(S, m).paid.filter(function (x) { return x.row.table === 'House'; }).map(function (x) { return { table: 'House', id: x.row.id, date: x.row.date, name: x.name, home: x.amount, kind: 'Regular', part: 'House' }; })));
    var pile = function (r) { return r.came ? 'in' : r.kind === 'Leave out' ? 'x' : test(r) ? 'a' : 'b'; };
    var l = all_.filter(function (r) { if (home && !only) return !pick || pile(r) === pick; return !r.came && (only ? (home ? Core.homeLine(S, r) : r.line) === only : !pick || test(r) === (pick === 'a')); }), names_ = home ? ['All', 'Money in', titled(live()), 'Not ' + titled(live()), 'Not counted'] : ['All', 'Remitted', 'Not remitted'], both = all_.some(test) && all_.some(function (r) { return !test(r); });
    var open = edit.Spending || edit.Cash, t = edit.Spending ? 'Spending' : 'Cash', isNew = open && open.isNew;
    var rows = l.map(function (r) {
      if (r.came) return { c: [dm(r.date), h(r.name) + tg('Money in', 'g'), 'Money in', '', '<b class="under">+' + p2(r.home) + '</b>'] };
      if (open && !isNew && t === r.table && open.id === r.id) return '<tr><td colspan="5" class="formcell">' + rowForm(t, open) + '</td></tr>';
      var g = home ? (r.part === 'House' ? 'House' : r.inside || r.kind === 'Top-up' ? titled(live()) : r.kind === 'Everyday' ? homeName('Everyday') : r.group) : r.line ? lineName(r.line, m) : r.group, out = r.kind === 'Leave out', reg = r.table === 'Spending' && r.kind === 'Regular' ? S['Regular Payments'].filter(function (q) { return q.account === r.account && Core.plain(q.name) === Core.plain(r.name) && (q.how === 'Direct Debit' || q.how === 'Standing order'); })[0] : null;
      var tag = out ? tg(home ? 'Not counted' : 'Not remitted') : r.kind === 'Ask me' || home && (r.kind === 'One-off' || r.kind === 'Paid ahead' || r.kind === 'Top-up') ? tg(r.kind === 'Ask me' ? 'Which is it?' : r.kind, 'o') : !home && !r.sent ? tg('Not remitted') : reg ? tg(reg.how) : '';
      return { cls: 'tap' + (out ? ' off' : ''), at: 'data-row="' + r.table + '" data-id="' + h(r.id) + '"', c: [dm(r.date), '<button class="nm" data-open="' + r.table + '" data-id="' + h(r.id) + '">' + h(r.name) + '</button>' + (r.fee && !home ? ' <i>with ' + n0(r.fee) + ' fee</i>' : '') + tag + (home && r.inside ? ' <i>' + own(r.own) + '</i>' : '') + '<small>' + h([g, accName(r.account)].filter(Boolean).join(', ')) + '</small>', h(g), h(accName(r.account)), home ? p2(r.home) : f2(r.own)] };
    });
    var came_ = Core.sum(l.filter(function (r) { return r.came; }), function (r) { return r.home; }), counted = l.filter(function (r) { return !r.came && r.kind !== 'Leave out' && r.kind !== 'Ask me'; }), tot = Core.sum(counted, function (r) { return home ? r.home : 0; }); if (!home) tot = Core.sum(l, function (r) { return only || r.sent ? r.own : 0; });
    return '<section id="tx"><div class="row" style="justify-content:space-between"><h2>Every ' + (home ? '' : (live() === 'Thailand' ? 'Thai ' : '')) + (only ? 'payment: ' + h((home ? homeName : lineName)(only, m)) : 'transaction' + inMonth(m)) + '</h2>' + (only ? '<div class="pick"><button data-filt="" data-side="' + side + '">Show all</button></div>' : both ? '<div class="pick">' + names_.map(function (x, i) { var v = (home ? ['', 'in', 'a', 'b', 'x'] : ['', 'a', 'b'])[i]; return '<button data-filt="' + v + '" data-side="' + side + '" aria-pressed="' + (pick === v) + '">' + h(x) + '</button>'; }).join('') + '</div>' : '') + '<div class="row" style="gap:8px">' + (home ? '' : '<button data-open="Cash" data-id="new">Add a withdrawal</button>') + '<button data-open="Spending" data-id="new">Add a payment</button></div></div>' + (isNew ? rowForm(t, open) : open ? '' : errors('Spending') + errors('Cash')) +
      (l.length || open ? tb(['Date', 'What', '>Group', '>Account', home ? '#Amount' : '#' + (set('liveMoney') === 'THB' ? 'Baht' : h(set('liveMoney')))], rows, home && !only ? (pick === 'x' ? null : [].concat(came_ ? [['', 'Money in', '', '', '+' + p2(came_)]] : [], pick === 'in' ? [] : [['', 'Out', '', '', p2(tot)]])) : ['', home || only ? 'Total' : 'Remitted', '', '', home ? p2(tot) : f2(tot)], 'tx') : '<p class="soft">Nothing for this month yet.</p>') + '</section>';
  }
  function toSort(m, inside) {
    var l = S.Spending.filter(function (r) { return r.kind === 'Ask me' && (r.where === 'Inside') === inside; }); if (!l.length) return '';
    return '<section><h2>Which is it?</h2><div class="list">' + l.map(function (r) { return '<div><div><h3>' + h(r.name) + '</h3><div>' + amount(r) + ', ' + date(Core.num(r.date)) + '</div></div><div class="row" style="gap:8px"><button data-kind="One-off" data-id="' + h(r.id) + '">One-off</button><button data-kind="Everyday" data-id="' + h(r.id) + '">Everyday</button></div></div>'; }).join('') + '</div></section>';
  }
  function amount(r) { return h(price(r.amount, r.currency)); }
  function regularAsks() {
    var l = Core.newRegular(S), bad = S['Regular Payments'].filter(function (r) { return r.status === 'Not mine'; });
    var acc = function (id) { var a = accName(id); return a ? ' from ' + h(a) : ''; };
    return (l.length || bad.length || errs['Regular Payments'] ? '<section>' + errors('Regular Payments') + l.map(function (x, i) {
      return '<div class="ask" style="background:var(--pale)"><h2>Is this new regular payment yours?</h2><div><b>' + h(x.name) + ', ' + amount(x) + ' a ' + (x.per || 'Month').toLowerCase() + '</b>' + acc(x.account) + (x.seen ? ', first seen ' + date(Core.num(x.seen)) : '') + '.</div><div class="row"><button class="main" data-reg="Yes" data-n="' + i + '">Yes, it’s mine</button><button data-reg="Not mine" data-n="' + i + '">I don’t recognise it</button><button class="plain" data-reg="Not regular" data-n="' + i + '">It isn’t regular</button></div></div>';
    }).join('') + bad.map(function (r) { return '<div class="err"><p><b>' + h(r.name) + ', ' + amount(r) + ':</b> you didn’t recognise this. Check it with the bank' + acc(r.account).replace(' from ', ', ') + '. Only you can stop it, in the bank’s app.</p><p><button data-regid="' + h(r.id) + '">It’s sorted</button></p></div>'; }).join('') + '</section>' : '');
  }
  function monthRows(f) {
    var ms = Core.months(S, today(), 24).map(function (x) { return x.month; }).reverse(), m = monthNow();
    return ms.map(function (k) { var c = f(k); return { cls: k === m ? 'cur' : '', c: ['<button class="cell" data-show="' + k + '"' + (k === m ? ' aria-current="true"' : '') + '>' + MON[+k.slice(5) - 1].slice(0, 3) + ' ' + k.slice(0, 4) + '</button>' + (k < set('statementsFrom') ? tg('Trial') : '')].concat(c) }; });
  }

  // ---- The UK, or whichever country is home ----
  function ukHead() {
    var x = Core.flow(S, monthNow(), today());
    return moneyHead((land(set('home')) === 'the UK' ? 'UK' : titled(set('home'))) + ' banks', [], ['All in ' + (set('homeMoney') === 'GBP' ? 'pounds' : h(set('homeMoney'))) + '.', state(x, x.has)].join(' '));
  }
  function homeName(g) { return g === live() ? titled(live()) : g === 'Everyday' ? 'Everyday, not in ' + titled(live()) : g === 'One-off' ? 'One-offs' : g; }
  function varyP(v, p) { var d = Math.round(v) - Math.round(p); return !d ? '0' : '<span class="' + (d > 0 ? 'over' : 'under') + '">' + (d > 0 ? '+' : '−') + p0(Math.abs(d)) + '</span>'; }
  function neg(v) { return (v < 0 ? '−' : '') + p0(Math.abs(v)); }
  function homePick() { return '<div class="pick">' + [['cost', 'Costs'], ['both', 'In and out'], ['left', 'Left over']].map(function (x) { return '<button data-hby="' + x[0] + '" aria-pressed="' + (homeBy === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div>'; }
  // Money in beside everything that went out. The part of the money out that is not in the budget is lighter.
  function bothChart(V, m) {
    var l = V.list.slice().reverse(), H = 200, P = 22, hi = Math.max.apply(null, l.map(function (x) { return Math.max(x.came || 0, x.spent + x.extra); }).concat(1)), y = function (n) { return P + (hi - n) / hi * H; }, bar = function (k, t, e) { return '<i class="' + k + '" style="top:' + y(t).toFixed(1) + 'px;height:' + (y(e) - y(t)).toFixed(1) + 'px"></i>'; };
    var bars = l.map(function (x) {
      var out = x.spent + x.extra, say_ = month(x.month) + ': ' + (x.came === null ? 'no payslip' : p0(x.came) + ' in') + ', ' + p0(out) + ' out' + (x.extra ? ', of which ' + p0(x.extra) + ' wasn’t in the budget' : '') + '.';
      return '<button class="vb two' + (x.month === m && l.length > 1 ? ' on' : '') + (x.trial ? ' tr' : '') + '" data-show="' + x.month + '" data-tip="' + h(say_) + '" aria-label="' + h(say_) + '">' + bar('g', x.came || 0, 0) + bar('s', x.spent, 0) + (x.extra ? bar('e', out, x.spent) : '') + '<span>' + MON[+x.month.slice(5) - 1].slice(0, 3) + '</span></button>';
    }).join('');
    return '<div class="row" style="justify-content:space-between"><h3>Money in and out</h3>' + homePick() + '</div><div class="vc" style="height:' + (H + P + 26) + 'px">' + bars + '</div><div class="key"><span><i class="g"></i>In</span><span><i class="s"></i>Out, normal costs</span><span><i class="e"></i>Out, not in the budget</span></div><p class="tip soft" aria-live="polite"></p>';
  }
  function inName(r) { return r.name === 'Pay' ? 'Pay, after tax' : r.name === 'Rent' ? 'Rent, after the agent and tax' : r.name; }
  // One bar a month. Costs have the budget across them. What was left goes up from the line, or down from it when more went out than came in.
  function homeChart(V, m) {
    if (homeBy === 'both') return bothChart(V, m);
    var by = homeBy, l = V.list.slice().reverse(), H = 200, P = 22, out = by === 'left', v = l.map(function (x) { return out ? x.left || 0 : x.spent; }), bu = l.map(function (x) { return x.plan; });
    var hi = Math.max.apply(null, v.concat(out ? [0] : bu, 1)), lo = out ? Math.min.apply(null, v.concat(0)) : 0, y = function (n) { return P + (hi - n) / (hi - lo) * H; };
    var bars = l.map(function (x, i) {
      var d = Math.round(v[i]) - Math.round(bu[i]), a = y(v[i]), z = y(0), b = y(bu[i]), red = out ? v[i] < 0 : d > 0, tall = function (k, t, e) { return '<i class="' + k + '" style="top:' + Math.min(t, e).toFixed(1) + 'px;height:' + Math.abs(e - t).toFixed(1) + 'px"></i>'; };
      var say_ = month(x.month) + ': ' + (out ? x.left === null ? 'no payslip' : neg(v[i]) + (v[i] < 0 ? ', more went out than came in' : ' left over') : 'spent ' + p0(v[i]) + ', budget ' + p0(bu[i]) + ', ' + (d ? p0(Math.abs(d)) + (d > 0 ? ' over' : ' under') : 'on budget')) + '.';
      return '<button class="vb' + (x.month === m && l.length > 1 ? ' on' : '') + (x.trial ? ' tr' : '') + '" data-show="' + x.month + '" data-tip="' + h(say_) + '" aria-label="' + h(say_) + '">' + (out ? tall(red ? 'o' : 's', a, z) : tall('s', red ? b : a, z) + (red ? tall('o', a, b) : '') + '<u style="top:' + b.toFixed(1) + 'px"></u>') + '<b style="top:' + (out && red ? z - 19 : Math.min(a, out ? a : b) - 19).toFixed(1) + 'px">' + (out ? neg(v[i]) : p0(v[i])) + '</b><span>' + MON[+x.month.slice(5) - 1].slice(0, 3) + '</span></button>';
    }).join('');
    return '<div class="row" style="justify-content:space-between"><h3>' + (out ? 'Left over in the month' : 'Normal costs in the month') + '</h3>' + homePick() + '</div>' +
      '<div class="vc' + (l.length > 8 ? ' many' : '') + '" style="height:' + (H + P + 26) + 'px' + (out ? ';--z:' + y(0).toFixed(1) + 'px' : '') + '">' + (out && lo < 0 ? '<hr class="z" style="top:' + y(0).toFixed(1) + 'px">' : '') + bars + '</div><div class="key">' + (out ? '<span><i class="s"></i>Left over</span><span><i class="o"></i>More went out than came in</span>' : '<span><i class="s"></i>Spent</span><span><i class="o"></i>Over the budget</span><span><u></u>Budget</span>') + '</div><p class="tip soft" aria-live="polite"></p>';
  }
  function homeVary(m) {
    var now = Core.iso(today()).slice(0, 4), V = Core.homeVariance(S, now, today()), row = function (x) { return [x.came === null ? '–' : p0(x.came), p0(x.spent), varyP(x.spent, x.plan), x.extra ? p0(x.extra) : '–', x.left === null ? '–' : neg(x.left)]; }; if (!V.list.length) return '';
    if (!V.count) V = Core.homeVariance(S, V.list[0].month.slice(0, 4), today());
    var rows = V.list.map(function (x) { return { cls: x.month === m ? 'cur' : '', c: ['<button class="cell" data-show="' + x.month + '">' + MON[+x.month.slice(5) - 1].slice(0, 3) + ' ' + x.month.slice(0, 4) + '</button>' + (x.trial ? tg('Trial') : x.waiting ? tg('Not complete', 'o') : '')].concat(row(x)) }; });
    if (V.count) rows.unshift({ cls: 'sum', c: [V.year + (V.year === now ? ' so far' : '')].concat(row(V)) });
    return '<section id="vary" class="five"><h2>Variance over time</h2>' + tb(['Month', '#Money in', '#Costs', '#Variance', '>#Not in the budget', '#Left over'], rows) + '<div>' + homeChart(V, m) + '</div></section>';
  }
  var HOMEHUE = { House: '#f47230', Everyday: '#00b894', 'Car and insurance': '#f2a600', Family: '#ee7fac', Subscriptions: '#008a17', 'Stops when you move': '#6a4ce2', 'Health cover': '#ec4647' };
  function homePie(m, x) {
    var d = x.groups.filter(function (g) { return g.spent > 0; }), all_ = Core.sum(d, function (g) { return g.spent; }), at = 0; if (!all_) return '';
    var hue = function (g) { return g === live() ? '#257de0' : HOMEHUE[g] || '#aab7bf'; }, pct = Core.whole(d.map(function (g) { return g.spent / all_ * 100; })), pt = function (f) { var a = f * 2 * Math.PI; return (100 + 96 * Math.sin(a)).toFixed(2) + ' ' + (100 - 96 * Math.cos(a)).toFixed(2); };
    var arcs = d.map(function (g, i) { var f = g.spent / all_, a = at; at += f; var tip = h(homeName(g.name) + ': ' + p0(g.spent) + ', ' + (pct[i] || 'under 1') + '%'); return '<path data-filt="line:' + h(g.name) + '" data-side="uk" data-tip="' + tip + '" fill="' + hue(g.name) + '" d="' + (f > 0.9999 ? 'M100 4A96 96 0 1 1 99.9 4Z' : 'M100 100L' + pt(a) + 'A96 96 0 ' + (f > 0.5 ? 1 : 0) + ' 1 ' + pt(at) + 'Z') + '"><title>' + tip + '</title></path>'; }).join('');
    return '<div class="pie"><svg viewBox="0 0 200 200" role="img" aria-label="Normal costs' + inMonth(m) + ' by group">' + arcs + '</svg><ul>' + d.map(function (g, i) { return '<li><i style="background:' + hue(g.name) + '"></i><span>' + h(homeName(g.name)) + '</span><b>' + (pct[i] || '<1') + '%</b></li>'; }).join('') + '</ul></div><p class="soft" style="font-size:14px">Normal costs only. One-offs and anything paid ahead aren’t in the pie.</p>';
  }
  function homeBudget(m, x) {
    var some = {}; Core.moves(S, m).forEach(function (r) { some[Core.homeLine(S, r)] = 1; });
    var link = function (g) { return some[g] ? '<button class="cell" data-filt="line:' + h(g) + '" data-side="uk">' + h(homeName(g)) + '</button>' : h(homeName(g)); };
    var extra = [['One-off', x.oneOff], ['Paid ahead', x.ahead]].filter(function (e) { return e[1]; }), pl = Core.whole(x.groups.map(function (g) { return g.plan; })), sp = Core.whole(x.groups.map(function (g) { return g.spent; }).concat(extra.map(function (e) { return e[1]; }))), add = function (l) { return Core.sum(l, function (v) { return v; }); }, n = x.groups.length;
    var rows = x.groups.map(function (g, i) { return [link(g.name), pl[i] ? p0(pl[i]) : '–', x.has ? p0(sp[i]) : '–', x.has ? varyP(sp[i], pl[i]) : '–']; });
    rows.push({ cls: 'sum', c: ['Normal costs', p0(add(pl)), x.has ? p0(add(sp.slice(0, n))) : '–', x.has ? varyP(add(sp.slice(0, n)), add(pl)) : '–'] });
    var all_ = Core.moves(S, m), list = extra.map(function (e, i) {
      var by = {}, l = []; all_.forEach(function (r) { if (Core.homeLine(S, r) !== e[0]) return; var g = by[r.name]; if (!g) { g = by[r.name] = { name: r.name, n: 0, v: 0, date: r.date, last: r.date, rows: [] }; l.push(g); } g.n++; g.v += r.home; g.rows.push(r); if (r.date < g.date) g.date = r.date; });
      return { name: e[0], total: e[1], l: l };
    });
    var not = list.map(function (e) {
      return [{ cls: 'sum', c: [link(e.name), p2(e.total)] }].concat(e.l.map(function (g) { return { c: ['<button class="nm" data-open="' + g.rows[0].table + '" data-id="' + h(g.rows[0].id) + '">' + h(g.name) + '</button><small class="all">' + (g.n > 1 ? g.n + ' payments, ' + dm(g.date) + ' to ' + dm(g.last) : dm(g.date)) + '</small>', p2(g.v)] }; }));
    }).reduce(function (a, b) { return a.concat(b); }, []);
    var T = Core.ledger(S, m, today()), inThai = Core.sum(all_.filter(function (r) { return r.inside && r.kind !== 'Leave out' && !r.local; }), function (r) { return r.home; });
    return '<section id="month"><h2>Against the budget' + inMonth(m) + '</h2>' + tb(['', '#Budget', '#Spent', '#Variance'], rows) + (x.has ? '<p class="soft" style="font-size:14px">Tap a line to see its payments.</p>' : '') + homePie(m, x) + '</section>' +
      (not.length ? '<section id="not"><h2>Not in the budget' + inMonth(m) + '</h2>' + tb(['', '#Amount'], not) + '</section>' : '') +
      (x.has ? '<section id="left"><h2>What was left' + inMonth(m) + '</h2>' + tb(['', '#Amount'], (!Core.moneyIn(S, m).list.length ? [] : Core.moneyIn(S, m).list.map(function (r) { return [h(inName(r)), p2(r.amount)]; }).concat([{ cls: 'sum', c: ['<button class="cell" data-filt="in" data-side="uk">Money in</button>', x.came === null ? 'No payslip yet' : p2(x.came)] }])).concat([['Normal costs', '−' + p2(x.spent)]], extra.map(function (e) { return [homeName(e[0]), '−' + p2(e[1])]; }), [{ cls: 'sum', c: ['Out, same as the ledger', '−' + p2(x.out)] }]), x.came === null ? null : ['Left over', (x.left < 0 ? '−' : '') + p2(Math.abs(x.left))]) + (inThai ? '<p class="soft" style="font-size:14px">' + h(titled(live())) + ' was ' + p2(inThai) + ' of what went out, with ' + (extra.length ? 'its one-offs and rent paid ahead' : 'everything in it') + '. That’s the ' + n0(T.total) + ' ' + (set('liveMoney') === 'THB' ? 'baht' : h(set('liveMoney'))) + ' on the <button class="cell" data-go="live">' + h(titled(live())) + ' page</button>.</p>' : '') + '</section>' : '');
  }
  function ukPage() {
    var m = monthNow(), x = Core.flow(S, m, today());
    return regularAsks() + toSort(m, false) + '<div class="pair top">' + taxPart() + homeVary(m) + '</div>' + payPart() + '<hr id="band">' +
      '<div class="pair split"><div class="stack side">' + homeBudget(m, x) + debitPart(m, ['Direct Debit', 'Standing order'], 'Direct Debits and standing orders' + inMonth(m), 'dd') + debitPart(m, ['Card'], 'Subscriptions on a card' + inMonth(m), 'cards') + '</div><div class="side">' + txTable(m, 'uk') + '</div></div>' + statementList();
  }
  function debitPart(m, hows, title, id) {
    var d = Core.debits(S, m, hows); if (!d.list.length) return '';
    return '<section id="' + id + '"><h2>' + title + '</h2>' + tb(['Date', 'What'].concat(hows.length > 1 ? ['>Type'] : [], ['>Account', '>What happens next', '#Amount']), d.list.map(function (x) {
      var r = x.reg, tag = x.missing ? tg('Not seen this month', 'o') : x.changed ? tg('Was ' + price(r.amount, r.currency), 'o') : x.later ? tg('Starts in ' + MON[+r.starts.slice(5, 7) - 1]) : '', small = [r.how === 'Standing order' ? r.how : '', accName(r.account), r.next && !/^stays$/i.test(r.next) ? r.next.charAt(0).toLowerCase() + r.next.slice(1) : ''].filter(Boolean).join(', ');
      return { cls: x.later || x.missing ? 'off' : '', c: [x.row ? dm(x.date) : x.later ? MON[+r.starts.slice(5, 7) - 1].slice(0, 3) : '–', h(r.name) + tag + '<small>' + h(small) + '</small>'].concat(hows.length > 1 ? [h(r.how)] : [], [h(accName(r.account)), h(r.next || ''), x.missing ? '–' : h(price(x.amount, r.currency))]) };
    }), ['', 'Total this month'].concat(hows.length > 1 ? [''] : [], ['', '', p2(d.total)])) + '</section>';
  }
  function payPart() {
    var y = homeAt(), P = Core.payslips(S, y, today()), open = edit['Pay and Interest'], other = Core.newestFirst(Core.within(S['Pay and Interest'], y).filter(function (r) { return r.kind !== 'Pay'; })), num_ = function (r, k) { return Number(r[k]) ? cents(r[k]) : '–'; }, cols = 9;
    var cents = function (v) { return '<span class="wide">' + p2(Number(v)) + '</span><span class="slim">' + p0(Number(v)) + '</span>'; };
    var form = function () { return '<tr><td colspan="' + cols + '" class="formcell">' + rowForm('Pay and Interest', open) + '</td></tr>'; };
    var row = function (r, label_, off, tag_) { if (open && !open.isNew && open.id === r.id) return form(); return { cls: 'tap' + (off ? ' off' : ''), at: 'data-row="Pay and Interest" data-id="' + h(r.id) + '"', c: ['<button class="nm" data-open="Pay and Interest" data-id="' + h(r.id) + '">' + h(label_) + '</button>' + (tag_ || '') + (r.note ? '<small class="all">' + h(r.note) + '</small>' : ''), num_(r, 'basic'), num_(r, 'extra'), num_(r, 'allow'), num_(r, 'amount'), num_(r, 'tax'), num_(r, 'ni'), num_(r, 'nest'), num_(r, 'net')] }; };
    var cover = P && P.together.length === 1 ? P.list.filter(function (x) { return !x.row && x.month <= String(P.together[0].date).slice(0, 7); }) : [], joined = cover.length && cover.length === Number(P.together[0].many);
    var body = P ? P.list.filter(function (x) { return !joined || cover.indexOf(x) < 0; }).map(function (x) { return x.row ? row(x.row, MON[+x.month.slice(5) - 1]) : { cls: 'off', c: [MON[+x.month.slice(5) - 1] + tg('Missing', 'o'), '', '', '', '', '', '', '', ''] }; }).concat(P.together.map(function (r) { return row(r, joined ? MON[+cover[cover.length - 1].month.slice(5) - 1] + ' to ' + MON[+cover[0].month.slice(5) - 1] : 'Those ' + r.many + ' together', true, joined ? tg(r.many + ' missing', 'o') : ''); })) : [];
    return '<section id="pay"><div class="row" style="justify-content:space-between"><h2>Payslips, ' + span(y.from, y.to) + '</h2><div class="row" style="gap:8px"><button data-tax="' + (y.year - 1) + '">Earlier</button><button data-tax="' + (y.year + 1) + '">Later</button><button data-open="Pay and Interest" data-id="new">Add one</button></div></div>' + (open && open.isNew ? rowForm('Pay and Interest', open) : open ? '' : errors('Pay and Interest')) +
      (P ? tb(['Month', '>#Basic', '>#Extra days', '>#Allowances', '#Taxable', '#Tax', '>#NI', '>#Pension', '#Take home'], body, ['Year so far', '', '', '', cents(P.amount), cents(P.tax), P.ni ? cents(P.ni) : '–', '', ''], 'pay') : '<p class="soft">No payslips for this tax year yet.</p>') + (other.length ? '<h3>Savings and other income</h3>' + tb(['Date', 'What', '#Amount', '#Tax taken'], other.map(function (r) { return open && !open.isNew && open.id === r.id ? form() : { cls: 'tap', at: 'data-row="Pay and Interest" data-id="' + h(r.id) + '"', c: [dm(r.date), '<button class="nm" data-open="Pay and Interest" data-id="' + h(r.id) + '">' + h(r.kind) + '</button>' + (r.note ? '<small class="all">' + h(r.note) + '</small>' : ''), p2(Number(r.amount)), p2(Number(r.tax) || 0)] }; })) : '') + '</section>';
  }
  function taxPart() {
    var y = homeAt(), T = Core.homeTax(S, y), uk = Core.same(set('home'), 'United Kingdom');
    return '<div class="stack"><section id="hometax"><h2>Tax already taken, ' + h(y.name) + '</h2>' + (T.kinds.length ? tb(['Before tax', '#Amount', '#Tax taken'], T.kinds.map(function (k) { return [h(k.name), p2(k.amount), p2(k.tax)]; }), ['Total', p2(T.amount), p2(T.tax)]) : '<p class="soft">Nothing recorded for this tax year yet.</p>') + '<div class="row"><button class="main" data-go="pack" data-to="uk">' + (uk ? 'UK' : h(titled(set('home')))) + ' tax pack</button></div></section>' + dates(['Tax', 'Other'], 'Dates to remember', 'Tax') + '</div>';
  }

  // ---- The country you live in ----
  function f2(v) { var d = 2; try { d = new Intl.NumberFormat('en-GB', { style: 'currency', currency: set('liveMoney') }).resolvedOptions().maximumFractionDigits; } catch (e) {} return v.toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d }); }
  // The same names are used in the month's table and in the list of payments under it.
  function lineName(k, m) {
    if (k === 'Paid ahead') return Core.moves(S, m).every(function (r) { return r.line !== k || r.group === 'Rent'; }) ? 'Rent paid ahead' : 'Paid ahead';
    return { Cash: 'Cash withdrawals, with fees', 'One-off': 'One-offs', 'Ask me': 'Still to sort', 'Top-up': 'Sent to your account there' }[k] || k;
  }
  function liveHead() {
    var m = monthNow(), L = Core.ledger(S, m, today()), x = Core.spend(S, m, today());
    return moneyHead(titled(live()), [], [(L.any ? days(L.there) + ' there, all in ' : 'All in ') + (set('liveMoney') === 'THB' ? 'baht' : h(set('liveMoney'))) + '.', state(x, L.any)].join(' '));
  }
  // Under the budget is green, over it is red.
  function vary(v, p) { var d = Math.round(v) - Math.round(p); return !p ? '–' : !d ? '0' : '<span class="' + (d > 0 ? 'over' : 'under') + '">' + (d > 0 ? '+' : '−') + fit(Math.abs(d)) + '</span>'; }
  function inMonth(m) { return ' in ' + MON[+m.slice(5) - 1]; }
  function budgetTable(m) {
    var L = Core.ledger(S, m, today()), row = function (n, p, v) { return [n, p ? n0(p) : '–', L.any ? n0(v) : '–', L.any ? vary(v, p) : '–']; };
    var rows = [row('Day to day, a day', L.daily, L.perDay), row('Day to day, month', L.dayPlan, L.day), row('Rent, month', L.plan.Rent, L.by.Rent || 0)]; if (L.plan.Bills) rows.push(row('Bills, month', L.plan.Bills, L.by.Bills || 0));
    return '<section id="month"><h2>Against the budget' + inMonth(m) + '</h2>' + tb(['', '#Budget', '#Spent', '#Variance'], rows) + (L.by['One-off'] ? '<p class="soft" style="font-size:14px">One-offs, not in the budget: ' + n0(L.by['One-off']) + '</p>' : '') + '</section>';
  }
  function short(v) { var a = Math.abs(v); return (v < 0 ? '−' : '') + (a >= 1e6 ? (a / 1e6).toFixed(a >= 1e8 ? 0 : a >= 1e7 ? 1 : 2) + 'm' : a >= 10000 ? (a / 1000).toFixed(a >= 1e5 ? 0 : 1).replace(/\.0$/, '') + 'k' : n0(a)); }
  // On a narrow screen, millions are shortened so the table still fits.
  function fit(v) { return Math.abs(v) < 1e6 ? n0(v) : '<span class="wide">' + n0(v) + '</span><span class="slim">' + short(v) + '</span>'; }
  // One bar a month for what was spent, oldest on the left, with the budget as a line across them. Red is the part over the budget.
  function varianceChart(V, m) {
    var by = chartBy, l = V.list.slice().reverse(), sp = l.map(function (x) { return by === 'day' ? x.perDay : x.day; }), bu = l.map(function (x) { return by === 'day' ? x.daily : x.plan; }), top = Math.max.apply(null, sp.concat(bu, 1)), H = 200, P = 22, y = function (v) { return P + H - Math.max(0, v) / top * H; };
    var same_ = bu.every(function (v) { return Math.round(v) === Math.round(bu[0]); });
    var bars = l.map(function (x, i) {
      var d = Math.round(sp[i]) - Math.round(bu[i]), a = y(sp[i]), b = y(bu[i]), say_ = month(x.month) + ': spent ' + n0(sp[i]) + (by === 'day' ? ' a day' : '') + ', budget ' + n0(bu[i]) + ', ' + (d ? n0(Math.abs(d)) + (d > 0 ? ' over' : ' under') : 'on budget') + '.', cap_ = Math.min(a, b) - 19;
      return '<button class="vb' + (x.month === m && l.length > 1 ? ' on' : '') + (x.trial ? ' tr' : '') + '" ' + 'data-show="' + x.month + '" data-tip="' + h(say_) + '" aria-label="' + h(say_) + '"><i class="s" style="top:' + (d > 0 ? b : a).toFixed(1) + 'px;height:' + (P + H - (d > 0 ? b : a)).toFixed(1) + 'px"></i>' + (d > 0 ? '<i class="o" style="top:' + a.toFixed(1) + 'px;height:' + (b - a).toFixed(1) + 'px"></i>' : '') + '<u style="top:' + b.toFixed(1) + 'px"></u><b style="top:' + (d > 0 ? a - 19 : cap_).toFixed(1) + 'px">' + (by === 'day' ? n0(sp[i]) : short(sp[i])) + '</b><span>' + MON[+x.month.slice(5) - 1].slice(0, 3) + '</span></button>';
    }).join('');
    return '<div class="row" style="justify-content:space-between"><h3>' + (by === 'day' ? 'Spent a day' : 'Spent in the month') + '</h3><div class="pick">' + [['day', 'By day'], ['month', 'By month']].map(function (x) { return '<button data-by="' + x[0] + '" aria-pressed="' + (by === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div></div>' +
      '<div class="vc' + (l.length > 8 ? ' many' : '') + '" style="height:' + (H + P + 26) + 'px">' + bars + '</div><div class="key"><span><i class="s"></i>Spent</span><span><i class="o"></i>Over the budget</span><span><u></u>Budget' + (same_ && bu.length ? ', ' + n0(bu[0]) + (by === 'day' ? ' a day' : '') : by === 'month' ? ', for the days you were there' : '') + '</span></div><p class="tip soft" aria-live="polite"></p>';
  }
  function varianceTable(m) {
    var now = Core.iso(today()).slice(0, 4), V = Core.variance(S, now, today()), row = function (x) { return [n0(x.perDay), vary(x.perDay, x.daily), fit(x.day), vary(x.day, x.plan)]; }; if (!V.list.length) return '';
    if (!V.there) V = Core.variance(S, V.list[0].month.slice(0, 4), today()); // early in January, last year is the one to show
    var rows = V.list.map(function (x) { var n = MON[+x.month.slice(5) - 1].slice(0, 3) + ' ' + x.month.slice(0, 4); return { cls: x.month === m ? 'cur' : '', c: ['<button class="cell" data-show="' + x.month + '">' + n + '</button>' + (x.trial ? tg('Trial') : x.waiting ? tg('Not complete', 'o') : '')].concat(row(x)) }; });
    if (V.there) rows.unshift({ cls: 'sum', c: [V.year + (V.year === now ? ' so far' : '')].concat(row(V)) });
    return '<section id="vary"><h2>Variance over time</h2>' + tb(['Day to day', '#A day', '#Variance', '#Month', '#Variance'], rows) + '<div>' + varianceChart(V, m) + '</div></section>';
  }
  // Each name keeps its colour from month to month.
  var HUE = { Cash: '#257de0', 'Food shopping': '#f47230', 'Eating out': '#00b894', Transport: '#f2a600', Home: '#ee7fac', Clothes: '#008a17', Phones: '#6a4ce2', Health: '#ec4647', Fun: '#7a5230', Travel: '#5a7180', Other: '#aab7bf' };
  function pie(m) {
    var L = Core.ledger(S, m, today()), d = Core.DAY.filter(function (k) { return L.by[k] > 0; }), all_ = Core.sum(d, function (k) { return L.by[k]; }), at = 0; if (!all_) return '';
    var pct = Core.whole(d.map(function (k) { return L.by[k] / all_ * 100; })), pt = function (f) { var a = f * 2 * Math.PI; return (100 + 96 * Math.sin(a)).toFixed(2) + ' ' + (100 - 96 * Math.cos(a)).toFixed(2); };
    var arcs = d.map(function (k, i) { var f = L.by[k] / all_, a = at; at += f; var tip = h(lineName(k, m) + ': ' + n0(L.by[k]) + ', ' + (pct[i] || 'under 1') + '%'); return '<path data-filt="line:' + h(k) + '" data-side="live" data-tip="' + tip + '" fill="' + HUE[k] + '" d="' + (f > 0.9999 ? 'M100 4A96 96 0 1 1 99.9 4Z' : 'M100 100L' + pt(a) + 'A96 96 0 ' + (f > 0.5 ? 1 : 0) + ' 1 ' + pt(at) + 'Z') + '"><title>' + tip + '</title></path>'; }).join('');
    return '<div class="pie"><svg viewBox="0 0 200 200" role="img" aria-label="Day to day spending' + inMonth(m) + ' by group">' + arcs + '</svg><ul>' + d.map(function (k, i) { return '<li><i style="background:' + HUE[k] + '"></i><span>' + h(k === 'Cash' ? 'Cash' : k) + '</span><b>' + (pct[i] || '<1') + '%</b></li>'; }).join('') + '</ul></div><p class="soft" style="font-size:14px">Day to day only. Rent and one-offs aren’t in the pie.</p>';
  }
  function whereTable(m) {
    var L = Core.ledger(S, m, today()), d = Core.DAY.filter(function (k) { return L.by[k]; }), o = ['Rent', 'Bills', 'One-off', 'Paid ahead', 'Ask me', 'Top-up'].filter(function (k) { return L.by[k]; }); if (!L.any) return '';
    var link = function (k) { return '<button class="cell" data-filt="line:' + h(k) + '" data-side="live">' + h(lineName(k, m)) + '</button>'; }, dv = Core.whole(d.map(function (k) { return L.by[k]; })), da = Core.whole(d.map(function (k) { return L.there ? L.by[k] / L.there : 0; }));
    var rest = Core.whole([L.day].concat(o.map(function (k) { return L.by[k]; }), L.local ? [-L.local] : []));
    var rows = d.map(function (k, i) { return [link(k), n0(dv[i]), n0(da[i])]; }).concat([{ cls: 'sum', c: ['Day to day', n0(L.day), n0(L.perDay)] }], o.map(function (k, i) { return [link(k), n0(rest[i + 1]), '']; }), L.local ? [['Paid from your account there, counted when it was sent', '−' + n0(L.local), '']] : []);
    return '<section id="where"><h2>Where it went' + inMonth(m) + '</h2>' + tb(['', '#Month', '#A day'], rows, ['Remitted, same as the ledger', n0(L.total), '']) + '<p class="soft" style="font-size:14px">Tap a line to see its payments.</p>' + pie(m) + '</section>';
  }
  function livePage() {
    var m = monthNow(), yr = m.slice(0, 4), by = [], k_ = yr + '-01', i; for (i = 0; i < 12; i++, k_ = Core.nextMonth(k_)) if (Core.broughtIn(S, k_)) by.unshift(k_); var rem = Core.broughtIn(S, yr);
    return toSort(m, true) + '<div class="pair"><section id="tax"><h2>Remitted to ' + h(titled(live())) + '</h2>' + tb([(live() === 'Thailand' ? 'Tax year ' : '') + yr + (yr + '-12' < set('statementsFrom') ? ', trial' : ''), '#Amount'], by.map(function (k) { return [month(k), n0(Core.broughtIn(S, k))]; }), ['Total', n0(rem)]) + taxes() + '<div class="row"><button class="main" data-go="pack" data-to="live">' + (live() === 'Thailand' ? 'Thai agent pack' : h(titled(live())) + ' pack') + '</button></div></section>' + varianceTable(m) + '</div><hr id="band">' +
      '<div class="pair split"><div class="stack">' + budgetTable(m) + whereTable(m) + cashList(m) + '</div><div class="side">' + txTable(m, 'live') + '</div></div>';
  }
  function taxes() {
    var y = Core.taxYear(S, today()); if (!y) return '';
    var row = function (a, b, minus) { return [a, (minus && b ? '−' : '') + n0(b)]; };
    return tb([h(taxName()) + ' ' + y.year, '#Amount'], [row('Remitted so far', y.so), row('Expected for the year', y.income), [y.resident ? 'Estimated tax' : 'Tax: probably none, as it starts at ' + y.need + ' days', y.resident ? '<b>' + n0(Math.round(y.tax / 1000) * 1000) + '</b>' : '–']]) +
      '<details><summary>How the tax is worked out</summary>' + tb(['', '#Amount'], [row('Remitted so far', y.so), row('Still expected this year', y.rest), row('Set amount for work costs', y.work, true), row('Personal allowance', y.self, true)].concat(y.spouse ? [row('Allowance for a husband or wife', y.spouse, true)] : []), [['Taxed', n0(y.taxed)], ['Tax', n0(y.tax)]]) + '<p class="soft">' + (y.real ? 'The rest of the year comes from what you really spend, ' + own(y.daily) + ' a day over ' + y.full + ' full months, plus the rent in your budget.' : 'The rest of the year comes from your budget, ' + own(y.daily) + ' a day plus rent. After three full months of statements it uses what you really spend.') + ' This is before any credit for ' + h(Core.same(set('home'), 'United Kingdom') ? 'UK tax' : 'tax in ' + set('home')) + ' you’ve paid. Rates checked on ' + date(Core.num(y.checked)) + '. It’s an estimate, not tax advice.</p></details>';
  }
  function statementList() {
    var st = Core.statements(S, today()), first = set('statementsFrom'), last = st.reduce(function (m, x) { return x.month > m ? x.month : m; }, ''), tag = { in: ['', 'In'], waiting: ['', 'Not due yet'], missing: ['o', 'Missing'], late: ['r', 'Late'] };
    var few = st.filter(function (x) { return x.state !== 'in' || x.month === last; }), cut = wide.Statements ? st : few, gone = st.length - few.length;
    return '<section id="statements"><div class="row" style="justify-content:space-between"><h2>Statements</h2>' + (gone ? '<button data-wide="Statements" aria-expanded="' + !!wide.Statements + '">' + (wide.Statements ? 'Show fewer' : 'Show all ' + st.length) + '</button>' : '') + '</div>' + errors('Statements') + (cut.length ? tb(['Month', 'Account', '#'], cut.slice().sort(function (a, b) { return a.month < b.month ? 1 : a.month > b.month ? -1 : 0; }).map(function (x) { return [month(x.month), h(x.name) + tg(tag[x.state][1] + (x.state === 'waiting' ? ', ' + date(x.due) : ''), tag[x.state][0]), '<button class="cell" data-got="' + h(x.account) + '" data-m="' + x.month + '">' + (x.state === 'in' ? 'Undo' : 'I’ve added it') + '</button>']; })) : '<p class="soft">The first ones that count are for ' + month(first) + '. They’ll be listed here when that month ends.</p>') + (gone && !wide.Statements ? '<p class="soft">The other ' + (gone === 1 ? 'one is' : gone + ' are') + ' in.</p>' : '') + '</section>';
  }
  function cashList(m) {
    var c = Core.cash(S, today()), a = Core.num(m + '-01'), b = a + Core.monthDays(m);
    var l = c.parts.filter(function (p) { return p.open ? p.from < b || m === Core.iso(today()).slice(0, 7) : p.from < b && p.to > a; }).reverse();
    return l.length ? '<section id="cash"><h2>How long the cash lasted</h2>' + (l.length ? tb(['Taken out', '#Amount', 'Lasted', '#A day'], l.map(function (p) { return [dm(Core.iso(p.from)), n0(p.amount), p.open ? 'About ' + n0(p.left) + ' left' : days(p.on.length), n0(p.daily)]; })) : '') + '</section>' : '';
  }

  // ---- The house ----
  function houseHead() {
    var H = Core.houseMonth(S, monthNow());
    return moneyHead('House', H.any ? [[H.cost < 0 ? 'It earns you' : 'It costs you', p0(Math.abs(H.cost)), H.planRows.length ? 'Plan ' + p0(H.plan) : ''], ['Rent', H.rent ? p0(H.rent) : '–'], ['Reaches your bank', H.rent ? p0(H.sent) : '–', H.rent ? 'After the agent and tax' : ''], ['Paid out by you', p0(H.out)]] : [['Planned cost', p0(H.plan)]], H.any ? '' : 'Nothing is in for this month yet, so this is the plan.');
  }
  function housePage() {
    var m = monthNow(), t = today(), H = Core.houseMonth(S, m), P = Core.housePlan(S, t), y = homeAt(), Y = Core.house(S, y), open = edit.House, isNew = open && open.isNew;
    var agent = H.list.length ? tb(['From the agent’s statement', '#Amount'], [['Rent', p2(H.rent)]].concat(H.off.map(function (x) { return [h(x.name), '−' + p2(x.amount)]; })), ['Sent to you', p2(H.sent)]) : '';
    var paid = H.paid.length ? tb(['Paid by you', '#Amount'], H.paid.map(function (x) { return [h(x.name), p2(x.amount)]; }), [['Total', p2(H.out)], [H.cost < 0 ? 'The house earns you' : 'The house costs you', p2(Math.abs(H.cost))]]) : '';
    var plan = P ? '<section><h2>A usual month, from ' + month(P.month) + '</h2>' + tb(['', '#Amount'], P.rows.slice().sort(function (a, b) { return a.home - b.home; }).map(function (r) { return [h(r.name), (r.home > 0 ? '−' : '') + p2(Math.abs(r.home))]; }), [P.total > 0 ? 'It costs you' : 'Left for you', p2(Math.abs(P.total))]) + '</section>' : '';
    var trs = Core.moves(S, m).filter(function (r) { return r.part === 'House'; }).map(function (r) { return { date: r.date, t: r.table, id: r.id, name: r.name, from: accName(r.account), v: -r.home }; }).concat(H.list.map(function (r) { return { date: r.date, t: 'House', id: r.id, name: r.kind + (r.note ? ', ' + r.note : ''), from: 'Agent’s statement', v: r.kind === 'Rent' ? Number(r.amount) : -Number(r.amount) }; }));
    var tax = Y.list.length ? '<section><h2>For your tax return, ' + h(y.name) + '</h2>' + tb(['', '#Amount'], Core.HOUSE.filter(function (k) { return Y.by[k]; }).map(function (k) { return [h(k), p2(Y.by[k])]; })) + '</section>' : '';
    var ms = monthRows(function (k) { var z = Core.houseMonth(S, k); return [z.rent ? p0(z.rent) : '–', z.rent ? p0(z.sent) : '–', p0(z.out), p0(z.cost)]; });
    return '<div class="pair"><section id="house"><h2>Money in and out</h2>' + (agent || paid ? agent + paid : '<p class="soft">Nothing for ' + month(m) + ' yet.</p>') + '</section><div class="stack">' + plan + dates(['House'], 'House dates', 'House') + tax + '</div></div>' + (ms.length ? '<section><h2>Month by month</h2>' + tb(['Month', '#Rent', '#Sent to you', '#You paid', '#Cost'], ms) + '</section>' : '') +
      '<section><div class="row" style="justify-content:space-between"><h2>Every house transaction</h2><button data-open="House" data-id="new">Add from the agent’s statement</button></div>' + (isNew ? rowForm('House', open) : open ? '' : errors('House')) + (trs.length ? tb(['Date', 'What', '>From', '#Amount'], Core.newestFirst(trs).map(function (r) { return open && !isNew && r.t === 'House' && open.id === r.id ? '<tr><td colspan="4" class="formcell">' + rowForm('House', open) + '</td></tr>' : { cls: r.t === 'House' ? 'tap' : '', at: r.t === 'House' ? 'data-row="House" data-id="' + h(r.id) + '"' : '', c: [dm(r.date), (r.t === 'House' ? '<button class="nm" data-open="House" data-id="' + h(r.id) + '">' + h(r.name) + '</button>' : h(r.name)) + '<small>' + h(r.from) + '</small>', h(r.from), (r.v < 0 ? '−' : '') + p2(Math.abs(r.v))] }; })) : '<p class="soft">None in ' + month(m) + '.</p>') + '</section>';
  }

  // ---- Fitness ----
  function km(m, d) { return (m / 1000).toLocaleString('en-GB', { minimumFractionDigits: d == null ? 1 : d, maximumFractionDigits: d == null ? 1 : d }); }
  function clock(t) { t = Math.round(t); var a = Math.floor(t / 3600), b = Math.floor(t % 3600 / 60), c = ('0' + t % 60).slice(-2); return a ? a + ':' + ('0' + b).slice(-2) + ':' + c : b + ':' + c; }
  function fitness() {
    var t = today(), l = S['Runs and Swims'], w = Core.weeks(S, t), yr = Core.iso(t).slice(0, 4), first = l.concat(S.Daily).reduce(function (m, r) { var y = String(r.date).slice(0, 4); return y < m ? y : m; }, yr);
    if (!l.length && !S.Daily.length) return '<section><h2>Nothing here yet</h2><p>Runs, swims and steps are added to your sheet from your watch. They’ll show here with your weekly targets.</p><div><button data-go="setup">Set your targets</button></div></section>';
    var y = fitYear || (l.concat(S.Daily).some(function (r) { return String(r.date).slice(0, 4) === yr; }) ? yr : String(+yr - 1)); if (y < first) y = first;
    var now = w.list[w.list.length - 1], left = 6 - (t - now.from), a = w.aim;
    var goal = function (name, n, m, an, am, hit, unit, inRow) {
      if (!an && !am) return '';
      var one = function (v, of, word) { return of ? '<div><div class="meter' + (v >= of ? ' done' : '') + '"><i style="width:' + Math.min(100, v / of * 100).toFixed(1) + '%"></i></div><div>' + word + '</div></div>' : ''; }, dist = function (v) { return unit === 'km' ? km(v).replace(/\.0$/, '') + ' km' : Math.round(v).toLocaleString('en-GB') + ' m'; };
      var need = [an > n ? (an - n) + ' ' + (unit === 'km' ? 'run' : 'swim') + (an - n === 1 ? '' : 's') : '', am > m ? dist(am - m) : ''].filter(Boolean);
      return '<div style="display:grid;gap:10px"><h3>' + name + '</h3><div class="big">' + (hit ? 'Done' : need.length ? need.join(' and ') : 'Done') + '</div>' + (hit ? '' : '<div>to go, with ' + (left ? days(left) + ' left after today' : 'today the last day') + '</div>') + one(n, an, n + ' of ' + an + (unit === 'km' ? ' runs' : ' swims')) + one(m, am, dist(m) + ' of ' + dist(am)) + (inRow > 1 ? '<div><b>' + inRow + ' weeks in a row</b></div>' : '') + '</div>';
    };
    var g = goal('Running', now.runs, now.runM, a.runs, a.runM, now.run, 'km', w.inRow.run) + goal('Swimming', now.swims, now.swimM, a.swims, a.swimM, now.swim, 'm', w.inRow.swim);
    var wk = function (key, hit, aim, unit) {
      var top = Math.max.apply(null, w.list.map(function (x) { return x[key]; }).concat(aim * 1.2, 1));
      return '<div class="cols" style="--aim:' + (aim / top * 100).toFixed(1) + '%">' + w.list.map(function (x, i) { var v = unit === 'km' ? km(x[key]) : Math.round(x[key]).toLocaleString('en-GB'), p = Core.iso(x.from).split('-').map(Number); return '<div class="' + (x[hit] ? 'hit' : '') + '"><span class="v">' + (x[key] ? v : '') + '</span><span class="b"><i style="height:' + (x[key] / top * 100).toFixed(1) + '%"></i></span><span class="d">' + p[2] + '<br>' + MON[p[1] - 1].slice(0, 3) + '</span></div>'; }).join('') + (aim ? '<u></u>' : '') + '</div>';
    };
    var twelve = (a.runM || a.runs ? '<div style="display:grid;gap:10px"><h3>Running, km</h3><div>' + w.hit.run + ' of the last 12 weeks hit</div>' + wk('runM', 'run', a.runM, 'km') + '</div>' : '') + (a.swimM || a.swims ? '<div style="display:grid;gap:10px"><h3>Swimming, metres</h3><div>' + w.hit.swim + ' of the last 12 weeks hit</div>' + wk('swimM', 'swim', a.swimM, 'm') + '</div>' : '');
    return (g ? '<section><h2>This week</h2><div class="two">' + g + '</div></section><section><div><h2>Last 12 weeks</h2><p class="soft">Weeks start on Monday. Dark bars hit the target, for both the number and the distance. The yellow line is the distance.</p></div><div class="two">' + twelve + '</div></section>' : '<section><p>Set weekly targets for running and swimming to be scored on them.</p><div><button data-set="Fitness" data-view="setup">Set targets</button></div></section>') + stepsPart(y) + segPart() + monthsPart(y, first, yr);
  }
  function stepsPart(y) {
    var t = today(), x = Core.steps(S, t, y), ms = Core.fitMonths(S, t, y).filter(function (m) { return m.steps; });
    if (!x) return S.Daily.length ? '' : '<section id="steps"><h2>Steps</h2><p class="soft">Daily steps will show here once your watch is linked. Your target is ' + Number(set('stepsAim')).toLocaleString('en-GB') + ' a day.</p></section>';
    var n = function (v) { return Math.round(v).toLocaleString('en-GB'); }, top = Math.max.apply(null, ms.map(function (m) { return m.steps; }).concat(x.aim * 1.2, 1));
    return '<section id="steps"><h2>Steps in ' + y + '</h2><div class="two"><div><div class="big">' + n(x.average) + ' a day</div><div>' + (x.left ? 'You’re heading for ' + n(Math.round(x.heading / 50) * 50) + ' a day for the year.' : 'Over ' + days(x.days) + '.') + (x.aim ? ' The yellow line is your target of ' + n(x.aim) + '.' : '') + '</div>' + (x.need != null && x.aim ? '<div>' + (x.need > 0 && x.heading < x.aim ? 'To average ' + n(x.aim) + ', you need ' + n(Math.ceil(x.need / 50) * 50) + ' a day from now on.' : 'You’re on course for your target.') + '</div>' : '') + '</div><div class="months12">' + ms.map(function (m) { return '<div><span>' + MON[+m.month.slice(5) - 1].slice(0, 3) + '</span><span class="t"><i style="width:' + (m.steps / top * 100).toFixed(1) + '%"></i>' + (x.aim ? '<u style="left:' + (x.aim / top * 100).toFixed(1) + '%"></u>' : '') + '</span><b>' + n(m.steps) + '</b></div>'; }).join('') + '</div></div></section>';
  }
  function segPart() {
    var l = Core.segments(S).filter(function (x) { return x.count; }); if (!l.length) return '';
    return '<section id="segs"><h2>Your segments</h2>' + tb(['Name', '#Best', '#Latest', '#Runs'], [].concat.apply([], l.map(function (x) {
      var k = 'seg' + x.id, open = wide[k], best = Number(x.best.seconds), last = Number(x.last.seconds);
      return [[ '<button class="cell" data-wide="' + h(k) + '" aria-expanded="' + !!open + '">' + h(x.name) + '</button>' + (x.metres ? ' <i>' + km(x.metres, 2) + ' km</i>' : ''), '<b>' + clock(best) + '</b>', clock(last) + '<small>' + (x.last === x.best ? 'your best' : '+' + clock(last - best)) + '</small>', x.count]].concat(open ? x.list.slice().reverse().map(function (r) { return { cls: 'sub', c: [date(Core.num(r.date)), Number(r.seconds) === best ? 'Best' : '', clock(Number(r.seconds)), ''] }; }) : []);
    }))) + '<p class="soft" style="font-size:14px">Clock time, stops included. Tap one for every time. Tell Claude about a stretch you run often to add it.</p></section>';
  }
  function monthsPart(y, first, yr) {
    var ms = Core.fitMonths(S, today(), y), any = function (k) { return ms.some(function (m) { return m[k]; }); }, tot = function (k) { return ms.reduce(function (x, m) { return x + m[k]; }, 0); }, pace = function (sec, m, per) { return m && sec ? clock(sec / (m / per)) : '–'; };
    var extra_ = [['steps', 'Steps', function (v) { return Math.round(v).toLocaleString('en-GB'); }], ['sleep', 'Sleep, hours', function (v) { return v.toFixed(1); }], ['rest', 'Resting heart rate', function (v) { return Math.round(v); }], ['vo2', 'VO2 max', function (v) { return v.toFixed(1); }]].filter(function (c) { return any(c[0]); });
    var body = ms.slice().reverse().map(function (m) {
      var k = 'fit' + m.month, open = wide[k];
      return '<tr><th scope="row"><button class="cell" data-wide="' + k + '" aria-expanded="' + !!open + '"' + (m.list.length ? '' : ' disabled') + '>' + MON[+m.month.slice(5) - 1].slice(0, 3) + '</button></th><td>' + (m.runs || '–') + '</td><td>' + (m.runM ? km(m.runM) : '–') + '</td><td>' + pace(m.runS, m.runM, 1000) + '</td><td>' + (m.swims || '–') + '</td><td>' + (m.swimM ? km(m.swimM) : '–') + '</td></tr>' + (open ? m.list.map(function (r) { var run = r.kind === 'Run', me = Number(r.metres), se = Number(r.seconds); return '<tr class="sub"><th scope="row" colspan="2">' + date(Core.num(r.date)).replace(/ \d{4}$/, '') + ', ' + (run ? 'run' : 'swim') + '</th><td colspan="4">' + (run ? km(me, 2) + ' km' : Math.round(me).toLocaleString('en-GB') + ' m') + (se ? ' in ' + clock(se) + ', ' + pace(se, me, run ? 1000 : 100) + (run ? ' a km' : ' per 100 m') : '') + (Number(r.heart) ? ', heart rate ' + Math.round(r.heart) : '') + '</td></tr>'; }).join('') : '');
    }).join('');
    return '<section id="fitmonths"><div class="row" style="justify-content:space-between"><div><h2>Month by month, ' + y + '</h2><p class="soft">Tap a month to see each run and swim.</p></div><div class="row"><button data-fit="' + (+y - 1) + '"' + (y <= first ? ' disabled' : '') + '>Earlier</button><button data-fit="' + (+y + 1) + '"' + (y >= yr ? ' disabled' : '') + '>Later</button></div></div><div class="scroll"><table class="nums"><thead><tr><th scope="col">Month</th><th scope="col">Runs</th><th scope="col">Run km</th><th scope="col">Pace</th><th scope="col">Swims</th><th scope="col">Swim km</th></tr></thead><tbody>' + body + '</tbody><tfoot><tr><th scope="row">' + y + '</th><td>' + tot('runs') + '</td><td>' + km(tot('runM')) + '</td><td>' + pace(tot('runS'), tot('runM'), 1000) + '</td><td>' + tot('swims') + '</td><td>' + km(tot('swimM')) + '</td></tr></tfoot></table></div></section>' +
      (extra_.length ? '<section><div><h2>From your watch</h2><p class="soft">Monthly averages.</p></div><div class="scroll"><table class="nums"><thead><tr><th scope="col">Month</th>' + extra_.map(function (c) { return '<th scope="col">' + c[1] + '</th>'; }).join('') + '</tr></thead><tbody>' + ms.filter(function (m) { return extra_.some(function (c) { return m[c[0]]; }); }).reverse().map(function (m) { return '<tr><th scope="row">' + MON[+m.month.slice(5) - 1].slice(0, 3) + '</th>' + extra_.map(function (c) { return '<td>' + (m[c[0]] ? c[2](m[c[0]]) : '–') + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div></section>' : '');
  }

  function homeAt() { var t = Core.homeYear(S, today()), first = Core.homeYear(S, Core.num(set('first'))); return taxAt == null ? (t.year < first.year ? first : t) : Core.homeYear(S, Core.num(taxAt + '-06-01')); }
  // Things still to come, so the soonest is first.
  function dates(areas, title, area) {
    var t = today(), l = Core.keyDates(S, t, areas), open = edit['Key Dates'], warn = Number(set('warn')), here = open && (open.isNew ? areas.indexOf(open.area) >= 0 || open.home === area : l.some(function (d) { return d.row.id === open.id; }));
    return '<section id="dates"><div class="row" style="justify-content:space-between"><h2>' + title + '</h2><button data-open="Key Dates" data-id="new" data-area="' + area + '">Add a date</button></div>' + (here && open.isNew ? rowForm('Key Dates', open) : open ? '' : errors('Key Dates')) + (l.length ? tb(['What', 'When', ''], l.map(function (d) {
      var r = d.row; if (here && !open.isNew && open.id === r.id) return '<tr><td colspan="3" class="formcell">' + rowForm('Key Dates', open) + '</td></tr>';
      return { cls: 'tap', at: 'data-row="Key Dates" data-id="' + h(r.id) + '"', c: ['<button class="nm" data-open="Key Dates" data-id="' + h(r.id) + '">' + h(r.name) + '</button>' + (d.days < 0 ? tg('Passed', 'r') : d.days <= warn ? tg(d.days ? days(d.days) : 'Today', 'o') : '') + (r.note ? '<small class="all">' + h(r.note) + '</small>' : ''), '<span class="nw">' + date(d.date) + '</span>', '<button class="cell" data-did="' + h(r.id) + '">' + (edit.did === r.id ? (r.again === 'Every year' ? 'Tap again: move it on a year' : 'Tap again to remove it') : 'Done') + '</button>'] };
    })) : here ? '' : '<p class="soft">None yet.</p>') + '</section>';
  }

  // ---- The two packs: one for the tax office where you live, one for home ----
  function packAt() {
    var t = today(), k = packKind === 'live', y = function (n) { return k ? +Core.iso(n).slice(0, 4) : Core.homeYear(S, n).year; }, a = y(Core.num(set('first'))), b = Math.max(a, y(t)), l = [], i; for (i = b; i >= a; i--) l.push(String(i));
    // Early in a new year, the one people want is the year that just ended.
    var early = l.length > 1 && +l[0] === y(t) && y(t - 120) < +l[0];
    return { years: l, year: l.indexOf(packYear) >= 0 ? packYear : l[early ? 1 : 0], live: k };
  }
  function packSpan(P) { if (!P.live) { var h_ = Core.homeYear(S, Core.num(P.year + '-06-01')); return { from: h_.from, to: h_.to, name: h_.name, home: h_ }; } return { from: Core.num(P.year + '-01-01'), to: Core.num(P.year + '-12-31'), name: P.year }; }
  function pack() {
    var P = packAt(), Y = packSpan(P), t = today(), where_ = P.live ? live() : set('home'), last = Math.min(Y.to, t);
    var ppl = S.People.map(function (p) {
      var d = Core.daysIn(S, p.id, Y.from, Y.to), used = last >= Y.from ? Core.daysIn(S, p.id, Y.from, last) : { list: [], air: 0, all: 0 }, so = function (c) { var x = used.list.filter(function (q) { return q.country === c; })[0]; return x ? x.days : 0; };
      var fl = Core.newestFirst(S.Flights.filter(function (f) { return Core.people(f).indexOf(p.id) >= 0 && f.status !== 'Missed it' && f.status !== 'Cancelled' && Core.num(f.arrive) >= Y.from && Core.num(f.leave) <= Y.to; }).map(function (f) { return Object.assign({ date: f.leave }, f); }));
      return '<section><h2>' + h(p.name) + ': ' + days(so(where_)) + ' in ' + h(land(where_)) + '</h2><div class="pair"><div>' + tb(['Country', '#Days so far', '#With booked plans'], d.list.map(function (x) { return [h(x.country), so(x.country), x.days]; }).concat(d.air ? [['In the air at midnight', used.air, d.air]] : []), ['Total', used.all, d.all]) + '</div><div>' + (fl.length ? tb(['Leaves', 'From and to', 'Flight', '>Status'], fl.map(function (x) { return [day3(x.leave), h(cap(land(x.from))) + ' to ' + h(land(x.to)) + (x.arrive !== x.leave ? ' <i>lands ' + dm(x.arrive) + '</i>' : ''), h(x.flight), h(x.status)]; })) : '<p class="soft">No flights in these dates.</p>') + '</div></div></section>';
    }).join('');
    var body = P.live ? packLive(P, Y) : packHome(P, Y);
    return '<section class="noprint"><div class="row">' + P.years.map(function (x) { return '<button data-pack="' + x + '"' + (x === P.year ? ' class="main" aria-pressed="true"' : '') + '>' + (P.live ? x : h(Core.homeYear(S, Core.num(x + '-06-01')).name)) + '</button>'; }).join('') + '</div><div class="row"><button class="main" data-do="print">Print or save as a PDF</button><button data-do="lists">Download the list</button><button class="plain" data-go="' + packKind + '">Back</button></div></section><p class="onlyprint">' + h(label('pack')) + ', ' + span(Y.from, Y.to) + ', made on ' + date(t, true) + '</p><p class="noprint soft">' + span(Y.from, Y.to) + '</p>' + body + ppl + '<p class="soft">A person counts as being in the country where they end the day. Made from the details in Life Dashboard. It isn’t tax advice.</p>';
  }
  function remitted(P) { var out = [], m = P.year + '-01', i; for (i = 0; i < 12; i++, m = Core.nextMonth(m)) out = Core.moves(S, m).filter(function (r) { return r.sent; }).concat(out); return out; }
  function packLive(P) {
    var l = remitted(P), acc = [], by = {}, all_ = {}; l.forEach(function (r) { var m = r.date.slice(0, 7), a = accName(r.account) || 'Not sure'; if (acc.indexOf(a) < 0) acc.push(a); (by[m] = by[m] || {})[a] = (by[m][a] || 0) + r.own; by[m].all = (by[m].all || 0) + r.own; all_[a] = (all_[a] || 0) + r.own; all_.all = (all_.all || 0) + r.own; });
    var f = function (v) { return v ? v.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '–'; };
    return '<section><h2>Remitted to ' + h(titled(live())) + ', ' + P.year + '</h2>' + (l.length ? tb(['Month'].concat(acc.map(function (a) { return '#' + h(a); }), ['#Total']), Object.keys(by).sort().reverse().map(function (m) { return [month(m)].concat(acc.map(function (a) { return f(by[m][a]); }), [f(by[m].all)]); }), ['Total'].concat(acc.map(function (a) { return f(all_[a]); }), [f(all_.all)])) + '<p class="soft">In ' + h(set('liveMoney') === 'THB' ? 'baht' : set('liveMoney')) + '. Money counts on the day it’s spent there from an account held abroad, or the day it reaches an account held there. Cash counts in full on the day it’s taken out, with the machine’s fee.</p>' : '<p class="soft">Nothing recorded for this year yet.</p>') + (/^https:\/\//.test(set('taxFiles')) ? '<p class="noprint"><a href="' + h(set('taxFiles')) + '" target="_blank" rel="noopener">Open your accountant’s files, one for each year</a></p>' : '') + '</section>';
  }
  function packHome(P, Y) {
    var T = Core.homeTax(S, Y.home), H = Core.house(S, Y.home), pay = Core.newestFirst(Core.within(S['Pay and Interest'], Y.home)), uk = Core.same(set('home'), 'United Kingdom');
    return '<section><h2>Income and tax taken, ' + h(Y.name) + '</h2>' + (pay.length ? tb(['Date', 'What', '#Before tax', '#Tax taken'], pay.map(function (r) { return [day3(r.date), h(r.kind) + (r.note ? '<small class="pc">' + h(r.note) + '</small>' : ''), p2(Number(r.amount)), p2(Number(r.tax) || 0)]; }), ['Total', '', p2(T.amount), p2(T.tax)]) : '<p class="soft">Nothing recorded yet.</p>') + '</section><section><h2>The house, ' + h(Y.name) + '</h2>' + (H.list.length ? tb(['', '#Amount'], Core.HOUSE.filter(function (k) { return H.by[k]; }).map(function (k) { return [h(k), (k === 'Rent' ? '' : '−') + p2(H.by[k])]; })) : '<p class="soft">Nothing recorded yet.</p>') + '</section>' + (uk ? '<section><h2>Days worked in the UK</h2><p>Days with more than 3 hours of work: <b>' + Core.worked(S, Y.home) + '</b></p></section>' : '');
  }
  function day3(d) { var p = d.split('-').map(Number); return p[2] + '\u00a0' + MON[p[1] - 1].slice(0, 3) + '\u00a0' + p[0]; }
  function lists() {
    var P = packAt(), Y = packSpan(P), out;
    if (P.live) out = [['Date', 'What', 'Type', set('liveMoney'), 'Fee included', 'From']].concat(remitted(P).reverse().map(function (r) { return [r.date, r.name, r.table === 'Cash' ? 'Cash' : r.kind === 'Top-up' ? 'Transfer' : r.group, r.own.toFixed(2), r.fee ? r.fee.toFixed(2) : '', accName(r.account)]; }));
    else out = [['List', 'Date', 'What', 'Amount', 'Tax taken', 'Note']].concat(Core.within(S['Pay and Interest'], Y.home).map(function (r) { return ['Income', r.date, r.kind, r.amount, r.tax, r.note]; }), Core.within(S.House, Y.home).map(function (r) { return ['House', r.date, r.kind, r.amount, '', r.note]; }), Core.within(S['Days Worked'], Y.home).map(function (r) { return ['Day worked', r.date, '', '', '', r.note]; }));
    // A cell that starts like a formula is kept as text.
    save(label('pack') + ' ' + Y.name + '.csv', '\ufeff' + out.map(function (r) { return r.map(function (v) { v = v == null ? '' : String(v); if (/^[=+@\t]/.test(v) || /^-(?!\d+(\.\d+)?$)/.test(v)) v = "'" + v; return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(','); }).join('\r\n'), 'text/csv');
  }
  function save(name, text, type) { var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: type })); a.download = name; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000); }

  // ---- Set up ----
  function field(c, v, id) {
    v = v == null ? '' : String(v); var a = 'id="' + h(id) + '" name="' + c.key + '"', o = function (list) { return '<select ' + a + '>' + list.map(function (x) { return '<option value="' + h(x[0]) + '"' + (x[0] === v ? ' selected' : '') + '>' + h(x[1]) + '</option>'; }).join('') + '</select>'; };
    if (c.type === 'people') { var on = Core.people({ people: v }); return '<fieldset><legend>' + h(c.label) + '</legend><div>' + S.People.map(function (p) { return '<label class="tick"><input type="checkbox" id="' + h(id + p.id) + '" name="people" value="' + h(p.id) + '"' + (on.indexOf(p.id) >= 0 ? ' checked' : '') + '>' + h(p.name) + '</label>'; }).join('') + '</div></fieldset>'; }
    var body, ppl = S.People.map(function (p) { return [p.id, p.name]; });
    if (c.type === 'yesno') body = o([['Yes', 'Yes'], ['No', 'No']]);
    else if (c.type === 'person') body = o([['', 'Choose']].concat(ppl));
    else if (c.type === 'personOrAll') body = o([['', 'Shared']].concat(ppl));
    else if (c.type === 'account') body = o([['', 'Not sure']].concat(S.Accounts.map(function (x) { return [x.id, x.name]; })));
    else if (c.type === 'currency') body = o([set('homeMoney'), set('liveMoney')].map(function (x) { return [x, x]; }));
    else if (c.type === 'choice') body = o(c.options.map(function (x) { return [x, INSIDE.indexOf(x) >= 0 ? where(x) : x || c.empty || 'Ask me if it looks wrong']; }));
    else body = '<input ' + a + ' value="' + h(v) + '"' + (c.type === 'date' ? ' type="date"' : c.type === 'month' ? ' type="month"' : c.type === 'time' ? ' type="time"' : c.type === 'number' ? ' inputmode="decimal"' : c.type === 'country' ? ' list="lands"' : '') + ' autocomplete="off">';
    return '<label for="' + h(id) + '">' + h(c.label) + body + (c.help ? '<small>' + h(c.help) + '</small>' : '') + '</label>';
  }
  var SETUP = [['People', 'People', 'Everyone whose days you want to count.', 'Add a person'], ['Limits', 'Day limits', 'Tax or visa limits on days in a country.', 'Add a limit'], ['Accounts', 'Bank accounts', 'Every account that shows what you spend, at home and abroad.', 'Add an account'], ['Budget Lines', 'Budget', 'What you plan to spend.', 'Add a line'], ['Regular Payments', 'Regular payments', 'Direct Debits, standing orders and subscriptions you know about. Anything else is flagged.', 'Add a regular payment']];
  function aims(a, b, u) { return [Number(set(a)) ? set(a) : '', Number(set(b)) ? Number(set(b)).toLocaleString('en-GB') + ' ' + u : ''].filter(Boolean); }
  function setLine(g) {
    var v = function (k) { return set(k); };
    if (g === 'Countries') return 'Home is ' + land(v('home')) + '. You live in ' + land(v('live')) + '.';
    if (g === 'Money') return price(1, v('homeMoney')) + ' = ' + (Core.same(v('homeMoney'), v('liveMoney')) ? '1' : Number(v('rate')).toLocaleString('en-GB') + ' ' + (v('liveMoney') === 'THB' ? 'baht' : v('liveMoney')));
    if (g === 'Tracking') return (Core.person(S, v('me')) ? 'You’re ' + Core.person(S, v('me')).name + '. ' : '') + 'Days are counted from ' + date(Core.num(v('first'))) + (Math.abs(Core.num(v('first')) - today()) > 300 ? '' : ' ' + v('first').slice(0, 4)) + '. Warnings start ' + v('warn') + ' days before a visa date.';
    if (g === 'Wealth') return Core.yes(v('wealth')) ? 'On, behind a PIN. Its figures are in a file of their own.' : 'Off.';
    if (g === 'Fitness') {
      if (!Core.yes(v('fitness'))) return 'Off.';
      var a = aims('runsAim', 'runKmAim', 'km'), b = aims('swimsAim', 'swimMAim', 'm');
      return 'On. ' + (Number(v('stepsAim')) ? Number(v('stepsAim')).toLocaleString('en-GB') + ' steps a day.' : '') + (a.length ? ' Running: ' + (Number(v('runsAim')) ? a[0] + ' runs' : '') + (a.length > 1 ? ' and ' + a[1] : Number(v('runsAim')) ? '' : a[0]) + ' a week.' : '') + (b.length ? ' Swimming: ' + (Number(v('swimsAim')) ? b[0] + ' swims' : '') + (b.length > 1 ? ' and ' + b[1] : Number(v('swimsAim')) ? '' : b[0]) + ' a week.' : '');
    }
    return Core.yes(v('budget')) ? 'On, with statements from ' + month(v('statementsFrom')) + '.' + (Number(v('setup')) ? ' Set-up budget for one-offs: ' + own(Number(v('setup'))) + '.' : '') + (Core.rules(S).tax ? ' ' + taxName() + (Core.yes(v('spouse')) ? ' includes' : ' leaves out') + ' the allowance for a husband or wife.' : '') + (Number(v('workMost')) ? ' At most ' + v('workMost') + ' days worked in ' + land(v('home')) + ' a tax year.' : '') : 'Off.';
  }
  function setFields(g) { return Core.SETTINGS.filter(function (c) { return c.group === g && (!c.only || Core.rules(S)[c.only]); }); }
  function settings() {
    var gs = Core.SETTINGS.map(function (c) { return c.group; }).filter(function (x, i, l) { return l.indexOf(x) === i; });
    return '<section><h2>Settings</h2>' + (edit.settings ? '' : errors('Settings')) + '<div class="list">' + gs.map(function (g) {
      if (edit.settings === g) return '<form class="item" data-form="settings" data-g="' + g + '" style="width:100%" novalidate><h3>' + g + '</h3>' + errors('Settings') + '<div class="fields">' + setFields(g).map(function (c) { return field(c, (errs.typed || {})[c.key] != null ? errs.typed[c.key] : set(c.key), 's-' + c.key); }).join('') + '</div><div class="row"><button class="main">Save</button><button type="button" data-set="">Cancel</button></div></form>';
      return '<div><div style="flex:1 1 240px"><h3>' + g + '</h3><div class="soft">' + h(setLine(g)) + '</div></div><button data-set="' + g + '" aria-label="Change ' + g.toLowerCase() + '">Change</button></div>';
    }).join('') + '</div></section>';
  }
  function part(x) {
    var t = x[0], open = edit[t], l = S[t], long = l.length > 5 && !wide[t] && !open, nm = function (r) { return t === 'Limits' && r.person ? names([r.person]) + ' in ' + land(r.country) : r.name || 'New ' + Core.TABLES[t].one; };
    return '<section><div class="row" style="justify-content:space-between"><div style="flex:1 1 260px"><h2>' + x[1] + '</h2><p class="soft">' + x[2] + '</p></div>' + (l.length > 5 ? '<button data-wide="' + h(t) + '" aria-expanded="' + !long + '">' + (long ? 'Show all ' + l.length : 'Hide the list') + '</button>' : '') + '</div>' + (open ? '' : errors(t)) + (long ? '' : '<div class="list">' + l.map(function (r) {
      return open && open.id === r.id ? rowForm(t, open) : '<div><div style="flex:1 1 200px"><h3>' + h(nm(r)) + '</h3><div class="soft">' + h(line(t, r)) + '</div></div><button data-open="' + h(t) + '" data-id="' + h(r.id) + '">Change</button></div>';
    }).join('') + '</div>') + (open && open.isNew ? rowForm(t, open) : '<div><button data-open="' + h(t) + '" data-id="new">' + x[3] + '</button></div>') + '</section>';
  }
  function setup() {
    var fresh = !S.People.length, on = yesBudget(), intro = fresh ? '<section><h2>Three things to start</h2><p>1. Check the countries and money below.<br>2. Add each person, with the days they’re allowed each visit.<br>3. Add your flights on the Trips page.</p></section>' : '';
    var parts = SETUP.filter(function (x) { return on || x[0] === 'People' || x[0] === 'Limits'; }).map(part);
    return intro + (fresh ? settings() + parts.join('') : parts[0] + settings() + parts.slice(1).join('')) + keeping() + '<p class="soft">Life Dashboard ' + VERSION + '. It counts days and money. It doesn’t give visa, tax or financial advice. Check official dates yourself.</p>';
  }
  function keeping() {
    var g = Google.ready();
    return '<section><div><h2>Where it’s kept</h2><p class="soft">' + (D.sheet ? 'On this device, and in your Google Sheet, “' + h(D.sheet.name || 'Life Dashboard') + '”.' : 'Only on this device. If you clear this browser’s data, it goes too, so save a copy now and then.') + '</p></div><div class="row">' +
      (D.sheet ? '<a href="https://docs.google.com/spreadsheets/d/' + encodeURIComponent(D.sheet.id) + '" target="_blank" rel="noopener">Open the sheet</a><button data-do="unlink">' + (edit.ask === 'unlink' ? 'Tap again to disconnect it' : 'Disconnect the sheet') + '</button>' : g ? '<button class="main" data-do="pick">Connect a Google Sheet</button><button data-do="make">Make a new sheet for me</button>' : '') +
      '<button data-do="save">Save a copy</button><button data-do="load">Load a copy</button><button class="plain" data-do="wipe">' + (edit.ask === 'wipe' ? 'Tap again to remove everything from this device' : 'Start again') + '</button></div>' + (g && !D.sheet ? '<p class="soft">With a sheet, your phone and PC match, and anyone you share the sheet with can use the app too. The app can only open the sheet you choose.</p>' : '') + '<p><a href="privacy.html">Privacy</a></p></section>';
  }
  function line(t, r) {
    if (t === 'People') return [r.stay ? r.stay + ' days a visit' : 'No visit limit', Core.yes(r.report) ? '90-day reports' : '', r.leaveBy ? 'stamped until ' + date(Core.num(r.leaveBy)) : '', Number(r.extend) ? 'can extend by ' + r.extend + ' days' : '', r.visaBy ? 'visa to be used by ' + date(Core.num(r.visaBy)) : ''].filter(Boolean).join(', ');
    if (t === 'Limits') return r.kind + ' ' + r.days + (r.count === 'Weekdays' ? ' weekdays' : ' days') + (r.aim ? ', aiming for ' + r.aim : '') + ', ' + span(Core.num(r.from), Core.num(r.to));
    if (t === 'Accounts') return [r.owner ? names([r.owner]) + '’s' : 'Shared', 'used ' + where(r.where).charAt(0).toLowerCase() + where(r.where).slice(1), Core.same(r.currency, 'THB') ? 'in baht' : r.currency === 'GBP' ? 'in pounds' : 'in ' + r.currency, r.statements === 'Every month' ? 'statement by day ' + (r.due || 3) : r.statements === 'None' ? 'no statements' : 'statement only if used'].join(', ');
    if (t === 'Regular Payments') return price(r.amount, r.currency) + ' a ' + r.per.toLowerCase() + (r.status === 'Yes' ? '' : ', ' + r.status.toLowerCase());
    if (t === 'Spending') return price(r.amount, r.currency) + ', ' + date(Core.num(r.date)) + ', ' + r.kind.toLowerCase();
    return (Number(r.amount) < 0 ? price(-r.amount, r.currency) + ' coming in' : price(r.amount, r.currency)) + ' a ' + r.per.toLowerCase() + ', ' + where(r.where).toLowerCase().replace(set('live').toLowerCase(), set('live')) + (r.from ? ', from ' + date(Core.num(r.from)) : '');
  }
  function rowForm(t, r) {
    return '<form class="item" data-form="row" data-t="' + h(t) + '" style="width:100%" novalidate>' + errors(t) + '<div class="fields">' + Core.TABLES[t].cols.filter(function (c) { return c.type !== 'id' && c.type !== 'auto'; }).map(function (c) { return field(c, r[c.key], 'r-' + c.key); }).join('') + '</div><div class="row"><button class="main"' + '>Save</button><button type="button" data-cancel="' + h(t) + '">Cancel</button>' + (r.isNew ? '' : '<button type="button" class="plain" data-remove="' + h(t) + '">' + (edit.sure ? 'Tap again to delete it' : 'Delete') + '</button>') + '</div></form>';
  }

  // ---- Drawing ----
  var VIEWS = { now: 'Now', trips: 'Trips', uk: 'UK', live: 'Live', house: 'House', wealth: 'Wealth', fitness: 'Fitness', setup: 'Set up', pack: 'Pack' };
  function shows(v) { return v === 'uk' || v === 'live' || v === 'pack' ? yesBudget() : v === 'fitness' || v === 'wealth' ? Core.yes(set(v)) : v === 'house' ? yesBudget() && (Core.same(set('home'), 'United Kingdom') || S.House.length > 0 || S['Budget Lines'].some(function (r) { return r.part === 'House'; })) : true; }
  function label(v) { return v === 'uk' ? (Core.same(set('home'), 'United Kingdom') ? 'UK' : titled(set('home'))) : v === 'live' ? titled(live()) : v === 'pack' ? (packKind === 'live' ? (live() === 'Thailand' ? 'Thai agent pack' : titled(live()) + ' pack') : label('uk') + ' tax pack') : VIEWS[v]; }
  var COG = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="2.2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1"/></svg>';
  function draw() {
    Wealth.demoIf(!!(D && D.demo), function () { return demoWealth(today()); });
    if (!D) return welcome();
    if (!S.People.length) view = 'setup';
    if (!shows(view)) view = 'now';
    var on = view === 'pack' ? packKind : view, tabs = Object.keys(VIEWS).filter(function (v) { return v !== 'setup' && v !== 'pack' && shows(v); });
    var nav = '<div class="hd"><b>' + date(today(), true) + '</b>' + (S.People.length ? '<nav aria-label="Pages"' + (tabs.length > 6 ? ' class="many"' : '') + '>' + tabs.map(function (v) { return '<button data-go="' + v + '"' + (v === on ? ' aria-current="page"' : '') + '>' + h(label(v)) + '</button>'; }).join('') + '</nav>' : '') + '<button class="cog" data-go="setup" aria-label="Set up" title="Set up"' + (view === 'setup' ? ' aria-current="page"' : '') + '>' + COG + '</button></div>';
    var HEAD = { uk: ukHead, live: liveHead, house: houseHead, wealth: Wealth.head }, BODY = { trips: trips, uk: ukPage, live: livePage, house: housePage, wealth: Wealth.page, fitness: fitness, pack: pack, setup: setup };
    $('app').innerHTML = (D.demo ? '<div class="demo"><div class="in row"><span>These people and figures are made up. Change anything you like.</span><button data-do="own">Start with my own details</button></div></div>' : '') + (S.People.length ? strip() : '') + (can ? '' : '<div class="strip red"><div class="in">This browser isn’t letting the app keep anything. Your changes will go when you close it.</div></div>') + linkLine() + (note ? '<div class="in" style="padding-block:12px"><div class="err" role="alert"><p>' + h(note) + '</p></div></div>' : '') + clashList() + '<header class="sea"><div class="in">' + nav + (view === 'now' ? top() + asks() + timeline() + visa() : HEAD[view] ? HEAD[view]() : '<h1>' + h(label(view)) + '</h1>') + '</div></header><main class="in">' + (view === 'now' ? errors('Flights') + errors('Checklist') + arriving() + facts() + soonList() : BODY[view]()) + '</main>';
  }
  function soonList() {
    var f = S.Flights.filter(function (x) { return x.status === 'Booked' && Core.num(x.leave) >= today(); }).sort(flightOrder).slice(0, 3);
    return '<section><h2>Next flights</h2><div class="list">' + (f.map(function (x) { return '<div><div><h3>' + h(cap(land(x.from))) + ' to ' + h(land(x.to)) + '</h3><div>' + h(cap(who(Core.people(x)))) + (x.flight ? ', ' + h(x.flight) : '') + '</div>' + flightWhen(x) + '</div></div>'; }).join('') || '<p class="soft">Nothing booked.</p>') + '</div><div><button class="main" data-edit="new">Add a flight</button></div></section>';
  }
  function go(v, to) { view = v; edit = {}; errs = {}; filt = {}; if (v === 'pack') packKind = to || packKind; else if (v === 'live' && to === 'month') shown = ''; draw(); scrollTo(0, 0); var e = to && to !== 'month' && v !== 'pack' && $(to); if (e) e.scrollIntoView({ block: 'start' }); }
  function read(form) { var o = {}; [].forEach.call(form.elements, function (e) { if (!e.name) return; if (e.type === 'checkbox') { o.people = o.people || []; if (e.checked) o.people.push(e.value); } else o[e.name] = e.value.trim(); }); if (o.people) o.people = o.people.join(', '); return o; }
  function keep(form) { var t = form.dataset.form === 'flight' ? 'Flights' : form.dataset.t; if (t && edit[t]) Object.assign(edit[t], read(form)); return t; }
  function put(t, row, done) { var r = copy(row), isNew = r.isNew; delete r.isNew; delete r.home; store(t, isNew ? S[t].concat(r) : S[t].map(function (x) { return x.id === r.id ? r : x; }), done); }

  document.addEventListener('submit', function (e) {
    e.preventDefault(); var f = e.target; if (f.dataset.wf) return;
    if (f.dataset.form === 'settings') { var o = read(f); store('Settings', Core.SETTINGS.map(function (c) { return { id: c.key, value: o[c.key] == null ? set(c.key) : o[c.key] }; }), function () { delete edit.settings; delete errs.typed; }); if (errs.Settings) { errs.typed = o; draw(); } return; }
    var t = keep(f), r = edit[t];
    if (t === 'Flights' && !r.arrive) r.arrive = r.leave;
    if (t === 'People') { var was = Core.person(S, r.id) || {}, v = r.isNew ? '' : Core.visitNow(S, r.id, today()); if (r.leaveBy !== (was.leaveBy || '')) r.leaveFor = r.leaveBy ? v : ''; if (r.reportBy !== (was.reportBy || '')) r.reportFor = r.reportBy ? v : ''; }
    put(t, r);
  });
  document.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) b = e.target.closest('path[data-filt]'); if (!b && D) { var tr = e.target.closest('tr[data-row]'); if (tr && !e.target.closest('a,form')) b = tr.querySelector('.nm'); } if (!b || !D) return; var d = b.dataset, form = b.closest('form');
    if (form && b.type === 'button') keep(form);
    if (!d.remove && !d.drop) edit.sure = false; if (!d.do) edit.ask = ''; if (!d.did) edit.did = '';
    if (d.do || d.sync || d.settle) return;
    if (d.go) go(d.go, d.to);
    else if (d.status) store('Flights', S.Flights.map(function (f) { return f.id === d.id ? Object.assign({}, f, { status: d.status }) : f; }));
    else if (d.edit) { view = 'trips'; errs = {}; edit = { Flights: d.edit === 'new' ? { id: newId(), isNew: true, from: set('live'), to: '', people: S.People.map(function (p) { return p.id; }).join(', '), status: 'Booked' } : copy(S.Flights.filter(function (f) { return f.id === d.edit; })[0]) }; draw(); scrollTo(0, 0); }
    else if (d.open) { errs = {}; edit = {}; if (d.view) view = d.view; edit[d.open] = d.id === 'new' ? Object.assign(blank(d.open), d.area ? { area: d.area, home: d.area } : {}) : copy(S[d.open].filter(function (r) { return r.id === d.id; })[0]); draw(); var f = document.querySelector('form[data-t="' + d.open + '"]'); if (f) f.scrollIntoView({ block: 'nearest' }); }
    else if (d.cancel) { delete edit[d.cancel]; delete errs[d.cancel]; draw(); }
    else if (d.drop || d.remove) { var t = d.drop ? 'Flights' : d.remove, id = edit[t].id; if (!edit.sure) { edit.sure = true; return draw(); } edit.sure = false; store(t, S[t].filter(function (r) { return r.id !== id; })); }
    else if (d.month) { var m = monthNow(); filt = {}; shown = d.month === '1' ? Core.nextMonth(m) : Core.iso(Core.num(m + '-01') - 1).slice(0, 7); draw(); }
    else if (d.show) { shown = d.show; filt = {}; edit = {}; draw(); var bd = $('band'); if (bd) bd.scrollIntoView({ block: 'start' }); else scrollTo(0, 0); }
    else if (d.by) { chartBy = d.by; draw(); }
    else if (d.hby) { homeBy = d.hby; draw(); }
    else if (d.filt != null) { filt[d.side] = d.filt; draw(); var tx = $('tx'); if (tx && (d.filt.slice(0, 5) === 'line:' || b.className === 'cell')) tx.scrollIntoView({ block: 'start' }); }
    else if (d.set != null) { errs = {}; if (d.view) view = d.view; edit = d.set ? { settings: d.set } : {}; draw(); var sf = document.querySelector('form[data-form=settings]'); if (sf) sf.scrollIntoView({ block: 'nearest' }); }
    else if (d.fit) { fitYear = d.fit; draw(); }
    else if (d.tax) { taxAt = d.tax; edit = {}; draw(); }
    else if (d.pack) { packYear = d.pack; draw(); }
    else if (d.did) { if (edit.did !== d.did) { edit.did = d.did; return draw(); } edit.did = ''; store('Key Dates', S['Key Dates'].map(function (x) { return x.id !== d.did ? x : x.again === 'Every year' ? Object.assign({}, x, { date: Core.yearOn(x.date) }) : null; }).filter(Boolean)); }
    else if (d.wide) { wide[d.wide] = !wide[d.wide]; draw(); }
    else if (d.tick) { var tid = d.tick + '-' + d.who + '-' + d.in, had = S.Checklist.some(function (x) { return x.id === tid; }); store('Checklist', had ? S.Checklist.filter(function (x) { return x.id !== tid; }) : S.Checklist.concat({ id: tid, what: d.tick, person: d.who, visit: d.in, done: Core.iso(today()) })); }
    else if (d.kind) store('Spending', S.Spending.map(function (r) { return r.id === d.id ? Object.assign({}, r, { kind: d.kind }) : r; }));
    else if (d.reg) { var g = Core.newRegular(S)[+d.n]; if (!g) return draw(); store('Regular Payments', g.row ? S['Regular Payments'].map(function (r) { return r.id === g.row.id ? Object.assign({}, r, { status: d.reg }) : r; }) : S['Regular Payments'].concat({ id: newId(), name: g.name, amount: g.amount, currency: g.currency, per: 'Month', account: g.account, status: d.reg, seen: g.seen })); }
    else if (d.regid) store('Regular Payments', S['Regular Payments'].map(function (r) { return r.id === d.regid ? Object.assign({}, r, { status: 'Not regular' }) : r; }));
    else if (d.got) { var has = S.Statements.some(function (x) { return x.account === d.got && x.month === d.m; }); store('Statements', has ? S.Statements.filter(function (x) { return !(x.account === d.got && x.month === d.m); }) : S.Statements.concat({ id: newId(), account: d.got, month: d.m, added: Core.iso(today()) })); }
  });
  function tip(e) { var b = e.target.closest && e.target.closest('[data-tip]'), p = b && document.querySelector('.tip'); if (p && b.classList.contains('vb')) p.textContent = b.dataset.tip; }
  document.addEventListener('mouseover', tip); document.addEventListener('focusin', tip);
  document.addEventListener('change', function (e) { if (e.target.id !== 'mpick') return; shown = e.target.value; filt = {}; edit = {}; draw(); });
  function blank(t) {
    var r = { id: newId(), isNew: true };
    return Object.assign(r, { People: { start: set('home'), report: 'No' }, Cash: { date: Core.iso(today()), spread: '' }, Spending: { date: Core.iso(today()), currency: set(view === 'uk' ? 'homeMoney' : 'liveMoney'), where: view === 'uk' ? 'Outside' : 'Inside', group: 'Other', kind: 'Everyday' }, 'Regular Payments': { currency: set('homeMoney'), per: 'Month', status: 'Yes' }, Limits: { country: set('home'), kind: 'No more than', count: 'Every day' }, Accounts: { where: 'Inside', currency: set('homeMoney'), statements: 'Every month', due: '3' }, House: { date: Core.iso(today()), kind: 'Rent' }, 'Pay and Interest': { date: Core.iso(today()), kind: 'Pay' }, 'Days Worked': { date: Core.iso(today()) }, 'Key Dates': { area: 'House', again: 'Every year' }, 'Budget Lines': { where: 'Inside', currency: set('liveMoney'), per: 'Month' } }[t]);
  }
  function welcome() {
    $('app').innerHTML = '<header class="sea"><div class="in" style="padding-block:clamp(24px,8vh,90px)"><h1>Know your days.<br>Know your visa dates.</h1><p style="font-size:19px;max-width:34em">For people living abroad. It counts everyone’s days in each country, warns you before visa dates, and can keep a budget.</p><div class="row"><button class="sun" data-do="demo">Try it with made-up people</button><button data-do="own">Start with my own details</button>' + (Google.ready() ? '<button data-do="pick">I already have a sheet</button>' : '') + '</div><p style="color:var(--sky)">No account needed. What you type stays on this device unless you connect a Google Sheet. <a href="privacy.html" style="color:inherit">Privacy</a></p>' + (note ? '<div class="err" role="alert"><p>' + h(note) + '</p></div>' : '') + '</div></header>';
  }
  // Redraws only when nobody has a form open, so nothing typed is lost.
  function quiet() { if (document.querySelector('#app form')) { var l = $('linkline'); if (l) { if (D.synced && Date.now() - D.synced < 6e4) l.textContent = 'Matched your sheet just now'; l.nextElementSibling.disabled = busy; } return; } draw(); }
  function act(what) {
    if (what === 'demo' || what === 'own') { D = { data: what === 'demo' ? demoData(today()) : freshData(), base: blankData(), sheet: null, synced: 0, demo: what === 'demo' }; S = D.data; keepIt(); go(what === 'own' ? 'setup' : 'now'); }
    else if (what === 'pick' || what === 'make') connect(what);
    else if (what === 'unlink' || what === 'wipe') { if (edit.ask !== what) { edit.ask = what; return draw(); } edit.ask = ''; if (what === 'unlink') { D.sheet = null; D.base = blankData(); clashes = []; keepIt(); return draw(); } try { localStorage.removeItem(KEY); } catch (e) {} Wealth.wipe(); D = null; S = null; clashes = []; note = ''; shown = ''; view = 'now'; draw(); }
    else if (what === 'save') save('Life Dashboard ' + Core.iso(today()) + '.json', JSON.stringify({ app: 'life-dashboard', version: 1, data: S }, null, 1), 'application/json');
    else if (what === 'print') print();
    else if (what === 'lists') lists();
    else if (what === 'load') { var f = document.createElement('input'); f.type = 'file'; f.accept = '.json,application/json'; f.onchange = function () { f.files[0].text().then(function (t) {
      var x = JSON.parse(t); if (!x || x.app !== 'life-dashboard' || !x.data) throw 0; var n = blankData();
      Object.keys(n).forEach(function (k) { n[k] = (x.data[k] || []).map(function (r) { var o = {}; Core.TABLES[k].cols.forEach(function (c) { o[c.key] = r[c.key] == null ? '' : String(r[c.key]); }); return o; }); if (n[k].length && Core.check(k, n[k], n).length) throw 0; });
      D.data = S = n; D.demo = false; keepIt(); note = ''; go('now'); say('Copy loaded');
    }).catch(function () { note = 'That file isn’t a copy saved by this app, or it’s damaged. Nothing was changed.'; draw(); seeNote(); }); }; f.click(); }
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return; var d = b.dataset;
    if (d.do) act(d.do); else if (d.sync) sync(); else if (d.settle) settle(+d.settle, !!d.mine);
  });
  document.addEventListener('click', checkSelf);
  // Another tab of the app changed something.
  window.addEventListener('storage', function (e) { if (e.key === KEY && !busy) { D = null; S = null; open(); quiet(); } });
  Wealth.start({ h: h, tb: tb, tg: tg, p0: p0, today: today, draw: function () { draw(); }, showing: function () { return view === 'wealth'; }, mainSheet: function () { return D && D.sheet ? D.sheet.id : ''; } });
  open(); draw(); Google.warm().catch(function () {});
  // A dashboard left open overnight should show the new day.
  var seenDay = today(); document.addEventListener('visibilitychange', function () { if (!document.hidden && today() !== seenDay) { seenDay = today(); quiet(); } });
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(function () {});
})();
