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
