// Handy-Funde vom 09.12.2026 in index.html:
// F1 – der schwebende Warenkorb-Knopf liegt unter der Abdunklung und allen Fenstern (verdeckte „Jetzt bestellen“).
// F2 – nur Nordkirchen: das Logo im Kopf bleibt auf schmalen Handys einzeilig (Kopf sonst 100 px statt 68 px).
// F3 – der Sprung über die Kategorie-Leiste rechnet mit der Unterkante der Leiste (Abstand oben + Höhe),
//      die Hervorhebung passt dazu. Läuft ohne Browser: npm test
const test   = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('node:fs');
const path   = require('node:path');
const vm     = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

/** z-index eines CSS-Blocks „selektor { … }“ (alle Vorkommen) */
function zAusCss(selektor) {
  const re = new RegExp(selektor.replace(/[.#-]/g, m => '\\' + m) + '\\s*\\{([^}]*)\\}', 'g');
  return [...html.matchAll(re)].map(m => /z-index:\s*(\d+)/.exec(m[1])).filter(Boolean).map(m => Number(m[1]));
}
/** z-index aus dem style-Attribut des Elements mit dieser id */
function zAusId(id) {
  const m = new RegExp('id="' + id + '"[^>]*?style="([^"]*)"').exec(html);
  if (!m) return null;
  const z = /z-index:\s*(\d+)/.exec(m[1]);
  return z ? Number(z[1]) : null;
}

test('F1: schwebender Warenkorb-Knopf liegt unter Abdunklung und Fenstern, aber über Kopf, Leiste und Aktionsbanner', () => {
  const knopf = zAusCss('.mobile-cart-btn');
  assert.equal(knopf.length, 1, 'genau eine z-index-Angabe für .mobile-cart-btn');
  const z = knopf[0];
  const fenster = [
    ...['mobileCartOverlay', 'mobileCartPanel', 'checkoutModal', 'upsellModal', 'dankeModal', 'legalOv'].map(zAusId),
    ...['.pizza-modal-overlay', '.pasta-modal-overlay', '.salad-modal-overlay', '.quick-modal-overlay',
        '.pb-modal-overlay', '.fam-modal-overlay', '.mobile-menu-overlay', '.cart-sidebar'].flatMap(zAusCss),
  ].filter(v => v != null);
  assert.ok(fenster.length >= 8, 'Fenster gefunden: ' + fenster.length);
  assert.ok(zAusId('mobileCartOverlay') === 99990, 'Abdunklung des Warenkorbs bei 99990');
  for (const f of fenster) assert.ok(z < f, `Knopf (${z}) muss unter Fenster (${f}) liegen`);
  assert.ok(z > 9999, 'über dem Aktionsbanner (9999)');
  assert.ok(z > Math.max(...zAusCss('.cat-nav-wrap')), 'über der Kategorie-Leiste');
});

test('F2: Logo im Kopf bleibt auf schmalen Handys einzeilig (nur wo das Logo umbrechen kann)', () => {
  const nordkirchen = /<div class="pinocchio-logo">/.test(html);
  if (!nordkirchen) return;   // Beckum/La Scala: Kopf bleibt ohne Eingriff einzeilig
  const m = /@media \(max-width: 429px\) \{\s*\.pinocchio-logo \{([^}]*)\}\s*\}/.exec(html);
  assert.ok(m, 'Medienabfrage für schmale Handys vorhanden');
  assert.match(m[1], /white-space:\s*nowrap/);
  const groesse = Number(/font-size:\s*([\d.]+)rem/.exec(m[1])[1]);
  assert.ok(groesse >= 1.1 && groesse < 1.45, 'Schrift etwas kleiner, aber gut lesbar: ' + groesse);
  // ab 430 px unverändert: die Grundregel bleibt bei 1.45rem
  assert.match(html, /\.pinocchio-logo \{\s*font-family: Georgia[^}]*font-size: 1\.45rem;/);
});

/** Das Skript der Kategorie-Leiste mit nachgestelltem DOM ausführen */
function leiste({ leisteOben = 60, leisteHoehe = 55, scrollY = 2000 } = {}) {
  const start = html.indexOf('SCROLL-SPY KATEGORIE-NAV');
  const von = html.indexOf('<script>', start) + '<script>'.length;
  const code = html.slice(von, html.indexOf('</script>', von));
  // Überschriften auf der Seite (Dokumentlage in px)
  const lage = { a: 1000, b: 1800, c: 2600, d: 3400 };
  const fenster = { scrollY, sprung: null, horcher: {} };
  const link = id => {
    const l = { id, klassen: new Set(), offsetLeft: 0, offsetWidth: 80, horcher: {},
      getAttribute: () => '#' + id, addEventListener: (t, f) => { l.horcher[t] = f; } };
    l.classList = { add: k => l.klassen.add(k), remove: k => l.klassen.delete(k) };
    return l;
  };
  const links = Object.keys(lage).map(link);
  const el = id => ({ getBoundingClientRect: () => ({ top: lage[id] - fenster.scrollY }) });
  const wrap = { offsetHeight: leisteHoehe, classList: { add() {}, remove() {} } };
  const dokument = {
    readyState: 'complete',
    getElementById: id => id === 'catNavWrap' ? wrap : id === 'catNav' ? { offsetWidth: 300, scrollTo() {} } : (lage[id] != null ? el(id) : null),
    querySelectorAll: () => links,
    querySelector: () => null,
  };
  const win = {
    get scrollY() { return fenster.scrollY; },
    scrollTo: o => { fenster.sprung = o.top; },
    addEventListener: (t, f) => { fenster.horcher[t] = f; },
  };
  vm.runInNewContext(code, {
    document: dokument, window: win, getComputedStyle: e => (e === wrap ? { top: leisteOben + 'px' } : {}),
  });
  return {
    tippe(id) { links.find(l => l.id === id).horcher.click({ preventDefault() {} }); return fenster.sprung; },
    scrolle(y) { fenster.scrollY = y; fenster.horcher.scroll(); return links.find(l => l.klassen.has('active')).id; },
    lage,
  };
}

test('F3: Sprung legt die Überschrift 10 px unter die Unterkante der Leiste (Abstand oben + Höhe)', () => {
  const l = leiste({ leisteOben: 60, leisteHoehe: 55 });
  const ziel = l.tippe('c');
  assert.equal(l.lage.c - ziel, 60 + 55 + 10);
  const l2 = leiste({ leisteOben: 0, leisteHoehe: 50 });
  assert.equal(l2.lage.c - l2.tippe('c'), 0 + 50 + 10);
  assert.doesNotMatch(html, /\bnavH\b/, 'kein Versatz nur aus der Höhe mehr');
});

test('F3: nach dem Sprung ist genau die angetippte Kategorie hervorgehoben, beim Scrollen wandert sie mit', () => {
  const l = leiste();
  for (const id of ['a', 'b', 'c', 'd']) assert.equal(l.scrolle(l.tippe(id)), id, 'nach Tipp auf ' + id);
  // Wechsel, sobald die Überschrift höchstens 30 px unter der Leiste (Unterkante 115) steht
  assert.equal(l.scrolle(1800 - 145 - 1), 'a');
  assert.equal(l.scrolle(1800 - 145), 'b');
  assert.equal(l.scrolle(0), 'a');
});
