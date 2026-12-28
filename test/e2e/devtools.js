/**
 * Mitlesen, was Chrome in den DevTools anzeigt: Konsole, Fehler, den
 * Bereich „Issues“ und das Netzwerk. Laeuft ueber das DevTools-Protokoll,
 * weil Playwright die Issues nicht von selbst meldet.
 */

/**
 * Meldet Chrome fuer spaet geladene Bilder auch dann, wenn width und height
 * im HTML stehen. Ob wirklich etwas springt, misst devtools.spec.js selbst.
 */
const UNKRITISCH = ["LazyLoadImageIssue"];

/**
 * Vor dem Laden aufrufen. Die Liste waechst mit; leer heisst: nichts zu
 * beanstanden.
 *
 * @returns {Promise<string[]>}
 */
async function mitlesen(page) {
  const meldungen = [];
  const cdp = await page.context().newCDPSession(page);
  cdp.on("Runtime.exceptionThrown", ({ exceptionDetails: d }) =>
    meldungen.push("Fehler: " + (d.exception && d.exception.description || d.text)));
  cdp.on("Runtime.consoleAPICalled", ({ type, args }) => {
    if (["error", "warning", "assert"].includes(type)) meldungen.push("Konsole: " + args.map((a) => a.value || a.description).join(" "));
  });
  cdp.on("Log.entryAdded", ({ entry }) => {
    if (["error", "warning"].includes(entry.level)) meldungen.push("Log: " + entry.text + " " + (entry.url || ""));
  });
  cdp.on("Audits.issueAdded", ({ issue }) => {
    if (!UNKRITISCH.includes(issue.code)) meldungen.push("Issue: " + issue.code + " " + JSON.stringify(issue.details));
  });
  await Promise.all(["Runtime.enable", "Log.enable", "Audits.enable"].map((befehl) => cdp.send(befehl)));

  page.on("request", (request) => {
    const url = new URL(request.url());
    if (!["data:", "blob:"].includes(url.protocol) && url.hostname !== "localhost") meldungen.push("fremder Host: " + url.href);
  });
  page.on("response", (response) => {
    if (response.status() >= 400) meldungen.push(response.status() + ": " + response.url());
  });
  return meldungen;
}

module.exports = { mitlesen };
