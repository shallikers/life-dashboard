// Garmin to Life Dashboard. Lives inside your own Google Sheet and only reads from Garmin.
// It fills the tabs "Daily", "Runs and Swims" and "Segment Times". Nothing else in the sheet is changed.
// Your Garmin key is kept in this script's private properties, never in a cell.
var BASE = 'https://personal.connectapi.garmin.com', FIRST_DAY = '2026-01-01', DAY = 86400000, STOP_AFTER = 270000, REST_FOR = 120000;

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Garmin').addItem('Link my Garmin', 'link').addItem('Get the latest now', 'now').addSeparator().addItem('Unlink', 'unlink').addToUi();
}
function link() {
  var ui = SpreadsheetApp.getUi(), r = ui.prompt('Link my Garmin', 'Paste the key from Garmin Connect. It is stored privately in this sheet’s script, not in a cell.', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var key = r.getResponseText().trim(), p = PropertiesService.getScriptProperties(); if (!key) return ui.alert('Nothing was pasted, so nothing has changed.');
  var was = p.getProperty('key'); p.setProperty('key', key); p.deleteProperty('token');
  try { bearer(true); } catch (e) { if (was) p.setProperty('key', was); else p.deleteProperty('key'); return ui.alert('Garmin didn’t accept that key.\n\n' + e.message); }
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('collect').timeBased().everyHours(4).create();
  ui.alert('Garmin is linked.\n\n' + collect() + '\n\nFrom now on it checks by itself every four hours.');
}
function now() { SpreadsheetApp.getUi().alert(collect()); }
function unlink() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  PropertiesService.getScriptProperties().deleteAllProperties(); SpreadsheetApp.getUi().alert('Unlinked, and the key is deleted from here. You can also delete it in Garmin Connect. What was already collected stays in the sheet.');
}

// ---- Garmin ----
function bearer(fresh) {
  var p = PropertiesService.getScriptProperties(), t = JSON.parse(p.getProperty('token') || 'null'); if (!fresh && t && t.until > Date.now()) return t.token;
  var key = p.getProperty('key'); if (!key) throw new Error('No Garmin key yet. Use the Garmin menu in the sheet, then Link my Garmin.');
  var r = UrlFetchApp.fetch(BASE + '/personalapitoken-service/personal-api/personal-api-key/token', { method: 'post', headers: { Authorization: 'ApiKey ' + key, Accept: '*/*' }, muteHttpExceptions: true });
  if (r.getResponseCode() === 401 || r.getResponseCode() === 403) throw new Error('The key is wrong, or it has expired. Make a new one in Garmin Connect and link it again.');
  if (r.getResponseCode() >= 300) throw new Error('Garmin answered with ' + r.getResponseCode() + '. Try again later.');
  var token = tokenIn(r.getContentText()); if (!token) throw new Error('Garmin’s answer had no pass in it.');
  p.setProperty('token', JSON.stringify({ token: token, until: Date.now() + 20 * 3600000 })); return token;
}
function tokenIn(text) { var j; try { j = JSON.parse(text); } catch (e) { return /^[\w-]+\.[\w-]+\.[\w-]+$/.test(text.trim()) ? text.trim() : ''; } if (typeof j === 'string') return j; return deep(j, ['access_token', 'accessToken', 'token', 'jwt']) || ''; }
function get(path, raw) {
  for (var i = 0; i < 3; i++) {
    var r = UrlFetchApp.fetch(BASE + path, { headers: { Authorization: 'Bearer ' + bearer(false), Accept: raw ? 'application/zip, application/x-zip-compressed, application/octet-stream' : 'application/json' }, muteHttpExceptions: true }), c = r.getResponseCode();
    if (c === 401 && i === 0) { bearer(true); continue; }
    if (c === 429 && i < 2) { Utilities.sleep(20000 * (i + 1)); continue; }
    if (c === 204 || c === 404) return null;
    if (c >= 300) throw new Error('Garmin answered with ' + c + ' for ' + path.split('?')[0].replace(/\/\d.*/, ''));
    if (raw) return r.getBlob(); var t = r.getContentText(); return t ? JSON.parse(t) : null;
  }
  throw new Error('Garmin is busy.');
}

