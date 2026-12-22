/**
 * Browsertests fuer "Rueckgaengig" nach einem Wechsel von Bauwerk oder Stufe
 * und fuer Links aus den Bauwerksseiten, die nichts ueberschreiben sollen.
 */
const { test, expect } = require("./mit-kosten");
const { vergeben, schritte } = require("./plaetze");

const undo = (page) => page.locator("#undoDrop");
const favoriten = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("cipher:favorites")));

async function open(page, extra) {
  await page.goto("/index.html");
  await page.evaluate((extra) => {
    localStorage.setItem("cipher:state", JSON.stringify(Object.assign({
      building: "The_Arc", level: 80, factor: 190, name: "Dani"
    }, extra)));
    localStorage.setItem("cipher:favorites", JSON.stringify([
      { id: "The_Arc", level: 80 }, { id: "Notre_Dame", level: 42 }]));
  }, extra);
  await page.reload();
}

/** P1 vergeben, 500 FP eigen, 300 FP fremd. */
async function eintragen(page) {
  await vergeben(page, 0);
  await page.locator("#stand > summary").click();
  await page.locator("#ownPaid").fill("500");
  await page.locator("#foreignList input").first().fill("300");
}

test("ohne Eintraege gibt es beim Wechsel nichts zurueckzuholen", async ({ page }) => {
  await open(page);
  await page.locator("#levelUp").click();
  await expect(undo(page)).toBeHidden();
});

test("ein Fehltipp auf + laesst sich zuruecknehmen, mit allen Eintraegen", async ({ page }) => {
  await open(page);
  await eintragen(page);
  const vorher = await schritte(page);

  await page.locator("#levelUp").click();
  await page.locator("#levelUp").click();
  await expect(undo(page)).toContainText("Die Arche 80: Einträge verworfen");
  await expect(page.locator("#ownPaid")).toHaveValue("");

  await page.locator("#undoButton").click();
  await expect(page.locator("#level")).toHaveValue("80");
  await expect(page.locator("#ownPaid")).toHaveValue("500");
  await expect(page.locator("#foreignList input").first()).toHaveValue("300");
  await expect.poll(() => schritte(page)).toEqual(vorher);
  await expect(undo(page)).toBeHidden();
  await expect(page.locator("#buildingPick")).toBeFocused();
  expect((await favoriten(page))[0]).toEqual({ id: "The_Arc", level: 80 });

  await page.reload();
  await expect(page.locator("#ownPaid")).toHaveValue("500");
});

test("auch nach + und wieder −", async ({ page }) => {
  await open(page);
  await eintragen(page);
  await page.locator("#levelUp").click();
  await page.locator("#levelDown").click();
  await expect(page.locator("#ownPaid")).toHaveValue("");
  await page.locator("#undoButton").click();
  await expect(page.locator("#ownPaid")).toHaveValue("500");
});

test("und nach dem Wechsel auf ein anderes Bauwerk", async ({ page }) => {
  await open(page);
  await vergeben(page, 1);
  await page.locator(".fav-go").filter({ hasText: "Notre Dame" }).click();
  await page.locator("#undoButton").click();
  await expect(page.locator("#buildingPickName")).toHaveText("Die Arche");
  await expect.poll(async () => (await schritte(page))[1]).toBe("vergeben");
  expect((await favoriten(page)).find((f) => f.id === "Notre_Dame").level).toBe(42);
});

test("wer auf der neuen Stufe selbst etwas eintraegt, ist weitergezogen", async ({ page }) => {
  await open(page);
  await vergeben(page, 0);
  await page.locator("#levelUp").click();
  await expect(undo(page)).toBeVisible();
  await vergeben(page, 0);
  await expect(undo(page)).toBeHidden();
});

test("das Kreuz nimmt den Hinweis weg", async ({ page }) => {
  await open(page);
  await vergeben(page, 0);
  await page.locator("#levelUp").click();
  await page.locator("#undoClose").click();
  await expect(undo(page)).toBeHidden();
  await expect(page.locator("#buildingPick")).toBeFocused();
  await page.locator("#levelUp").click();
  await expect(undo(page)).toBeHidden();
});

test("mit dem Kopieren der neuen Zeile ist der Wechsel gewollt", async ({ page }) => {
  await open(page);
  await vergeben(page, 0);
  await page.locator("#levelUp").click();
  await expect(undo(page)).toBeVisible();
  await page.locator("#chatCopy").click();
  await expect(undo(page)).toBeHidden();
});

test.describe("Link aus einer Bauwerksseite", () => {
  test("laesst den Favoriten stehen, auch beim Weiterblaettern und Neuladen", async ({ page }) => {
    await open(page);
    await page.goto("/#lg=The_Arc&stufe=20");
    await expect(page.locator("#level")).toHaveValue("20");
    await expect(page.locator("#favSaveText")).toHaveText("Die Arche · Stufe 20 merken");
    await expect(page.locator("#favList li[aria-current]")).toHaveCount(0);
    await page.locator("#levelUp").click();
    await page.reload();
    await page.locator("#levelUp").click();
    await expect(page.locator("#level")).toHaveValue("22");
    expect((await favoriten(page))[0]).toEqual({ id: "The_Arc", level: 80 });

    await page.locator(".fav-go").first().click();
    await expect(page.locator("#level")).toHaveValue("80");
    await page.locator("#levelUp").click();
    expect((await favoriten(page))[0].level).toBe(81);
  });

  test("der Merken-Knopf nimmt die angesehene Stufe", async ({ page }) => {
    await open(page);
    await page.goto("/#lg=The_Arc&stufe=20");
    await page.locator("#favSave").click();
    await expect(page.locator("#favSaveText")).toHaveText("Die Arche · Stufe 20 gemerkt");
    expect(await favoriten(page)).toHaveLength(2);
    expect((await favoriten(page))[0].level).toBe(20);
  });

  test("Eintraege von vorher lassen sich zurueckholen", async ({ page }) => {
    await open(page, { ownPaid: 500, ownPaidFor: "The_Arc:80" });
    await page.goto("/#lg=The_Arc&stufe=20");
    await page.locator("#undoButton").click();
    await expect(page.locator("#level")).toHaveValue("80");
    await expect(page.locator("#ownPaid")).toHaveValue("500");
  });
});
