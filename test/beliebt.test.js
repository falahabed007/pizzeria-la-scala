// „Beliebt“ (beliebt.js, beliebt-server.js): Namen zurückführen, zählen, auswählen,
// Anschlussstellen. Läuft ohne Datenbank: npm test
const test   = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('node:fs');
const path   = require('node:path');
const B = require('../beliebt');
const S = require('../beliebt-server');

const wurzel = path.join(__dirname, '..');
const index  = fs.readFileSync(path.join(wurzel, 'index.html'), 'utf8');
const server = fs.readFileSync(path.join(wurzel, 'server.js'), 'utf8');
const MENU = require('../Menue/menu.json');
const KARTE = B.kartenIndex(MENU);
const zu = n => { const a = B.zurueckfuehren(n, KARTE); return a ? a.name : null; };

test('Namen wie die La-Scala-Seite sie bildet → Kartenartikel', () => {
  assert.equal(zu('80 Margherita'), '80 Margherita');               // openPizza: Nummer + Name, Größe als Extra
  assert.equal(zu('  80   margherita '), '80 Margherita');
  assert.equal(zu('Margherita (26 cm)'), '80 Margherita');          // Größe am Namen
  assert.equal(zu('Margherita 32 cm'), '80 Margherita');
  assert.equal(zu('159 Bomba'), '159 Bomba');                       // openQuickAdd
  assert.equal(zu('25 Käsetasche'), '25 Käsetasche');
  assert.equal(zu('Unbekanntes Gericht'), null);
  assert.equal(zu(''), null);
});

test('alle Kategorien von La Scala zählen (keine Getränke, Extras oder Mittagsangebote auf der Karte)', () => {
  for (const k of MENU.kategorien) {
    const it = k.items[0];
    assert.equal(B.zurueckfuehren(`${it.num} ${it.name}`, KARTE).zaehlt, true, k.id);
  }
  // kämen sie dazu, blieben sie draußen
  const mit = B.kartenIndex({ kategorien: [{ id: 'getraenke', items: [{ num: '400', name: 'Cola' }] }, { id: 'dips', items: [{ num: '500', name: 'Knoblauch-Dip' }] }] });
  assert.equal(B.zurueckfuehren('400 Cola', mit).zaehlt, false);
  assert.equal(B.zurueckfuehren('500 Knoblauch-Dip', mit).zaehlt, false);
  assert.equal(B.zurueckfuehren('Mittagsmenü A: 80 Margherita', KARTE), null);
  assert.equal(B.zurueckfuehren('Pizza Margherita (GRATIS)', KARTE), null);
});

function bestellung(...items) { return { items: items.map(([name, qty]) => ({ name, qty })) }; }

test('Zählen: nach Menge sortiert, nur Namen, höchstens 12', () => {
  const liste = [];
  for (let i = 0; i < 10; i++) liste.push(bestellung(['80 Margherita', 2], ['176 Bolognese', 1]));
  liste.push(bestellung(['159 Bomba', 4], ['300 Schnitzel „Wiener Art“', 1]));
  const r = B.zaehlen(liste, KARTE);
  assert.equal(r.positionen, 20 + 10 + 4 + 1);
  assert.deepEqual(r.artikel, ['80 Margherita', '176 Bolognese', '159 Bomba', '300 Schnitzel „Wiener Art“']);
  const viele = [];
  const salate = MENU.kategorien.find(k => k.id === 'salate').items;
  for (let i = 0; i < 20; i++) viele.push(bestellung([salate[i].num + ' ' + salate[i].name, 2]));
  assert.equal(B.zaehlen(viele, KARTE).artikel.length, 12);
});

test('Unter 30 gezählten Positionen: leere Liste', () => {
  const r = B.zaehlen([bestellung(['80 Margherita', 10]), bestellung(['176 Bolognese', 19])], KARTE);
  assert.equal(r.positionen, 29);
  assert.deepEqual(r.artikel, []);
  assert.deepEqual(B.zaehlen([], KARTE).artikel, []);
  assert.equal(B.zaehlen([bestellung(['80 Margherita', 30])], KARTE).artikel.length, 1);
});

test('Auswahl der Seite: nur was es gibt, nicht ausverkauft, höchstens 6', () => {
  const karte = ['80 Margherita', '81 Cipolla', '176 Bolognese', '159 Bomba', '25 Käsetasche', '10 Calabrese', '11 Bruschetta', '12 Bruschetta Sicilian']
    .map(n => ({ schluessel: B.schluessel(n), ausverkauft: n === '81 Cipolla' }));
  const namen = ['81 Cipolla', '80 Margherita', 'Gibt es nicht', '176 Bolognese', '159 Bomba', '25 Käsetasche', '10 Calabrese', '11 Bruschetta', '12 Bruschetta Sicilian'];
  assert.deepEqual(B.auswahl(namen, karte), [0, 2, 3, 4, 5, 6]);
  assert.deepEqual(B.auswahl([], karte), []);
});

test('Server: zählt nur echte Bestellungen der letzten 60 Tage, ohne Zahlen in der Antwort', async () => {
  let abfrage = null;
  const Order = { find(q) { abfrage = q; return { select() { return { lean: async () => [bestellung(['80 Margherita', 30])] }; } }; } };
  const jetzt = new Date('2026-12-06T12:00:00Z');
  const artikel = await S.berechnen({ Order, menuDatei: path.join(wurzel, 'Menue', 'menu.json'), jetzt });
  assert.deepEqual(artikel, ['80 Margherita']);
  assert.deepEqual(abfrage.status, { $nin: ['cancelled', 'awaiting_payment'] });
  assert.equal(abfrage.createdAt.$gte.toISOString(), '2026-10-07T12:00:00.000Z');
  assert.ok(!('source' in abfrage));
});

test('Anschlussstellen', () => {
  assert.match(server, /require\('\.\/beliebt-server'\)\(app, \{ Order, menuDatei: path\.join\(__dirname, 'Menue', 'menu\.json'\) \}\)/);
  assert.match(index, /<section id="beliebt" class="beliebt"[^>]*hidden><\/section>/);
  const i = index.indexOf('id="beliebt"');
  assert.ok(i > index.indexOf('id="wie-letztes-mal"') && i < index.indexOf('KARTE:START'));
  assert.match(index, /<script src="beliebt\.js"><\/script>/);
  assert.match(index, /Beliebt\.starten\(\{ backend: window\.FLUEVATE_BACKEND, abschnitt: 'beliebt' \}\)/);
  const quelle = fs.readFileSync(path.join(wurzel, 'beliebt.js'), 'utf8');
  assert.match(quelle, /el\.click\(\)/);
  assert.doesNotMatch(quelle, /warenkorb|localStorage/);
});
