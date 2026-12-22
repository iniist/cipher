/**
 * Lesbarkeit: Schrift haelt in jedem Theme mindestens 4,5:1 gegen ihren
 * Grund (WCAG AA), und kein Eingabefeld ist kleiner als 16 Pixel — darunter
 * zoomt Safari auf dem iPhone beim Antippen hinein.
 *
 * Gemessen wird ohne Zusatzpaket: Farbe samt Deckkraft der Eltern gegen die
 * uebereinandergelegten Hintergruende. Abgewaehlte Plaetze und gesperrte
 * Knoepfe duerfen blass sein, sie sind nicht bedienbar.
 */
const { test, expect } = require("./mit-kosten");

const THEMES = ["dark", "light", "contrast", "writer", "space", "forge", "night"];

async function open(page, theme) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/index.html");
  await page.evaluate((theme) => {
    localStorage.setItem("cipher:state", JSON.stringify({
      building: "The_Arc", level: 80, name: "Dani", theme, slotsOpen: true,
      taken: [true], slotsFor: "The_Arc:80", slotFactors: [null, null, 150]
    }));
    localStorage.setItem("cipher:favorites", JSON.stringify([
      { id: "The_Arc", level: 80 }, { id: "Atomium", level: 50 }]));
    localStorage.setItem("cipher:collection", JSON.stringify([{ id: "The_Arc", text: "Dani Arche P5" }]));
  }, theme);
  await page.reload();
}

/** Alle sichtbaren Texte in `bereich`, deren Kontrast nicht reicht. */
const zuBlass = (page, bereich) => page.evaluate((bereich) => {
  const zahlen = (farbe) => {
    const teile = farbe.match(/[\d.]+/g).map(Number);
    return { rgb: teile.slice(0, 3), a: teile.length > 3 ? teile[3] : 1 };
  };
  const mischen = (oben, a, unten) => oben.map((wert, i) => wert * a + unten[i] * (1 - a));
  const hell = (rgb) => {
    const [r, g, b] = rgb.map((wert) => {
      const v = wert / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const schlecht = [];
  for (const element of document.querySelectorAll(bereich + " *")) {
    const eigenerText = Array.from(element.childNodes)
      .some((knoten) => knoten.nodeType === 3 && knoten.textContent.trim());
    if (!eigenerText || !element.getClientRects().length) continue;
    if (element.closest("tr.off, :disabled, [aria-disabled=true], .sr-only, svg, option")) continue;
    const kette = [];
    for (let e = element; e; e = e.parentElement) kette.unshift(e);
    // Verlaeufe (Schmiede-Knoepfe) lassen sich so nicht messen.
    const verlauf = kette.some((e) => !["BODY", "HTML"].includes(e.tagName) &&
      !e.matches(".panel, .picker-sheet") && getComputedStyle(e).backgroundImage !== "none");
    if (verlauf) continue;
    let grund = zahlen(getComputedStyle(document.documentElement).backgroundColor).rgb;
    let schrift = null;
    let deckkraft = 1;
    for (const e of kette) {
      const stil = getComputedStyle(e);
      deckkraft *= Number(stil.opacity);
      const flaeche = zahlen(stil.backgroundColor);
      grund = mischen(flaeche.rgb, flaeche.a, grund);
      schrift = zahlen(stil.color);
    }
    const farbe = mischen(schrift.rgb, schrift.a * deckkraft, grund);
    const [a, b] = [hell(farbe), hell(grund)].sort((x, y) => y - x);
    const kontrast = (a + 0.05) / (b + 0.05);
    if (kontrast < 4.5) {
      schlecht.push(element.textContent.trim().slice(0, 30) + " " + element.className + ": " + kontrast.toFixed(2));
    }
  }
  return schlecht;
}, bereich);

for (const theme of THEMES) {
  test(`im Theme ${theme} ist jeder Text lesbar`, async ({ page }) => {
    await open(page, theme);
    expect(await zuBlass(page, "body")).toEqual([]);
    await page.click("#buildingPick");
    expect(await zuBlass(page, "#picker")).toEqual([]);
  });
}

test("jedes Eingabefeld hat mindestens 16 Pixel Schrift", async ({ page }) => {
  await open(page, "dark");
  const kleine = () => page.evaluate(() => Array.from(document.querySelectorAll("input:not([type=checkbox])"))
    .filter((input) => parseFloat(getComputedStyle(input).fontSize) < 16)
    .map((input) => input.id || input.getAttribute("aria-label")));
  expect(await kleine()).toEqual([]);
  await page.locator("#rows .pay-btn").first().click();
  expect(await kleine()).toEqual([]);
  // Ohne Kosten fragt cipher nach den Gesamt-FP, auch dieses Feld zaehlt.
  await page.goto("/#lg=The_Arc&stufe=501");
  await expect(page.locator("#inputTotal")).toBeVisible();
  expect(await kleine()).toEqual([]);
});
