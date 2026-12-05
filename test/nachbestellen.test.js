// "Erneut bestellen": alte Bestellung → Warenkorb (nachbestellen.js) und wo es in
// index.html hängt. Läuft ohne Datenbank und Netz: npm test
const test   = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('node:fs');
const path   = require('node:path');
const { korbAusBestellung, zusammenfuehren } = require('../nachbestellen');

// Karte, wie karteLesen in index.html sie hereinreicht (Preise wie auf der Seite)
function karte() {
  const belaege = ['Schinken', 'Zwiebeln', 'Mais'];
  return {
    idBasis: 1000,
    artikel: {
      '80 Margherita':          { art: 'pizza', preise: { 20: 4, 26: 6, 32: 8 }, preis: 4, ausverkauft: false },
      '155 Calzone':            { art: 'pizza', preise: { 20: null, 26: 8.5, 32: 10 }, preis: 8.5, ausverkauft: false },
      '10 Calabrese':           { art: 'fest', preis: 7, ausverkauft: false },
      '18 Italienisches Brot':  { art: 'fest', preis: 4, ausverkauft: false },
      '200 Tiramisu':           { art: 'fest', preis: 4.5, ausverkauft: true },
    },
    groessen: { 20: 'klein 20 cm', 26: 'normal 26 cm', 32: 'Maxi 32 cm' },
    pizzaExtraPreis: (z, g) => belaege.includes(z) ? { 20: 0.5, 26: 1, 32: 1.5 }[g] : null,
  };
}

test('Preise kommen aus der Karte, nie aus der alten Bestellung', () => {
  const r = korbAusBestellung([
    { name: '18 Italienisches Brot', price: 0.01, qty: 2, extraDetails: [], note: '' },
  ], karte());
  assert.deepEqual(r.fehlt, []);
  assert.equal(r.korb.length, 1);
  const p = r.korb[0];
  assert.equal(p.basePreis, 4);
  assert.equal(p.preis, 8);
  assert.equal(p.qty, 2);
});

test('Format wie speiseInWarenkorb es anlegt', () => {
  const [p] = korbAusBestellung([{ name: '10 Calabrese', price: 7, qty: 1, extraDetails: [], note: ' ohne Basilikum ', _id: 'x' }], karte()).korb;
  assert.deepEqual(Object.keys(p).sort(), ['basePreis', 'extraDetails', 'id', 'name', 'note', 'preis', 'qty']);
  assert.equal(typeof p.id, 'number');
  assert.equal(typeof p.preis, 'number');
  assert.equal(p.note, 'ohne Basilikum');
  assert.equal('_id' in p, false);
});

test('Pizza mit Größe und Belägen: Preis der Größe plus Belagpreis der Größe', () => {
  const r = korbAusBestellung([
    { name: '80 Margherita', price: 99, qty: 1, extraDetails: [{ name: 'Maxi 32 cm', price: 0 }, { name: 'Schinken', price: 9 }, { name: 'Mais', price: 9 }] },
    { name: '80 Margherita', price: 99, qty: 3, extraDetails: [{ name: 'klein 20 cm', price: 0 }] },
  ], karte());
  assert.deepEqual(r.fehlt, []);
  assert.equal(r.korb[0].basePreis, 8 + 1.5 + 1.5);
  assert.deepEqual(r.korb[0].extraDetails, [{ name: 'Maxi 32 cm', price: 0 }, { name: 'Schinken', price: 1.5 }, { name: 'Mais', price: 1.5 }]);
  assert.equal(r.korb[1].basePreis, 4);
  assert.equal(r.korb[1].preis, 12);
});

test('Pizza: Größe heißt wie heute in openPizza, auch wenn die alte Bestellung sie anders schrieb', () => {
  const [p] = korbAusBestellung([{ name: '80 Margherita', qty: 1, extraDetails: [{ name: '26 cm', price: 0 }] }], karte()).korb;
  assert.deepEqual(p.extraDetails, [{ name: 'normal 26 cm', price: 0 }]);
  assert.equal(p.basePreis, 6);
});

test('Pizza: Größe, die es nicht gibt, unbekannter oder doppelter Belag, keine Größe → weglassen und melden', () => {
  const r = korbAusBestellung([
    { name: '155 Calzone', qty: 1, extraDetails: [{ name: 'klein 20 cm', price: 0 }] },
    { name: '80 Margherita', qty: 1, extraDetails: [{ name: 'normal 26 cm', price: 0 }, { name: 'Trüffel', price: 5 }] },
    { name: '80 Margherita', qty: 1, extraDetails: [{ name: 'normal 26 cm', price: 0 }, { name: 'Mais', price: 1 }, { name: 'Mais', price: 1 }] },
    { name: '80 Margherita', qty: 1, extraDetails: [{ name: 'Familie 40 cm', price: 0 }] },
    { name: '80 Margherita', qty: 1, extraDetails: [] },
  ], karte());
  assert.equal(r.korb.length, 0);
  assert.deepEqual(r.fehlt, ['155 Calzone', '80 Margherita', '80 Margherita', '80 Margherita', '80 Margherita']);
});