// ---- The whole job ----
function collect() {
  var lock = LockService.getScriptLock(); if (!lock.tryLock(1000)) return 'It’s already running. Try again in a few minutes.';
  try {
    var began = Date.now(), said = [], wrong = [], today = iso(Date.now()), step = function (name, f) { try { said.push(f()); } catch (e) { if (/key/.test(e.message)) throw e; wrong.push(name + ': ' + e.message); } };
    step('Steps and sleep', function () { return daily(today, wrong); });
    step('Runs and swims', function () { return activities(today); });
    step('Segments', function () { return timing(began); });
    // A scheduled run that fails completely should be noticed: Google emails the owner when a script stops with an error.
    if (wrong.length && !said.filter(Boolean).length) throw new Error(wrong.join('\n'));
    return said.filter(Boolean).concat(wrong.length ? ['', 'Not collected:'].concat(wrong) : []).join('\n') || 'Nothing new.';
  } finally { lock.releaseLock(); }
}
// The last month is read again each time, because a watch that hasn't synced for a while hands its days over late.
function daily(today, wrong) {
  var tab = open('Daily'), last = tab.rows.reduce(function (m, r) { return r.Steps && r.Date > m ? r.Date : m; }, ''), from = last ? iso(Math.min(ms(last), ms(today)) - 30 * DAY) : FIRST_DAY, days = {}, n = 0;
  var kinds = [
    ['Steps', function (a, b) { return '/usersummary-service/stats/steps/daily/' + a + '/' + b; }, ['totalSteps', 'steps'], function (v) { return Math.round(v); }],
    ['Hours slept', function (a, b) { return '/sleep-service/sleep/dailySleepSummariesByDate?startDate=' + a + '&endDate=' + b; }, ['sleepTimeSeconds', 'sleepTimeInSeconds', 'totalSleepTimeInSeconds', 'totalSleepSeconds', 'sleepDurationInSeconds'], function (v) { return Math.round(v / 360) / 10; }],
    ['VO2 max', function (a, b) { return '/metrics-service/metrics/maxmet/daily/' + a + '/' + b; }, ['vo2MaxPreciseValue', 'vo2MaxValue', 'vo2Max'], function (v) { return Math.round(v * 10) / 10; }]];
  kinds.forEach(function (k) {
    try { spans(from, today, 28).forEach(function (s) { perDay(get(k[1](s[0], s[1])), k[2]).forEach(function (x) { if (x.value > 0) (days[x.date] = days[x.date] || {})[k[0]] = String(k[3](x.value)); }); }); }
    catch (e) { if (/key/.test(e.message)) throw e; wrong.push(k[0] + ': ' + e.message); }
  });
  Object.keys(days).sort().forEach(function (d) { if (put(tab, 'day' + d, Object.assign({ Date: d }, days[d]))) n++; });
  save(tab);
  try { resting(tab, from, Date.now()); } catch (e) { if (/key/.test(e.message)) throw e; wrong.push('Resting heart rate: ' + e.message); }
  return n ? n + (n === 1 ? ' day' : ' days') + ' of steps, sleep and heart rate.' : '';
}
// Garmin gives resting heart rate one day at a time, so older days are filled in newest first, a few minutes' worth on each go.
function resting(tab, from, began) {
  var p = PropertiesService.getScriptProperties(), back = p.getProperty('restBack') || '9999-12-31';
  tab.rows.filter(function (r) { return r.Steps && !r['Resting heart rate'] && (r.Date >= from || r.Date < back); }).sort(function (a, b) { return a.Date < b.Date ? 1 : -1; }).every(function (r) {
    if (Date.now() - began > REST_FOR) return false;
    var v = Number(deep(get('/wellness-service/wellness/dailyHeartRate?date=' + r.Date), ['restingHeartRate'])); if (v > 0) put(tab, r.Id, { 'Resting heart rate': String(Math.round(v)) }); if (r.Date < back) back = r.Date; return true;
  });
  save(tab); p.setProperty('restBack', back);
}
function activities(today) {
  var tab = open('Runs and Swims'), p = PropertiesService.getScriptProperties(), last = tab.rows.reduce(function (m, r) { return r.Date > m ? r.Date : m; }, ''), added = 0, todo = JSON.parse(p.getProperty('todo') || '[]');
  var segs = open('Segments').rows, times = open('Segment Times').rows, seen = JSON.parse(p.getProperty('segments') || 'null'), sign = {}, fresh = [];
  segs.forEach(function (s) { sign[s.Id] = s['Start line'] + '>' + s['Finish line']; if (seen ? seen[s.Id] !== sign[s.Id] : !times.some(function (t) { return t.Segment === s.Id; })) fresh.push(s.Id); });
  // A new segment is timed on every past run, so all of them are looked up again.
  var first = tab.rows.reduce(function (m, r) { return r.Date && r.Date < m ? r.Date : m; }, FIRST_DAY), from = !p.getProperty('been') ? first : fresh.length ? first : last ? iso(ms(last) - 14 * DAY) : FIRST_DAY;
  for (var start = 0; ; start += 100) {
    var got = list(get('/activitylist-service/activities/search/activities?start=' + start + '&limit=100&startDate=' + from + '&endDate=' + today)); if (!got.length) break;
    got.forEach(function (raw) {
      var a = activity(raw); if (!a) return; var row = match(tab.rows, a), isNew = !row;
      if (isNew) { put(tab, 'g' + a.id, { Date: a.date, Kind: a.kind, Metres: String(a.metres), Seconds: String(a.seconds), 'Average heart rate': a.heart }); row = tab.rows[tab.rows.length - 1]; added++; }
      else if (a.heart && !row['Average heart rate']) put(tab, row.Id, { 'Average heart rate': a.heart });
      var which = isNew ? segs.map(function (s) { return s.Id; }) : fresh; if (a.kind === 'Run' && which.length) todo.push([a.id, row.Id, a.date, which.join(',')]);
    });
    if (got.length < 100) break;
  }
  save(tab); p.setProperty('segments', JSON.stringify(sign)); p.setProperty('been', '1'); p.setProperty('todo', JSON.stringify(todo.slice(0, 250)));
  return added ? added + ' new ' + (added === 1 ? 'run or swim.' : 'runs and swims.') : '';
}
function timing(began) {
  var p = PropertiesService.getScriptProperties(), todo = JSON.parse(p.getProperty('todo') || '[]'); if (!todo.length) return '';
  var tab = open('Segment Times'), segs = open('Segments').rows, n = 0, was = todo.length;
  while (todo.length && Date.now() - began < STOP_AFTER) {
    var t = todo[0], zip = get('/download-service/files/activity/' + t[0], true), track = [];
    if (zip) { zip.setContentType('application/zip'); Utilities.unzip(zip).forEach(function (f) { if (/\.fit$/i.test(f.getName())) track = track.concat(fitTrack(f.getBytes())); }); }
    segs.forEach(function (s) { if (t[3].split(',').indexOf(s.Id) < 0) return; var sec = timeOn(track, gate(s['Start line']), gate(s['Finish line'])); if (sec && put(tab, t[1] + '-' + s.Id, { Segment: s.Id, Run: t[1], Date: t[2], Seconds: String(Math.round(sec)) })) n++; });
    todo.shift(); save(tab); p.setProperty('todo', JSON.stringify(todo));
  }
  return (was - todo.length) + (was - todo.length === 1 ? ' run' : ' runs') + ' checked against your segments, ' + n + (n === 1 ? ' time' : ' times') + ' added.' + (todo.length ? ' ' + todo.length + ' more to check next time.' : '');
}

