// „Wie letztes Mal“ / „Für nächstes Mal merken“ (merken.js) und wo es in index.html hängt.
// Läuft ohne Browser und Netz: npm test
const test   = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('node:fs');
const path   = require('node:path');
const M = require('../merken');

const wurzel = path.join(__dirname, '..');
const index  = fs.readFileSync(path.join(wurzel, 'index.html'), 'utf8');
const TAG = 24 * 60 * 60 * 1000;
const JETZT = Date.parse('2026-12-06T19:00:00Z');

// So legt die La-Scala-Seite Artikel ab (openPizza: Größe als erstes Extra, Preis 0; openQuickAdd: ohne Extras)
const KORB = [
  { id: 1, name: '80 Margherita', preis: 13, basePreis: 6.5, qty: 2,
    extraDetails: [{ name: 'normal 26 cm', price: 0 }, { name: 'Salami', price: 0.5 }], note: 'gut durch' },
  { id: 2, name: '11 Bruschetta', preis: 5, basePreis: 5, qty: 1, extraDetails: [] },
];
const FORMULAR = { vorname: ' Lea ', nachname: 'Muster', telefon: '0171 1234567', email: 'lea@example.org',
                   strasse: 'Ludgeristraße', hausnummer: '1a', ort: 'selmbork', zahlung: 'bar', passwort: 'nie' };

test('eintragBauen: Positionen ohne Preise, nur bekannte Formularfelder', () => {
  const e = M.eintragBauen({ warenkorb: KORB, art: 'lieferung', formular: FORMULAR, jetzt: JETZT });
  assert.equal(e.ts, JETZT);
  assert.equal(e.art, 'lieferung');
  assert.deepEqual(e.positionen, [
    { name: '80 Margherita', extras: ['normal 26 cm', 'Salami'], qty: 2, note: 'gut durch' },
    { name: '11 Bruschetta', extras: [], qty: 1, note: '' },
  ]);
  assert.deepEqual(Object.keys(e.formular).sort(), [...M.FELDER].sort());
  assert.equal(e.formular.vorname, 'Lea');
  assert.doesNotMatch(JSON.stringify(e), /preis|price|basePreis|nie/);
});

test('Alter: bis 180 Tage gültig, danach weg', () => {
  const e = M.eintragBauen({ warenkorb: KORB, art: 'abholung', formular: FORMULAR, jetzt: JETZT - 179 * TAG });
  assert.equal(M.zuAlt(e, JETZT), false);
  assert.ok(M.bereinigen(e, JETZT));
  const alt = { ...e, ts: JETZT - 181 * TAG };
  assert.equal(M.zuAlt(alt, JETZT), true);
  assert.equal(M.bereinigen(alt, JETZT), null);
  assert.equal(M.zuAlt({}, JETZT), true);
});

test('bereinigen: kaputte oder fremde Einträge fallen weg, Längen begrenzt', () => {
  for (const roh of [null, 'text', [], {}, { ts: JETZT }, { ts: JETZT, positionen: [] },
    { ts: JETZT, positionen: [{ name: '' }, null, 5] }, { ts: 'gestern', positionen: [{ name: 'X' }] }]) {
    assert.equal(M.bereinigen(roh, JETZT), null, JSON.stringify(roh));
  }
  const e = M.bereinigen({ ts: JETZT, art: 'irgendwas', formular: { email: 'a'.repeat(500), extra: 1 },
    positionen: [{ name: 'A'.repeat(500), qty: 1000, extras: ['x', 7, ''], note: 'n'.repeat(400), preis: 99 }] }, JETZT);
  assert.equal(e.art, '');
  assert.equal(e.positionen[0].name.length, 160);
  assert.equal(e.positionen[0].qty, 99);
  assert.deepEqual(e.positionen[0].extras, ['x']);
  assert.equal(e.positionen[0].note.length, 150);
  assert.ok(!('preis' in e.positionen[0]));
  assert.equal(e.formular.email.length, 160);
  assert.ok(!('extra' in e.formular));
});

test('Kurztext der Leiste: Menge, Name ohne Nummer, Größe in Klammern, lange Listen gekürzt', () => {
  const e = M.eintragBauen({ warenkorb: KORB, art: 'abholung', formular: {}, jetzt: JETZT });
  assert.equal(M.kurztext(e.positionen), '2× Margherita (26 cm), 1× Bruschetta');
  assert.equal(M.anzeigeName({ name: '81 Salami', extras: ['Maxi 32 cm'] }), 'Salami (32 cm)');
  assert.equal(M.anzeigeName({ name: '81 Salami', extras: ['klein 20 cm'] }), 'Salami (20 cm)');
  const viele = [1, 2, 3, 4, 5].map(i => ({ name: `${i}0 Pizza ${i}`, qty: 1, extras: [] }));
  assert.equal(M.kurztext(viele), '1× Pizza 1, 1× Pizza 2, 1× Pizza 3 … und 2 weitere');
  assert.equal(M.kurztext([]), '');
});

