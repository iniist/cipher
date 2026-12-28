/*!
 * cipher — Skript für Kontakt, Impressum und Datenschutz
 *
 * Bedient den Themenwechsler (mit demselben Speicherschlüssel wie die
 * Anwendung) und, sofern vorhanden, die Knöpfe zum Löschen aller lokal
 * gemerkten Daten und zum Kopieren der Mailadresse.
 */
(function (window, document) {
  "use strict";

  var STATE_KEY = "cipher:state";
  var CIPHER_KEYS = ["cipher:state", "cipher:favorites", "cipher:totals", "cipher:costs", "cipher:p1",
                     "cipher:collection", "cipher:shorts", "cipher:world", "cipher:snipe"];
  /** Rest des eingestellten Arche-Snipers, nur im sessionStorage. */
  var SESSION_KEYS = ["cipher:snipe:ziel"];
  /** Jede weitere Spielwelt legt ihren Teil unter diesem Anfang ab. */
  var WORLD_PREFIX = "cipher:w:";
  var LEGACY_KEYS = ["lgr-state", "lgr-t", "lgr-p1"];
  var THEMES = ["light", "dark", "contrast", "writer", "space", "forge", "night"];

  /**
   * Die Browserfarbe (meta theme-color) an das Theme angleichen. Als
   * installierte App faerbt Android damit Status- und Navigationsleiste;
   * stuende dort fest das Blau der Blaupause, liefe bei jedem anderen Theme
   * ein blauer Balken ueber und unter der Seite. Genommen wird --bg des
   * gerade gesetzten Themes, damit die Farben nur an einer Stelle stehen.
   */
  function syncThemeColor() {
    var color = window.getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
    if (!color) return;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "theme-color";
      document.head.appendChild(meta);
    }
    meta.setAttribute("content", color);
  }

  /** Das Theme anzeigen. */
  function showTheme(theme) {
    if (THEMES.indexOf(theme) < 0) return;
    document.documentElement.dataset.theme = theme;
    syncThemeColor();
    document.querySelectorAll(".modes button").forEach(function (button) {
      button.setAttribute("aria-pressed", String(button.dataset.mode === theme));
    });
  }

  /**
   * Den Wechsel als Vorhang zeigen: die neue Seite senkt sich mit weicher
   * Kante von oben ueber die alte. Die View Transitions API fotografiert
   * dafuer die alte Seite, `apply` stellt die neue ein, das Absenken macht
   * CSS (siehe "Themenwechsel" in styles.css). Ohne die API, bei reduzierter
   * Bewegung oder ohne Anlass (`animate` falsch) wird sofort umgeschaltet.
   */
  function revealTheme(apply, animate) {
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!document.startViewTransition || reduce || !animate) {
      apply();
      return;
    }
    document.startViewTransition(apply);
  }

  /**
   * Das Theme anzeigen und merken. Gespeichert wird nur auf Klick: beim
   * Laden das Standard-Theme zurueckzuschreiben legte `cipher:state` schon
   * an, wenn jemand nur die Datenschutzerklaerung lesen wollte — und genau
   * die begruendet die Speicherung damit, dass sie gewuenscht ist.
   */
  function chooseTheme(theme) {
    if (THEMES.indexOf(theme) < 0) return;
    var changed = theme !== document.documentElement.dataset.theme;
    revealTheme(function () { showTheme(theme); }, changed);
    try {
      var state = JSON.parse(window.localStorage.getItem(STATE_KEY) || "{}");
      state.theme = theme;
      window.localStorage.setItem(STATE_KEY, JSON.stringify(state));
    } catch (error) { /* Speicher gesperrt — dann gilt das Theme nur hier. */ }
  }

  var modes = document.querySelector(".modes");
  if (modes) {
    modes.addEventListener("click", function (event) {
      var button = event.target.closest("button");
      if (button) chooseTheme(button.dataset.mode);
    });
    showTheme(document.documentElement.dataset.theme || "dark");
  }

  var copyButton = document.getElementById("mailCopy");
  if (copyButton) {
    copyButton.addEventListener("click", function () {
      var address = document.getElementById("mailAddress");
      var status = document.getElementById("mailStatus");
      function done() { status.textContent = "Adresse kopiert."; }
      // Ohne Zugriff auf die Zwischenablage wenigstens markieren.
      function select() {
        window.getSelection().selectAllChildren(address);
        status.textContent = "Kopieren ging nicht. Die Adresse ist markiert, du kannst sie von Hand kopieren.";
      }
      if (navigator.clipboard) navigator.clipboard.writeText(address.textContent).then(done, select);
      else select();
    });
  }

  var wipeButton = document.getElementById("wipe");
  if (wipeButton) {
    wipeButton.addEventListener("click", function () {
      var removed = 0;
      var worldKeys = [];
      try {
        worldKeys = Object.keys(window.localStorage).filter(function (key) {
          return key.indexOf(WORLD_PREFIX) === 0;
        });
      } catch (error) { /* Speicher gesperrt — dann gibt es nichts zu finden. */ }
      CIPHER_KEYS.concat(LEGACY_KEYS, worldKeys).forEach(function (key) {
        try {
          if (window.localStorage.getItem(key) !== null) removed += 1;
          window.localStorage.removeItem(key);
        } catch (error) { /* nichts zu tun */ }
      });
      SESSION_KEYS.forEach(function (key) {
        try {
          if (window.sessionStorage.getItem(key) !== null) removed += 1;
          window.sessionStorage.removeItem(key);
        } catch (error) { /* nichts zu tun */ }
      });
      document.getElementById("wipeResult").textContent = removed
        ? "Erledigt: " + removed + " Eintrag" + (removed === 1 ? "" : "e") + " gelöscht."
        : "Es war nichts gespeichert.";
    });
  }
})(window, document);
