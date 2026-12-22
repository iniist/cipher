/**
 * Der Rechenkern gegen die Messlatte: alle Bauwerke, alle Stufen, viele Lagen.
 *
 * Schlaegt das an, rechnet cipher irgendwo anders als vorher. War das nicht
 * gewollt, ist es ein Fehler. War es gewollt, haelt
 * "node tools/messlatte.js --schreiben" den neuen Stand fest, und der Pull
 * Request nennt, welche Betraege sich warum aendern.
 */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const Calc = require("../calc.js");
const Messlatte = require("../tools/messlatte.js");

test("die Messlatte deckt jede Stufe ab", () => {
  const { kosten, pruefsummen } = Messlatte.lesen();
  assert.equal(Object.keys(kosten).length, 49);
  assert.deepEqual(Object.keys(pruefsummen), Object.keys(kosten));
  for (const [id, costs] of Object.entries(kosten)) {
    assert.equal(costs.length, Calc.hasGold(id) ? 500 : 200, id);
    assert.equal(pruefsummen[id].length, costs.length / 10, id);
  }
});

test("jeder Betrag ist derselbe wie festgehalten", () => {
  assert.deepEqual(Messlatte.abweichungen(Calc, Messlatte.lesen()), []);
});
