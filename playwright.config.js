// Browsertests gegen die ausgelieferten Dateien, so wie sie ein Gast bekommt.
const { defineConfig, devices } = require("@playwright/test");

const PORT = 4173;

// Zweimal, am Rechner und am Telefon, laeuft nur, was dort verschieden sein
// kann: Aufbau, Beruehrung, Blaetter. Alles andere laeuft einmal. Eine neue
// Datei laeuft auf beiden, bis sie hier steht.
const dateien = (...namen) => namen.map((name) => `**/${name}.spec.js`);

/** Texte, Kopfzeilen, Suchmaschinen, Tastatur. */
const NUR_RECHNER = dateien("headers", "keyboard", "kontakt", "lg-seiten", "privacy", "seo-rechner", "seo-site", "umzug");

/** Rechnen und Merken. Am Telefon, weil dort der Platz am engsten ist. */
const NUR_TELEFON = dateien("abbr-toggle", "collection", "easter-eggs", "factor", "fit", "foreign", "gilden-faktoren",
  "kosten", "level-mode", "own-paid", "secure-mode", "short-names", "undo", "worlds");

module.exports = defineConfig({
  testDir: "./test/e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  // Keine Wiederholung, auch nicht auf CI: ein flackernder Test soll rot
  // werden und auffallen, nicht im zweiten Anlauf still durchgehen.
  retries: 0,
  // Der HTML-Bericht traegt die Aufzeichnung jedes Fehlschlags.
  reporter: process.env.CI ? [["line"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure"
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] }, testIgnore: NUR_TELEFON },
    { name: "mobile", use: { ...devices["Pixel 5"] }, testIgnore: NUR_RECHNER },
    // Die Technik von Safari. Nur Tests mit @webkit: Kernablaeufe und das,
    // worin Safari abweicht (Zwischenablage, Dateien, Verlauf, Speicher).
    { name: "webkit", use: { ...devices["iPhone 15"] }, grep: /@webkit/ }
  ],
  webServer: {
    command: `node tools/serve.js ${PORT}`,
    url: `http://localhost:${PORT}/index.html`,
    reuseExistingServer: !process.env.CI,
    stdout: "ignore"
  }
});