// ---- Reading Garmin's answers. Field names are looked for anywhere in a record, as they differ between its services. ----
function deep(o, names) {
  var q = [o], n, i; while (q.length) { var x = q.shift(); if (!x || typeof x !== 'object') continue; if (!Array.isArray(x)) for (i = 0; i < names.length; i++) { n = x[names[i]]; if (n != null && typeof n !== 'object') return n; } Object.keys(x).forEach(function (k) { q.push(x[k]); }); }
  return null;
}
function list(j) { if (Array.isArray(j)) return j; if (!j) return []; var k = Object.keys(j).filter(function (x) { return Array.isArray(j[x]); })[0]; return k ? j[k] : []; }
function perDay(j, names) {
  return list(j).map(function (r) { var d = String(deep(r, ['calendarDate', 'date']) || '').slice(0, 10), v = Number(deep(r, names)); return { date: d, value: v }; }).filter(function (x) { return /^\d{4}-\d\d-\d\d$/.test(x.date) && isFinite(x.value); });
}
function activity(r) {
  var type = r.activityType && (r.activityType.typeKey || r.activityType) || r.activityTypeKey || '', kind = /run/i.test(type) ? 'Run' : /swim/i.test(type) ? 'Swim' : '', id = r.activityId || r.id, start = String(r.startTimeLocal || r.startTime || ''), m = Number(r.distance), s = Number(r.movingDuration || r.duration || r.elapsedDuration), h = Number(r.averageHR || r.averageHeartRate || r.avgHr);
  // A hike started with the watch set to running isn't a run. Slower than 10 minutes a kilometre is walking.
  if (kind === 'Run' && s / (m / 1000) > 600) return null;
  if (!kind || !id || !/^\d{4}-\d\d-\d\d/.test(start) || !(m > 0)) return null;
  return { id: String(id), kind: kind, date: start.slice(0, 10), metres: Math.round(m), seconds: Math.round(s) || '', heart: h > 0 ? String(Math.round(h)) : '' };
}
// The same outing may already be there from Strava, so it isn't added twice.
function match(rows, a) { return rows.filter(function (r) { return r.Id === 'g' + a.id || r.Date === a.date && r.Kind === a.kind && Math.abs(Number(r.Metres) - a.metres) <= Math.max(60, a.metres * 0.04); })[0]; }

