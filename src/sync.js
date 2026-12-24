// Joining changes made on this device with changes made in the sheet.
// Pure functions: no Google, no screen. "base" is what both sides agreed on last time.
var Sync = (function () {
  var C = typeof Core !== 'undefined' ? Core : require('./core.js');
  var EPOCH = 25569; // what Google Sheets calls 1 January 1970

  function norm(table, r) { var o = {}; C.TABLES[table].cols.forEach(function (c) { o[c.key] = r[c.key] == null ? '' : String(r[c.key]).trim(); }); return o; }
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
    var cols = C.TABLES[table].cols, heads = (cells[0] || []).map(function (x) { return String(x).trim(); }), at = cols.map(function (c) { return heads.indexOf(c.label); });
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
    return C.TABLES[table].cols.map(function (c, i) {
      var vals = []; for (var n = 0; n < high; n++) vals.push([rows[n] ? norm(table, rows[n])[c.key] : '']);
      return { range: name + letter(at[i]) + '2:' + letter(at[i]) + (high + 1), majorDimension: 'ROWS', values: vals };
    });
  }
  return { same: same, merge: merge, changes: changes, fromCells: fromCells, toCells: toCells, letter: letter };
})();
if (typeof module !== 'undefined') module.exports = Sync;
