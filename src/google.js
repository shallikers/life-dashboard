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
