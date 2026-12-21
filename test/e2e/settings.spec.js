/**
 * Browsertests fuer das Menue.
 *
 * Name, Darstellung und Kuerzel-Schalter stehen nicht mehr auf der Seite,
 * sondern im Menue oben rechts. Die Welt bleibt draussen sichtbar.
 */
const { test, expect } = require("./mit-kosten");
const { nameEintragen, themaWaehlen } = require("./menue");

test.beforeEach(async ({ page }) => {
  await page.goto("/index.html");
});

test("oben stehen nur Welt und Menue, die Einstellungen liegen im Menue", async ({ page }) => {
  await expect(page.locator("#worldPick")).toBeVisible();
  await expect(page.locator("#settingsPick")).toBeVisible();
  await expect(page.locator(".modes")).toBeHidden();
  await expect(page.locator("#playerName")).toBeHidden();
  await expect(page.locator("#useAbbr")).toBeHidden();

  await page.click("#settingsPick");
  await expect(page.locator("#settingsPick")).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator(".modes")).toBeVisible();
  await expect(page.locator("#playerName")).toBeVisible();
  await expect(page.locator("#useAbbr")).toBeVisible();

  await page.click("#settingsClose");
  await expect(page.locator("#settings")).toBeHidden();
  await expect(page.locator("#settingsPick")).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("#settingsPick")).toBeFocused();
});

test("Enter im Namensfeld schliesst das Menue", async ({ page }) => {
  await page.click("#settingsPick");
  await page.fill("#playerName", "Dani");
  await page.press("#playerName", "Enter");
  await expect(page.locator("#settings")).toBeHidden();
  await expect(page.locator("#chatPlain")).toContainText("Dani ");
  await expect(page.locator("#settingsPick")).toBeFocused();
});

test("mit Namen bleibt der Hinweis weg, auch nach dem Neuladen", async ({ page }) => {
  await nameEintragen(page, "Dani");
  await page.reload();
  await expect(page.locator("#nameNeedTop")).toBeHidden();
});

test("das Theme laesst sich im Menue waehlen und bleibt", async ({ page }) => {
  await themaWaehlen(page, "writer");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "writer");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "writer");
});

test("ein Tipp daneben schliesst das Menue", async ({ page }) => {
  await page.click("#settingsPick");
  await expect(page.locator("#settings")).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(page.locator("#settings")).toBeHidden();
});

test("die Browserfarbe folgt dem Theme, auch nach dem Neuladen", async ({ page }) => {
  const farbe = () => page.locator('meta[name="theme-color"]').getAttribute("content");
  expect(await farbe()).toBe("#1f4a7a");
  await themaWaehlen(page, "night");
  await expect.poll(farbe).toBe("#0b0d10");
  await page.reload();
  await expect.poll(farbe).toBe("#0b0d10");
  await themaWaehlen(page, "light");
  await expect.poll(farbe).toBe("#eef3f9");
});

test("auch Impressum und Datenschutz setzen die Browserfarbe des Themes", async ({ page }) => {
  await themaWaehlen(page, "night");
  for (const seite of ["/impressum.html", "/datenschutz.html"]) {
    await page.goto(seite);
    await expect.poll(() => page.locator('meta[name="theme-color"]').getAttribute("content")).toBe("#0b0d10");
  }
});
