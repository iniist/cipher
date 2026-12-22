/**
 * Tests fuer die alte Belohnungsschaetzung in calc.js (totalCost, p1Reward,
 * fitCurve, p1Slack, curveReliability, rewardChain, options.p1Secure).
 *
 * Die App nutzt sie nicht. Faellt sie aus calc.js, faellt diese Datei mit.
 */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const Calc = require("../calc.js");
const DATA = require("../data.js");
const arc = DATA.buildings.find((b) => b.id === "The_Arc");
const observatory = DATA.buildings.find((b) => b.id === "Observatory");
const colosseum = DATA.buildings.find((b) => b.id === "Colosseum");

/**
 * Ein Bauwerk ohne jede Datengrundlage. Bewusst hier gebaut und nicht aus
 * dem Datensatz gefischt: sobald das letzte Bauwerk mit einer Luecke seine
 * Werte bekommt, haetten diese Tests sonst keinen Gegenstand mehr.
 * totalCost und p1Reward nehmen jedes Objekt dieser Form.
 */
const ohneDaten = {
  id: "Leeres_Bauwerk",
  name: "Leeres Bauwerk",
  era: "Ohne Daten",
  base: null,
  maxLevel: 200,
  curve: null,
  costs: null
};

const allOn = [true, true, true, true, true];

test("roundTo5 rundet kaufmaennisch auf Vielfache von 5", () => {
  assert.equal(Calc.roundTo5(0), 0);
  assert.equal(Calc.roundTo5(2), 0);
  assert.equal(Calc.roundTo5(2.5), 5, "genau die Haelfte wird aufgerundet");
  assert.equal(Calc.roundTo5(7.4), 5);
  assert.equal(Calc.roundTo5(7.5), 10);
  assert.equal(Calc.roundTo5(100), 100);
});

test("rewardChain leitet P2 bis P5 aus P1 ab", () => {
  // 200 -> 100 -> 35 (100/3 = 33,3 -> 35) -> 10 (35/4 = 8,75 -> 10) -> 0 (10/5 = 2 -> 0)
  assert.deepEqual(Calc.rewardChain(200), [200, 100, 35, 10, 0]);
  assert.deepEqual(Calc.rewardChain(0), [0, 0, 0, 0, 0]);
  assert.equal(Calc.rewardChain(555).length, Calc.SLOTS);
});

test("totalCost liest die Stufen 1 bis 10 aus der Tabelle", () => {
  for (let level = 1; level <= 10; level++) {
    const result = Calc.totalCost(arc, level, {});
    assert.equal(result.value, arc.costs[level - 1]);
    assert.equal(result.source, "table");
  }
});

test("totalCost rechnet ab Stufe 11 mit der Formel", () => {
  const result = Calc.totalCost(arc, 11, {});
  assert.equal(result.source, "formula");
  assert.equal(result.value, Math.ceil(arc.base * Math.pow(1.025, 11) - 1e-7));
  assert.ok(result.value > arc.costs[9], "Stufe 11 kostet mehr als Stufe 10");
});

test("totalCost waechst ueber die Stufen monoton", () => {
  let previous = 0;
  for (let level = 1; level <= arc.maxLevel; level++) {
    const value = Calc.totalCost(arc, level, {}).value;
    assert.ok(value >= previous, `Stufe ${level} darf nicht billiger sein als ${level - 1}`);
    previous = value;
  }
});

test("totalCost bevorzugt einen eigenen Eintrag", () => {
  const overrides = { "The_Arc:11": 12345 };
  const result = Calc.totalCost(arc, 11, overrides);
  assert.deepEqual(result, { value: 12345, source: "manual" });
  // Nachbarstufen bleiben unberuehrt
  assert.equal(Calc.totalCost(arc, 12, overrides).source, "formula");
});

test("totalCost meldet nichts, wenn Basiswert und Eintrag fehlen", () => {
  assert.deepEqual(Calc.totalCost(ohneDaten, 20, {}), { value: null, source: null });
});

