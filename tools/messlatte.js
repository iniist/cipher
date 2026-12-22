/**
 * Messlatte fuer den Rechenkern: Pruefsummen ueber die Ergebnisse von calc.js
 * fuer alle Bauwerke und Stufen, festgehalten in test/messlatte.json.
 *
 *   node tools/messlatte.js            vergleichen
 *   node tools/messlatte.js --schreiben   neu festhalten, nur bei gewollter Aenderung
 *   node tools/messlatte.js --zeig The_Arc 80   die Ergebnisse einer Stufe zeigen
 *
 * Die Kosten liegen mit in der Datei, damit ein Kosten-Import die Messlatte
 * nicht verschiebt: Sie misst, wie gerechnet wird, nicht womit.
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const FILE = path.join(__dirname, "..", "test", "messlatte.json");
const BLOCK = 10;

/** Alles, was von einem Plan auf dem Bildschirm oder im Chat landet. */
function ergebnis(plan) {
  return [
    plan.rows.map((row) => [row.reward, row.contribution, row.secure, row.factor,
      [row.offered, row.taken, row.foreign, row.tooTight, row.fixed, row.outOfOrder].map(Number).join("")]),
    plan.total, plan.external, plan.ownShare, plan.ownPaid, plan.upfront, plan.upfrontOpen, plan.remainder,
    plan.foreignPlaces, plan.foreignLoose, plan.overpaid, plan.anyTooTight, plan.anyOutOfOrder
  ];
}

function anpassung(fit) {
  return [ergebnis(fit.plan), fit.factor, fit.dropped, fit.levelSlot, fit.levelExtra, fit.levelTooBig];
}

/** Die Lagen, in denen eine Stufe gerechnet wird. */
function faelle(rewards, total) {
  const [p1, p2, p3] = rewards;
  const teil = (anteil) => Math.floor(total * anteil);
  return {
    "Faktor 1,00": { factor: 100 },
    "Faktor 1,20": { factor: 120 },
    "Faktor 1,85": { factor: 185 },
    "Faktor 1,90": { factor: 190 },
    "Faktor 2,00": { factor: 200 },
    "Faktor je Platz": { factors: [200, null, 150, 100] },
    "P1 und P2 vergeben": { taken: [true, true] },
    "P2 und P5 aus": { enabled: [true, false, true, true, false, true, true] },
    "wenig eigene FP": { ownPaid: teil(0.2) },
    "zu viele eigene FP": { ownPaid: teil(0.8) },
    "P1 vergeben, eigener Stand": { taken: [true], ownPaid: teil(0.3) },
    "P1 gesnipt": { taken: [true], payments: [Math.floor(p1 * 2.5)] },
    "P1 gesnipt, aber so ausgeschrieben": { taken: [true], payments: [Math.floor(p1 * 2.5)], agreed: [true] },
    "getippter Betrag": { payments: [null, null, p3 * 3 + 1] },
    "zwei Fremde": { foreign: [p2 + 1, Math.ceil(p3 / 2)] },
    "Fremder mit genau dem Betrag von P2": { foreign: [Math.floor((p2 * 190 + 50) / 100)] },
    "P1 vergeben, Fremder legt nach": { taken: [true], foreign: [Math.floor(p1 * 1.5)] },
    "Fremder und eigener Stand": { foreign: [p1 * 2], ownPaid: teil(0.4) }
  };
}

/** Eigene FP, bei denen "Faktor anpassen" gerechnet wird, als Anteil der Kosten. */
const ANPASSEN = [0.5, 0.65, 0.9];

