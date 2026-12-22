/**
 * Ein kleiner eigener Datensatz fuer die Browsertests zum Leerzustand: ein
 * paar echte Bauwerke und eines ohne Kosten. So haengen sie nicht an einer
 * zufaelligen Luecke im echten Datensatz.
 */
const DATA = require("../../data.js");

/** Schluessel des absichtlich leeren Bauwerks. */
const OHNE_DATEN = "Leeres_Bauwerk";

/** Echte Bauwerke, die mitkommen; das erste ist die Voreinstellung der Seite. */
const ECHTE = ["The_Arc", "Observatory", "Notre_Dame"];

function testDaten() {
  const buildings = ECHTE.map((id) => {
    const { name, era } = DATA.buildings.find((building) => building.id === id);
    return { id, name, era };
  });
  buildings.push({ id: OHNE_DATEN, name: "Leeres Bauwerk", era: "Ohne Daten" });
  return { generated: DATA.generated, buildings };
}

/** ./data.js ersetzen. Vor dem Laden der Seite aufrufen. */
async function mitTestdaten(page) {
  await page.route("**/data.js", (route) => route.fulfill({
    status: 200,
    contentType: "text/javascript; charset=utf-8",
    body: `self.CIPHER_DATA = ${JSON.stringify(testDaten())};`
  }));
}

module.exports = { mitTestdaten, OHNE_DATEN };
