/**
 * Der Spinner der Startseite (start.css): Er steht da, bis app.js den
 * Rechner aufgebaut hat, und gibt die Seite in jedem Fall wieder frei.
 */
const { test, expect } = require("@playwright/test");

/** app.js erst ausliefern, wenn der Test es sagt. */
async function anhalten(page) {
  let weiter;
  const frei = new Promise((resolve) => { weiter = resolve; });
  await page.route("**/app.js", async (route) => {
    await frei;
    await route.continue();
  });
  return weiter;
}

test("bis der Rechner steht, sind nur Kopf und Spinner zu sehen", { tag: "@webkit" }, async ({ page }) => {
  const weiter = await anhalten(page);
  await page.goto("/", { waitUntil: "commit" });
  const lader = page.locator(".lader");
  await expect(lader).toBeVisible();
  await expect(lader).toHaveCSS("opacity", "1");
  await expect(page.locator("h1")).toBeVisible();
  await expect(page.locator("#buildingPick")).toBeHidden();
  await expect(page.locator("#settingsPick")).toBeHidden();
  await expect(page.locator(".site-foot")).toBeHidden();

  weiter();
  await expect(page.locator("#rows tr").first()).toBeVisible();
  await expect(page.locator("#settingsPick")).toBeVisible();
  await expect(page.locator(".site-foot")).toBeVisible();
  await expect(lader).toBeHidden();
});

test("mit reduzierter Bewegung steht der Spinner still", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const weiter = await anhalten(page);
  await page.goto("/", { waitUntil: "commit" });
  await expect(page.locator(".lader")).toBeVisible();
  await expect(page.locator(".lader .slot-1")).toHaveCSS("animation-name", "none");
  weiter();
});

test("faellt app.js aus, bleibt die Seite nicht hinter dem Spinner haengen", { tag: "@webkit" }, async ({ page }) => {
  await page.route("**/app.js", (route) => route.abort());
  await page.goto("/");
  await expect(page.locator(".lader")).toBeHidden();
  await expect(page.locator("#buildingPick")).toBeVisible();
});

test("ohne JavaScript erscheint der Hinweis statt des Spinners", { tag: "@webkit" }, async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.locator(".noscript")).toBeVisible();
  await expect(page.locator(".lader")).toBeHidden();
  await context.close();
});

test("kommt die Schrift spaet, verrutscht die Startseite nicht", async ({ page }) => {
  await page.route("**/*.woff2", async (route) => {
    await new Promise((weiter) => setTimeout(weiter, 800));
    await route.continue();
  });
  await page.addInitScript(() => {
    window.__cls = 0;
    new PerformanceObserver((liste) => {
      for (const eintrag of liste.getEntries()) window.__cls += eintrag.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  const schrift = page.waitForResponse("**/*600-normal.woff2");
  await page.goto("/");
  await (await schrift).finished();
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.__cls)).toBeLessThan(0.01);
});
