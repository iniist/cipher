/**
 * Browsertests mit eingetragenen Gesamtkosten.
 *
 * Legt vor dem ersten Laden fuer jedes Bauwerk Kosten fuer die Stufen 1 bis
 * 400 ab, als haette sie jemand eingetragen. So haengen die Betraege in den
 * Tests nicht am naechsten Kosten-Import.
 *
 * Einmal je Test, nicht bei jedem Laden: Wer im Test den Speicher leert
 * (Datenschutzseite, Welten), soll danach wirklich leeren Speicher haben.
 * Das Eintragen selbst prueft test/e2e/kosten.spec.js ohne diese Fixture.
 */
const base = require("@playwright/test");
const beispielkosten = require("./beispielkosten");

const KOSTEN = beispielkosten(400);

/** Gesamtkosten, mit denen die Tests rechnen. */
function kosten(id, level) {
  return KOSTEN[id + ":" + level];
}

const test = base.test.extend({
  page: async ({ page }, use) => {
    await page.addInitScript((json) => {
      try {
        if (sessionStorage.getItem("test:kosten")) return;
        sessionStorage.setItem("test:kosten", "1");
        localStorage.setItem("cipher:costs", json);
      } catch (error) { /* Speicher gesperrt: dann ohne */ }
    }, JSON.stringify(KOSTEN));
    await use(page);
  }
});

module.exports = { test, expect: base.expect, kosten, KOSTEN };
