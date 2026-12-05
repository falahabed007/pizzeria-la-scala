// ═══ ERNEUT BESTELLEN: alte Bestellung → Warenkorb ═══
// Das Kundenkonto (account.html) legt bei "Erneut bestellen" die Positionen der
// alten Bestellung in localStorage "reorderItems" (und die Bestellart in
// "reorderMode") und springt auf die Startseite. index.html liest beides einmal,
// löscht es sofort und baut daraus mit dieser Datei die Warenkorb-Positionen.
//
// Die Karte von La Scala kennt nur zwei Arten Artikel (siehe onclick in der Karte):
// - Pizza (openPizza): erstes Extra ist die Größe ("klein 20 cm", "normal 26 cm",
//   "Maxi 32 cm", Preis 0, weil die Preise je Größe absolut sind), danach Beläge
//   aus pizzaExtrasList mit dem Belagpreis der Größe.
// - alles andere (openQuickAdd): fester Preis, keine Extras, nur Anmerkung.
// Mittagsmenü, Aktionen oder Gratisartikel gibt es hier nicht.
//
// Regeln:
// - Preise kommen NIE aus der alten Bestellung, sondern aus der Karte, wie sie
//   jetzt auf der Seite steht (die Seite reicht sie als "karte" herein).
// - Was es nicht mehr gibt, was ausverkauft ist oder sich nicht mehr genauso
//   zusammenstellen lässt (Größe oder Belag weg), fällt weg und landet in
//   "fehlt", damit die Seite es dem Gast sagen kann.
//
// Reine Funktionen ohne DOM: läuft im Browser (window.Nachbestellen) und unter
// node --test (test/nachbestellen.test.js).
(function (wurzel) {
  'use strict';

  function rund(x) { return Math.round(x * 100) / 100; }
  function text(x) { return typeof x === 'string' ? x.trim() : ''; }

  function menge(q) {
    const n = Math.floor(Number(q));
    return Number.isFinite(n) && n >= 1 ? Math.min(n, 99) : 1;
  }

  function extrasNamen(pos) {
    return (Array.isArray(pos.extraDetails) ? pos.extraDetails : [])
      .map(e => text(e && e.name)).filter(Boolean);
  }

  // Schlüssel wie in speiseInWarenkorb: gleicher Name, gleiche Extras, gleiche Anmerkung = eine Zeile
  function schluessel(i) {
    return i.name + '|' + (i.extraDetails || []).map(e => e.name).join(',') + '|' + (i.note || '');
  }

  // Grundpreis und Extras einer Position nach der heutigen Karte, oder null
  function neuBepreisen(name, extras, karte) {
    const a = karte.artikel && Object.prototype.hasOwnProperty.call(karte.artikel, name) ? karte.artikel[name] : null;
    if (!a || a.ausverkauft) return null;

    if (a.art === 'pizza') {
      const m = /(\d+)\s*cm$/.exec(extras[0] || '');
      if (!m) return null;
      const groesse = Number(m[1]);
      const grund = a.preise ? a.preise[groesse] : null;
      if (typeof grund !== 'number' || !(grund > 0)) return null;
      // Größe so benennen, wie openPizza sie heute benennt
      const groesseName = karte.groessen && karte.groessen[groesse];
      if (!groesseName) return null;
      const details = [{ name: groesseName, price: 0 }];
      const gesehen = new Set();
      for (const z of extras.slice(1)) {
        if (gesehen.has(z)) return null;   // jeden Belag gibt es im Fenster nur einmal
        gesehen.add(z);
        const p = karte.pizzaExtraPreis(z, groesse);
        if (typeof p !== 'number' || !(p >= 0)) return null;
        details.push({ name: z, price: p });
      }
      return { grund, details };
    }

    if (a.art === 'fest') {
      // Artikel ohne Auswahl. Mit Extras lässt er sich nicht sicher nachbauen.
      if (extras.length || typeof a.preis !== 'number' || !(a.preis > 0)) return null;
      return { grund: a.preis, details: [] };
    }
    return null;
  }

  /**
   * @param {Array} positionen  items der alten Bestellung (POST /api/account/reorder/:id)
   * @param {object} karte      von der Seite gelesen, siehe karteLesen in index.html
   * @returns {{ korb: Array, fehlt: string[] }}
   */
  function korbAusBestellung(positionen, karte) {
    const korb = [], fehlt = [];
    const idBasis = Number(karte.idBasis) || 0;
    (Array.isArray(positionen) ? positionen : []).forEach((pos, i) => {
      if (!pos || typeof pos !== 'object') return;
      const name = text(pos.name);
      if (!name) return;
      const preis = neuBepreisen(name, extrasNamen(pos), karte);
      if (!preis) { fehlt.push(name); return; }

      const basePreis = rund(preis.grund + preis.details.reduce((s, e) => s + e.price, 0));
      const qty = menge(pos.qty);
      korb.push({
        id: idBasis + i, name, preis: rund(basePreis * qty), basePreis, qty,
        extraDetails: preis.details, note: text(pos.note).slice(0, 150),
      });
    });
    return { korb, fehlt };
  }

  // Neue Positionen in den bestehenden Warenkorb legen: gleiche Zeilen zusammenfassen
  function zusammenfuehren(bestehend, neu) {
    const korb = (Array.isArray(bestehend) ? bestehend : []).slice();
    for (const n of neu) {
      const k = schluessel(n);
      const da = korb.find(i => i && schluessel(i) === k);
      if (da) {
        da.qty = (da.qty || 1) + n.qty;
        da.preis = rund((da.basePreis || n.basePreis) * da.qty);
      } else {
        korb.push(n);
      }
    }
    return korb;
  }

  const api = { korbAusBestellung, zusammenfuehren };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else wurzel.Nachbestellen = api;
})(typeof window !== 'undefined' ? window : this);