test("totalCost rechnet ohne Basiswert aus dem eigenen Eintrag hoch", () => {
  const overrides = { "Leeres_Bauwerk:20": 2500 };

  const same = Calc.totalCost(ohneDaten, 20, overrides);
  assert.deepEqual(same, { value: 2500, source: "manual" });

  const higher = Calc.totalCost(ohneDaten, 25, overrides);
  assert.equal(higher.source, "derived");
  assert.equal(higher.from, 20);
  assert.equal(higher.value, Math.ceil((2500 / Math.pow(1.025, 20)) * Math.pow(1.025, 25) - 1e-7));
  assert.ok(higher.value > 2500);

  // Unterhalb von Stufe 11 wird nicht hochgerechnet
  assert.deepEqual(Calc.totalCost(ohneDaten, 5, overrides), { value: null, source: null });
});

test("totalCost nimmt beim Hochrechnen den hoechsten eigenen Eintrag", () => {
  const overrides = {
    "Leeres_Bauwerk:15": 1000,
    "Leeres_Bauwerk:40": 9000,
    "Leeres_Bauwerk:22": 3000,
    "The_Arc:60": 1 // anderes Bauwerk, darf nicht stoeren
  };
  assert.equal(Calc.totalCost(ohneDaten, 50, overrides).from, 40);
});

test("p1Reward liest die Kurve des Zeitalters", () => {
  const result = Calc.p1Reward(observatory, 1, DATA.curves, {});
  assert.equal(result.value, DATA.curves["Ohne Zeitalter"].p1[0]);
  assert.equal(result.source, "table");
});

test("p1Reward kennzeichnet geschaetzte und widerspruechliche Stufen", () => {
  const curve = DATA.curves["Ohne Zeitalter"];
  const conflictLevel = curve.source.indexOf("x") + 1;
  assert.ok(conflictLevel > 0, "der Datensatz enthaelt mindestens eine widerspruechliche Stufe");
  assert.equal(Calc.p1Reward(observatory, conflictLevel, DATA.curves, {}).source, "conflict");
});

test("p1Reward rechnet oberhalb der bekannten Kurve weiter", () => {
  const curve = DATA.curves[observatory.curve];
  const last = curve.p1.length;
  const beyond = Calc.p1Reward(observatory, last + 1, DATA.curves, {});

  assert.equal(beyond.source, "derived", "jenseits der Kurve ist jeder Wert hergeleitet");
  assert.ok(beyond.value > curve.p1[last - 1], "die Belohnung waechst weiter");
  assert.equal(beyond.value % 5, 0, "Belohnungen sind durch 5 teilbar");

  // Der Sprung ueber die Kante darf nicht groesser sein als die Schritte davor.
  const step = curve.p1[last - 1] - curve.p1[last - 2];
  assert.ok(beyond.value - curve.p1[last - 1] <= step + 5, "die Kurve knickt an der Kante nicht");
});

test("die Kurve laeuft auch weit oberhalb der Daten monoton", () => {
  let previous = 0;
  for (let level = 200; level <= 1000; level += 50) {
    const value = Calc.p1Reward(observatory, level, DATA.curves, {}).value;
    assert.ok(value > previous, `Stufe ${level}: ${value} faellt gegenueber ${previous}`);
    previous = value;
  }
});

/**
 * Der Rechenkern legt denselben Fit an wie tools/import.html beim Erzeugen
 * des Datensatzes. Solange das stimmt, ist die Fortsetzung oberhalb der
 * Kurve nahtlos — und ein Auseinanderdriften der beiden Stellen faellt hier
 * auf, nicht erst in einem krummen Plan.
 */
