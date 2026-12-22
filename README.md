# cipher

**Förderrechner für Legendäre Bauwerke in *Forge of Empires*** —
live unter <https://foe-foerderrechner.com/>.

cipher rechnet aus, wie viele FP du vorab einzahlen musst, damit dir niemand
die Mäzen-Plätze wegschnappt, und schreibt die Zeile für den Förderchat gleich
mit. Eine statische Seite, komplett im Browser: kein Konto, keine Cookies,
keine Tracker.

> **Kein offizielles Angebot.** cipher ist ein inoffizielles Fan-Projekt und
> steht in keiner Verbindung zur InnoGames GmbH. „Forge of Empires“ sowie alle
> zugehörigen Bezeichnungen und Logos sind Marken der InnoGames GmbH.
> Alle Angaben ohne Gewähr — im Zweifel gilt das Spiel.

Eine bebilderte Vorstellung aller Funktionen steht unter
[`/rundgang`](https://foe-foerderrechner.com/rundgang).

## Funktionen

- **Förderplan** für P1–P5, auf Gold-Stufen P1–P7: Belohnung, Kosten für den Förderer und was du
  vorher sichern musst — als Schritt je Platz und darunter (Σ) als laufender
  Stand deiner FP im Bauwerk, also wie viel insgesamt von dir drin sein muss.
- **Plätze angeboten, vergeben oder selbst gezahlt** — ein Tipp aufs Häkchen
  schaltet weiter; ein anderes Bauwerk oder eine andere Stufe beginnt wieder
  mit allen Plätzen angeboten, ein „Rückgängig“ holt die Einträge von eben
  zurück, bis man es wegtippt oder die nächste Zeile kopiert. Für Förderung in Runden lässt sich eintragen,
  wie viele FP schon von dir im Bauwerk liegen.
- **FP von anderen** — Fremdeinzahler und Sniper, ein Betrag je Person. cipher
  setzt jeden auf den Platz, den er mit seinem Betrag behält, wenn die Gilde
  wie geplant einzahlt, und schreibt diese Plätze nicht mehr aus.
- **Überzahlt? Faktor anpassen** — wer mehr drin hat als nötig, bekommt den
  höchsten gemeinsamen Faktor (bis zum eingestellten), bei dem alle offenen
  Plätze noch sicher passen. Es bleibt mindestens 1 FP zum Leveln, oder auf
  Wunsch schließt P5 die Stufe ab; den Rest teilen sich dann alle Plätze nach
  ihrer Belohnung, keiner über den eingestellten Faktor. Passt selbst 1,00 nicht,
  fallen P5, dann P4 usw. weg. Sobald ein Platz vergeben ist, gelten die
  ausgeschriebenen Preise weiter; neu gesucht wird erst, wenn sich am Stand
  etwas ändert.
- **Arche-Faktor 1,00–2,00**, getrennt für Kupfer- und Gold-Stufen, auf Wunsch je Platz eigens als Faktor oder als
  tatsächlich gezahlter Betrag, auch direkt in der Tabelle.
- **Faktoren der Gilde** im Menü: Kupfer und Gold nebeneinander, je Welt,
  einstellbar egal welche Stufe gerade offen ist — dieselben Werte wie das
  Faktor-Feld im Rechner.
- **Chat-Zeile** mit oder ohne FP-Beträge, Bauwerk als vollem Namen, Kürzel
  oder eigenem Kürzel; eine **Sammlung** fasst Zeilen mehrerer Bauwerke zu
  einer Nachricht zusammen.
- **Favoriten**, die beim Leveln mitwandern (ein Link aus den
  Bauwerkstabellen verstellt sie nicht), und eigener Stand für jede der
  **24 deutschen Welten**.
- Stufe wahlweise als aktuelle oder als geförderte Stufe lesbar.
- Sieben Darstellungen inklusive Kontrastmodus, Schrift überall mit mindestens
  4,5:1 Kontrast (`test/e2e/kontrast.spec.js`), vollständig per Tastatur und
  Screenreader bedienbar, eigenes Layout für Telefone im Querformat.
- Als App installierbar (Web-App-Manifest; bewusst ohne Service Worker, damit
  niemand auf einem alten Datensatz hängen bleibt).

## Wie es rechnet

Ein Platz ist **sicher**, sobald höchstens noch das Doppelte seiner Einzahlung
offen ist — dann reicht der Rest für kein höheres Gegengebot mehr. cipher geht
die Plätze von P1 abwärts durch, bestimmt für jeden diesen Schwellwert und
summiert, was du dafür vorstrecken musst. Was am Ende übrig bleibt, zahlst du
selbst ein und levelst damit.

- **Seit dem Prestige-Update (5.11.2026)** bekommen die Mäzene einen festen
  Anteil der Stufenkosten: 25 % (Stufe 1–9), 30 % (10–39), 40 % (40–69),
  25 % (70–100), 15 % (101–200), 10 %, 7 %, ab 401 5 %. Der Topf geht im
  Verhältnis der alten Kette 1 : ½ : ⅙ : 1⁄24 : 1⁄120 (Gold dazu 1⁄720,
  1⁄5040) auf die Plätze, jeder Platz einzeln kaufmännisch auf ganze FP
  gerundet; 1 und 3 FP zeigt das Spiel als 2 und 4. Geprüft an Ablesungen aus dem Spiel,
  siehe `test/prestige.test.js`.
- **Gold-Kategorie**: 21 Bauwerke ab Stufe 101, mit 7 Plätzen und eigenem
  Faktor (Gold-Mäzen-Bonus, Vorgabe 1,00). Alle anderen enden bei Stufe 200.
- **Gesamtkosten** je Stufe stehen in `kosten.js`, erzeugt von
  `tools/import-inno.js` aus dem Forge of Empires Wiki von InnoGames
  (de.wiki.forgeofempires.com). Das Werkzeug prüft jede Tabelle gegen die
  Gesamtsummen aus Artikel 7009 und gegen Ablesungen aus dem Spiel, bevor es
  schreibt. Gold-Bauwerke reichen bis Stufe 500, die übrigen bis 200; darüber
  fragt cipher nach den Gesamt-FP aus dem Förderfenster. Ein eigener Eintrag
  (`cipher:costs`) geht immer vor.
- Einzahlung: `floor((Belohnung × Faktor + 50) / 100)`.
- Fremdeinzahlungen: Von P1 abwärts bekommt die größte noch offene den
  Platz, sobald sie mindestens so viel hat, wie die Gilde dort zahlen würde
  (bei Gleichstand behält ihn, wer früher eingezahlt hat). Einen Platz, den
  du nicht anbietest, nimmt jede. Abgesichert werden sie nicht: wer sie
  überbietet, schiebt nur sie nach unten, nie einen bezahlten Gildenplatz.

Der Rechenkern steckt in [`calc.js`](./calc.js): reine Funktionen, ohne DOM
und Speicherzugriff, vollständig getestet.

## Datenschutz

- Keine Anfragen an Dritte: Schrift, Icons und Skripte liegen im Repo.
  `connect-src 'none'` in der CSP verbietet jede fetch-/XHR-/Beacon-Anfrage,
  ein Browsertest schlägt bei jeder fremden Anfrage an.
- Gespeichert wird nur im `localStorage` unter `cipher:…`; die
  Datenschutzseite hat einen Knopf, der alles löscht.
- Beim Hoster läuft Netlify Web Analytics (serverseitig aus den Logfiles, kein
  Skript, kein Cookie). Real User Metrics ist bewusst aus.

## Entwicklung

Kein Build-Schritt — das Wurzelverzeichnis ist die Website.

```bash
npm install                        # nur für die Tests nötig
npx playwright install chromium    # einmalig, für die Browsertests
npm run serve                      # http://localhost:4173
npm run test:unit                  # Rechenkern und Datensatz (node:test)
npm run test:e2e                   # Browsertests (Playwright, Desktop + Mobil)
npm test                           # beides
```

`tools/serve.js` liefert dieselben Header und Weiterleitungen aus wie
`netlify.toml`, die Browsertests laufen also gegen die Produktions-CSP.
In CI (`.github/workflows/tests.yml`) laufen die Einheitentests bei jedem Push,
die Browsertests bei Pull Requests und auf `main`.

```
index.html          Die Anwendung
app.js              Oberfläche: DOM, Ereignisse, Easter Eggs
calc.js             Rechenkern, reine Funktionen
data.js             Datensatz der Legendären Bauwerke (generiert)
abbr.js             Kürzel je Bauwerk (von Hand gepflegt)
styles.css          Darstellung, sieben Themes über data-theme
rundgang.*          Vorstellungsseite; Bilder in bilder/ via tools/screenshots.js
arche.html, …       Bauwerksseiten mit allen Stufen (erzeugt, tools/build-pages.js)
lg.css              Darstellung der Bauwerksseiten
foerdern.*          Fördern erklärt: Grundlagen, Faktor, Sichern, Bedienung (Farben aus lg.css)
sitemap.xml         Erzeugt von tools/sitemap.js, lastmod aus Git
<32 Hex>.txt        IndexNow-Schlüssel (tools/indexnow.js)
umzug.*             Bringt den Speicher von der alten Adresse cipher-calc.netlify.app mit; app.js fragt vor dem Übernehmen nach
impressum.html, datenschutz.html, legal.js, 404.html
netlify.toml        Header (CSP, HSTS), Caching, Weiterleitungen
tools/              Server, Import, Bild- und Messskripte (nicht ausgeliefert)
test/               Einheitentests und Browsertests (nicht ausgeliefert)
```

`tools/` und `test/` liegen zwar im Deploy, `netlify.toml` beantwortet sie aber
mit 404. Die Regeln brauchen `force = true`, sonst greift Netlify bei
existierenden Dateien nicht ein.

## Suchmaschinen

- **Bauwerksseiten** (`/arche`, `/atomium`, `/saatgut-tresor`, die drei
  Saturn-VI-Tore) zeigen Kosten und Mäzenplätze aller Stufen, gerechnet mit
  `calc.js`. Jede Stufe verlinkt per `/#lg=<id>&stufe=<n>` in den Rechner.
  Sie entstehen aus `data.js`: `npm run pages` erzeugt sie und die Sitemap
  neu; `test/pages.test.js` schlägt an, wenn sie nicht mehr passen. Ein
  weiteres Bauwerk braucht nur einen Eintrag in `PAGES` in
  `tools/build-pages.js` und einen Link in `index.html`.
- **Nach jedem Push auf main** (`.github/workflows/suchmaschinen.yml`) zieht
  `tools/sitemap.js` lastmod nach, und `tools/indexnow.js` meldet die
  geänderten Seiten per IndexNow, sobald Netlify sie ausliefert.

## Datensatz erneuern

`data.js` wird aus dem [Forge of Empires Wiki](https://forgeofempires.fandom.com/de/wiki/)
erzeugt, nicht von Hand gepflegt.

- **Per GitHub Actions:** Workflow „Datensatz importieren“ von Hand starten —
  er importiert, baut `data.js`, lässt die Tests laufen und öffnet einen Pull
  Request.
- **Lokal:** `npm run import`, danach `npm run test:unit`.

Bauwerke oder Formeln, die der Import nicht liefert, übernimmt
`tools/build-data.js` aus der bestehenden `data.js` und meldet sie. Ein neues
Bauwerk braucht einen Eintrag in `abbr.js` — `test/abbr.test.js` schlägt sonst
an. Widersprüchliche oder aus der Kurve fallende Wiki-Werte werden als
`source: "x"` markiert; die Anwendung weist darauf hin.

## Lizenz

Quellcode: [MIT](./LICENSE). Abweichend lizenziert (Details in
[NOTICE.md](./NOTICE.md)):

- Datensatz (`data.js`): [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/deed.de),
  abgeleitet aus dem Forge of Empires Wiki.
- Schrift (`fonts/`): SIL Open Font License 1.1, siehe `fonts/LICENSE-Barlow.txt`.