// ---- The GPS track in Garmin's own file format (FIT). Only the time and position of each point are read. ----
function fitTrack(bytes) {
  var u = bytes instanceof Uint8Array ? bytes : Uint8Array.from(bytes, function (x) { return x & 255; }), v = new DataView(u.buffer, u.byteOffset, u.length), out = [], at = u[0], end = Math.min(u.length, at + v.getUint32(4, true)), defs = {}, clock = 0;
  if (String.fromCharCode(u[8], u[9], u[10], u[11]) !== '.FIT') return out;
  while (at < end) {
    var h = u[at++], short = h & 128, local = short ? (h >> 5) & 3 : h & 15, i;
    if (!short && h & 64) {
      var little = !u[at + 1], d = { little: little, num: v.getUint16(at + 2, little), fields: [], size: 0 }, n = u[at + 4]; at += 5;
      for (i = 0; i < n; i++, at += 3) { d.fields.push({ num: u[at], at: d.size, size: u[at + 1] }); d.size += u[at + 1]; }
      if (h & 32) { n = u[at++]; for (i = 0; i < n; i++, at += 3) d.size += u[at + 1]; }
      defs[local] = d; continue;
    }
    var def = defs[local]; if (!def) break;
    var t = null, la = null, lo = null;
    for (i = 0; i < def.fields.length; i++) { var f = def.fields[i], p = at + f.at; if (f.size !== 4) continue; if (f.num === 253) t = v.getUint32(p, def.little); else if (def.num === 20 && f.num === 0) la = v.getInt32(p, def.little); else if (def.num === 20 && f.num === 1) lo = v.getInt32(p, def.little); }
    if (short) { var o = h & 31; clock += (o - (clock & 31) + 32) & 31; t = clock; } else if (t !== null) clock = t;
    if (def.num === 20 && t !== null && la !== null && lo !== null && la !== 0x7fffffff && lo !== 0x7fffffff) out.push([t, la * 180 / 2147483648, lo * 180 / 2147483648]);
    at += def.size;
  }
  return out;
}