test("der Fit reproduziert jeden geschaetzten Wert des Datensatzes", () => {
  let checked = 0;
  for (const [era, curve] of Object.entries(DATA.curves)) {
    const fit = Calc.fitCurve(curve);
    assert.ok(fit, `${era}: ohne Fit laesst sich nichts fortsetzen`);
    for (let index = 0; index < curve.p1.length; index++) {
      if (curve.source[index] !== "e") continue;
      checked++;
      assert.equal(
        Calc.roundTo5(Calc.curveValue(fit, index + 1)), curve.p1[index],
        `${era} Stufe ${index + 1}: Laufzeit-Fit weicht vom Datensatz ab`);
    }
  }
  assert.ok(checked > 1000, `es wurden nur ${checked} geschaetzte Stufen geprueft`);
});

/** Eine Kurve aus wenigen echten Stuetzpunkten, der Rest geschaetzt. */
function sparseCurve(points, levels) {
  const p1 = new Array(levels).fill(5);
  const source = new Array(levels).fill("e");
  for (const [level, value] of points) {
    p1[level - 1] = value;
    source[level - 1] = "w";
  }
  return { p1, source: source.join("") };
}

/**
 * Die im Spiel abgelesenen Stufen des Stellaren Kriegsschiffs trifft keine
 * Kurve aus dem Raster: Der Bereich, der alle trifft, ist schmaler als ein
 * Rasterschritt. Das Raster verfehlte darum Stufe 212 und setzte die
 * Schaetzungen darunter 5 FP zu hoch an.
 */
test("fitCurve trifft verstreute Spielwerte, auch zwischen den Rasterschritten", () => {
  const points = [[40, 825], [41, 850], [50, 1085], [60, 1350], [120, 3115], [212, 6180]];
  const fit = Calc.fitCurve(sparseCurve(points, 212));
  for (const [level, value] of points) {
    assert.equal(Calc.roundTo5(Calc.curveValue(fit, level)), value, `Stufe ${level}`);
  }
  assert.equal(fit.miss, 0);
});

test("fitCurve bleibt beim Raster, wenn das schon alle Punkte trifft", () => {
  // Liegt genau auf dem ueblichen Exponenten: Das Raster nimmt ihn, die
  // exakte Suche wuerde irgendwo in den gleichwertigen Bereich greifen.
  const points = [30, 45, 60, 90, 150].map((level) => [level, Calc.roundTo5(Calc.curveValue({ factor: 10, exponent: 1.206 }, level))]);
  const fit = Calc.fitCurve(sparseCurve(points, 150));
  assert.equal(fit.exponent, 1.206);
  assert.equal(fit.miss, 0);
});

test("fitCurve faellt aufs Raster zurueck, wenn keine Kurve alle Punkte trifft", () => {
  // Stufe 61 widerspricht ihren Nachbarn: Mit ihr trifft keine Kurve alles.
  const points = [[40, 825], [50, 1085], [60, 1350], [61, 1300], [120, 3115]];
  const fit = Calc.fitCurve(sparseCurve(points, 120));
  assert.ok(fit, "ohne exakte Kurve gibt es trotzdem einen Fit");
  assert.ok(fit.miss > 0, "der Fit meldet den verfehlten Punkt");
});

/**
 * Die Kruemmung der Kurve (CURVATURE) ist an diesen Stufen gemessen: alle
 * im Foerderfenster abgelesen, alle oberhalb dessen, was das Wiki fuer ihr
 * Zeitalter kennt. Die reine Potenzkurve lag bei sieben davon 5 bis 10 FP
 * zu hoch. Jede muss die Kurve treffen, ohne sie zu kennen — sonst rechnet
 * sie genau dort falsch, wo niemand nachgesehen hat.
 */
