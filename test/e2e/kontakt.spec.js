/** Browsertests fuer die Kontaktseite: Vorlagen, Adresse kopieren, Verweise. */
const { test, expect } = require("@playwright/test");
const { PAGES } = require("../../tools/build-pages.js");

const ADRESSE = "info@iniist.com";

test("jeder Knopf oeffnet eine Mail mit Betreff und Vorlage", async ({ page }) => {
  await page.goto("/kontakt");
  const mails = await page.locator("a.support-go").evaluateAll((links) => links.map((link) => {
    const url = new URL(link.href);
    const feld = (name) => decodeURIComponent(new RegExp("[?&]" + name + "=([^&]*)").exec(url.search)[1]);
    return { an: url.protocol + url.pathname, betreff: feld("subject"), text: feld("body") };
  }));
  expect(mails.map((mail) => mail.betreff)).toEqual(["cipher: Falscher Betrag", "cipher: Idee", "cipher: Nachricht"]);
  for (const mail of mails) {
    expect(mail.an).toBe("mailto:" + ADRESSE);
    expect(mail.text).toMatch(/^Hallo Daniel,\r\n/);
  }
  for (const angabe of ["Bauwerk:", "Stufe", "Faktor:", "cipher zeigt:", "Im Spiel steht:"]) {
    expect(mails[0].text).toContain(angabe);
  }
});

test("die Adresse laesst sich kopieren", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/kontakt");
  await page.click("#mailCopy");
  await expect(page.locator("#mailStatus")).toHaveText("Adresse kopiert.");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(ADRESSE);
});

test("ohne Zwischenablage wird die Adresse markiert", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { value: undefined }));
  await page.goto("/kontakt");
  await page.click("#mailCopy");
  await expect(page.locator("#mailStatus")).toContainText("markiert");
  expect(await page.evaluate(() => getSelection().toString())).toBe(ADRESSE);
});

test("jede Seite verweist im Fuss auf den Kontakt", async ({ page }) => {
  const seiten = ["/", "/foerdern", "/rundgang", "/kontakt", "/impressum", "/datenschutz", "/404.html"]
    .concat(PAGES.map((seite) => "/" + seite.slug));
  for (const seite of seiten) {
    await page.goto(seite);
    await expect(page.locator('.foot-links a[href="/kontakt"]'), seite).toBeVisible();
  }
});

test("der Kasten unter dem Rechner fuehrt zum Kontakt", async ({ page }) => {
  await page.goto("/");
  await page.click(".support-more a");
  await expect(page).toHaveURL(/\/kontakt$/);
  await expect(page.locator("h1")).toHaveText("Kontakt");
});
