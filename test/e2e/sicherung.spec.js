/**
 * Browsertests fuer die Sicherung als Datei: sichern, Browserdaten loeschen,
 * einspielen. Ersetzt wird erst nach einem Ja, und nie nur halb.
 */
const fs = require("node:fs");
const { test, expect } = require("@playwright/test");

const STAND = {
  "cipher:state": JSON.stringify({ building: "The_Arc", level: 80, factor: 195, name: "Dani", theme: "light" }),
  "cipher:favorites": JSON.stringify([{ id: "The_Arc", level: 80 }, { id: "Observatory", level: 12 }]),
  "cipher:costs": JSON.stringify({ "The_Arc:80": 12345 }),
  "cipher:p1": JSON.stringify({ "The_Arc:80": 900 }),
  "cipher:totals": JSON.stringify({ "The_Arc:80": 11111 }),
  "cipher:collection": JSON.stringify([{ id: "The_Arc", text: "Dani Arche P5" }]),
  "cipher:shorts": JSON.stringify({ The_Arc: "Archi" }),
  "cipher:world": JSON.stringify({ home: "de1", active: "de2" }),
  "cipher:w:de2:state": JSON.stringify({ building: "Atomium", level: 33 }),
  "cipher:w:de2:favorites": JSON.stringify([{ id: "Atomium", level: 33 }]),
  "cipher:w:de2:collection": JSON.stringify([{ id: "Atomium", text: "Dani Atomium P5" }])
};

const speicher = (page) => page.evaluate(() => ({ ...localStorage }));

/** Den Rechner mit diesem Speicher und offenem Menue zeigen. */
async function oeffnen(page, eintraege) {
  await page.goto("/impressum.html");
  await page.evaluate((werte) => {
    localStorage.clear();
    for (const [key, value] of Object.entries(werte)) localStorage.setItem(key, value);
  }, eintraege);
  await page.goto("/index.html");
  await page.click("#settingsPick");
}

async function sichern(page) {
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#backupSave")]);
  return { name: download.suggestedFilename(), text: fs.readFileSync(await download.path(), "utf8") };
}

/** Eine Datei ueber den Knopf waehlen, wie jemand, der die Seite bedient. */
async function waehlen(page, inhalt) {
  const text = typeof inhalt === "string" ? inhalt : JSON.stringify(inhalt);
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.click("#backupOpen")]);
  await chooser.setFiles({ name: "sicherung.json", mimeType: "application/json", buffer: Buffer.from(text) });
}

const sicherung = (d) => ({ app: "cipher", v: 1, saved: "2026-12-28", d });

test("sichern, Browserdaten loeschen, einspielen: alles ist wieder da", { tag: "@webkit" }, async ({ page }) => {
  await oeffnen(page, { ...STAND, fremd: "gehoert nicht zu cipher" });
  const datei = await sichern(page);
  expect(datei.name).toMatch(/^cipher-sicherung-\d{4}-\d{2}-\d{2}\.json$/);
  expect(JSON.parse(datei.text).d).toEqual(STAND);
  await expect(page.locator("#backupStatus")).toContainText(datei.name);

  await oeffnen(page, {});
  await waehlen(page, datei.text);
  await expect(page.locator("#backupWhat")).toContainText("von „Dani“");
  expect(await speicher(page)).toEqual({});
  await page.click("#backupYes");
  await expect(page.locator(".toast")).toContainText("eingespielt");

  expect(await speicher(page)).toEqual(STAND);
  await expect(page.locator("#worldName")).toHaveText("Brisgard");
  await expect(page.locator("#level")).toHaveValue("33");
  await expect(page.locator("#playerName")).toHaveValue("Dani");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.reload();
  await expect(page.locator(".toast")).toHaveCount(0);
});

test("Einspielen ersetzt den Stand ganz, Fremdes bleibt", async ({ page }) => {
  await oeffnen(page, { ...STAND, fremd: "x" });
  const neu = { "cipher:state": JSON.stringify({ name: "Neu", building: "The_Arc", level: 5 }) };
  await waehlen(page, sicherung(neu));
  await expect(page.locator("#backupWhat")).toContainText("28.12.2026");
  await page.click("#backupYes");
  await expect(page.locator(".toast")).toContainText("eingespielt");
  expect(await speicher(page)).toEqual({ ...neu, fremd: "x" });
});

test("ohne Ja bleibt alles, auch nach dem Schliessen", { tag: "@webkit" }, async ({ page }) => {
  await oeffnen(page, STAND);
  await waehlen(page, sicherung({ "cipher:shorts": "{}" }));
  await page.click("#backupNo");
  await expect(page.locator("#backupAsk")).toBeHidden();
  await expect(page.locator("#backupOpen")).toBeFocused();

  // Dieselbe Datei gleich noch einmal waehlen muss gehen.
  await waehlen(page, sicherung({ "cipher:shorts": "{}" }));
  await expect(page.locator("#backupAsk")).toBeVisible();
  await page.click("#settingsClose");
  await page.waitForFunction(() => !history.state);
  await page.click("#settingsPick");
  await expect(page.locator("#backupAsk")).toBeHidden();
  expect(await speicher(page)).toEqual(STAND);
});

test("was keine Sicherung ist, wird abgelehnt", async ({ page }) => {
  await oeffnen(page, STAND);
  const falsch = ["", "kein json", "null", "[]", { app: "anders", v: 1, d: STAND }, { app: "cipher", v: 2, d: STAND },
    { app: "cipher", v: 1, d: null }, sicherung({ boese: "{}" }), sicherung({ "cipher:state": "null", "cipher:favorites": "{}" })];
  for (const inhalt of falsch) {
    await waehlen(page, inhalt);
    await expect(page.locator("#backupStatus"), JSON.stringify(inhalt)).toContainText("keine lesbare Sicherung");
    await expect(page.locator("#backupAsk")).toBeHidden();
  }
  expect(await speicher(page)).toEqual(STAND);
});

test("Unbekanntes und Kaputtes in der Datei bleibt draussen", async ({ page }) => {
  await oeffnen(page, {});
  await waehlen(page, sicherung({
    "cipher:shorts": STAND["cipher:shorts"], "cipher:costs": "{kaputt", boese: "{}", "cipher:w:erfunden:state": "{}"
  }));
  await page.click("#backupYes");
  await expect(page.locator(".toast")).toContainText("eingespielt");
  expect(await speicher(page)).toEqual({ "cipher:shorts": STAND["cipher:shorts"] });
});

test("scheitert das Schreiben, kommt der alte Stand zurueck", async ({ page }) => {
  await oeffnen(page, STAND);
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (value.includes("zu viel")) throw new DOMException("voll", "QuotaExceededError");
      return original.call(this, key, value);
    };
  });
  await waehlen(page, sicherung({ "cipher:state": "{}", "cipher:shorts": JSON.stringify({ The_Arc: "zu viel" }) }));
  await page.click("#backupYes");
  await expect(page.locator("#backupStatus")).toContainText("Einspielen ging nicht");
  expect(await speicher(page)).toEqual(STAND);
});

test("ohne gespeicherte Daten entsteht keine Datei", async ({ page }) => {
  await oeffnen(page, {});
  await page.click("#backupSave");
  await expect(page.locator("#backupStatus")).toContainText("noch nichts gespeichert");
  expect(await speicher(page)).toEqual({});
});