function rechne(Calc, id, level, total) {
  const gold = Calc.isGold(id, level);
  const rewards = Calc.rewardsFromCost(total, level, gold);
  const basis = {
    total, rewards, factor: 190, factors: [], payments: [],
    enabled: rewards.map(() => true), taken: [], ownPaid: null, foreign: []
  };
  const out = { info: Calc.levelInfo(id, level), rewards };

  for (const [name, abweichung] of Object.entries(faelle(rewards, total))) {
    const plan = Calc.buildPlan({ ...basis, ...abweichung });
    out[name] = [ergebnis(plan), Calc.chatLine(plan, "X", true, true)];
  }

  // Die Faktorsuche ist teuer; je Block genuegt eine Stufe, und die Grenzen
  // der Anteilstabelle liegen alle auf einem Blockende oder -anfang.
  if (level % BLOCK <= 1) {
    for (const anteil of ANPASSEN) {
      for (const levelt of [false, true]) {
        const options = { ...basis, ownPaid: Math.floor(total * anteil) };
        const fit = Calc.fitPlan(options, levelt);
        const name = `anpassen ${anteil}${levelt ? ", letzter levelt" : ""}`;
        out[name] = anpassung(fit);

        const pays = fit.plan.rows.map((row) => (row.offered ? row.contribution : null));
        const erster = pays.findIndex((pay) => pay != null);
        if (erster < 0) continue;
        const vergeben = {
          ...options,
          taken: pays.map((pay, index) => index === erster),
          payments: pays.map((pay, index) => (index === erster ? pay : null)),
          agreed: pays.map((pay, index) => index === erster)
        };
        const weiter = Calc.keepFit(vergeben, { ...fit, pays });
        out[name + ", danach vergeben"] = weiter && anpassung(weiter);
      }
    }
  }
  return out;
}

/** Je Bauwerk und Zehnerblock eine Pruefsumme. */
function pruefsummen(Calc, kosten) {
  const out = {};
  for (const [id, costs] of Object.entries(kosten)) {
    out[id] = [];
    for (let start = 0; start < costs.length; start += BLOCK) {
      const hash = crypto.createHash("sha256");
      costs.slice(start, start + BLOCK).forEach((total, index) => {
        hash.update(JSON.stringify(rechne(Calc, id, start + index + 1, total)));
      });
      out[id].push(hash.digest("hex").slice(0, 10));
    }
  }
  return out;
}

/** Bloecke, die nicht mehr stimmen, als lesbare Zeilen. */
function abweichungen(Calc, soll) {
  const ist = pruefsummen(Calc, soll.kosten);
  const out = [];
  for (const [id, summen] of Object.entries(soll.pruefsummen)) {
    summen.forEach((summe, block) => {
      if (summe !== ist[id][block]) out.push(`${id} Stufe ${block * BLOCK + 1} bis ${(block + 1) * BLOCK}`);
    });
  }
  return out;
}

function lesen() {
  return JSON.parse(fs.readFileSync(FILE, "utf8"));
}

/** Eine Zeile je Bauwerk, damit ein Diff lesbar bleibt. */
function schreiben(kosten, summen) {
  const block = (werte) => Object.entries(werte)
    .map(([id, liste]) => `    ${JSON.stringify(id)}: ${JSON.stringify(liste)}`).join(",\n");
  fs.writeFileSync(FILE, `{\n  "kosten": {\n${block(kosten)}\n  },\n  "pruefsummen": {\n${block(summen)}\n  }\n}\n`);
}

function main(args) {
  const Calc = require("../calc.js");
  if (args[0] === "--zeig") {
    const total = lesen().kosten[args[1]][Number(args[2]) - 1];
    process.stdout.write(JSON.stringify(rechne(Calc, args[1], Number(args[2]), total), null, 1) + "\n");
    return;
  }
  if (args[0] === "--schreiben") {
    const kosten = require("../kosten.js").costs;
    schreiben(kosten, pruefsummen(Calc, kosten));
    process.stdout.write("test/messlatte.json neu festgehalten.\n");
    return;
  }
  const fehler = abweichungen(Calc, lesen());
  process.stdout.write(fehler.length ? fehler.join("\n") + "\n" : "Keine Abweichung.\n");
  process.exitCode = fehler.length ? 1 : 0;
}

module.exports = { abweichungen, lesen, rechne };

if (require.main === module) main(process.argv.slice(2));
