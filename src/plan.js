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
