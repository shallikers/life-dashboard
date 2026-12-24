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