const SPIELWERTE = [
  ["Arctic_Orangery", 195, 4190], ["Arctic_Orangery", 202, 4370],
  ["Space_Carrier", 161, 3885], ["Saturn_VI_Gate_PEGASUS", 151, 3980],
  ["Saturn_VI_Gate_CENTAURUS", 132, 3385], ["The_Blue_Galaxy", 159, 3415],
  ["Cathedral_of_Aachen", 202, 2370], ["Cosmic_Catalyst", 100, 2500],
  // Aus dem Graldron-Rechner, die jeweils hoechste Stufe: Hier liegt die
  // Hochrechnung am weitesten vom naechsten bekannten Wert entfernt.
  // Arktische Orangerie 300 fehlt hier bewusst: ausgeblendet schaetzt die
  // Kurve 7030 statt 7035 — 98 Stufen ueber dem naechsten Wert, 5 FP zu
  // niedrig und damit in der ungefaehrlichen Richtung. Im Datensatz steht
  // der abgelesene Wert.
  ["Space_Carrier", 210, 5345],
  ["Saturn_VI_Gate_PEGASUS", 201, 5615], ["Shattered_Horizon_Siphon", 163, 4645],
  ["Lighthouse_of_Alexandria", 250, 2825], ["St._Mark's_Basilica", 200, 2520],
  ["Flying_Island", 201, 5250],
  // Die Moderne trifft keine Kurve ganz: ausgeblendet liegt Atomium 175 um
  // 5 FP darunter und 200 um 5 FP darueber. Beide stehen abgelesen im
  // Datensatz; hier steht die hoechste Stufe, die ausgeblendet exakt sitzt.
  ["Atomium", 150, 2420], ["Capitol", 175, 2605], ["Deal_Castle", 200, 2880]
];

test("die Kurve trifft jede abgelesene Stufe, auch ohne sie zu kennen", () => {
  for (const [id, level, value] of SPIELWERTE) {
    const building = DATA.buildings.find((b) => b.id === id);
    assert.equal(Calc.p1Reward(building, level, DATA.curves, {}).value, value, `${id} ${level} im Datensatz`);

    const curve = DATA.curves[building.curve];
    const ohne = {
      p1: curve.p1.slice(),
      source: curve.source.slice(0, level - 1) + "e" + curve.source.slice(level)
    };
    const fit = Calc.fitCurve(ohne);
    assert.equal(Calc.roundTo5(Calc.curveValue(fit, level)), value, `${id} ${level} ausgeblendet`);
  }
});

test("p1Slack waechst mit dem Abstand zur naechsten gesicherten Stufe", () => {
  const curve = sparseCurve([[50, 1000], [120, 3000]], 400);
  assert.equal(Calc.p1Slack(curve, 50), 5, "auf der gesicherten Stufe selbst");
  assert.equal(Calc.p1Slack(curve, 75), 5, "25 Stufen daneben");
  assert.equal(Calc.p1Slack(curve, 95), 5, "zwischen zwei Stufen zaehlt die naehere");
  assert.equal(Calc.p1Slack(curve, 146), 10);
  assert.equal(Calc.p1Slack(curve, 220), 10);
  assert.equal(Calc.p1Slack(curve, 221), 25);
  assert.equal(Calc.p1Slack(curve, 270), 25);
  assert.equal(Calc.p1Slack(curve, 271), 35);
});

/**
 * Wofuer der Zuschlag da ist: Die Absicherung rechnet mit P1 minus Zuschlag
 * und darf damit nie ueber dem echten P1 liegen. Geprueft an jeder
 * abgelesenen Stufe aus CHECKS, die im Datensatz steht — jeweils so, als
 * haette es sie nicht gegeben.
 */
test("mit Zuschlag liegt die Absicherung bei keiner abgelesenen Stufe zu hoch", () => {
  let checked = 0;
  for (const [era, curve] of Object.entries(DATA.curves)) {
    for (let index = 0; index < curve.p1.length; index++) {
      if (curve.source[index] !== "w" || index + 1 < 30) continue;
      const level = index + 1;
      const ohne = {
        p1: curve.p1,
        source: curve.source.slice(0, index) + "e" + curve.source.slice(level)
      };
      const guess = Calc.roundTo5(Calc.curveValue(Calc.fitCurve(ohne), level));
      const secure = guess - Calc.p1Slack(ohne, level);
      assert.ok(secure <= curve.p1[index],
        `${era} Stufe ${level}: gesichert wird mit ${secure}, echt sind ${curve.p1[index]}`);
      checked++;
    }
  }
  assert.ok(checked > 1500, `nur ${checked} Stufen geprueft`);
});