test('nicht mehr auf der Karte oder ausverkauft → weglassen und melden', () => {
  const r = korbAusBestellung([
    { name: '999 Gibt es nicht', price: 5, qty: 1, extraDetails: [] },
    { name: '200 Tiramisu', price: 4.5, qty: 1, extraDetails: [] },
    { name: '18 Italienisches Brot', price: 4, qty: 1, extraDetails: [] },
  ], karte());
  assert.deepEqual(r.fehlt, ['999 Gibt es nicht', '200 Tiramisu']);
  assert.deepEqual(r.korb.map(p => p.name), ['18 Italienisches Brot']);
});

test('fester Artikel mit Extras lässt sich nicht nachbauen → melden', () => {
  const r = korbAusBestellung([{ name: '10 Calabrese', qty: 1, extraDetails: [{ name: 'Mit Käse überbacken', price: 1 }] }], karte());
  assert.deepEqual(r.fehlt, ['10 Calabrese']);
});

test('Unbrauchbares fällt still weg, Menge wird begrenzt, Anmerkung gekürzt', () => {
  const r = korbAusBestellung([
    null, 'x', { name: '' }, { price: 5 },
    { name: '18 Italienisches Brot', qty: -3 },
    { name: '10 Calabrese', qty: 5000, note: 'a'.repeat(400) },
  ], karte());
  assert.deepEqual(r.fehlt, []);
  assert.deepEqual(r.korb.map(p => p.qty), [1, 99]);
  assert.equal(r.korb[1].note.length, 150);
});

test('keine Positionen oder kein Array → leerer Warenkorb, keine Meldung', () => {
  for (const x of [[], null, undefined, {}, 'x']) {
    assert.deepEqual(korbAusBestellung(x, karte()), { korb: [], fehlt: [] });
  }
});

test('zusammenfuehren: gleiche Zeile erhöht die Menge, andere kommen dazu', () => {
  const bestehend = [
    { id: 1, name: '18 Italienisches Brot', preis: 4, basePreis: 4, qty: 1, extraDetails: [], note: '' },
  ];
  const neu = korbAusBestellung([
    { name: '18 Italienisches Brot', qty: 2, extraDetails: [] },
    { name: '18 Italienisches Brot', qty: 1, extraDetails: [], note: 'extra knusprig' },
  ], karte()).korb;
  const k = zusammenfuehren(bestehend, neu);
  assert.equal(k.length, 2);
  assert.equal(k[0].qty, 3);
  assert.equal(k[0].preis, 12);
  assert.equal(k[1].note, 'extra knusprig');
  assert.equal(bestehend.length, 1);   // Eingabe-Array bleibt unverändert lang
});

// ─── index.html: wo es hängt (nur gelesen) ───
const index = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('index.html lädt nachbestellen.js, liest reorderItems/reorderMode einmal und löscht sie', () => {
  assert.match(index, /<script src="nachbestellen\.js"><\/script>/);
  const i = index.indexOf('ERNEUT BESTELLEN (aus dem Kundenkonto)');
  assert.ok(i > 0);
  const block = index.slice(i, index.indexOf('</script>', i));
  assert.match(block, /localStorage\.removeItem\(EINTRAEGE\)/);
  assert.match(block, /localStorage\.removeItem\(ART\)/);
  assert.match(block, /EINTRAEGE = 'reorderItems', ART = 'reorderMode'/);
  assert.match(block, /Nachbestellen\.korbAusBestellung\(/);
  assert.match(block, /renderWarenkorb\(\)/);
  assert.match(block, /holen\('\/api\/availability'\)/);  // Ausverkauftes vom Server
  // erst nach "load"; steht der Wartebildschirm offen, erst nach dessen Schließen
  assert.match(block, /window\.addEventListener\('load'/);
  assert.match(block, /window\.dankeSchliessen = function\(\)[\s\S]*?uebernehmen\(\);/);
});

test('karteLesen passt zur Karte: Größen-Namen wie openPizza, nur openPizza und openQuickAdd', () => {
  const i = index.indexOf('ERNEUT BESTELLEN (aus dem Kundenkonto)');
  const block = index.slice(i, index.indexOf('</script>', i));
  // openPizza beschriftet die Größen-Knöpfe so; speiseInWarenkorb nimmt den Text ohne Klammer
  assert.match(index, /\(g === 20 \? 'klein ' : g === 26 \? 'normal ' : 'Maxi '\) \+ g \+ ' cm \('/);
  assert.match(block, /groessen: \{ 20: 'klein 20 cm', 26: 'normal 26 cm', 32: 'Maxi 32 cm' \}/);
  // Die Karte ruft nur diese beiden Öffner auf; ein neuer Öffner bräuchte eine eigene Regel
  const karteBlock = index.slice(index.indexOf('KARTE:START'), index.indexOf('KARTE:ENDE'));
  const oeffner = new Set([...karteBlock.matchAll(/onclick="(\w+)\(this\)"/g)].map(m => m[1]));
  assert.deepEqual([...oeffner].sort(), ['openPizza', 'openQuickAdd']);
});
