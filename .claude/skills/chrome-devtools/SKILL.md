---
name: chrome-devtools
description: cipher im echten Chrome untersuchen – Konsole und CSP-Fehler, Netzwerk, Layoutsprünge, Ladezeit, Barrierefreiheit (Lighthouse), Handy-Ansicht, Screenshots. Nutzen, wenn eine Änderung an der Oberfläche im Browser geprüft, ein Anzeige- oder Ladefehler gesucht oder die Seite gemessen werden soll. Ersetzt keine Tests.
---

# Chrome DevTools für cipher

Das Werkzeug ist `chrome-devtools-mcp` von Google, benutzt als Kommandozeile
über `npx`. Es kommt nicht in `package.json`: cipher bleibt ohne neue
Abhängigkeit.

## Starten

Jeder Bash-Aufruf ist eine neue Shell, darum diesen Block jeweils voranstellen:

```bash
export CHROME_DEVTOOLS_MCP_NO_USAGE_STATISTICS=1 CHROME_DEVTOOLS_MCP_NO_UPDATE_CHECKS=1
cdt() { npx -y -p chrome-devtools-mcp@1.17.0 chrome-devtools "$@"; }
```

Die erste Variable schaltet die Nutzungsstatistik an Google ab,
`--no-performance-crux` die Abfrage der Adresse bei Google. Beides nicht
weglassen.

Einmal je Sitzung Server und Browser starten:

```bash
node tools/serve.js 4188 >/dev/null 2>&1 & echo $! > /tmp/cipher-serve.pid
CHROME=/opt/pw-browsers/chromium   # Cloud-Container; fehlt er, nimmt das Werkzeug das installierte Chrome
if [ -e "$CHROME" ]; then set -- --executablePath "$CHROME" --chromeArg=--no-sandbox; else set --; fi
cdt start --no-performance-crux "$@"
cdt new_page http://localhost:4188/index.html   # nennt die Seitennummer, hier 2
cdt emulate 2 --viewport "380x800x2,mobile,touch"
```

Immer über `tools/serve.js`, nie als Datei: Nur so gelten die Header aus
`netlify.toml`, also auch die CSP. Port 4173 gehört den Playwright-Tests.

Am Ende: `cdt stop; kill $(cat /tmp/cipher-serve.pid)`

## Prüfen

| Frage | Aufruf |
|---|---|
| Fehler, CSP-Verstöße? | `cdt list_console_messages 2` |
| Anfragen an Dritte? Es darf keine geben. | `cdt list_network_requests 2` |
| Was liest ein Screenreader? | `cdt take_snapshot 2` (liefert auch die `uid` zum Klicken) |
| Bedienen | `cdt click 2 <uid>`, `cdt fill 2 <uid> 80` |
| Warum sieht das Element so aus? | `cdt get_css_styles 2 <uid>` |
| Wie sieht es aus? | `cdt take_screenshot 2 --filePath <Scratchpad>/bild.png` |
| Barrierefreiheit, SEO | `cdt lighthouse_audit 2 --mode navigation --device mobile --outputDirPath <Scratchpad>` |
| Ladezeit, Layoutsprünge | erst `cdt emulate 2 --viewport "380x800x2,mobile,touch" --networkConditions "Slow 4G" --cpuThrottlingRate 4`, dann `cdt performance_start_trace 2 --reload true --autoStop true` |

`emulate` ersetzt immer alle Einstellungen: Viewport jedes Mal mitgeben.
Alles Weitere: `cdt --help` und `cdt <befehl> --help`.

Einen Stand vorgeben, etwa Favoriten, dann neu laden:

```bash
cdt evaluate_script '() => localStorage.setItem("cipher:favorites", JSON.stringify([{ id: "The_Arc", level: 80 }]))' --pageId 2
cdt navigate_page 2 --type reload
```

## Fallen

- Lighthouse meldet `robots.txt`, `llms.txt` und `ard.json` als fehlerhaft und
  schreibt dazu CSP-Fehler in die Konsole. Das ist kein Mangel: Es will die
  Dateien aus der Seite heraus laden, und `connect-src 'none'` verbietet das.
- Berichte, Screenshots und Traces ins Scratchpad, nie ins Repo: Netlify
  veröffentlicht das ganze Verzeichnis.
- Ein Fund hier ist noch kein Test. Zu jedem behobenen Fehler gehört einer
  in `test/`, und geprüft wird weiter mit `npm run test:unit` und
  `npm run test:e2e`.
