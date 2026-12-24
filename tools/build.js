// Joins src into docs, which GitHub Pages serves.
const fs = require('fs'), p = __dirname + '/../', V = require(p + 'package.json').version, r = f => fs.readFileSync(p + 'src/' + f, 'utf8');
const out = p + 'docs/'; fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out);
const v = s => s.split('__V__').join(V);
fs.writeFileSync(out + 'index.html', v(r('page.html')));
fs.writeFileSync(out + 'sw.js', v(r('sw.js')));
fs.writeFileSync(out + 'style.css', r('style.css'));
fs.writeFileSync(out + 'app.js', "'use strict';\nvar VERSION = '" + V + "';\n" + ['core.js', 'sync.js', 'config.js', 'google.js', 'plan.js', 'demo.js', 'wealth.js', 'app.js'].map(r).join('\n'));
fs.writeFileSync(out + 'manifest.webmanifest', JSON.stringify({ id: './', name: 'Life Dashboard', short_name: 'Life', start_url: './', scope: './', display: 'standalone', background_color: '#00527d', theme_color: '#00527d', icons: [192, 512].map(n => ({ src: 'icon-' + n + '.png', sizes: n + 'x' + n, type: 'image/png', purpose: 'any maskable' })) }, null, 1));
for (const f of fs.readdirSync(p + 'site')) fs.copyFileSync(p + 'site/' + f, out + f);
fs.writeFileSync(out + '.nojekyll', '');
