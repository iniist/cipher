/**
 * Browsertests fuer "Foerdern erklaert" (foerdern.html): die Sprungleiste
 * klebt und zeigt, wo man liest, die Beispiele stimmen mit dem Rechenkern
 * ueberein, und ohne Skript steht alles da.
 */
// Ohne die Fixture mit Testkosten: die Beispiele sollen zu kosten.js passen.
const { test, expect } = require("@playwright/test");
const Calc = require("../../calc.js");
const COSTS = require("../../kosten.js");

const fmt = (value) => String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
const current = (page) => page.locator(".jump a[aria-current]");

test("Titel, Beschreibung und Ueberschriften", async ({ page }) => {
  await page.goto("/foerdern");
  expect((await page.title()).length).toBeLessThanOrEqual(60);
  const description = await page.locator('meta[name="description"]').getAttribute("content");
  expect(description.length).toBeGreaterThan(80);
  expect(description.length).toBeLessThanOrEqual(155);
  await expect(page.locator("h1")).toHaveCount(1);
  const levels = await page.locator("h1, h2, h3, h4").evaluateAll((all) => all.map((h) => Number(h.tagName[1])));
  for (let i = 1; i < levels.length; i++) expect(levels[i] - levels[i - 1]).toBeLessThanOrEqual(1);
});

test("die Sprungleiste klebt oben und verdeckt die Ueberschrift nicht", async ({ page }) => {
  await page.goto("/foerdern");
  for (const id of ["faktor", "sichern", "grundlagen", "bedienung"]) {
    await page.locator(`.jump a[href="#${id}"]`).click();
    await expect(current(page)).toHaveAttribute("href", "#" + id);
    const heading = page.locator(`#${id}Title`);
    await expect(heading).toBeInViewport();
    await expect.poll(async () => Math.abs((await page.locator(".jump").boundingBox()).y)).toBeLessThan(1);
    // Gemessen wird, wo die Ueberschrift zur Ruhe kommt: die Seite scrollt weich.
    await expect.poll(async () => {
      const bar = await page.locator(".jump").boundingBox();
      return (await heading.boundingBox()).y - (bar.y + bar.height);
    }).toBeGreaterThanOrEqual(0);
  }
});

test("ganz unten ist der letzte Abschnitt markiert", async ({ page }) => {
  await page.goto("/foerdern");
  await expect(current(page)).toHaveAttribute("href", "#grundlagen");
  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
  await expect(current(page)).toHaveAttribute("href", "#bedienung");
  await expect(current(page)).toHaveCount(1);
});

for (const width of [320, 360, 1280]) {
  test(`bei ${width} Pixeln passt die Leiste in eine Zeile und nichts scrollt quer`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    await page.goto("/foerdern");
    const [scroll, inner] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    expect(scroll).toBeLessThanOrEqual(inner);
    expect((await page.locator(".jump").boundingBox()).height).toBeLessThan(62);
    const wide = await page.locator(".scroll").evaluateAll((all) => all.filter((box) => box.scrollWidth > box.clientWidth).length);
    expect(wide).toBe(0);
  });
}

test("das Beispiel mit fuenf Plaetzen stimmt mit dem Rechner ueberein", async ({ page }) => {
  await page.goto("/foerdern");
  const total = COSTS.costs.Atomium[59];
  const rewards = Calc.rewardsFromCost(total, 60, false);
  const plan = Calc.buildPlan({ total, rewards, factor: 190, enabled: rewards.map(() => true) });
  const rows = await page.locator("#beispielPlan tbody tr").evaluateAll((all) =>
    all.map((tr) => Array.from(tr.children, (cell) => cell.textContent)));
  expect(rows).toEqual(plan.rows.map((row) =>
    ["P" + row.slot, fmt(row.reward), fmt(row.contribution), fmt(row.secure)]));
  const text = await page.locator("#grundlagen").textContent();
  expect(text).toContain(`insgesamt ${fmt(total)} FP`);
  expect(text).toContain(`davon ${fmt(plan.ownShare)} FP`);
  expect(text).toContain(`noch ${fmt(plan.ownShare - plan.upfront)} FP`);
});

test("das Beispiel mit Ben geht auf", () => {
  const plan = Calc.buildPlan({ total: 1000, rewards: [200, 0, 0, 0, 0], factor: 190, enabled: [true, false, false, false, false] });
  expect([plan.rows[0].secure, plan.rows[0].contribution, plan.ownShare]).toEqual([240, 380, 620]);
});

test("der Sprung von aussen trifft den Abschnitt auch, wenn die Schrift spaet kommt", async ({ page }) => {
  await page.route("**/*.woff2", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 800));
    await route.continue();
  });
  const schrift = page.waitForResponse("**/*400-normal.woff2");
  await page.goto("/foerdern#sichern");
  await (await schrift).finished();
  await page.waitForTimeout(500);
  const bar = await page.locator(".jump").boundingBox();
  const heading = await page.locator("#sichernTitle").boundingBox();
  expect(heading.y).toBeGreaterThanOrEqual(bar.y + bar.height);
  await expect(page.locator("#sichernTitle")).toBeInViewport();
});

test("ohne Skript steht alles da, und die Leiste klebt trotzdem", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("/foerdern#sichern");
  await expect(page.locator("#sichernTitle")).toBeInViewport();
  await expect(page.locator(".jump")).toBeInViewport();
  await expect(page.locator(".jump a")).toHaveCount(4);
  await context.close();
});

test("Links auf Abschnitte zeigen auf etwas", async ({ page }) => {
  for (const path of ["/foerdern", "/index.html", "/rundgang"]) {
    await page.goto(path);
    const targets = await page.locator('a[href^="#"], a[href^="/foerdern"]').evaluateAll((all) => all.map((a) => a.getAttribute("href")));
    expect(targets.length).toBeGreaterThan(0);
    for (const target of targets) {
      const hash = target.split("#")[1];
      if (!hash) continue;
      await page.goto(target.startsWith("/") ? "/foerdern" : path);
      await expect(page.locator("#" + hash), target).toHaveCount(1);
    }
  }
});
