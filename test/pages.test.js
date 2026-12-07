// GitHub Pages (.github/workflows/deploy.yml): veröffentlicht wird nur eine Erlaubt-Liste, nicht
// das ganze Repo. Prüft, dass alles, was die Seiten laden, auf der Liste steht, und Servercode,
// Daten und Skripte nicht. La Scala hat zwei Seiten (index.html, account.html); Impressum,
// Datenschutz, AGB und Allergene stehen als Fenster in index.html.
const test   = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('node:fs');
const path   = require('node:path');

const wurzel = path.join(__dirname, '..');
const yml = fs.readFileSync(path.join(wurzel, '.github', 'workflows', 'deploy.yml'), 'utf8');
const SEITEN = ['index.html', 'account.html'];
const BILD = /\.(jpe?g|png|webp|svg)$/i;

function liste() {
  const dateien = /for f in ([\s\S]*?); do/.exec(yml);
  const ordner  = /for d in ([\s\S]*?); do/.exec(yml);
  assert.ok(dateien && ordner, 'Erlaubt-Liste im Workflow nicht gefunden');
  const teile = t => t.replace(/\\\n/g, ' ').split(/\s+/).filter(Boolean);
  return { dateien: teile(dateien[1]), ordner: teile(ordner[1]) };
}

// Lokale Pfade, die eine Datei lädt: src/href-Attribute, 'img/…'/'fonts/…'-Pfade im Skript, url() in CSS
function geladen(datei) {
  const text = fs.readFileSync(path.join(wurzel, datei), 'utf8');
  const basis = path.posix.dirname(datei);
  const pfade = new Set();
  for (const m of text.matchAll(/\b(?:src|href)\s*=\s*["']([^"'#][^"']*)["']/g)) pfade.add(m[1]);
  for (const m of text.matchAll(/['"]((?:img|fonts|vendor)\/[^'"]+)['"]/g)) pfade.add(m[1]);
  for (const m of text.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) pfade.add(basis === '.' ? m[1] : basis + '/' + m[1]);
  return [...pfade]
    .filter(p => !/^(https?:|mailto:|tel:|javascript:|data:|\/\/)/.test(p))
    .filter(p => !p.includes('${') && !p.includes("' +"))
    .map(p => p.split(/[?#]/)[0]);
}

test('Workflow lädt nur _site hoch, nicht das ganze Repo', () => {
  assert.match(yml, /upload-pages-artifact@v3\s*\n\s*with:\s*\n\s*path: '_site'/);
  assert.doesNotMatch(yml, /path: '\.'/);
});

test('alles, was die Seiten laden, steht auf der Erlaubt-Liste und liegt im Repo', () => {
  const { dateien, ordner } = liste();
  for (const s of SEITEN) assert.ok(dateien.includes(s), s);
  for (const f of ['CNAME', 'config.js', 'manifest.webmanifest', 'robots.txt', 'sitemap.xml']) assert.ok(dateien.includes(f), f);
  const zuPruefen = [...SEITEN, 'manifest.webmanifest', 'fonts/fonts-account.css'];
  for (const s of zuPruefen) {
    let pfade = geladen(s);
    if (s === 'manifest.webmanifest') pfade = JSON.parse(fs.readFileSync(path.join(wurzel, s), 'utf8')).icons.map(i => i.src);
    for (const p of pfade) {
      const drin = dateien.includes(p) || ordner.some(o => p.startsWith(o + '/'));
      assert.ok(drin, `${s} lädt ${p}, der Workflow veröffentlicht es nicht`);
      // img/menu/… baut das Banner-Skript nur zusammen; fehlt ein Bild, nimmt onerror es wieder raus
      if (!/^img\/menu\/(banner\/)?$/.test(p)) assert.ok(fs.existsSync(path.join(wurzel, p)), `${p} fehlt im Repo`);
    }
  }
  // jedes Browser-Skript, das index.html einbindet, steht einzeln auf der Liste
  const skripte = [...fs.readFileSync(path.join(wurzel, 'index.html'), 'utf8').matchAll(/<script src="([^"/:]+\.js)"/g)].map(m => m[1]);
  assert.ok(skripte.length >= 8, skripte.join(','));
  for (const s of skripte) assert.ok(dateien.includes(s), s);
  for (const f of dateien) assert.ok(fs.existsSync(path.join(wurzel, f)), `${f} fehlt im Repo`);
  for (const o of ordner) assert.ok(fs.statSync(path.join(wurzel, o)).isDirectory(), `${o} ist kein Ordner`);
});

test('Servercode, Daten, Skripte und Tests sind nicht öffentlich', () => {
  const { dateien, ordner } = liste();
  const alles = [...dateien, ...ordner];
  const verboten = ['server.js', 'package.json', 'package-lock.json', 'render.yaml', 'stammdaten.json', 'HERKUNFT.txt',
    'bestellung.js', 'kasse.js', 'kundenkonto.js', 'auto-annahme.js', 'printnode-helper.js',
    'zaehlung-server.js', 'seo-einsetzen.js', 'beliebt-server.js', 'app-symbole.py',
    'werbung-server.js', 'werkzeug-server.js', 'bestellmails.js',
    'Menue', 'test', 'node_modules', '.github', '.git', '.env', '.gitignore', '.'];
  for (const v of verboten) assert.ok(!alles.includes(v), `${v} darf nicht auf die Liste`);
  // Alle Dateien im Repo-Wurzelordner, die auf Server/Daten deuten, sind draußen
  for (const f of fs.readdirSync(wurzel)) {
    if (/-server\.js$|\.py$|^package|\.ya?ml$|\.json$/.test(f)) assert.ok(!dateien.includes(f), f);
  }
  // In den veröffentlichten Ordnern: img nur Bilder (den Rest löscht der Workflow), fonts nur Schriften und CSS
  assert.match(yml, /find _site\/img -type f ! \\\( -name '\*\.jpg' -o -name '\*\.jpeg' -o -name '\*\.png' -o -name '\*\.webp' -o -name '\*\.svg' \\\) -print -delete/);
  for (const o of ordner) {
    const unpassend = fs.readdirSync(path.join(wurzel, o), { recursive: true })
      .filter(f => fs.statSync(path.join(wurzel, o, f)).isFile())
      .filter(f => (o === 'img' ? !BILD.test(f) && !/\.md$/i.test(f) : !/\.(woff2?|css)$/i.test(f)));
    assert.deepEqual(unpassend, [], o);
  }
});