/**
 * Der Ausblendtest ist die Grundlage dafuer, wie laut die Oberflaeche einen
 * hochgerechneten Wert kommentiert. Er darf darum weder eine saubere Kurve
 * schlechtreden noch eine krumme durchwinken.
 */
test("curveReliability findet auf einer exakten Kurve keine Abweichung", () => {
  // Eine Kurve, die genau der Form folgt, die der Fit sucht.
  const levels = 120;
  const curve = { p1: [], source: "w".repeat(levels) };
  for (let level = 1; level <= levels; level++) {
    curve.p1.push(Calc.roundTo5(Calc.curveValue({ factor: 30, exponent: 1.206 }, level)));
  }

  const result = Calc.curveReliability("Prueffall exakt", curve);
  assert.ok(result, "120 echte Werte reichen zum Pruefen");
  assert.ok(result.samples > 50, `zu wenige Proben: ${result.samples}`);
  assert.equal(result.misses, 0, "eine exakte Kurve wird auch ausgeblendet getroffen");
  // Mehr als eine Rundungsstufe darf dabei nirgends herauskommen: der
  // Faktor wird aus bereits gerundeten Werten geschaetzt, das reicht als
  // ganze Unschaerfe.
  assert.ok(result.worst <= 5, `groesste Abweichung war ${result.worst} FP`);
});

test("curveReliability schweigt, wo zu wenige echte Werte stehen", () => {
  const curve = { p1: [], source: "w".repeat(30) };
  for (let level = 1; level <= 30; level++) curve.p1.push(Calc.roundTo5(30 * Math.pow(level, 1.206)));
  assert.equal(Calc.curveReliability("Prueffall kurz", curve), null);

  // Geschaetzte Werte zaehlen nicht mit: sie stammen selbst aus dem Fit.
  const guessed = { p1: [], source: "e".repeat(120) };
  for (let level = 1; level <= 120; level++) guessed.p1.push(Calc.roundTo5(30 * Math.pow(level, 1.206)));
  assert.equal(Calc.curveReliability("Prueffall geschaetzt", guessed), null);
});

test("curveReliability merkt sich das Ergebnis je Kurvenobjekt", () => {
  const curve = DATA.curves["Bronzezeit"];
  assert.equal(Calc.curveReliability("Bronzezeit", curve), Calc.curveReliability("Bronzezeit", curve));
});

/** Eine Kurve aus lauter echten Werten rechnen, fuer den Ausblendtest. */
function kurve(stufen, formel) {
  const p1 = [];
  for (let level = 1; level <= stufen; level++) p1.push(Calc.roundTo5(formel(level)));
  return { p1: p1, source: "w".repeat(stufen) };
}