test('alsBestellPositionen: Format von „Erneut bestellen“ (nachbestellen.js), Preise aus der Karte', () => {
  const e = M.eintragBauen({ warenkorb: KORB, art: 'abholung', formular: {}, jetzt: JETZT });
  const items = M.alsBestellPositionen(e.positionen);
  assert.deepEqual(items[0], { name: '80 Margherita', qty: 2, note: 'gut durch', extraDetails: [{ name: 'normal 26 cm' }, { name: 'Salami' }] });
  const { korbAusBestellung } = require('../nachbestellen');
  const r = korbAusBestellung(items, {
    idBasis: 1, artikel: { '80 Margherita': { art: 'pizza', preise: { 20: 4, 26: 6, 32: 8 } },
                           '11 Bruschetta': { art: 'fest', preis: 5 } },
    groessen: { 20: 'klein 20 cm', 26: 'normal 26 cm', 32: 'Maxi 32 cm' },
    pizzaExtraPreis: () => 1,
  });
  assert.deepEqual(r.korb.map(i => [i.name, i.basePreis, i.qty]), [['80 Margherita', 7, 2], ['11 Bruschetta', 5, 1]]);
});

test('ausKontoBestellung: jüngste brauchbare Bestellung aus dem Kundenkonto, ohne Formulardaten', () => {
  const liste = [
    { status: 'cancelled', createdAt: '2026-12-05T18:00:00Z', mode: 'lieferung', items: [{ name: '81 Salami', qty: 1 }] },
    { status: 'delivered', createdAt: '2026-12-01T18:00:00Z', mode: 'abholung',
      items: [{ name: '80 Margherita', qty: 1, price: 4, extraDetails: [{ name: 'klein 20 cm', price: 0 }] }] },
    { status: 'confirmed', createdAt: '2026-11-20T18:00:00Z', mode: 'lieferung', items: [{ name: '25 Käsetasche', qty: 2 }] },
  ];
  const e = M.ausKontoBestellung(liste, JETZT);
  assert.equal(e.art, 'abholung');
  assert.deepEqual(e.positionen, [{ name: '80 Margherita', extras: ['klein 20 cm'], qty: 1, note: '' }]);
  assert.equal(Object.values(e.formular).join(''), '');
  assert.equal(M.ausKontoBestellung([], JETZT), null);
});

test('Anschlussstellen in index.html', () => {
  assert.match(index, /<script src="merken\.js"><\/script>/);
  assert.match(index, /schluessel: 'lascalaGemerkt'/);
  assert.match(index, /<div id="wie-letztes-mal" class="wie-letztes-mal"[^>]*hidden><\/div>/);
  // Leiste steht über der Karte, nicht im erzeugten Kartenblock
  const i = index.indexOf('id="wie-letztes-mal"');
  assert.ok(i > index.indexOf('id="speisekarte"') && i < index.indexOf('KARTE:START'));
  const haken = /<input type="checkbox" id="c-merken"[^>]*>/.exec(index);
  assert.ok(haken && !/checked/.test(haken[0]));
  assert.match(index, /Für nächstes Mal merken: Adresse und Bestellung auf diesem Gerät speichern/);
  assert.match(index, /id="c-merken-loeschen"[^>]*>Gemerkte Daten löschen</);
  // gespeichert wird nur nach Erfolg (bar) bzw. nach bestätigter Zahlung (online)
  assert.match(index, /Merken\.nachBestellung\(\);[^\n]*\n\s*closeCheckoutModal\(\);/);
  assert.match(index, /Merken\.vorDerZahlung\(data\.statusToken\)/);
  assert.match(index, /Merken\.zahlungsstand\(d, warteDaten\.t\)/);
  assert.match(index, /Merken\.zahlungAbgebrochen\(\)/);
  assert.match(index, /Nachbestellen\.inWarenkorb = function\(items, art\) \{ return inWarenkorb\(\{ items: items, art: art \}\); \};/);
  assert.match(index, /inWarenkorb: function\(items, art\) \{ return Nachbestellen\.inWarenkorb\(items, art\); \}/);
  const quelle = fs.readFileSync(path.join(wurzel, 'merken.js'), 'utf8');
  assert.doesNotMatch(quelle, /document\.cookie|warenkorb\.push/);
});
