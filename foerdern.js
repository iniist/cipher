/*!
 * cipher — Skript fuer "Foerdern erklaert" (foerdern.html)
 *
 * Markiert in der Sprungleiste den Abschnitt, der gerade gelesen wird.
 * Ohne dieses Skript klebt und springt die Leiste genauso, es fehlt nur die
 * Markierung. Keine Anfragen, kein Speicher.
 */
(function (window, document) {
  "use strict";

  var bar = document.querySelector(".jump");
  var links = Array.prototype.slice.call(bar.querySelectorAll("a"));
  var sections = links.map(function (link) {
    return document.getElementById(link.getAttribute("href").slice(1));
  });
  var pending = false;

  function update() {
    pending = false;
    // Gelesen wird, was das obere Drittel unter der Leiste erreicht hat.
    var line = bar.offsetHeight + window.innerHeight * 0.3;
    var current = 0;
    sections.forEach(function (section, index) {
      if (section.getBoundingClientRect().top <= line) current = index;
    });
    // Ganz unten ist es der letzte, auch wenn er kuerzer ist als der Schirm.
    var end = document.documentElement.scrollHeight - window.innerHeight;
    if (end > 0 && window.scrollY >= end - 2) current = sections.length - 1;
    links.forEach(function (link, index) {
      if (index === current) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    });
  }

  function request() {
    if (pending) return;
    pending = true;
    window.requestAnimationFrame(update);
  }

  window.addEventListener("scroll", request, { passive: true });
  window.addEventListener("resize", request);
  update();
})(window, document);