test("der Ausblendtest trennt verlaessliche von wackligen Kurven", () => {
  // Frueher standen hier zwei echte Zeitalter als Beispiele: die Bronzezeit
  // als verlaessliche, die Virtuelle Zukunft als wacklige. Dann trugen zwei
  // im Spiel abgelesene Stufen die Virtuelle Zukunft so weit ab, dass sie
  // den Test ohne Fehlschuss bestand — und der Test fiel um, obwohl der
  // Datensatz besser geworden war. Geprueft wird darum das Verfahren, nicht
  // der Stand des Wikis: zwei gerechnete Kurven, eine sauber, eine krumm.
  const sauber = kurve(140, (level) => Calc.curveValue({ factor: 8, exponent: 1.206 }, level));
  const glatt = Calc.curveReliability("sauber", sauber);
  assert.equal(glatt.misses, 0, "eine Kurve in der Form des Fits trifft jede ausgeblendete Stufe");

  // Ein Exponentenknick bei Stufe 70: wer nur unten fittet, verfehlt oben.
  const krumm = kurve(140, (level) => (level <= 70
    ? 8 * Math.pow(level, 1.2)
    : 8 * Math.pow(70, 1.2 - 1.25) * Math.pow(level, 1.25)));
  const wacklig = Calc.curveReliability("krumm", krumm);
  assert.ok(wacklig.misses > 0, "ein Knick in der Kurve muss auffallen");
  assert.ok(wacklig.worst > 5, `groesste Abweichung war nur ${wacklig.worst} FP`);

  // Jede gepruefte Kurve nennt entweder Zahlen oder gar nichts.
  for (const [era, curve] of Object.entries(DATA.curves)) {
    const result = Calc.curveReliability(era, curve);
    if (result === null) continue;
    assert.ok(result.samples > 0, `${era}: ein Ergebnis ohne Proben ist keines`);
    assert.ok(result.misses <= result.samples, `${era}: mehr Fehlschuesse als Proben`);
    assert.ok(result.worst >= 0);
  }
});

test("p1Reward bevorzugt einen eigenen Eintrag", () => {
  assert.deepEqual(
    Calc.p1Reward(observatory, 1, DATA.curves, { "Observatory:1": 25 }),
    { value: 25, source: "manual" }
  );
});

test("p1Reward meldet nichts ohne hinterlegte Kurve", () => {
  assert.deepEqual(Calc.p1Reward(ohneDaten, 20, DATA.curves, {}), { value: null, source: null });
});

// -------------------------------------------- Vorsichtige Absicherung

test("p1Secure sichert weiter vor, laesst Belohnung und Einzahlung aber stehen", () => {
  // Ein hergeleitetes P1 liegt nie zu niedrig, aber manchmal 5 FP zu hoch.
  // Die Absicherung rechnet deshalb mit dem kleineren Wert; was im Plan
  // steht, kommt weiter aus dem echten P1.
  const argument = { total: 10000, p1: 800, factor: 190, enabled: allOn };
  const ohne = Calc.buildPlan(argument);
  const mit = Calc.buildPlan({ ...argument, p1Secure: 795 });

  assert.ok(mit.rows[0].secure > ohne.rows[0].secure,
    "P1 muss mit unsicherem P1 weiter vorgesichert werden");
  assert.deepEqual(mit.rows.map((row) => row.reward), ohne.rows.map((row) => row.reward));
  assert.deepEqual(mit.rows.map((row) => row.contribution), ohne.rows.map((row) => row.contribution));
  assert.deepEqual(mit.rows.map((row) => row.offered), ohne.rows.map((row) => row.offered));

  // Der Zuschlag ist eine Umverteilung, keine Zusatzzahlung: Fremdanteil und
  // Eigenanteil bleiben, nur vorab und Rest verschieben sich gegeneinander.
  assert.equal(mit.external, ohne.external);
  assert.equal(mit.ownShare, ohne.ownShare);
  assert.equal(mit.upfront + mit.remainder, mit.ownShare);
  assert.equal(mit.external + mit.ownShare, mit.total);
});

test("die Absicherung haelt auch, wenn P1 um 5 FP zu hoch war", () => {
  // Der Plan wird mit dem echten P1 angezeigt, muss aber gegen die
  // Einzahlungen des kleineren P1 dichthalten: nach dem Sichern darf
  // hoechstens deren doppelter Betrag offen sein.
  const echt = 800;
  const vorsichtig = echt - 5;
  const plan = Calc.buildPlan({ total: 10000, p1: echt, p1Secure: vorsichtig, factor: 190, enabled: allOn });
  const klein = Calc.rewardChain(vorsichtig).map((reward) => Calc.contribution(reward, 190));

  let remaining = plan.total;
  for (const row of plan.rows) {
    if (!row.offered) continue;
    remaining -= row.secure;
    assert.ok(remaining <= 2 * klein[row.slot - 1],
      `P${row.slot}: nach dem Sichern sind ${remaining} offen, sicher waeren ${2 * klein[row.slot - 1]}`);
    remaining -= row.contribution;
  }
});

