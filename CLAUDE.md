# cipher — Hinweise für die Arbeit am Code

Förderrechner für Forge of Empires, täglich in Benutzung. Ein falscher Betrag
kostet Spieler echte FP: Richtig rechnen geht vor allem anderen. Was cipher
kann und wie es rechnet, steht in der README.

## Kommentare und README

- Kommentare sagen **warum**, nicht was der Code tut, und in höchstens drei
  Sätzen. Was der Name schon sagt, braucht keinen.
- **Keine Geschichte** im Code („früher“, „bisher“, „jetzt neu“). Wie es dazu
  kam, gehört in den Pull Request.
- Behalten: Spielregeln mit Quelle, abgelesene Werte, Browser-Eigenheiten,
  Fallen. Wer sie kürzt, darf das Warum nicht verlieren.
- Die README beschreibt den Stand. Sätze ersetzen, nicht anhängen.

## Vor jeder Änderung

- Zuerst prüfen, ob etwas **wegfallen** kann: ungenutzte Funktionen, Regeln
  und Texte gleich mit entfernen.
- Kein Umbau nebenbei. Aufräumen und Verhalten ändern sind getrennte Pull
  Requests.
- Keine neuen Abhängigkeiten, kein Build-Schritt, keine Anfragen an Dritte.

## Aufbau

- `calc.js` rechnet, ohne DOM und Speicher. `app.js` ist die Oberfläche.
- `kosten.js`, `data.js` und die Bauwerksseiten (`arche.html` …) sind erzeugt,
  nie von Hand ändern.
- Kommentare in JS und CSS ohne Umlaute (ae, oe, ue), sichtbare Texte mit.

## Fallen

- Das Inline-Skript in den HTML-Dateien ist per Hash in der CSP
  (`netlify.toml`) freigegeben. Ändert es sich, muss der Hash mit.
- Die FAQ in `index.html` steht zweimal, sichtbar und im JSON-LD.
- Was im Speicher liegt, kann alt oder kaputt sein: immer über `read()` und
  die `normalise…`-Funktionen lesen. Neue Felder in `WORLD_FIELDS` und der
  Datenschutzerklärung nachtragen, neue Schlüssel auch in `legal.js`.
- Eingabefelder brauchen mindestens 16 px Schrift, sonst zoomt das iPhone.

## Prüfen

- `npm run test:unit`, dann `npm run test:e2e`. Desktop und Mobil zugleich
  läuft nur, was dort verschieden sein kann (Listen in `playwright.config.js`).
- `@webkit` bekommt nur, was in Safari anders sein kann. Diese Auswahl läuft in
  CI (`npm run test:webkit`) und bleibt klein.
- Im Test auf einen Zustand warten, nie auf eine feste Zeit. Ausnahme: Es soll
  belegt werden, dass etwas **nicht** passiert.
- Zu jedem Fehler ein Test, der ohne die Korrektur fehlschlägt.
- `test/messlatte.test.js` prüft jeden Betrag aller Bauwerke und Stufen gegen
  den festgehaltenen Stand. Nur bei gewollter Änderung neu festhalten
  (`node tools/messlatte.js --schreiben`) und im Pull Request begründen.
- Die Messlatte sieht nur `calc.js`. Ändert sich die Oberfläche, alte und neue
  Fassung im Browser mit denselben Eingaben vergleichen.
- Jede Änderung über einen eigenen Pull Request auf `main`, der Problem,
  Lösung und Tests nennt. `main` geht sofort live.
