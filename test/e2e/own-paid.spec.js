/**
 * Browsertests fuer das Feld "Deine FP schon im Bauwerk".
 *
 * Der Fall aus der Rueckmeldung: Arche 181, P1 zahlt 10.000, P2 9.999 —
 * seit dem Prestige-Update nachgestellt am Atomium 181 (Kupfer, 5 Plaetze),
 * denn die Arche 181 ist jetzt eine Gold-Stufe mit sieben.
 * beide, bevor irgendetwas gesichert war. Frueher rechnete cipher ohne
 * Stand, als haettest du vor P1 schon gesichert, und P3 bis P5 passten
 * nicht mehr. Weil P2 mehr gezahlt hat als vorgesehen, rechnet es
 * jetzt auch leer vom jetzigen Bauwerk aus — leer heisst dann 0.
 */
const { test, expect } = require("./mit-kosten");
const { schritte, summen } = require("./plaetze");

const summe = (page, id) => page.locator(`#${id}`).getAttribute("data-value");
const sichern = (page) => schritte(page);

async function open(page, extra) {
  await page.goto("/index.html");
  await page.evaluate((extra) => {
    localStorage.setItem("cipher:state", JSON.stringify(Object.assign({
      building: "Atomium",
      level: 181,
      factor: 200,
      enabled: [true, true, true, true, true],
      taken: [true, true, false, false, false],
      slotPays: [10000, 9999, null, null, null]
    }, extra || {})));
  }, extra);
  await page.reload();
  // Ein vergebener Platz klappt den Block nicht mehr von selbst auf.
  if (await page.locator("#stand").getAttribute("open") == null) {
    await page.locator("#stand summary").click();
  }
}

test("ohne vergebenen Platz bleibt das Feld weg", async ({ page }) => {
  await page.goto("/index.html");
  await expect(page.locator("#ownIn")).toBeHidden();
});

test("ueberzahlte vergebene Plaetze: leer heisst 0, P3 bis P5 passen", async ({ page }) => {
  await open(page);
  await expect(page.locator("#ownIn")).toBeVisible();
  await expect(page.locator("#ownPaid")).toHaveAttribute("placeholder", "0");
  await expect(page.locator("#ownPaidHint")).toContainText("P2 hat mehr eingezahlt als vorgesehen");
  await expect.poll(() => sichern(page)).toEqual(
    ["vergeben", "vergeben", "+36.521", "+872", "+262"]);
  await expect.poll(() => summe(page, "lumpValue")).toBe("37655");
  await expect.poll(() => summe(page, "sumOwn")).toBe("37743");
  await expect.poll(() => summe(page, "sumExternal")).toBe("22273");
  await expect(page.locator("#warn")).toHaveText("");

  // Ausdruecklich 0 rechnet genauso.
  await page.locator("#ownPaid").fill("0");
  await expect.poll(() => sichern(page)).toEqual(
    ["vergeben", "vergeben", "+36.521", "+872", "+262"]);
});

test("die Summe beginnt bei dem, was schon drin ist", async ({ page }) => {
  await open(page);
  await page.locator("#ownPaid").fill("30.000");
  await expect.poll(() => summen(page)).toEqual(
    [null, null, "36.521", "37.393", "37.655"]);
});

test("der Stand gilt nur fuer seine Stufe", async ({ page }) => {
  await open(page);
  await page.locator("#ownPaid").fill("0");
  await expect.poll(() => sichern(page)).toContain("+36.521");
  await page.reload();
  await expect(page.locator("#ownPaid")).toHaveValue("0");

  await page.locator("#levelUp").click();
  await expect(page.locator("#ownPaid")).toHaveValue("");
});
