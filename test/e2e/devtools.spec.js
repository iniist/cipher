/**
 * Jede Seite mit offenen DevTools: keine Fehler und Warnungen, keine
 * Issues (CSP, Cookies, Formulare …), keine fremden oder fehlgeschlagenen
 * Anfragen, und beim Laden springt nichts.
 */
const { test, expect } = require("@playwright/test");
const { mitlesen } = require("./devtools");
const { PAGES } = require("../../tools/build-pages.js");

const SEITEN = ["/", "/foerdern", "/rundgang", "/kontakt", "/impressum", "/datenschutz", "/" + PAGES[0].slug];

/**
 * Wie weit beim Laden etwas springen darf. Bis 0,1 nennt Google eine Seite
 * "gut". Die Startseite liegt darueber, weil erst app.js Tabelle, Faktoren
 * und Namenshinweis einsetzt; ihr Wert haelt nur fest, dass es nicht
 * schlimmer wird.
 */
const SPRUNG = { "/": 0.6 };
const SPRUNG_SONST = 0.1;

/** Bis unten scrollen, damit auch spaet Geladenes auffaellt. */
const durchscrollen = (page) => page.evaluate(async () => {
  for (let y = 0; y < document.documentElement.scrollHeight; y += window.innerHeight) {
    window.scrollTo(0, y);
    await new Promise((weiter) => requestAnimationFrame(() => requestAnimationFrame(weiter)));
  }
});

for (const seite of SEITEN) {
  test(`${seite} laeuft ohne Meldung`, async ({ page }) => {
    const meldungen = await mitlesen(page);
    await page.goto(seite);
    await page.evaluate(() => document.fonts.ready);
    await durchscrollen(page);
    expect(meldungen).toEqual([]);
  });

  test(`${seite} springt beim Laden nicht`, async ({ page }) => {
    // Ohne die Schrift: Wie weit ihr spaeter Tausch den Text schiebt, haengt
    // an der Ersatzschrift des Rechners, nicht an der Seite.
    await page.route("**/*.woff2", (route) => route.abort());
    // hadRecentInput bleibt aussen vor: Der Test gibt nichts ein, am Telefon
    // setzt Chrome es beim Laden trotzdem.
    await page.addInitScript(() => {
      window.__cls = 0;
      new PerformanceObserver((liste) => {
        for (const eintrag of liste.getEntries()) window.__cls += eintrag.value;
      }).observe({ type: "layout-shift", buffered: true });
    });
    await page.goto(seite);
    // Auch was kurz nach dem Laden einrueckt, zaehlt. Gewartet wird oben: Was
    // ausserhalb des Bildes springt, meldet Chrome nicht.
    await page.waitForTimeout(300);
    await durchscrollen(page);
    expect(await page.evaluate(() => window.__cls)).toBeLessThan(SPRUNG[seite] || SPRUNG_SONST);
  });
}

test("ein Gang durch den Rechner bleibt ohne Meldung", async ({ page }) => {
  const meldungen = await mitlesen(page);
  await page.goto("/");
  await page.click("#settingsPick");
  await page.fill("#playerName", "Dani");
  for (const theme of ["light", "contrast", "forge"]) await page.click(`.modes button[data-mode="${theme}"]`);
  const download = page.waitForEvent("download");
  await page.click("#backupSave");
  await download;
  await page.click("#settingsClose");
  await page.waitForFunction(() => !history.state);

  await page.click("#buildingPick");
  await page.fill("#pickerFilter", "arche");
  await page.press("#pickerFilter", "Enter");
  await expect(page.locator("#picker")).toBeHidden();
  await page.click("#levelUp");
  await page.click("#favSave");
  await page.locator("#rows .pay-btn").first().click();
  await page.keyboard.press("Escape");
  await page.click("#chatCopy");
  await expect(page.locator("#collCopy")).toBeVisible();
  await page.click("#worldPick");
  await page.click('[data-world="de1"]');
  await expect(page.locator("#worldName")).toHaveText("Arvahall");
  // Erst wenn der Verlaufseintrag des Blatts weg ist, sonst bricht dessen
  // Schritt zurueck das Neuladen ab.
  await page.waitForFunction(() => !history.state);
  await page.reload();
  await expect(page.locator("#rows tr").first()).toBeVisible();
  expect(meldungen).toEqual([]);
});