// ---- Segments. A line is two points, written "lat,lng lat,lng". ----
function gate(text) { var n = String(text).split(/[\s,]+/).map(Number); return n.length === 4 && n.every(isFinite) ? [[n[0], n[1]], [n[2], n[3]]] : null; }
// How far between two points of the track the line is crossed: 0 to 1, or -1.
function crosses(a, b, g) {
  var x1 = a[2], y1 = a[1], dx = b[2] - x1, dy = b[1] - y1, gx = g[1][1] - g[0][1], gy = g[1][0] - g[0][0], den = dx * gy - dy * gx; if (!den) return -1;
  var ex = g[0][1] - x1, ey = g[0][0] - y1, t = (ex * gy - ey * gx) / den, u = (ex * dy - ey * dx) / den; return t > 0 && t <= 1 && u >= 0 && u <= 1 ? t : -1;
}
// The best time from the last crossing of the start line to the next crossing of the finish line. Clock time, stops included.
function timeOn(track, from, to) {
  if (!from || !to) return null; var began = null, best = null;
  for (var i = 1; i < track.length; i++) {
    var a = track[i - 1], b = track[i], s = crosses(a, b, from), f = crosses(a, b, to);
    if (f >= 0 && began !== null && !(s >= 0 && s > f)) { var t = a[0] + f * (b[0] - a[0]) - began; if (t > 0 && (best === null || t < best)) best = t; began = null; }
    if (s >= 0) began = a[0] + s * (b[0] - a[0]);
  }
  return best;
}

// ---- The sheet. Rows are matched by Id and columns by heading, and every value is kept as text. ----
function open(name) {
  var sh = SpreadsheetApp.getActive().getSheetByName(name); if (!sh) throw new Error('The “' + name + '” tab is missing. Open the app once to put it back.');
  var v = sh.getDataRange().getDisplayValues(), heads = v[0], rows = v.slice(1).map(function (l, i) { var r = { _at: i + 2 }; heads.forEach(function (h, k) { r[h] = l[k]; }); return r; }).filter(function (r) { return r.Id; });
  return { sheet: sh, heads: heads, rows: rows, end: rows.reduce(function (m, r) { return Math.max(m, r._at); }, 1), dirty: {} };
}
function put(tab, id, values) {
  var row = tab.rows.filter(function (r) { return r.Id === id; })[0], changed = false; if (!row) { row = { Id: id, _at: ++tab.end }; tab.rows.push(row); changed = true; }
  Object.keys(values).forEach(function (k) { if (tab.heads.indexOf(k) >= 0 && String(row[k] == null ? '' : row[k]) !== String(values[k])) { row[k] = String(values[k]); changed = true; } });
  if (changed) tab.dirty[row._at] = row; return changed;
}
function save(tab) {
  var at = Object.keys(tab.dirty).map(Number).sort(function (a, b) { return a - b; }), w = tab.heads.length; if (!at.length) return;
  if (tab.end > tab.sheet.getMaxRows()) tab.sheet.insertRowsAfter(tab.sheet.getMaxRows(), tab.end - tab.sheet.getMaxRows() + 200);
  for (var i = 0; i < at.length;) { var j = i; while (at[j + 1] === at[j] + 1) j++; var part = at.slice(i, j + 1).map(function (n) { return tab.heads.map(function (h) { return tab.dirty[n][h] == null ? '' : String(tab.dirty[n][h]); }); }); tab.sheet.getRange(at[i], 1, part.length, w).setNumberFormat('@').setValues(part); i = j + 1; }
  tab.dirty = {};
}
function ms(d) { return Date.parse(d + 'T00:00:00Z'); }
function iso(t) { return new Date(t).toISOString().slice(0, 10); }
function spans(a, b, most) { var out = [], x = ms(a), end = ms(b); for (; x <= end; x += most * DAY) out.push([iso(x), iso(Math.min(end, x + (most - 1) * DAY))]); return out; }
if (typeof module !== 'undefined') module.exports = { fitTrack: fitTrack, timeOn: timeOn, gate: gate, crosses: crosses, perDay: perDay, activity: activity, match: match, spans: spans, deep: deep, tokenIn: tokenIn, collect: collect, list: list };
