/**
 * Browsertests fuer die Faktoren der Gilde im Menue.
 *
 * Kupfer- und Gold-Faktor stehen dort nebeneinander und lassen sich
 * einstellen, egal welche Stufe offen ist. Es sind dieselben Werte wie im
 * Faktor-Feld des Rechners: wer eins aendert, sieht es im anderen.
 */
const { test, expect } = require("@playwright/test");
const { imMenue } = require("./menue");

const KUPFER = "#lg=The_Blue_Galaxy&stufe=100";
const GOLD = "#lg=The_Blue_Galaxy&stufe=101";

async function stufe(page, level) {
  await page.fill("#level", String(level));
  await page.locator("#level").blur();
}

test("der Gold-Faktor laesst sich auf einer Kupfer-Stufe vorgeben", async ({ page }) => {
  await page.goto("/index.html" + KUPFER);
  await expect(page.locator("#factorLabel")).toHaveText("Faktor Kupfer (Arche-Bonus)");

  await imMenue(page, async () => {
    await expect(page.locator("#guildFactorCopper")).toHaveValue("1,90");
    await expect(page.locator("#guildFactorGold")).toHaveValue("1,00");
    await page.fill("#guildFactorGold", "1,2");
    await page.fill("#guildFactorCopper", "1,85");
    await page.locator("#guildFactorCopper").blur();
    await expect(page.locator("#guildFactorGold")).toHaveValue("1,20");
  });

  // Die Kupfer-Stufe rechnet sofort mit dem neuen Kupfer-Faktor ...
  await expect(page.locator("#factor")).toHaveValue("1,85");
  // ... und ab 101 springt der Rechner auf den vorgegebenen Gold-Faktor.
  await stufe(page, 101);
  await expect(page.locator("#factorLabel")).toHaveText("Faktor Gold (Gold-Mäzen-Bonus)");
  await expect(page.locator("#factor")).toHaveValue("1,20");

  // Bleibt nach dem Neuladen.
  await page.reload();
  await expect(page.locator("#factor")).toHaveValue("1,20");
});

test("das Faktor-Feld im Rechner aendert dieselben Werte wie das Menue", async ({ page }) => {
  await page.goto("/index.html" + GOLD);
  await page.click("#factorUp");
  await expect(page.locator("#factor")).toHaveValue("1,01");

  await imMenue(page, async () => {
    await expect(page.locator("#guildFactorGold")).toHaveValue("1,01");
    await expect(page.locator("#guildFactorCopper")).toHaveValue("1,90");
  });
});

test("Unsinn im Menue wird beim Verlassen auf den gueltigen Wert zurueckgesetzt", async ({ page }) => {
  await page.goto("/index.html" + KUPFER);
  await imMenue(page, async () => {
    await page.fill("#guildFactorCopper", "abc");
    await page.locator("#guildFactorCopper").blur();
    await expect(page.locator("#guildFactorCopper")).toHaveValue("1,90");
  });
});
