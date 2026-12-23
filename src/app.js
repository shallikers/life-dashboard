// The page. Everything is kept on this device first, so it opens at once and works offline.
// If a Google Sheet is connected, changes go there when you're signed in.
(function () {
  var KEY = 'life-dashboard-1', D = null, S = null, view = 'now', edit = {}, errs = {}, busy = false, clashes = [], note = '', can = true, shown = '', all = false;
  var $ = function (id) { return document.getElementById(id); };
  var MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var INSIDE = ['Inside', 'Outside', 'Both'];

  function h(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function today() { if (window.TODAY) return Core.num(window.TODAY); var d = new Date(); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); }
  function date(n, full) { var p = Core.iso(n).split('-').map(Number); return (full ? DAY[Core.weekday(n)] + ' ' : '') + p[2] + ' ' + MON[p[1] - 1] + (full || Math.abs(n - today()) > 300 ? ' ' + p[0] : ''); }
  function month(m) { return MON[+m.slice(5) - 1] + ' ' + m.slice(0, 4); }
  function days(n) { return n + (n === 1 ? ' day' : ' days'); }
  function set(k) { return Core.setting(S, k); }
  function money(v, cur) { try { return new Intl.NumberFormat('en-GB', { style: 'currency', currency: cur, currencyDisplay: 'narrowSymbol', maximumFractionDigits: 0 }).format(v).replace('-', '−'); } catch (e) { return Math.round(v).toLocaleString('en-GB') + ' ' + cur; } }
  function own(v) { return Math.round(v).toLocaleString('en-GB') + ' ' + (set('liveMoney') === 'THB' ? 'baht' : set('liveMoney')); }
  function names(ids) { var a = ids.map(function (i) { var p = Core.person(S, i); return p ? p.name : i; }); return a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : a[0] || ''; }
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
  function sync() {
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
    }).catch(fail);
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
  function rowName(t, r) { return t === 'Settings' ? (Core.SETTINGS.filter(function (x) { return x.key === r.id; })[0] || { label: r.id }).label : t === 'Flights' ? r.from + ' to ' + r.to : t === 'Limits' ? names([r.person]) + ', ' + r.country : t === 'Cash' ? 'Withdrawal' : r.name || Core.TABLES[t].one; }
  function errors(t) { return errs[t] ? '<div class="err" role="alert">' + errs[t].map(function (e) { return '<p>' + h(e) + '</p>'; }).join('') + '</div>' : ''; }

  // ---- The strip: what is missing ----
  function strip() {
    var t = today(), bits = [], level = 0, st = yesBudget() ? Core.statements(S, t) : [];
    var gone = st.filter(function (x) { return x.state === 'missing' || x.state === 'late'; });
    if (gone.length) { level = gone.some(function (x) { return x.state === 'late'; }) ? 2 : 1; bits.push(['budget', gone.length === 1 ? gone[0].name + ', ' + month(gone[0].month) + ': statement missing' : gone.length + ' statements missing']); }
    var ask = Core.toConfirm(S, t); if (ask.length) { level = Math.max(level, 1); bits.push(['now', ask.length === 1 ? '1 flight to confirm' : ask.length + ' flights to confirm']); }
    if (yesBudget()) { var odd = Core.cash(S, t).parts.filter(function (p) { return p.ask; }); if (odd.length) { level = Math.max(level, 1); bits.push(['budget', 'Check a cash withdrawal']); }
      var q = S.Spending.filter(function (r) { return r.kind === 'Ask me'; }).length, nr = Core.newRegular(S).length, nm = S['Regular Payments'].filter(function (r) { return r.status === 'Not mine'; }).length;
      if (nm) { level = 2; bits.push(['budget', nm === 1 ? 'A payment you didn’t recognise' : nm + ' payments you didn’t recognise']); }
      if (nr) { level = Math.max(level, 1); bits.push(['budget', nr === 1 ? '1 new regular payment to confirm' : nr + ' new regular payments to confirm']); }
      if (q) { level = Math.max(level, 1); bits.push(['budget', q === 1 ? '1 payment to sort' : q + ' payments to sort']); } }
    var lim = Core.limits(S, t).filter(function (l) { return l.state === 'now' && !l.ok && (l.most || l.to - t < 60) || l.state !== 'over' && l.most && !l.ok; });
    if (lim.length) { level = 2; bits.push(['now', lim[0].name + ' would go over a day limit']); }
    var soon = Core.visaDates(S, t).filter(function (d) { return !d.covered && d.days <= Number(set('warn')) && d.in <= t; });
    if (soon.length) { level = Math.max(level, soon[0].days <= 3 ? 2 : 1); bits.push(['now', soon[0].name + ': ' + (soon[0].kind === 'report' ? '90-day report' : 'must leave') + ' by ' + date(soon[0].date)]); }
    return '<div class="strip ' + ['', 'amber', 'red'][level] + '" role="status"><div class="in row">' + (bits.length ? bits.map(function (b) { return '<button data-go="' + b[0] + '">' + h(b[1]) + '</button>'; }).join('') : 'Nothing missing') + '</div></div>';
  }
  function yesBudget() { return Core.yes(set('budget')); }

  // ---- Now ----
  function headline() {
    var t = today(), at = S.People.map(function (p) { return Core.place(S, p.id, t); });
    var all = at.every(function (x) { return x === at[0]; });
    var say = function (x) { return x === null ? 'in the air' : 'in ' + (x === 'United Kingdom' ? 'the UK' : x); };
    if (S.People.length === 1) return S.People[0].name + ' is ' + say(at[0]);
    if (all) return (S.People.length === 2 ? 'You’re both ' : 'You’re all ') + say(at[0]);
    return S.People.map(function (p, i) { return p.name + ' is ' + say(at[i]); }).join(', ');
  }
  function counts() {
    var t = today(), live = set('live');
    return S.People.map(function (p) {
      var v = Core.visits(S, p.id, live), n = v.filter(function (x) { return x.in <= t && (x.out === null || x.out > t); })[0], next = v.filter(function (x) { return x.in > t; })[0];
      return n ? p.name + ': day ' + (t - n.in + 1) + ' of this visit' : next ? p.name + ': ' + days(next.in - t) + ' until ' + live : '';
    }).filter(Boolean).join('. ');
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
    pal[set('home')] = '#ffffff'; pal[set('live')] = '#7fe0d2';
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
  function visa() {
    var list = Core.visaDates(S, today()), open = list.filter(function (d) { return !d.covered; }).slice(0, 4);
    if (!open.length) return '<p>No visa dates to watch.</p>';
    return '<div class="dates">' + open.map(function (d) {
      var hot = d.days <= Number(set('warn')) && d.in <= today(), t;
      if (d.kind === 'report') t = h(d.name) + '’s 90-day report, by ' + date(d.date) + '. ' + (today() >= d.open ? 'You can file it now.' : 'It can be filed from ' + date(d.open) + '.');
      else t = h(d.name) + ' must leave or extend by ' + date(d.date) + '.' + (d.out !== null && d.out > d.date ? ' <b>The flight out is too late.</b>' : '');
      return '<div><div class="big ' + (hot || d.out !== null && d.out > d.date ? 'warn' : '') + '">' + (d.days < 0 ? 'Overdue' : days(d.days)) + '</div><div>' + t + (d.est ? ' <span style="color:var(--sky)">Estimate' + (d.kind === 'leave' && d.in <= today() ? ', until you add the stamp date' : '') + '.</span>' : '') + '</div></div>';
    }).join('') + '</div>';
  }
  function asks() {
    return Core.toConfirm(S, today()).map(function (f) {
      return '<div class="ask"><h2>Did ' + h(names(Core.people(f))) + ' catch this flight?</h2><div>' + h(f.from) + ' to ' + h(f.to) + (f.flight ? ', ' + h(f.flight) : '') + ', ' + date(Core.num(f.leave), true) + '</div><div class="row"><button class="main" data-status="Caught it" data-id="' + h(f.id) + '">Yes</button><button data-status="Missed it" data-id="' + h(f.id) + '">No</button><button class="plain" data-edit="' + h(f.id) + '">It changed</button></div></div>';
    }).join('');
  }
  function limitList() {
    var l = Core.limits(S, today()).filter(function (x) { return x.state !== 'over'; });
    if (!l.length) return '';
    return '<section><h2>Day limits</h2><div class="two">' + l.map(function (x) {
      var top = Math.max(x.days, x.total, 1), word = x.weekdays ? ' weekdays' : ' days';
      return '<div style="display:grid;gap:8px"><h3>' + h(x.name) + ' in ' + h(x.country === 'United Kingdom' ? 'the UK' : x.country) + ': ' + (x.most ? 'up to ' : 'at least ') + x.days + word + '</h3><div class="meter ' + (x.most && !x.ok ? 'bad' : '') + '"><i class="plan" style="width:' + x.total / top * 100 + '%"></i><i style="width:' + x.used / top * 100 + '%"></i></div><div>' + (x.state === 'later' ? 'Starts ' + date(x.from) + '. ' : x.used + ' so far. ') + (x.total > x.used ? x.total + ' with your plans. ' : '') + (x.most ? (x.left < 0 ? '<b>' + -x.left + ' too many.</b>' : x.left + ' left') : x.ok ? 'On course' : '<b>' + x.left + ' short on current plans.</b>') + '</div><div class="soft">' + date(x.from) + ' to ' + date(x.to) + '</div></div>';
    }).join('') + '</div></section>';
  }

  // ---- Trips ----
  function trips() {
    var f = S.Flights.slice().sort(function (a, b) { return a.leave < b.leave ? 1 : -1; }), t = today(), row = function (x) {
      var tone = x.status === 'Caught it' ? 'ok' : x.status === 'Missed it' ? 'red' : '';
      return '<div><div><h3>' + h(x.from) + ' to ' + h(x.to) + '</h3><div>' + h(names(Core.people(x))) + (x.flight ? ', ' + h(x.flight) : '') + '</div><div class="soft">' + date(Core.num(x.leave), true) + (x.arrive !== x.leave ? ', arriving ' + date(Core.num(x.arrive)) : '') + '</div></div><div class="row"><span class="tag ' + tone + '">' + h(x.status) + '</span><button data-edit="' + h(x.id) + '">Change</button></div></div>';
    };
    var next = f.filter(function (x) { return Core.num(x.leave) >= t; }).reverse(), past = f.filter(function (x) { return Core.num(x.leave) < t; });
    return '<section><div class="row" style="justify-content:space-between"><h2>Flights and moves</h2><button class="main" data-edit="new">Add a flight</button></div>' + (edit.Flights ? flightForm() : errors('Flights')) + '</section>' +
      '<section><h3>Coming up</h3><div class="list">' + (next.map(row).join('') || '<p class="soft">Nothing booked.</p>') + '</div></section>' + (past.length ? '<section><h3>Done</h3><div class="list">' + past.map(row).join('') + '</div></section>' : '');
  }
  function flightForm() {
    var x = edit.Flights;
    return '<form class="item" data-form="flight" novalidate><h3>' + (x.isNew ? 'Add a flight, or a move by land' : 'Change this flight') + '</h3>' + errors('Flights') + '<div class="fields">' + Core.TABLES.Flights.cols.filter(function (c) { return c.type !== 'id'; }).map(function (c) { return field(c, x[c.key], 'f-' + c.key); }).join('') + '</div><div class="row"><button class="main"' + '>Save</button><button type="button" data-cancel="Flights">Cancel</button>' + (x.isNew ? '' : '<button type="button" class="plain" data-drop="' + h(x.id) + '">' + (edit.sure ? 'Tap again to delete it' : 'Delete') + '</button>') + '</div></form>';
  }

  // ---- Budget ----
  function firstMonth() { return S.Spending.reduce(function (m, x) { var y = String(x.date).slice(0, 7); return y < m ? y : m; }, set('statementsFrom')); }
  function monthNow() {
    if (shown) return shown;
    var now = Core.iso(today()).slice(0, 7), last = S.Spending.reduce(function (m, x) { var y = String(x.date).slice(0, 7); return y > m && y <= now ? y : m; }, '');
    return last || (now < set('statementsFrom') ? set('statementsFrom') : now);
  }
  function diff(a, b, known) { if (!known) return '<span class="soft">Not known yet</span>'; var cur = set('homeMoney'), d = a - b; return Math.abs(d) < 0.5 ? 'On plan' : money(Math.abs(d), cur) + (d < 0 ? ' under' : ' over'); }
  function budget() {
    var m = monthNow(), has = Core.hasSpending(S, m);
    return regularAsks() + '<section><div class="row" style="justify-content:space-between"><h2>' + month(m) + (has ? '' : ' plan') + '</h2><div class="row"><button data-month="-1"' + (m <= firstMonth() ? ' disabled' : '') + '>Earlier</button><button data-month="1">Later</button></div></div>' + (has ? compare(m) : planFor(m)) + '</section>' +
      (has ? oneOffs(m) : '') + cashList(m) + (has ? payments(m) : '<section><div><button data-open="Spending" data-id="new">Add a payment</button></div>' + (edit.Spending ? rowForm('Spending', edit.Spending) : errors('Spending')) + '</section>') + brought(m) + statementList();
  }
  function planFor(m) {
    var p = Core.plan(S, m), cur = set('homeMoney'), part = function (w) {
      var list = p.rows.filter(function (x) { return x.where === w; });
      return '<div class="scroll"><table><thead><tr><th scope="col">' + h(where(w)) + '</th><th scope="col">Plan</th></tr></thead><tbody>' + list.map(function (x) { return '<tr><th scope="row">' + h(x.name) + (x.starts ? ' <span class="soft">from ' + date(Core.num(x.starts)) + '</span>' : '') + '</th><td>' + money(x.home, cur) + '</td></tr>'; }).join('') + '</tbody><tfoot><tr><th scope="row">Total</th><td>' + money(w === 'Inside' ? p.inside : p.outside, cur) + '</td></tr></tfoot></table></div>';
    };
    return '<div class="row" style="align-items:baseline"><span class="big">' + money(p.total, cur) + '</span><span>' + own(p.inside * Number(set('rate'))) + ' of it inside ' + h(set('live')) + '</span></div><div class="two">' + part('Inside') + part('Outside') + '</div><p class="soft">Nothing has been added for this month yet, so this is only the plan.</p>';
  }
  function compare(m) {
    var x = Core.spend(S, m, today()), cur = set('homeMoney'), top = Math.max.apply(null, x.groups.map(function (g) { return g.own; }).concat(1)), y = Core.yearSoFar(S, m, today());
    var name = { 'Day to day': 'Day to day', 'Rent and bills': 'Rent and bills in ' + set('live'), outside: 'Outside ' + set('live') };
    var tags = (x.trial ? '<span class="tag">Trial month, doesn’t count</span>' : '') + (x.missing.length ? '<span class="tag amber">Not complete: no ' + h(x.missing.join(' or ')) + ' statement</span>' : '');
    return (tags ? '<div class="row" style="gap:8px">' + tags + '</div>' : '') + '<div class="two"><div style="display:grid;gap:18px"><div><div class="big">' + own(x.perDay) + ' a day</div><div>' + (x.daily ? 'The plan is ' + own(x.daily) + '. ' : '') + 'That’s ' + own(x.day) + ' over the ' + days(x.there) + ' somebody was in ' + h(set('live')) + '.</div></div><div class="bars">' +
      x.groups.map(function (g) { return '<div><span>' + h(g.name) + '</span><div class="meter"><i style="width:' + Math.max(0, g.own / top * 100).toFixed(1) + '%"></i></div><b>' + Math.round(g.own).toLocaleString('en-GB') + '</b></div>'; }).join('') + '</div>' + (x.groups.some(function (g) { return g.name === 'Cash'; }) ? '<p class="soft">Cash is spread over the days it lasted. What it bought isn’t known.</p>' : '') + '</div>' +
      '<div><div class="scroll"><table class="nums"><thead><tr><th scope="col">Without one-offs</th><th scope="col">Plan</th><th scope="col">Spent</th><th scope="col">Difference</th></tr></thead><tbody>' + x.lines.map(function (l) { return '<tr><th scope="row">' + h(name[l.name]) + '</th><td>' + money(l.plan, cur) + '</td><td>' + money(l.actual, cur) + '</td><td>' + diff(l.actual, l.plan, l.known) + '</td></tr>'; }).join('') + '</tbody><tfoot><tr><th scope="row">Total</th><td>' + money(x.plan, cur) + '</td><td>' + money(x.actual, cur) + '</td><td>' + diff(x.actual, x.plan, x.complete) + '</td></tr>' +
      (y.months > 1 ? '<tr><th scope="row">' + m.slice(0, 4) + ' so far</th><td>' + money(y.plan, cur) + '</td><td>' + money(y.actual, cur) + '</td><td>' + diff(y.actual, y.plan, y.complete) + '</td></tr>' : '') + '</tfoot></table></div>' +
      (x.ahead.length ? '<p style="margin-top:12px">Paid ahead, not in this month: ' + own(x.ahead.reduce(function (t, r) { return t + Core.ownMoney(S, r); }, 0)) + '.</p>' : '') + (x.ask.length ? '<p style="margin-top:12px"><b>' + (x.ask.length === 1 ? '1 payment is' : x.ask.length + ' payments are') + ' waiting for you below,</b> and not counted yet.</p>' : '') + '</div></div>';
  }
  function oneOffs(m) {
    var x = Core.spend(S, m, today()), list = x.ask.concat(x.oneOff), tot = x.oneOff.reduce(function (t, r) { return t + Core.ownMoney(S, r); }, 0), y = Core.yearSoFar(S, m, today()), cap = Number(set('setup'));
    if (!list.length) return '';
    return '<section><h2>One-offs</h2><div class="row" style="align-items:baseline"><span class="big">' + own(tot) + '</span><span>in ' + month(m) + (cap && y.months ? ', and ' + own(y.oneOff) + ' this year out of a set-up budget of ' + own(cap) : '') + '</span></div><div class="list">' + list.map(function (r) {
      var is = function (k) { return r.kind === k; }, b = function (k, t) { return '<button data-kind="' + k + '" data-id="' + h(r.id) + '" aria-pressed="' + is(k) + '"' + (is(k) ? ' class="main"' : '') + '>' + t + '</button>'; };
      return '<div><div><h3>' + h(r.name) + '</h3><div>' + amount(r) + ', ' + date(Core.num(r.date)) + '</div>' + (is('Ask me') ? '<div class="soft">Which is it?</div>' : '') + '</div><div class="row" style="gap:8px">' + b('One-off', 'One-off') + b('Everyday', 'Everyday') + '</div></div>';
    }).join('') + '</div></section>';
  }
  function amount(r) { var a = Number(r.amount) || 0; return Core.same(r.currency, set('liveMoney')) ? own(a) : new Intl.NumberFormat('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(a) + ' ' + h(r.currency); }
  function payments(m) {
    var list = S.Spending.filter(function (r) { return String(r.date).slice(0, 7) === m; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; }), open = edit.Spending, cut = all || open ? list : list.slice(0, 8);
    return '<section><div class="row" style="justify-content:space-between"><h2>Every payment</h2><button data-open="Spending" data-id="new">Add a payment</button></div>' + (open && open.isNew ? rowForm('Spending', open) : open ? '' : errors('Spending')) + '<div class="list">' + cut.map(function (r) {
      return open && !open.isNew && open.id === r.id ? rowForm('Spending', open) : '<div><div><h3>' + h(r.name) + '</h3><div class="soft">' + date(Core.num(r.date)) + ', ' + h(r.group) + (r.kind === 'Everyday' ? '' : ', ' + h(r.kind.toLowerCase())) + (r.where === 'Outside' ? ', outside ' + h(set('live')) : '') + '</div></div><div class="row"><b>' + amount(r) + '</b><button data-open="Spending" data-id="' + h(r.id) + '">Change</button></div></div>';
    }).join('') + '</div>' + (cut.length < list.length || all ? '<div><button data-all="1">' + (all ? 'Show fewer' : 'Show all ' + list.length) + '</button></div>' : '') + '</section>';
  }
  function regularAsks() {
    var l = Core.newRegular(S), bad = S['Regular Payments'].filter(function (r) { return r.status === 'Not mine'; });
    var acc = function (id) { var a = S.Accounts.filter(function (x) { return x.id === id; })[0]; return a ? ' from ' + h(a.name) : ''; };
    return (l.length || bad.length || errs['Regular Payments'] ? '<section>' + errors('Regular Payments') + l.map(function (x, i) {
      return '<div class="ask" style="background:var(--pale)"><h2>Is this new regular payment yours?</h2><div><b>' + h(x.name) + ', ' + amount(x) + ' a ' + (x.per || 'Month').toLowerCase() + '</b>' + acc(x.account) + (x.seen ? ', first seen ' + date(Core.num(x.seen)) : '') + '.</div><div class="row"><button class="main" data-reg="Yes" data-n="' + i + '">Yes, it’s mine</button><button data-reg="Not mine" data-n="' + i + '">I don’t recognise it</button><button class="plain" data-reg="Not regular" data-n="' + i + '">It isn’t regular</button></div></div>';
    }).join('') + bad.map(function (r) { return '<div class="err"><p><b>' + h(r.name) + ', ' + amount(r) + ':</b> you didn’t recognise this. Check it with the bank' + acc(r.account).replace(' from ', ', ') + '. Only you can stop it, in the bank’s app.</p><p><button data-regid="' + h(r.id) + '">It’s sorted</button></p></div>'; }).join('') + '</section>' : '');
  }
  function brought(m) {
    var y = m.slice(0, 4), t = Core.broughtIn(S, y), plan = y + '-12' >= set('statementsFrom') && y >= set('statementsFrom').slice(0, 4) ? Number(set('bring')) : 0, tax = plan ? Number(set('tax')) : 0; if (!t && !plan) return '';
    return '<section><h2>Money used in ' + h(set('live')) + ' in ' + y + '</h2><div class="row" style="align-items:baseline"><span class="big">' + own(t) + '</span><span>' + (plan ? 'so far, out of about ' + own(plan) + ' expected' : 'from the payments and cash listed here') + '</span></div>' + (plan ? '<div class="meter"><i style="width:' + Math.min(100, t / plan * 100).toFixed(1) + '%"></i></div>' : '') + (tax ? '<div>Tax to expect for the year: up to about ' + own(tax) + '.</div>' : '') + '<p class="soft">Everything paid there, including one-offs and rent, plus cash on the day it was taken out.</p></section>';
  }
  function statementList() {
    var st = Core.statements(S, today()), first = set('statementsFrom'), tag = { in: ['ok', 'In'], waiting: ['', 'Not due yet'], missing: ['amber', 'Missing'], late: ['red', 'Late'] };
    return '<section><h2>Statements</h2>' + errors('Statements') + '<div class="list">' + (st.slice().reverse().map(function (x) { return '<div><div><h3>' + h(x.name) + '</h3><div>' + month(x.month) + '</div></div><div class="row"><span class="tag ' + tag[x.state][0] + '">' + tag[x.state][1] + (x.state === 'waiting' ? ', ' + date(x.due) : '') + '</span><button data-got="' + h(x.account) + '" data-m="' + x.month + '">' + (x.state === 'in' ? 'Undo' : 'I’ve added it') + '</button></div></div>'; }).join('') || '<p class="soft">The first ones that count are for ' + month(first) + '. They’ll be listed here when that month ends.</p>') + '</div></section>';
  }

  function cashList(m) {
    var c = Core.cash(S, today()), acc = function (id) { var x = S.Accounts.filter(function (y) { return y.id === id; })[0]; return x ? x.name : ''; };
    var from = function (p) { var l = S.Cash.filter(function (x) { return p.items.some(function (i) { return i.ids.indexOf(x.id) >= 0; }); }).map(function (x) { return acc(x.account); }).filter(function (x, i, all) { return x && all.indexOf(x) === i; }); return l.length ? '<div class="soft">From ' + h(l.join(' and ')) + '</div>' : ''; };
    var asks = c.parts.filter(function (p) { return p.ask; }).map(function (p) {
      return '<div class="ask" style="background:var(--pale)"><h3>' + own(p.amount) + ' from ' + date(p.from) + ' lasted ' + days(p.on.length) + '</h3><div>That’s ' + own(p.daily) + ' a day, and your usual is about ' + own(p.usual) + '. Shall I spread it together with the next withdrawal?</div><div class="row"><button class="main" data-spread="With the next" data-ids="' + h(p.ask.join(',')) + '">Yes, together</button><button data-spread="On its own" data-ids="' + h(p.ask.join(',')) + '">No, it’s right</button></div></div>';
    }).join('');
    return '<section><div class="row" style="justify-content:space-between"><h2>Cash</h2><button data-open="Cash" data-id="new">Add a withdrawal</button></div>' + (edit.Cash ? rowForm('Cash', edit.Cash) : errors('Cash')) + asks + (c.parts.length ? '<div class="row" style="align-items:baseline"><span class="big">' + own(c.daily) + ' a day</span><span>' + own(c.month(m)) + ' in ' + month(m) + '</span></div>' : '') + '<div class="list">' + (c.parts.slice().reverse().map(function (p) {
      return '<div><div><h3>' + own(p.amount) + '</h3><div>' + (p.open ? 'Since ' + date(p.from) + ', about ' + own(p.left) + ' left' : date(p.from) + (p.to - 1 > p.from ? ' to ' + date(p.to - 1) : '') + ', ' + own(p.daily) + ' a day') + '</div>' + from(p) + '</div><div class="row">' + S.Cash.filter(function (x) { return p.items.some(function (i) { return i.ids.indexOf(x.id) >= 0; }); }).map(function (x) { return '<button data-open="Cash" data-id="' + h(x.id) + '">' + (p.items.length > 1 || p.items[0].ids.length > 1 ? own(x.amount) + ', ' + date(Core.num(x.date)) : 'Change') + '</button>'; }).join('') + '</div></div>';
    }).join('') || '<p class="soft">Withdrawals are taken from your statements when they’re added. You can also put one in yourself, to count it sooner. Each is spread over the days until the next one.</p>') + '</div></section>';
  }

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
    else if (c.type === 'choice') body = o(c.options.map(function (x) { return [x, INSIDE.indexOf(x) >= 0 ? where(x) : x || 'Ask me if it looks wrong']; }));
    else body = '<input ' + a + ' value="' + h(v) + '"' + (c.type === 'date' ? ' type="date"' : c.type === 'month' ? ' type="month"' : c.type === 'number' ? ' inputmode="decimal"' : c.type === 'country' ? ' list="lands"' : '') + ' autocomplete="off">';
    return '<label for="' + h(id) + '">' + h(c.label) + body + (c.help ? '<small>' + h(c.help) + '</small>' : '') + '</label>';
  }
  var SETUP = [['People', 'People', 'Everyone whose days you want to count.', 'Add a person'], ['Limits', 'Day limits', 'Tax or visa limits on days in a country.', 'Add a limit'], ['Accounts', 'Bank accounts', 'Every account that shows what you spend, at home and abroad.', 'Add an account'], ['Budget Lines', 'Budget', 'What you plan to spend.', 'Add a line'], ['Regular Payments', 'Regular payments', 'Direct Debits, standing orders and subscriptions you know about. Anything else is flagged.', 'Add a regular payment']];
  function setup() {
    var intro = S.People.length ? '' : '<section><h2>Three things to start</h2><p>1. Check the countries and currencies below and save them.<br>2. Add each person, with the days they’re allowed each visit.<br>3. Add your flights on the Trips page.</p></section>';
    var on = yesBudget(), nm = function (r, t) { return r.name || (t === 'Limits' && r.person ? (names([r.person]) + ', ' + r.country) : 'New ' + Core.TABLES[t].one); };
    return intro + '<section><h2>Countries and money</h2><form class="item" data-form="settings" novalidate>' + errors('Settings') + '<div class="fields">' + Core.SETTINGS.map(function (c) { return field(c, set(c.key), 's-' + c.key); }).join('') + '</div><div><button class="main"' + '>Save</button></div></form></section>' +
      SETUP.filter(function (x) { return on || x[0] === 'People' || x[0] === 'Limits'; }).map(function (x) {
        var t = x[0], open = edit[t];
        return '<section><div><h2>' + x[1] + '</h2><p class="soft">' + x[2] + '</p></div>' + (open ? '' : errors(t)) + '<div class="list">' + S[t].map(function (r) {
          return open && open.id === r.id ? rowForm(t, open) : '<div><div><h3>' + h(nm(r, t)) + '</h3><div class="soft">' + h(line(t, r)) + '</div></div><button data-open="' + h(t) + '" data-id="' + h(r.id) + '">Change</button></div>';
        }).join('') + '</div>' + (open && open.isNew ? rowForm(t, open) : '<div><button data-open="' + h(t) + '" data-id="new">' + x[3] + '</button></div>') + '</section>';
      }).join('') + (on ? '' : '<p class="soft">Bank accounts and the budget are hidden because “Use the budget” is set to No.</p>') + keeping() + '<p class="soft">Life Dashboard ' + VERSION + '. It counts days and money. It doesn’t give visa, tax or financial advice. Check official dates yourself.</p>';
  }
  function keeping() {
    var g = Google.ready();
    return '<section><div><h2>Where it’s kept</h2><p class="soft">' + (D.sheet ? 'On this device, and in your Google Sheet, “' + h(D.sheet.name || 'Life Dashboard') + '”.' : 'Only on this device. If you clear this browser’s data, it goes too, so save a copy now and then.') + '</p></div><div class="row">' +
      (D.sheet ? '<a href="https://docs.google.com/spreadsheets/d/' + encodeURIComponent(D.sheet.id) + '" target="_blank" rel="noopener">Open the sheet</a><button data-do="unlink">' + (edit.ask === 'unlink' ? 'Tap again to disconnect it' : 'Disconnect the sheet') + '</button>' : g ? '<button class="main" data-do="pick">Connect a Google Sheet</button><button data-do="make">Make a new sheet for me</button>' : '') +
      '<button data-do="save">Save a copy</button><button data-do="load">Load a copy</button><button class="plain" data-do="wipe">' + (edit.ask === 'wipe' ? 'Tap again to remove everything from this device' : 'Start again') + '</button></div>' + (g && !D.sheet ? '<p class="soft">With a sheet, your phone and PC match, and anyone you share the sheet with can use the app too. The app can only open the sheet you choose.</p>' : '') + '<p><a href="privacy.html">Privacy</a></p></section>';
  }
  function line(t, r) {
    if (t === 'People') return [r.stay ? r.stay + ' days a visit' : 'No visit limit', Core.yes(r.report) ? '90-day reports' : '', r.leaveBy ? 'stamped until ' + date(Core.num(r.leaveBy)) : ''].filter(Boolean).join(', ');
    if (t === 'Limits') return r.kind + ' ' + r.days + (r.count === 'Weekdays' ? ' weekdays' : ' days') + ', ' + date(Core.num(r.from)) + ' to ' + date(Core.num(r.to));
    if (t === 'Accounts') return [r.owner ? names([r.owner]) : 'Shared', where(r.where), r.currency, r.statements === 'Every month' ? 'statement by day ' + (r.due || 3) : r.statements === 'None' ? 'no statements' : 'statement only if used'].join(', ');
    if (t === 'Regular Payments') return Number(r.amount).toLocaleString('en-GB') + ' ' + r.currency + ' a ' + r.per.toLowerCase() + (r.status === 'Yes' ? '' : ', ' + r.status.toLowerCase());
    if (t === 'Spending') return r.amount + ' ' + r.currency + ', ' + date(Core.num(r.date)) + ', ' + r.kind.toLowerCase();
    return Number(r.amount).toLocaleString('en-GB') + ' ' + r.currency + ' a ' + r.per.toLowerCase() + ', ' + where(r.where).toLowerCase().replace(set('live').toLowerCase(), set('live')) + (r.from ? ', from ' + date(Core.num(r.from)) : '');
  }
  function rowForm(t, r) {
    return '<form class="item" data-form="row" data-t="' + h(t) + '" style="width:100%" novalidate>' + errors(t) + '<div class="fields">' + Core.TABLES[t].cols.filter(function (c) { return c.type !== 'id' && c.type !== 'auto'; }).map(function (c) { return field(c, r[c.key], 'r-' + c.key); }).join('') + '</div><div class="row"><button class="main"' + '>Save</button><button type="button" data-cancel="' + h(t) + '">Cancel</button>' + (r.isNew ? '' : '<button type="button" class="plain" data-remove="' + h(t) + '">' + (edit.sure ? 'Tap again to delete it' : 'Delete') + '</button>') + '</div></form>';
  }

  // ---- Drawing ----
  var VIEWS = { now: 'Now', trips: 'Trips', budget: 'Budget', setup: 'Set up' };
  function draw() {
    if (!D) return welcome();
    if (!S.People.length) view = 'setup';
    if (view === 'budget' && !yesBudget()) view = 'now';
    var nav = '<nav aria-label="Pages"><b>' + date(today(), true) + '</b>' + Object.keys(VIEWS).filter(function (v) { return v !== 'budget' || yesBudget(); }).map(function (v) { return '<button data-go="' + v + '"' + (S.People.length || v === 'setup' ? '' : ' disabled') + (v === view ? ' aria-current="page"' : '') + '>' + VIEWS[v] + '</button>'; }).join('') + '</nav>';
    $('app').innerHTML = (D.demo ? '<div class="demo"><div class="in row"><span>These people and figures are made up. Change anything you like.</span><button data-do="own">Start with my own details</button></div></div>' : '') + (S.People.length ? strip() : '') + (can ? '' : '<div class="strip red"><div class="in">This browser isn’t letting the app keep anything. Your changes will go when you close it.</div></div>') + linkLine() + (note ? '<div class="in" style="padding-block:12px"><div class="err" role="alert"><p>' + h(note) + '</p></div></div>' : '') + clashList() + '<header class="sea"><div class="in">' + nav + (view === 'now' ? '<div class="row" style="align-items:baseline"><h1>' + h(headline()) + '</h1><span style="color:var(--sky)">' + h(counts()) + '</span></div>' + asks() + timeline() + visa() : '<h1>' + VIEWS[view] + '</h1>') + '</div></header><main class="in">' + (view === 'now' ? errors('Flights') + limitList() + soonList() : view === 'trips' ? trips() : view === 'budget' ? budget() : setup()) + '</main>';
  }
  function soonList() {
    var f = S.Flights.filter(function (x) { return x.status === 'Booked' && Core.num(x.leave) >= today(); }).sort(function (a, b) { return a.leave < b.leave ? -1 : 1; }).slice(0, 3);
    return '<section><h2>Next flights</h2><div class="list">' + (f.map(function (x) { return '<div><div><h3>' + h(x.from) + ' to ' + h(x.to) + '</h3><div>' + h(names(Core.people(x))) + (x.flight ? ', ' + h(x.flight) : '') + '</div></div><div>' + date(Core.num(x.leave), true) + '</div></div>'; }).join('') || '<p class="soft">Nothing booked.</p>') + '</div><div><button class="main" data-edit="new">Add a flight</button></div></section>';
  }
  function go(v) { view = v; all = false; edit = {}; errs = {}; draw(); scrollTo(0, 0); }
  function read(form) { var o = {}; [].forEach.call(form.elements, function (e) { if (!e.name) return; if (e.type === 'checkbox') { o.people = o.people || []; if (e.checked) o.people.push(e.value); } else o[e.name] = e.value.trim(); }); if (o.people) o.people = o.people.join(', '); return o; }
  function keep(form) { var t = form.dataset.form === 'flight' ? 'Flights' : form.dataset.t; if (t && edit[t]) Object.assign(edit[t], read(form)); return t; }
  function put(t, row, done) { var r = copy(row), isNew = r.isNew; delete r.isNew; store(t, isNew ? S[t].concat(r) : S[t].map(function (x) { return x.id === r.id ? r : x; }), done); }

  document.addEventListener('submit', function (e) {
    e.preventDefault(); var f = e.target;
    if (f.dataset.form === 'settings') { var o = read(f); return store('Settings', Core.SETTINGS.map(function (c) { return { id: c.key, value: o[c.key] }; })); }
    var t = keep(f), r = edit[t];
    if (t === 'Flights' && !r.arrive) r.arrive = r.leave;
    if (t === 'People') { var was = Core.person(S, r.id) || {}, v = r.isNew ? '' : Core.visitNow(S, r.id, today()); if (r.leaveBy !== (was.leaveBy || '')) r.leaveFor = r.leaveBy ? v : ''; if (r.reportBy !== (was.reportBy || '')) r.reportFor = r.reportBy ? v : ''; }
    put(t, r);
  });
  document.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b || !D) return; var d = b.dataset, form = b.closest('form');
    if (form && b.type === 'button') keep(form);
    if (!d.remove && !d.drop) edit.sure = false; if (!d.do) edit.ask = '';
    if (d.do || d.sync || d.settle) return;
    if (d.go) go(d.go);
    else if (d.status) store('Flights', S.Flights.map(function (f) { return f.id === d.id ? Object.assign({}, f, { status: d.status }) : f; }));
    else if (d.edit) { view = 'trips'; errs = {}; edit = { Flights: d.edit === 'new' ? { id: newId(), isNew: true, from: set('live'), to: '', people: S.People.map(function (p) { return p.id; }).join(', '), status: 'Booked' } : copy(S.Flights.filter(function (f) { return f.id === d.edit; })[0]) }; draw(); scrollTo(0, 0); }
    else if (d.open) { errs = {}; edit = {}; edit[d.open] = d.id === 'new' ? blank(d.open) : copy(S[d.open].filter(function (r) { return r.id === d.id; })[0]); draw(); var f = document.querySelector('form[data-t="' + d.open + '"]'); if (f) f.scrollIntoView({ block: 'nearest' }); }
    else if (d.cancel) { delete edit[d.cancel]; delete errs[d.cancel]; draw(); }
    else if (d.drop || d.remove) { var t = d.drop ? 'Flights' : d.remove, id = edit[t].id; if (!edit.sure) { edit.sure = true; return draw(); } edit.sure = false; store(t, S[t].filter(function (r) { return r.id !== id; })); }
    else if (d.month) { var m = monthNow(); shown = d.month === '1' ? Core.nextMonth(m) : Core.iso(Core.num(m + '-01') - 1).slice(0, 7); all = false; draw(); }
    else if (d.all) { all = !all; draw(); }
    else if (d.kind) store('Spending', S.Spending.map(function (r) { return r.id === d.id ? Object.assign({}, r, { kind: d.kind }) : r; }));
    else if (d.reg) { var g = Core.newRegular(S)[+d.n]; if (!g) return draw(); store('Regular Payments', g.row ? S['Regular Payments'].map(function (r) { return r.id === g.row.id ? Object.assign({}, r, { status: d.reg }) : r; }) : S['Regular Payments'].concat({ id: newId(), name: g.name, amount: g.amount, currency: g.currency, per: 'Month', account: g.account, status: d.reg, seen: g.seen })); }
    else if (d.regid) store('Regular Payments', S['Regular Payments'].map(function (r) { return r.id === d.regid ? Object.assign({}, r, { status: 'Not regular' }) : r; }));
    else if (d.spread) { var ids = d.ids.split(','); store('Cash', S.Cash.map(function (x) { return ids.indexOf(x.id) >= 0 ? Object.assign({}, x, { spread: d.spread }) : x; })); }
    else if (d.got) { var has = S.Statements.some(function (x) { return x.account === d.got && x.month === d.m; }); store('Statements', has ? S.Statements.filter(function (x) { return !(x.account === d.got && x.month === d.m); }) : S.Statements.concat({ id: newId(), account: d.got, month: d.m, added: Core.iso(today()) })); }
  });
  function blank(t) {
    var r = { id: newId(), isNew: true };
    return Object.assign(r, { People: { start: set('home'), report: 'No' }, Cash: { date: Core.iso(today()), spread: '' }, Spending: { date: Core.iso(today()), currency: set('liveMoney'), where: 'Inside', group: 'Other', kind: 'Everyday' }, 'Regular Payments': { currency: set('homeMoney'), per: 'Month', status: 'Yes' }, Limits: { country: set('home'), kind: 'No more than', count: 'Every day' }, Accounts: { where: 'Inside', currency: set('homeMoney'), statements: 'Every month', due: '3' }, 'Budget Lines': { where: 'Inside', currency: set('liveMoney'), per: 'Month' } }[t]);
  }
  function welcome() {
    $('app').innerHTML = '<header class="sea"><div class="in" style="padding-block:clamp(24px,8vh,90px)"><h1>Know your days.<br>Know your visa dates.</h1><p style="font-size:19px;max-width:34em">For people living abroad. It counts everyone’s days in each country, warns you before visa dates, and can keep a budget.</p><div class="row"><button class="sun" data-do="demo">Try it with made-up people</button><button data-do="own">Start with my own details</button>' + (Google.ready() ? '<button data-do="pick">I already have a sheet</button>' : '') + '</div><p style="color:var(--sky)">No account needed. What you type stays on this device unless you connect a Google Sheet. <a href="privacy.html" style="color:inherit">Privacy</a></p>' + (note ? '<div class="err" role="alert"><p>' + h(note) + '</p></div>' : '') + '</div></header>';
  }
  // Redraws only when nobody is in the middle of typing.
  function quiet() { var a = document.activeElement; if (a && a.closest && a.closest('form')) { var l = $('linkline'); if (l) l.textContent = 'Matched your sheet just now'; return; } draw(); }
  function act(what) {
    if (what === 'demo' || what === 'own') { D = { data: what === 'demo' ? demoData(today()) : freshData(), base: blankData(), sheet: null, synced: 0, demo: what === 'demo' }; S = D.data; keepIt(); go(what === 'own' ? 'setup' : 'now'); }
    else if (what === 'pick' || what === 'make') connect(what);
    else if (what === 'unlink' || what === 'wipe') { if (edit.ask !== what) { edit.ask = what; return draw(); } edit.ask = ''; if (what === 'unlink') { D.sheet = null; D.base = blankData(); clashes = []; keepIt(); return draw(); } try { localStorage.removeItem(KEY); } catch (e) {} D = null; S = null; clashes = []; note = ''; shown = ''; view = 'now'; draw(); }
    else if (what === 'save') { var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'life-dashboard', version: 1, data: S }, null, 1)], { type: 'application/json' })); a.download = 'Life Dashboard ' + Core.iso(today()) + '.json'; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000); }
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
  // Another tab of the app changed something.
  window.addEventListener('storage', function (e) { if (e.key === KEY && !busy) { D = null; S = null; open(); quiet(); } });
  open(); draw(); Google.warm().catch(function () {});
  // A dashboard left open overnight should show the new day.
  var seenDay = today(); document.addEventListener('visibilitychange', function () { if (!document.hidden && today() !== seenDay) { seenDay = today(); quiet(); } });
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(function () {});
})();
