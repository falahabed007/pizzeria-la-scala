// Bestellmails (bestellmails.js): Angaben des Gastes werden vor dem Einsetzen ins HTML maskiert,
// sonst bleiben die Mails wie bisher; im Protokoll keine volle Kundenadresse. Ohne Datenbank: npm test
const test   = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('node:fs');
const path   = require('node:path');
const M = require('../bestellmails');

const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');

const BOESE = '<script>alert(1)</script>';
function bestellung(extra = {}) {
  return {
    orderNum: 1042, mode: 'lieferung', payment: 'bar', paymentStatus: 'unpaid', source: 'web',
    customer: { first: 'Lea', last: 'Test', phone: '0171 1234567', email: 'lea@example.org', street: 'Ludgeristraße', house: '62', city: 'Selm-Bork' },
    items: [{ name: '80 Margherita', price: 7.5, qty: 2, note: 'ohne Basilikum', extraDetails: [{ name: 'normal 26 cm', price: 0 }, { name: 'Extra Käse', price: 1 }] }],
    subtotal: 15, deliveryFee: 0, serviceFee: 0, discount: 0, total: 15, note: 'Bitte klingeln', ...extra,
  };
}
const boeseBestellung = () => bestellung({
  customer: { first: BOESE, last: '<b>T</b>', phone: '<i>1</i>', email: 'x@y.de', street: '<img src=x onerror=1>', house: '"1"', city: "'Ort'" },
  items: [{ name: '<b>Pizza</b>', price: 7.5, qty: 1, note: '</em><script>x</script>', extraDetails: [{ name: '"><svg onload=1>', price: 1 }] }],
  note: '<a href="https://boese.example">Klick</a>',
});

test('Bestätigungsmail: wie bisher, Angaben des Gastes maskiert', () => {
  const gut = M.bestaetigungHtml(bestellung(), 30);
  assert.match(gut, /Hallo <strong>Lea<\/strong>, deine Bestellung ist in der Küche!/);
  assert.match(gut, /Ludgeristraße 62, Selm-Bork/);
  assert.doesNotMatch(gut, /Servicegebühr|Liefergebühr/);   // La Scala: frei Haus, keine Servicegebühr
  assert.match(gut, /2×<\/td><td style="padding:4px 8px">80 Margherita <em>\(ohne Basilikum\)<\/em>/);
  assert.match(gut, /↳ Extra Käse \(\+1,00€\)/);
  assert.match(gut, /Voraussichtlich ~30 Minuten/);
  assert.match(gut, /📝 Anmerkung: Bitte klingeln/);
  assert.match(gut, /15,00 €/);
  assert.match(gut, /Pizzeria La Scala · Ludgeristraße 62 · 59379 Selm · Tel: 0 25 92 \/ 9 78 93 30/);
  const b = M.bestaetigungHtml(boeseBestellung(), 30);
  for (const roh of [BOESE, '<b>Pizza</b>', '<img src=x', '<svg', '<script>x', '<a href="https://boese']) assert.ok(!b.includes(roh), roh);
  assert.ok(b.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(b.includes('&lt;b&gt;Pizza&lt;/b&gt;'));
  assert.ok(b.includes('&lt;img src=x onerror=1&gt; &quot;1&quot;, &#39;Ort&#39;'));
});

test('Restaurant-Mail: wie bisher, Angaben des Gastes maskiert', () => {
  const gut = M.restaurantHtml(bestellung());
  assert.match(gut, /^<pre style="font-family:monospace;font-size:13px">BESTELLUNG #1042 · ONLINE/);
  assert.match(gut, /Kunde:  Lea Test\nTel:    0171 1234567\nAdresse: Ludgeristraße 62, Selm-Bork/);
  assert.match(gut, /2× 80 Margherita \(ohne Basilikum\)\n   ↳ normal 26 cm\n   ↳ Extra Käse \(\+1\.00€\)/);
  assert.match(gut, /Anmerkung: Bitte klingeln<\/pre>$/);
  const b = M.restaurantHtml(boeseBestellung());
  for (const roh of [BOESE, '<b>', '<i>', '<img', '<svg', '<a href']) assert.ok(!b.includes(roh), roh);
  assert.match(b, /Kunde:  &lt;script&gt;/);
});

test('Stornomail: wie bisher, Name und Grund maskiert', () => {
  const gut = M.stornoHtml(bestellung({ payment: 'stripe', paymentStatus: 'refunded' }), 'Ausverkauft');
  assert.match(gut, /Hallo <strong>Lea<\/strong>, deine Bestellung wurde leider storniert\./);
  assert.match(gut, /<strong>Grund:<\/strong> Ausverkauft/);
  assert.match(gut, /Der Betrag von 15,00 € wird in 5–10 Werktagen zurückgebucht\./);
  assert.doesNotMatch(M.stornoHtml(bestellung(), ''), /Grund:|Rückerstattung/);
  const b = M.stornoHtml(boeseBestellung(), '<b>weil</b>');
  assert.ok(!b.includes(BOESE) && !b.includes('<b>weil</b>'));
  assert.ok(b.includes('&lt;b&gt;weil&lt;/b&gt;'));
});

test('server.js: alle drei Mails über bestellmails.js, im Protokoll nur gekürzte Adressen', () => {
  assert.match(server, /html: Bestellmails\.bestaetigungHtml\(order, mins\)/);
  assert.match(server, /html: Bestellmails\.restaurantHtml\(order\)/);
  assert.match(server, /html: Bestellmails\.stornoHtml\(order, reason\)/);
  assert.doesNotMatch(server, /console\.[a-z]+\([^\n]*customer\??\.email\}/);
  assert.match(server, /Bestellmails\.kurzAdresse\(order\.customer\.email\)/);
  assert.equal(M.kurzAdresse('lea@example.org'), 'l***@example.org');
  assert.equal(M.h(`<'&">`), '&lt;&#39;&amp;&quot;&gt;');
});