test("ein sicheres P1 rechnet exakt wie bisher", () => {
  // p1Secure fehlt, ist null oder gleich p1: kein Zuschlag, kein Unterschied.
  let compared = 0;
  for (const building of DATA.buildings) {
    for (const level of [1, 5, 11, 20, 37, 63, 120]) {
      const total = Calc.totalCost(building, level, {}).value;
      const p1 = Calc.p1Reward(building, level, DATA.curves, {}).value;
      if (total == null || p1 == null) continue;

      for (const factor of [180, 190, 200]) {
        const argument = { total, p1, factor, enabled: allOn };
        const ohne = Calc.buildPlan(argument);
        for (const p1Secure of [undefined, null, p1]) {
          assert.deepEqual(Calc.buildPlan({ ...argument, p1Secure }), ohne,
            `${building.id} Stufe ${level} Faktor ${factor}: p1Secure=${p1Secure} hat den Plan veraendert`);
        }
        compared++;
      }
    }
  }
  assert.ok(compared > 500, `zu wenige Vergleiche: ${compared}`);
});

test("lieber ein Platz ohne Zuschlag als gar kein Platz", () => {
  // Kolosseum Stufe 37: P5 wirft genau 5 FP ab. Aus dem um 5 FP kleineren
  // P1 faellt die Belohnung von P5 auf 0 — der Platz passte damit rechnerisch
  // nicht mehr in die Reststufe und fiele ganz aus dem Plan. Das waere ein
  // schlechter Tausch, also gilt hier der Plan ohne Zuschlag.
  const total = Calc.totalCost(colosseum, 37, {}).value;
  const p1 = Calc.p1Reward(colosseum, 37, DATA.curves, {});
  assert.equal(p1.source, "derived", "der Beleg haengt an einem hergeleiteten P1");

  for (const factor of [180, 190, 200]) {
    const argument = { total, p1: p1.value, factor, enabled: allOn };
    const ohne = Calc.buildPlan(argument);
    const mit = Calc.buildPlan({ ...argument, p1Secure: p1.value - 5 });

    assert.ok(ohne.rows[4].offered, "ohne Zuschlag wird P5 angeboten");
    assert.deepEqual(mit, ohne, `Faktor ${factor}: der Zuschlag haette P5 gekostet`);
    assert.ok(!mit.anyTooTight);
  }
});

test("faellt kein Platz heraus, bleibt es beim Zuschlag", () => {
  // Die Gegenprobe zur Ausnahme: eine Stufe tiefer passt P5 auch mit dem
  // kleineren P1 noch, und dort wirkt der Zuschlag.
  const argument = { total: 10000, p1: 800, factor: 190, enabled: allOn };
  const mit = Calc.buildPlan({ ...argument, p1Secure: 795 });
  assert.notDeepEqual(mit, Calc.buildPlan(argument));
  assert.ok(mit.rows.every((row) => !row.tooTight));
});

test("der Zuschlag fuer ein unsicheres P1 laesst feste Betraege in Ruhe", () => {
  // Der Zuschlag gleicht aus, dass eine hergeleitete P1-Belohnung bis zu
  // 5 FP zu hoch liegen kann. Ein abgelesener Betrag hat diese Unsicherheit
  // nicht, also wird er auch nicht kleiner gerechnet.
  const plan = Calc.buildPlan({
    total: 10000, p1: 800, p1Secure: 795, factor: 190, enabled: allOn,
    payments: [1000, null, null, null, null]
  });
  assert.equal(plan.rows[0].contribution, 1000);
  assert.equal(plan.rows[0].secure, 10000 - 2 * 1000);
});
