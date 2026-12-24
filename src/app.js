// The page. Everything is kept on this device first, so it opens at once and works offline.
// If a Google Sheet is connected, changes go there when you're signed in.
(function () {
  var KEY = 'life-dashboard-1', D = null, S = null, view = 'now', edit = {}, errs = {}, busy = false, clashes = [], note = '', can = true, shown = '', all = false, wide = {}, fitYear = '', taxAt = null, packYear = '';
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
    if (gone.length) { level = gone.some(function (x) { return x.state === 'late'; }) ? 2 : 1; bits.push(['budget', gone.length === 1 ? gone[0].name + ', ' + month(gone[0].month) + ': statement missing' : gone.length + ' statements missing']); }
    var ask = Core.toConfirm(S, t); if (ask.length) { level = Math.max(level, 1); bits.push(['now', ask.length === 1 ? '1 flight to confirm' : ask.length + ' flights to confirm']); }
    if (yesBudget()) { var odd = Core.cash(S, t).parts.filter(function (p) { return p.ask; }); if (odd.length) { level = Math.max(level, 1); bits.push(['budget', 'Check a cash withdrawal']); }
      var q = S.Spending.filter(function (r) { return r.kind === 'Ask me'; }).length, nr = Core.newRegular(S).length, nm = S['Regular Payments'].filter(function (r) { return r.status === 'Not mine'; }).length;
      if (nm) { level = 2; bits.push(['budget', nm === 1 ? 'A payment you didn’t recognise' : nm + ' payments you didn’t recognise']); }
      if (nr) { level = Math.max(level, 1); bits.push(['budget', nr === 1 ? '1 new regular payment to confirm' : nr + ' new regular payments to confirm']); }
      if (q) { level = Math.max(level, 1); bits.push(['budget', q === 1 ? '1 payment to sort' : q + ' payments to sort']); } }
    var lim = Core.limits(S, t).filter(function (l) { return l.state === 'now' && !l.ok && (l.most || l.to - t < 60) || l.state !== 'over' && l.most && !l.ok; });
    if (lim.length) { level = 2; bits.push(['trips', cap(who([lim[0].who])) + ' would go over a day limit', 'limits']); }
    var soon = Core.visaDates(S, t).filter(function (d) { return !d.covered && d.days <= Number(set('warn')) && d.in <= t; });
    if (soon.length) { level = Math.max(level, soon[0].days <= 3 ? 2 : 1); bits.push(['now', soon[0].kind === 'report' ? cap(whose(soon[0].who)) + ' 90-day report is due by ' + date(soon[0].date) : cap(who([soon[0].who])) + ' must leave or extend by ' + date(soon[0].date)]); }
    if (shows('fitness') && S.Daily.length) { var fresh = S.Daily.reduce(function (m, r) { return r.date > m ? r.date : m; }, ''); if (t - Core.num(fresh) > 3) { level = Math.max(level, 1); bits.push(['fitness', 'Nothing from your watch since ' + date(Core.num(fresh))]); } }
    if (shows('home')) { var kd = Core.keyDates(S, t).filter(function (d) { return d.days <= Number(set('warn')); }); if (kd.length) { level = Math.max(level, 1); bits.push(['home', kd.length === 1 ? kd[0].row.name + ': ' + date(kd[0].date) : kd.length + ' dates to deal with', 'dates']); } }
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
  // ---- The few figures on the home page. Each opens its page. ----
  function facts() {
    var t = today(), out = [], fact = function (go, to, title, big, text, pc, bad) { out.push('<button class="fact" data-go="' + go + '"' + (to ? ' data-to="' + to + '"' : '') + '><h2>' + title + '</h2><span class="big">' + big + '</span><span>' + text + '</span>' + (pc == null ? '' : '<span class="meter' + (bad ? ' bad' : '') + '"><i style="width:' + Math.max(0, Math.min(100, pc)).toFixed(1) + '%"></i></span>') + '</button>'); };
    var st = shows('fitness') && Core.steps(S, t, Core.iso(t).slice(0, 4));
    if (st) fact('fitness', 'steps', 'Steps', Math.round(st.average).toLocaleString('en-GB') + ' a day', 'Your average this year. You’re heading for ' + (Math.round(st.heading / 50) * 50).toLocaleString('en-GB') + (st.aim ? ', and your target is ' + st.aim.toLocaleString('en-GB') : '') + '.', st.aim ? st.average / st.aim * 100 : null);
    if (yesBudget()) {
      var ms = Core.months(S, t), x = ms[ms.length - 1], plan = Core.dailyBudget(S);
      if (x && x.there) fact('budget', 'month', 'Spending in ' + month(x.month).replace(' ' + Core.iso(t).slice(0, 4), ''), own(x.perDay) + ' a day', (x.daily ? 'The plan is ' + Math.round(x.daily).toLocaleString('en-GB') + '.' : '') + (x.trial ? ' Trial month, so it doesn’t count.' : x.complete ? '' : ' Some statements are still missing.'), x.daily ? x.perDay / x.daily * 100 : null, x.daily && x.perDay > x.daily);
      else if (plan) fact('budget', 'month', 'Spending', own(plan) + ' a day', 'That’s the plan. Your first statements will show how it’s going.');
      var y = Core.taxYear(S, t);
      if (y) fact('budget', 'tax', h(taxName()) + ' for ' + y.year, y.resident ? 'About ' + own(Math.round(y.tax / 1000) * 1000) : 'Probably none', y.resident ? 'Estimated for the full year. ' + (y.so ? (y.soTax >= 500 ? 'On what you’ve used so far it would be ' + own(Math.round(y.soTax / 1000) * 1000) + '.' : 'Nothing is due yet on the ' + own(y.so) + ' you’ve used so far.') : 'Nothing used yet.') : 'Your plans add up to ' + days(y.days) + ' there. It starts at ' + y.need + '.');
    }
    var me = Core.lead(S), mine = Core.limits(S, t).filter(function (z) { return z.who === me.id && z.state !== 'over'; }).sort(function (a, b) { return a.from - b.from; }), l = mine.filter(function (z) { return z.most; });
    var title = function (z) { return (set('me') ? 'Days in ' : h(me.name) + '’s days in ') + h(land(z.country)); }, range = function (z) { var y = Core.iso(z.from).slice(0, 4); return Core.iso(z.from).slice(4) === '-01-01' && Core.iso(z.to) === y + '-12-31' ? 'in ' + y : 'from ' + span(z.from, z.to); };
    // Both tiles read the same way: days so far, out of the number that matters.
    var main = l.filter(function (z) { return z.days > 0 && !z.weekdays; })[0];
    if (main) {
      var wk = l.filter(function (z) { return z.weekdays && z.country === main.country && z.from === main.from; })[0], none = l.filter(function (z) { return z.days === 0 && z.country === main.country && z.from < main.from; })[0], aim = main.aim !== null, top = aim ? main.aim : main.days;
      fact('trips', 'limits', title(main), main.used + ' of ' + top,
        (aim ? 'You’re aiming for ' + main.aim + ' at most, and ' + main.days + ' are allowed, ' : 'The most allowed ') + range(main) + '.' + (main.total > main.used ? ' ' + main.total + ' with your plans.' : '') + (main.left < 0 ? ' <b>' + -main.left + ' too many.</b>' : aim && main.aimLeft < 0 ? ' ' + -main.aimLeft + ' over your aim, ' + main.left + ' left before the limit.' : '') + (wk ? ' ' + (wk.left < 0 ? '<b>' + -wk.left + ' weekdays too many.</b>' : 'Up to ' + wk.left + ' of them can be weekdays.') : '') + (none ? ' ' + (none.ok ? 'None' : '<b>None') + ' allowed ' + (none.state === 'now' ? 'until ' : 'from ' + date(none.from) + ' to ') + date(none.to) + '.' + (none.ok ? '' : '</b>') : ''), main.used / Math.max(1, top) * 100, main.left < 0);
    }
    var least = mine.filter(function (z) { return !z.most && !z.weekdays; })[0];
    if (least) fact('trips', 'limits', title(least), least.used + ' of ' + least.days, 'You need at least ' + least.days + ' ' + range(least) + '. ' + (least.used >= least.days ? 'You’ve done them.' : (least.total > least.used ? 'Your plans make it ' + least.total + (least.ok ? ', so you’re on course.' : '.') : '') + (least.ok ? '' : ' <b>That’s ' + least.left + ' short.</b>')), least.used / Math.max(1, least.days) * 100, !least.ok);
    return out.length ? '<div class="facts f' + out.length + '">' + out.join('') + '</div>' : '';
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
      '<section><h3>Coming up</h3><div class="list">' + (next.map(row).join('') || '<p class="soft">Nothing booked.</p>') + '</div></section>' + limitList() + (past.length ? '<section><h3>Done</h3><div class="list">' + past.map(row).join('') + '</div></section>' : '');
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
    return regularAsks() + '<section id="month"><div class="row" style="justify-content:space-between"><h2>' + month(m) + (has ? '' : ' plan') + '</h2><div class="row"><button data-month="-1"' + (m <= firstMonth() ? ' disabled' : '') + '>Earlier</button><button data-month="1">Later</button></div></div>' + (has ? compare(m) : planFor(m)) + '</section>' + monthList(m) + taxes(m) +
      (has ? oneOffs(m) : '') + cashList(m) + (has ? payments(m) : '<section><div><button data-open="Spending" data-id="new">Add a payment</button></div>' + (edit.Spending ? rowForm('Spending', edit.Spending) : errors('Spending')) + '</section>') + statementList();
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
  function amount(r) { return h(price(r.amount, r.currency)); }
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
  // One bar a month against the plan. Tapping one shows it above.
  function monthList(m) {
    var l = Core.months(S, today()); if (l.length < 2 && !(l.length && l[0].month !== m)) return '';
    var plan = Core.dailyBudget(S), topv = Math.max.apply(null, l.map(function (x) { return x.perDay; }).concat(plan * 1.2, 1));
    return '<section><div><h2>Month by month</h2><p class="soft">A day, without one-offs or rent.' + (plan ? ' The yellow line is the plan, ' + own(plan) + '.' : '') + ' Tap a month to see it.</p></div><div class="months12">' + l.map(function (x) { return '<button data-show="' + x.month + '"' + (x.month === m ? ' aria-current="true"' : '') + '><span>' + MON[+x.month.slice(5) - 1].slice(0, 3) + ' ' + x.month.slice(2, 4) + '</span><span class="t"><i style="width:' + (x.perDay / topv * 100).toFixed(1) + '%"></i>' + (plan ? '<u style="left:' + (plan / topv * 100).toFixed(1) + '%"></u>' : '') + '</span><b>' + Math.round(x.perDay).toLocaleString('en-GB') + '</b></button>'; }).join('') + '</div></section>';
  }
  function taxes(m) {
    var y = Core.taxYear(S, today()), sy = m.slice(0, 4), used = Core.broughtIn(S, sy), other = function () { return used ? '<p class="soft">In ' + sy + ' the payments and cash listed here add up to ' + own(used) + ' used in ' + h(live()) + '.</p>' : ''; };
    if (!y) return used ? '<section id="tax"><h2>Money used in ' + h(live()) + ' in ' + sy + '</h2><div class="big">' + own(used) + '</div><p class="soft">Everything paid there, including one-offs and rent, plus cash on the day it was taken out.</p></section>' : '';
    var row = function (a, b, minus) { return '<tr><th scope="row">' + a + '</th><td>' + (minus ? '−' : '') + own(b) + '</td></tr>'; };
    return '<section id="tax"><h2>' + h(taxName()) + ' for ' + y.year + '</h2><div class="row" style="align-items:baseline"><span class="big">' + (y.resident ? 'About ' + own(Math.round(y.tax / 1000) * 1000) : 'Probably none') + '</span><span>' + (y.resident ? 'Estimated for the full year' : 'Your plans add up to ' + days(y.days) + ' there, and it starts at ' + y.need + '. This is what it would be otherwise: ' + own(Math.round(y.tax / 1000) * 1000) + '.') + '</span></div><div class="two"><table><tbody>' + row('Used in ' + h(live()) + ' so far', y.so) + row('Still expected this year', y.rest) + row('Set amount for work costs', y.work, true) + row('Personal allowance', y.self, true) + (y.spouse ? row('Allowance for a husband or wife', y.spouse, true) : '') + '</tbody><tfoot>' + row('Taxed', y.taxed) + row('Tax', y.tax) + '</tfoot></table><div style="display:grid;gap:12px"><p>' + (y.real ? 'The rest of the year is worked out from what you really spend, ' + own(y.daily) + ' a day over ' + y.full + ' full months, plus the rent in your budget.' : 'The rest of the year comes from your budget, ' + own(y.daily) + ' a day plus rent. ' + (y.full ? y.full + ' of the 3 full months it needs are in. After that it uses what you really spend.' : 'After three full months of statements it uses what you really spend.')) + '</p><p class="soft">Every payment and withdrawal in ' + h(live()) + ' counts, on the day it was made. This is before any credit for UK tax you’ve paid. Rates checked on ' + date(Core.num(y.checked)) + '. It’s an estimate, not tax advice.</p>'.replace('UK tax', h(set('home') === 'United Kingdom' ? 'UK tax' : 'tax in ' + set('home'))) + (sy !== y.year ? other() : '') + '</div></div></section>';
  }
  function statementList() {
    var st = Core.statements(S, today()), first = set('statementsFrom'), last = st.reduce(function (m, x) { return x.month > m ? x.month : m; }, ''), tag = { in: ['ok', 'In'], waiting: ['', 'Not due yet'], missing: ['amber', 'Missing'], late: ['red', 'Late'] };
    var few = st.filter(function (x) { return x.state !== 'in' || x.month === last; }), cut = wide.Statements ? st : few, gone = st.length - few.length;
    return '<section><div class="row" style="justify-content:space-between"><h2>Statements</h2>' + (gone ? '<button data-wide="Statements" aria-expanded="' + !!wide.Statements + '">' + (wide.Statements ? 'Show fewer' : 'Show all ' + st.length) + '</button>' : '') + '</div>' + errors('Statements') + '<div class="list">' + (cut.slice().sort(function (a, b) { return a.month < b.month ? 1 : a.month > b.month ? -1 : 0; }).map(function (x) { return '<div><div><h3>' + h(x.name) + '</h3><div>' + month(x.month) + '</div></div><div class="row"><span class="tag ' + tag[x.state][0] + '">' + tag[x.state][1] + (x.state === 'waiting' ? ', ' + date(x.due) : '') + '</span><button data-got="' + h(x.account) + '" data-m="' + x.month + '">' + (x.state === 'in' ? 'Undo' : 'I’ve added it') + '</button></div></div>'; }).join('') || '<p class="soft">The first ones that count are for ' + month(first) + '. They’ll be listed here when that month ends.</p>') + '</div>' + (gone && !wide.Statements ? '<p class="soft">The other ' + (gone === 1 ? 'one is' : gone + ' are') + ' in.</p>' : '') + '</section>';
  }

  function cashList(m) {
    var c = Core.cash(S, today()), acc = function (id) { var x = S.Accounts.filter(function (y) { return y.id === id; })[0]; return x ? x.name : ''; };
    var from = function (p) { var l = S.Cash.filter(function (x) { return p.items.some(function (i) { return i.ids.indexOf(x.id) >= 0; }); }).map(function (x) { return acc(x.account); }).filter(function (x, i, all) { return x && all.indexOf(x) === i; }); return l.length ? '<div class="soft">From ' + h(l.join(' and ')) + '</div>' : ''; };
    var asks = c.parts.filter(function (p) { return p.ask; }).map(function (p) {
      return '<div class="ask" style="background:var(--pale)"><h3>' + own(p.amount) + ' from ' + date(p.from) + ' lasted ' + days(p.on.length) + '</h3><div>That’s ' + own(p.daily) + ' a day, and your usual is about ' + own(p.usual) + '. Shall I spread it together with the next withdrawal?</div><div class="row"><button class="main" data-spread="With the next" data-ids="' + h(p.ask.join(',')) + '">Yes, together</button><button data-spread="On its own" data-ids="' + h(p.ask.join(',')) + '">No, it’s right</button></div></div>';
    }).join('');
    return '<section><div class="row" style="justify-content:space-between"><h2>Cash</h2><button data-open="Cash" data-id="new">Add a withdrawal</button></div>' + (edit.Cash ? rowForm('Cash', edit.Cash) : errors('Cash')) + asks + (c.parts.length ? '<div class="row" style="align-items:baseline"><span class="big">' + own(c.daily) + ' a day</span><span>' + own(c.month(m)) + ' in ' + month(m) + '</span></div>' : '') + '<div class="list">' + (c.parts.filter(function (p) { var a = Core.num(m + '-01'), b = a + Core.monthDays(m); return p.open ? p.from < b || m === Core.iso(today()).slice(0, 7) : p.from < b && p.to > a; }).reverse().map(function (p) {
      return '<div><div><h3>' + own(p.amount) + '</h3><div>' + (p.open ? 'Since ' + date(p.from) + ', about ' + own(p.left) + ' left' : date(p.from) + (p.to - 1 > p.from ? ' to ' + date(p.to - 1) : '') + ', ' + own(p.daily) + ' a day') + '</div>' + from(p) + '</div><div class="row">' + S.Cash.filter(function (x) { return p.items.some(function (i) { return i.ids.indexOf(x.id) >= 0; }); }).map(function (x) { return '<button data-open="Cash" data-id="' + h(x.id) + '">' + (p.items.length > 1 || p.items[0].ids.length > 1 ? own(x.amount) + ', ' + date(Core.num(x.date)) : 'Change') + '</button>'; }).join('') + '</div></div>';
    }).join('') || '<p class="soft">Withdrawals are taken from your statements when they’re added. You can also put one in yourself, to count it sooner. Each is spread over the days until the next one.</p>') + '</div></section>';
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
    return '<section><div><h2>Your segments</h2><p class="soft">Clock time, stops included. Tell Claude about a stretch you run often to add one.</p></div><div class="list">' + l.map(function (x) {
      var open = wide['seg' + x.id], best = Number(x.best.seconds), last = Number(x.last.seconds);
      return '<div style="width:100%"><div style="flex:1 1 200px"><h3>' + h(x.name) + '</h3><div class="soft">' + (x.metres ? km(x.metres, 2) + ' km, ' : '') + x.count + (x.count === 1 ? ' run' : ' runs') + '</div></div><div class="row"><div><div class="soft">Best</div><b class="num">' + clock(best) + '</b><div class="soft">' + date(Core.num(x.best.date)) + '</div></div><div><div class="soft">Last run</div><b class="num">' + clock(last) + '</b><div class="soft">' + (x.last === x.best ? 'Your best' : clock(last - best) + ' slower') + '</div></div><button data-wide="seg' + h(x.id) + '" aria-expanded="' + !!open + '">' + (open ? 'Hide' : 'All times') + '</button></div>' + (open ? '<div style="flex:1 1 100%" class="times">' + x.list.slice().reverse().map(function (r) { return '<span>' + date(Core.num(r.date)) + ' <b>' + clock(Number(r.seconds)) + '</b></span>'; }).join('') + '</div>' : '') + '</div>';
    }).join('') + '</div></section>';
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

  // ---- The house and tax at home ----
  function homeAt() { var t = Core.homeYear(S, today()), first = Core.homeYear(S, Core.num(set('first'))); return taxAt == null ? (t.year < first.year ? first : t) : Core.homeYear(S, Core.num(taxAt + '-06-01')); }
  function edits(t, l, line_, add, empty) {
    var open = edit[t], cut = wide[t] || open ? l : l.slice(0, 6);
    return (open && open.isNew ? rowForm(t, open) : open ? '' : errors(t)) + '<div class="list">' + (cut.map(function (r) { return open && !open.isNew && open.id === r.id ? rowForm(t, open) : '<div><div style="flex:1 1 200px">' + line_(r) + '</div><button data-open="' + h(t) + '" data-id="' + h(r.id) + '">Change</button></div>'; }).join('') || (open ? '' : '<p class="soft">' + empty + '</p>')) + '</div><div class="row">' + (open && open.isNew ? '' : '<button data-open="' + h(t) + '" data-id="new">' + add + '</button>') + (l.length > 6 && !open ? '<button data-wide="' + h(t) + '">' + (wide[t] ? 'Show fewer' : 'Show all ' + l.length) + '</button>' : '') + '</div>';
  }
  function newest(l) { return l.slice().sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; }); }
  function homePage() {
    var t = today(), y = homeAt(), cur = set('homeMoney'), H = Core.house(S, y), P = Core.housePlan(S, t), T = Core.homeTax(S, y), W = Core.worked(S, y), most = Number(set('workMost')), p2 = function (v) { return price(Math.round(v * 100) / 100, cur); };
    var row = function (a, b, minus, soft) { return '<tr><th scope="row">' + h(a) + (soft ? ' <span class="soft">' + soft + '</span>' : '') + '</th><td>' + (minus && b ? '−' : '') + p2(b) + '</td></tr>'; };
    var plan = P ? '<div><h3>A usual month, from ' + month(P.month) + '</h3><table><tbody>' + P.rows.slice().sort(function (a, b) { return a.home - b.home; }).map(function (r) { return row(r.name, Math.abs(r.home), r.home > 0); }).join('') + '</tbody><tfoot><tr><th scope="row">' + (P.total > 0 ? 'What the house costs you' : 'What’s left for you') + '</th><td>' + p2(Math.abs(P.total)) + '</td></tr></tfoot></table></div>' : '';
    var got = H.list.length ? '<div><h3>So far in this tax year</h3><table><tbody>' + Core.HOUSE.filter(function (k) { return H.by[k]; }).map(function (k) { return row(k, H.by[k], k !== 'Rent'); }).join('') + '</tbody><tfoot><tr><th scope="row">' + (H.left < 0 ? 'Cost to you' : 'Left for you') + '</th><td>' + p2(Math.abs(H.left)) + '</td></tr></tfoot></table></div>' : '';
    var hs = plan || H.list.length || edit.House ? '<section id="house"><h2>The house</h2>' + (H.held ? '<div><span class="big">' + p2(H.held) + '</span><div>of tax held back from the rent, to put on your tax return.</div></div>' : '') + '<div class="two">' + plan + got + '</div>' + edits('House', newest(H.list), function (r) { return '<h3>' + h(r.kind) + ', ' + price(r.amount, cur) + '</h3><div class="soft">' + date(Core.num(r.date)) + (r.note ? ', ' + h(r.note) : '') + '</div>'; }, 'Add a payment', 'Nothing recorded for this tax year yet. The agent’s monthly statement has the rent, their fee and the tax held back.') + '</section>' : '<section id="house"><h2>The house</h2>' + edits('House', [], null, 'Add a payment', 'If you let a house, record the rent and what comes off it here.') + '</section>';
    var tx = '<section id="hometax"><h2>Tax already taken</h2>' + (T.kinds.length ? '<div class="scroll"><table class="nums"><thead><tr><th scope="col">Before tax</th><th scope="col">Amount</th><th scope="col">Tax taken</th></tr></thead><tbody>' + T.kinds.map(function (k) { return '<tr><th scope="row">' + h(k.name) + '</th><td>' + p2(k.amount) + '</td><td>' + p2(k.tax) + '</td></tr>'; }).join('') + '</tbody><tfoot><tr><th scope="row">Total</th><td>' + p2(T.amount) + '</td><td>' + p2(T.tax) + '</td></tr></tfoot></table></div>' : '') + edits('Pay and Interest', newest(T.list), function (r) { return '<h3>' + h(r.kind) + ', ' + price(r.amount, cur) + '</h3><div class="soft">' + date(Core.num(r.date)) + ', ' + price(r.tax || 0, cur) + ' tax taken' + (r.note ? ', ' + h(r.note) : '') + '</div>'; }, 'Add pay or interest', 'Nothing recorded yet. Add each month’s pay and the tax taken from it, and savings interest once a year.') + '<p class="soft">Rent comes from the house above. This only records what has been taken. Your accountant works out what’s due.</p></section>';
    var dw = '<section id="worked"><h2>Days worked in ' + h(land(set('home'))) + '</h2><div><span class="big">' + W + (most ? ' of ' + most : '') + '</span><div>' + (most ? (W > most ? '<b>' + (W - most) + ' over your limit.</b>' : most - W + ' left in this tax year.') : 'in this tax year.') + ' Add any day with more than 3 hours of work.</div></div>' + (most ? '<div class="meter' + (W > most ? ' bad' : '') + '"><i style="width:' + Math.min(100, W / most * 100) + '%"></i></div>' : '') + edits('Days Worked', newest(Core.within(S['Days Worked'], y)), function (r) { return '<h3>' + date(Core.num(r.date), true) + '</h3>' + (r.note ? '<div class="soft">' + h(r.note) + '</div>' : ''); }, 'Add a day', 'None so far.') + '</section>';
    return '<section style="gap:8px"><div class="row" style="justify-content:space-between"><h2>Tax year ' + h(y.name) + '</h2><div class="row"><button data-tax="' + (y.year - 1) + '">Earlier</button><button data-tax="' + (y.year + 1) + '">Later</button></div></div><p class="soft">' + span(y.from, y.to) + '</p></section>' + hs + tx + dw + dates() + '<section><h2>Year-end pack</h2><p>Days in each country with the flights behind them, tax, and the house, on one page to print or send to your accountant.</p><div><button class="main" data-go="pack">Open the pack</button></div></section>';
  }
  function dates() {
    var t = today(), l = Core.keyDates(S, t), open = edit['Key Dates'], warn = Number(set('warn'));
    return '<section id="dates"><h2>Dates to remember</h2>' + (open && open.isNew ? rowForm('Key Dates', open) : open ? '' : errors('Key Dates')) + '<div class="list">' + (l.map(function (d) {
      var r = d.row; if (open && !open.isNew && open.id === r.id) return rowForm('Key Dates', open);
      return '<div><div style="flex:1 1 220px"><h3>' + h(r.name) + '</h3><div>' + date(d.date) + (r.note ? '. <span class="soft">' + h(r.note) + '</span>' : '') + '</div></div><div class="row"><span class="tag ' + (d.days < 0 ? 'red' : d.days <= warn ? 'amber' : '') + '">' + (d.days < 0 ? 'Passed' : d.days === 0 ? 'Today' : days(d.days)) + '</span><button data-did="' + h(r.id) + '">' + (edit.did === r.id ? (r.again === 'Every year' ? 'Tap again: move it on a year' : 'Tap again to remove it') : 'Done') + '</button><button data-open="Key Dates" data-id="' + h(r.id) + '">Change</button></div></div>';
    }).join('') || (open ? '' : '<p class="soft">Renewals, certificates and tax deadlines.</p>')) + '</div>' + (open && open.isNew ? '' : '<div><button data-open="Key Dates" data-id="new">Add a date</button></div>') + '</section>';
  }

  // ---- The year-end pack ----
  function pack() {
    var t = today(), yrs = [], a = +set('first').slice(0, 4), b = Math.max(a, +Core.iso(t).slice(0, 4)), i; for (i = a; i <= b; i++) yrs.push(String(i));
    var y = yrs.indexOf(packYear) >= 0 ? packYear : yrs[yrs.length - 1] === Core.iso(t).slice(0, 4) && yrs.length > 1 && Core.iso(t).slice(5, 7) < '07' ? yrs[yrs.length - 2] : yrs[yrs.length - 1];
    var ya = Core.num(y + '-01-01'), yb = Core.num(y + '-12-31'), hy = Core.homeYear(S, Core.num(y + '-06-01')), cur = set('homeMoney'), p2 = function (v) { return price(Math.round(v * 100) / 100, cur); };
    var tab = function (head, rows, foot) { return '<div class="scroll"><table class="nums"><thead><tr>' + head.map(function (x) { return '<th scope="col">' + h(x) + '</th>'; }).join('') + '</tr></thead><tbody>' + rows.map(function (r) { return '<tr>' + r.map(function (x, k) { return k ? '<td>' + h(x) + '</td>' : '<th scope="row">' + h(x) + '</th>'; }).join('') + '</tr>'; }).join('') + '</tbody>' + (foot ? '<tfoot><tr>' + foot.map(function (x, k) { return k ? '<td>' + h(x) + '</td>' : '<th scope="row">' + h(x) + '</th>'; }).join('') + '</tr></tfoot>' : '') + '</table></div>'; };
    var part = function (p, from, to) { var d = Core.daysIn(S, p.id, from, to), last = Math.min(to, t), used = last >= from ? Core.daysIn(S, p.id, from, last) : { list: [], air: 0, all: 0 }, so = function (c) { var x = used.list.filter(function (q) { return q.country === c; })[0]; return x ? x.days : 0; }; return tab(['Country', 'Days so far', 'With booked plans'], d.list.map(function (x) { return [x.country, so(x.country), x.days]; }).concat(d.air ? [['In the air at midnight', used.air, d.air]] : []), ['Total', used.all, d.all]); };
    var fl = function (p, from, to) { return S.Flights.filter(function (f) { return Core.people(f).indexOf(p.id) >= 0 && f.status !== 'Missed it' && f.status !== 'Cancelled' && Core.num(f.arrive) >= from && Core.num(f.leave) <= to; }).sort(function (m, n) { return m.leave < n.leave ? -1 : 1; }); };
    var ppl = S.People.map(function (p) { var f = fl(p, ya, hy.to); return '<section><h2>' + h(p.name) + '</h2><div class="two"><div><h3>Calendar year ' + y + '</h3>' + part(p, ya, yb) + '</div>' + (hy.name === y ? '' : '<div><h3>UK tax year ' + h(hy.name) + '</h3>' + part(p, hy.from, hy.to) + '</div>') + '</div><h3>Flights behind those days</h3>' + (f.length ? tab(['Leaves', 'Arrives', 'From', 'To', 'Flight', 'Status'], f.map(function (x) { return [day3(x.leave), day3(x.arrive), land(x.from), land(x.to), x.flight, x.status]; })) : '<p class="soft">None in these dates.</p>') + '</section>'; }).join('');
    var tax = Core.taxYear(S, t), used = [], m = y + '-01'; for (i = 0; i < 12; i++, m = Core.nextMonth(m)) { var v = Core.broughtIn(S, m); if (v) used.push([month(m), own(v)]); }
    var th = '<section><h2>Money used in ' + h(live()) + ' in ' + y + '</h2>' + (used.length ? tab(['Month', 'Amount'], used, ['Total', own(Core.broughtIn(S, y))]) : '<p class="soft">Nothing recorded for this year yet.</p>') + (tax && tax.year === y ? '<p>' + h(taxName()) + ' estimate for the full year: about ' + own(Math.round(tax.tax / 1000) * 1000) + ', on ' + own(tax.income) + ' used. Rates checked on ' + date(Core.num(tax.checked)) + '. Before any credit for tax paid at home.</p>' : '') + '<p class="soft noprint">Every payment is in the list you can download above.</p><p class="onlyprint">Every payment is in the list that comes with this pack.</p></section>';
    var H = Core.house(S, hy), T = Core.homeTax(S, hy);
    var uk = '<section><h2>UK tax year ' + h(hy.name) + '</h2><div class="two"><div><h3>Income and tax already taken</h3>' + (T.kinds.length ? tab(['', 'Before tax', 'Tax taken'], T.kinds.map(function (k) { return [k.name, p2(k.amount), p2(k.tax)]; }), ['Total', p2(T.amount), p2(T.tax)]) : '<p class="soft">Nothing recorded yet.</p>') + '</div><div><h3>The house</h3>' + (H.list.length ? tab(['', 'Amount'], Core.HOUSE.filter(function (k) { return H.by[k]; }).map(function (k) { return [k, (k === 'Rent' ? '' : '−') + p2(H.by[k])]; })) : '<p class="soft">Nothing recorded yet.</p>') + '</div></div><p>Days with more than 3 hours of work in the UK: <b>' + Core.worked(S, hy) + '</b></p></section>';
    return '<section class="noprint"><div class="row">' + yrs.map(function (x) { return '<button data-pack="' + x + '"' + (x === y ? ' class="main" aria-pressed="true"' : '') + '>' + x + '</button>'; }).join('') + '</div><div class="row"><button class="main" data-do="print">Print or save as a PDF</button><button data-do="lists">Download every payment</button><button class="plain" data-go="home">Back</button></div></section><p class="onlyprint">Year-end pack for ' + y + ', made on ' + date(t, true) + '</p>' + ppl + th + uk + '<p class="soft">A person counts as being in the country where they end the day. Made from the details in Life Dashboard. It isn’t tax advice.</p>';
  }
  function day3(d) { var p = d.split('-').map(Number); return p[2] + '\u00a0' + MON[p[1] - 1].slice(0, 3) + '\u00a0' + p[0]; }
  function lists() {
    var y = document.querySelector('[data-pack][aria-pressed]'); y = y ? y.dataset.pack : Core.iso(today()).slice(0, 4);
    var hy = Core.homeYear(S, Core.num(y + '-06-01')), acc = function (id) { var a = S.Accounts.filter(function (x) { return x.id === id; })[0]; return a ? a.name : ''; }, out = [['List', 'Date', 'What', 'Amount', 'Currency', 'Tax taken', 'From', 'Kind']], th = 'Used in ' + live() + ' ' + y;
    S.Spending.filter(function (r) { return r.where === 'Inside' && r.kind !== 'Leave out' && String(r.date).slice(0, 4) === y; }).map(function (r) { return [th, r.date, r.name, r.amount, r.currency, '', acc(r.account), r.kind]; }).concat(S.Cash.filter(function (r) { return String(r.date).slice(0, 4) === y; }).map(function (r) { return [th, r.date, 'Cash withdrawal', r.amount, set('liveMoney'), '', acc(r.account), 'Cash']; })).sort(function (a, b) { return a[1] < b[1] ? -1 : 1; }).forEach(function (r) { out.push(r); });
    Core.within(S.House, hy).forEach(function (r) { out.push(['House ' + hy.name, r.date, r.kind, r.amount, set('homeMoney'), '', '', r.note]); });
    Core.within(S['Pay and Interest'], hy).forEach(function (r) { out.push(['UK income ' + hy.name, r.date, r.kind, r.amount, set('homeMoney'), r.tax, '', r.note]); });
    // A cell that starts like a formula is kept as text.
    save('Life Dashboard payments ' + y + '.csv', '\ufeff' + out.map(function (r) { return r.map(function (v) { v = v == null ? '' : String(v); if (/^[=+@\t]/.test(v) || /^-(?!\d+(\.\d+)?$)/.test(v)) v = "'" + v; return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(','); }).join('\r\n'), 'text/csv');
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
  var VIEWS = { now: 'Now', trips: 'Trips', budget: 'Budget', fitness: 'Fitness', home: 'Home', setup: 'Set up', pack: 'Year-end pack' };
  function shows(v) { return v === 'pack' ? false : v === 'budget' ? yesBudget() : v === 'fitness' ? Core.yes(set('fitness')) : v === 'home' ? yesBudget() && Core.same(set('home'), 'United Kingdom') : true; }
  function label(v) { return v === 'home' ? 'UK' : VIEWS[v]; }
  function draw() {
    if (!D) return welcome();
    if (!S.People.length) view = 'setup';
    if (!shows(view) && !(view === 'pack' && shows('home'))) view = 'now';
    var nav = '<nav aria-label="Pages"><b>' + date(today(), true) + '</b>' + Object.keys(VIEWS).filter(shows).map(function (v) { return '<button data-go="' + v + '"' + (S.People.length || v === 'setup' ? '' : ' disabled') + (v === view || view === 'pack' && v === 'home' ? ' aria-current="page"' : '') + '>' + label(v) + '</button>'; }).join('') + '</nav>';
    $('app').innerHTML = (D.demo ? '<div class="demo"><div class="in row"><span>These people and figures are made up. Change anything you like.</span><button data-do="own">Start with my own details</button></div></div>' : '') + (S.People.length ? strip() : '') + (can ? '' : '<div class="strip red"><div class="in">This browser isn’t letting the app keep anything. Your changes will go when you close it.</div></div>') + linkLine() + (note ? '<div class="in" style="padding-block:12px"><div class="err" role="alert"><p>' + h(note) + '</p></div></div>' : '') + clashList() + '<header class="sea"><div class="in">' + nav + (view === 'now' ? top() + asks() + timeline() + visa() : '<h1>' + h(view === 'home' ? 'UK house and tax' : VIEWS[view]) + '</h1>') + '</div></header><main class="in">' + (view === 'now' ? errors('Flights') + errors('Checklist') + arriving() + facts() + soonList() : view === 'trips' ? trips() : view === 'budget' ? budget() : view === 'fitness' ? fitness() : view === 'home' ? homePage() : view === 'pack' ? pack() : setup()) + '</main>';
  }
  function soonList() {
    var f = S.Flights.filter(function (x) { return x.status === 'Booked' && Core.num(x.leave) >= today(); }).sort(flightOrder).slice(0, 3);
    return '<section><h2>Next flights</h2><div class="list">' + (f.map(function (x) { return '<div><div><h3>' + h(cap(land(x.from))) + ' to ' + h(land(x.to)) + '</h3><div>' + h(cap(who(Core.people(x)))) + (x.flight ? ', ' + h(x.flight) : '') + '</div>' + flightWhen(x) + '</div></div>'; }).join('') || '<p class="soft">Nothing booked.</p>') + '</div><div><button class="main" data-edit="new">Add a flight</button></div></section>';
  }
  function go(v, to) { view = v; all = false; edit = {}; errs = {}; if (v === 'budget' && to === 'month') shown = ''; draw(); scrollTo(0, 0); var e = to && to !== 'month' && $(to); if (e) e.scrollIntoView({ block: 'start' }); }
  function read(form) { var o = {}; [].forEach.call(form.elements, function (e) { if (!e.name) return; if (e.type === 'checkbox') { o.people = o.people || []; if (e.checked) o.people.push(e.value); } else o[e.name] = e.value.trim(); }); if (o.people) o.people = o.people.join(', '); return o; }
  function keep(form) { var t = form.dataset.form === 'flight' ? 'Flights' : form.dataset.t; if (t && edit[t]) Object.assign(edit[t], read(form)); return t; }
  function put(t, row, done) { var r = copy(row), isNew = r.isNew; delete r.isNew; store(t, isNew ? S[t].concat(r) : S[t].map(function (x) { return x.id === r.id ? r : x; }), done); }

  document.addEventListener('submit', function (e) {
    e.preventDefault(); var f = e.target;
    if (f.dataset.form === 'settings') { var o = read(f); store('Settings', Core.SETTINGS.map(function (c) { return { id: c.key, value: o[c.key] == null ? set(c.key) : o[c.key] }; }), function () { delete edit.settings; delete errs.typed; }); if (errs.Settings) { errs.typed = o; draw(); } return; }
    var t = keep(f), r = edit[t];
    if (t === 'Flights' && !r.arrive) r.arrive = r.leave;
    if (t === 'People') { var was = Core.person(S, r.id) || {}, v = r.isNew ? '' : Core.visitNow(S, r.id, today()); if (r.leaveBy !== (was.leaveBy || '')) r.leaveFor = r.leaveBy ? v : ''; if (r.reportBy !== (was.reportBy || '')) r.reportFor = r.reportBy ? v : ''; }
    put(t, r);
  });
  document.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b || !D) return; var d = b.dataset, form = b.closest('form');
    if (form && b.type === 'button') keep(form);
    if (!d.remove && !d.drop) edit.sure = false; if (!d.do) edit.ask = ''; if (!d.did) edit.did = '';
    if (d.do || d.sync || d.settle) return;
    if (d.go) go(d.go, d.to);
    else if (d.status) store('Flights', S.Flights.map(function (f) { return f.id === d.id ? Object.assign({}, f, { status: d.status }) : f; }));
    else if (d.edit) { view = 'trips'; errs = {}; edit = { Flights: d.edit === 'new' ? { id: newId(), isNew: true, from: set('live'), to: '', people: S.People.map(function (p) { return p.id; }).join(', '), status: 'Booked' } : copy(S.Flights.filter(function (f) { return f.id === d.edit; })[0]) }; draw(); scrollTo(0, 0); }
    else if (d.open) { errs = {}; edit = {}; if (d.view) view = d.view; edit[d.open] = d.id === 'new' ? blank(d.open) : copy(S[d.open].filter(function (r) { return r.id === d.id; })[0]); draw(); var f = document.querySelector('form[data-t="' + d.open + '"]'); if (f) f.scrollIntoView({ block: 'nearest' }); }
    else if (d.cancel) { delete edit[d.cancel]; delete errs[d.cancel]; draw(); }
    else if (d.drop || d.remove) { var t = d.drop ? 'Flights' : d.remove, id = edit[t].id; if (!edit.sure) { edit.sure = true; return draw(); } edit.sure = false; store(t, S[t].filter(function (r) { return r.id !== id; })); }
    else if (d.month) { var m = monthNow(); shown = d.month === '1' ? Core.nextMonth(m) : Core.iso(Core.num(m + '-01') - 1).slice(0, 7); all = false; draw(); }
    else if (d.show) { shown = d.show; all = false; draw(); var mm = $('month'); if (mm) mm.scrollIntoView({ block: 'start' }); }
    else if (d.set != null) { errs = {}; if (d.view) view = d.view; edit = d.set ? { settings: d.set } : {}; draw(); var sf = document.querySelector('form[data-form=settings]'); if (sf) sf.scrollIntoView({ block: 'nearest' }); }
    else if (d.fit) { fitYear = d.fit; draw(); }
    else if (d.tax) { taxAt = d.tax; edit = {}; draw(); }
    else if (d.pack) { packYear = d.pack; draw(); }
    else if (d.did) { if (edit.did !== d.did) { edit.did = d.did; return draw(); } edit.did = ''; store('Key Dates', S['Key Dates'].map(function (x) { return x.id !== d.did ? x : x.again === 'Every year' ? Object.assign({}, x, { date: Core.yearOn(x.date) }) : null; }).filter(Boolean)); }
    else if (d.wide) { wide[d.wide] = !wide[d.wide]; draw(); }
    else if (d.tick) { var tid = d.tick + '-' + d.who + '-' + d.in, had = S.Checklist.some(function (x) { return x.id === tid; }); store('Checklist', had ? S.Checklist.filter(function (x) { return x.id !== tid; }) : S.Checklist.concat({ id: tid, what: d.tick, person: d.who, visit: d.in, done: Core.iso(today()) })); }
    else if (d.all) { all = !all; draw(); }
    else if (d.kind) store('Spending', S.Spending.map(function (r) { return r.id === d.id ? Object.assign({}, r, { kind: d.kind }) : r; }));
    else if (d.reg) { var g = Core.newRegular(S)[+d.n]; if (!g) return draw(); store('Regular Payments', g.row ? S['Regular Payments'].map(function (r) { return r.id === g.row.id ? Object.assign({}, r, { status: d.reg }) : r; }) : S['Regular Payments'].concat({ id: newId(), name: g.name, amount: g.amount, currency: g.currency, per: 'Month', account: g.account, status: d.reg, seen: g.seen })); }
    else if (d.regid) store('Regular Payments', S['Regular Payments'].map(function (r) { return r.id === d.regid ? Object.assign({}, r, { status: 'Not regular' }) : r; }));
    else if (d.spread) { var ids = d.ids.split(','); store('Cash', S.Cash.map(function (x) { return ids.indexOf(x.id) >= 0 ? Object.assign({}, x, { spread: d.spread }) : x; })); }
    else if (d.got) { var has = S.Statements.some(function (x) { return x.account === d.got && x.month === d.m; }); store('Statements', has ? S.Statements.filter(function (x) { return !(x.account === d.got && x.month === d.m); }) : S.Statements.concat({ id: newId(), account: d.got, month: d.m, added: Core.iso(today()) })); }
  });
  function blank(t) {
    var r = { id: newId(), isNew: true };
    return Object.assign(r, { People: { start: set('home'), report: 'No' }, Cash: { date: Core.iso(today()), spread: '' }, Spending: { date: Core.iso(today()), currency: set('liveMoney'), where: 'Inside', group: 'Other', kind: 'Everyday' }, 'Regular Payments': { currency: set('homeMoney'), per: 'Month', status: 'Yes' }, Limits: { country: set('home'), kind: 'No more than', count: 'Every day' }, Accounts: { where: 'Inside', currency: set('homeMoney'), statements: 'Every month', due: '3' }, House: { date: Core.iso(today()), kind: 'Rent' }, 'Pay and Interest': { date: Core.iso(today()), kind: 'Pay' }, 'Days Worked': { date: Core.iso(today()) }, 'Key Dates': { area: 'House', again: 'Every year' }, 'Budget Lines': { where: 'Inside', currency: set('liveMoney'), per: 'Month' } }[t]);
  }
  function welcome() {
    $('app').innerHTML = '<header class="sea"><div class="in" style="padding-block:clamp(24px,8vh,90px)"><h1>Know your days.<br>Know your visa dates.</h1><p style="font-size:19px;max-width:34em">For people living abroad. It counts everyone’s days in each country, warns you before visa dates, and can keep a budget.</p><div class="row"><button class="sun" data-do="demo">Try it with made-up people</button><button data-do="own">Start with my own details</button>' + (Google.ready() ? '<button data-do="pick">I already have a sheet</button>' : '') + '</div><p style="color:var(--sky)">No account needed. What you type stays on this device unless you connect a Google Sheet. <a href="privacy.html" style="color:inherit">Privacy</a></p>' + (note ? '<div class="err" role="alert"><p>' + h(note) + '</p></div>' : '') + '</div></header>';
  }
  // Redraws only when nobody has a form open, so nothing typed is lost.
  function quiet() { if (document.querySelector('#app form')) { var l = $('linkline'); if (l) { if (D.synced && Date.now() - D.synced < 6e4) l.textContent = 'Matched your sheet just now'; l.nextElementSibling.disabled = busy; } return; } draw(); }
  function act(what) {
    if (what === 'demo' || what === 'own') { D = { data: what === 'demo' ? demoData(today()) : freshData(), base: blankData(), sheet: null, synced: 0, demo: what === 'demo' }; S = D.data; keepIt(); go(what === 'own' ? 'setup' : 'now'); }
    else if (what === 'pick' || what === 'make') connect(what);
    else if (what === 'unlink' || what === 'wipe') { if (edit.ask !== what) { edit.ask = what; return draw(); } edit.ask = ''; if (what === 'unlink') { D.sheet = null; D.base = blankData(); clashes = []; keepIt(); return draw(); } try { localStorage.removeItem(KEY); } catch (e) {} D = null; S = null; clashes = []; note = ''; shown = ''; view = 'now'; draw(); }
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
  open(); draw(); Google.warm().catch(function () {});
  // A dashboard left open overnight should show the new day.
  var seenDay = today(); document.addEventListener('visibilitychange', function () { if (!document.hidden && today() !== seenDay) { seenDay = today(); quiet(); } });
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(function () {});
})();
