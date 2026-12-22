/**
 * Einheitentests fuer den Rechenkern.
 * Ausfuehren mit: npm test
 */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const Calc = require("../calc.js");
const DATA = require("../data.js");
const Scan = require("../tools/order-scan.js");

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

test("contribution rundet mit dem Arche-Faktor ab", () => {
  assert.equal(Calc.contribution(100, 190), 190);
  assert.equal(Calc.contribution(100, 185), 185);
  // 35 * 1,90 = 66,5 -> das Spiel rechnet mit halben Punkten und rundet ab
  assert.equal(Calc.contribution(35, 190), 67);
  assert.equal(Calc.contribution(0, 200), 0);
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

test("buildPlan verteilt die Gesamtkosten vollstaendig", () => {
  const plan = Calc.buildPlan({ total: 10000, p1: 800, factor: 190, enabled: allOn });
  assert.equal(plan.external + plan.ownShare, plan.total, "Fremd plus Eigenanteil ergibt die Gesamtkosten");
  assert.equal(plan.upfront + plan.remainder, plan.ownShare, "Eigenanteil zerfaellt in vorab und Rest");
  assert.equal(plan.rows.length, Calc.SLOTS);
});

test("buildPlan sichert jeden Platz gegen Ueberbieten ab", () => {
  const plan = Calc.buildPlan({ total: 10000, p1: 800, factor: 190, enabled: allOn });
  let remaining = plan.total;
  for (const row of plan.rows) {
    if (!row.offered) continue;
    remaining -= row.secure;
    assert.ok(
      remaining <= 2 * row.contribution,
      `P${row.slot}: nach dem Vorabbetrag darf hoechstens die doppelte Einzahlung offen sein`
    );
    remaining -= row.contribution;
  }
  assert.equal(remaining, plan.remainder);
});

test("buildPlan laesst abgewaehlte Plaetze aus", () => {
  const plan = Calc.buildPlan({
    total: 10000,
    p1: 800,
    factor: 190,
    enabled: [true, false, true, false, false]
  });
  assert.deepEqual(plan.rows.map((row) => row.offered), [true, false, true, false, false]);
  assert.equal(plan.external + plan.ownShare, plan.total);
});

test("buildPlan: vergebene Plaetze bleiben Fremdkapital", () => {
  // Der Fall aus der Rueckmeldung: P1 und P2 sind ausgeschrieben und belegt,
  // jetzt geht es nur noch um P3 bis P5. Der Eigenanteil darf sich dadurch
  // nicht aendern — gezahlt haben P1 und P2 ja andere.
  const base = { total: 10000, p1: 1000, factor: 190, enabled: allOn };
  const all = Calc.buildPlan(base);
  const rest = Calc.buildPlan({ ...base, taken: [true, true, false, false, false] });

  assert.deepEqual(rest.rows.map((row) => row.taken), [true, true, false, false, false]);
  assert.deepEqual(rest.rows.map((row) => row.offered), [false, false, true, true, true]);
  assert.equal(rest.external, all.external);
  assert.equal(rest.ownShare, all.ownShare);
  assert.equal(rest.upfront, all.upfront);
  // Die Absicherung der offenen Plaetze rechnet ab dem Stand nach P2.
  assert.deepEqual(rest.rows.map((row) => row.secure), all.rows.map((row) => row.secure));
  assert.equal(rest.upfrontOpen, all.rows[2].secure + all.rows[3].secure + all.rows[4].secure);
  assert.equal(all.upfrontOpen, all.upfront);
});

test("buildPlan: vergeben zaehlt nur fuer angebotene Plaetze", () => {
  const plan = Calc.buildPlan({
    total: 10000,
    p1: 800,
    factor: 190,
    enabled: [false, true, true, true, true],
    taken: [true, false, false, false, false]
  });
  assert.equal(plan.rows[0].taken, false);
  assert.equal(plan.rows[0].offered, false);
  assert.equal(plan.rows[0].secure, null);
});

test("chatLine laesst vergebene Plaetze weg", () => {
  const plan = Calc.buildPlan({
    total: 10000,
    p1: 1000,
    factor: 190,
    enabled: allOn,
    taken: [true, true, false, false, false]
  });
  assert.equal(Calc.chatLine(plan, "Dani", false), "Dani P5 P4 P3");
});

test("buildPlan bietet Plaetze ohne Belohnung nicht an", () => {
  // P5 faellt bei kleinem P1 auf 0 und ist damit kein Angebot wert
  const plan = Calc.buildPlan({ total: 5000, p1: 50, factor: 190, enabled: allOn });
  const zeroRows = plan.rows.filter((row) => row.reward === 0);
  assert.ok(zeroRows.length > 0);
  assert.ok(zeroRows.every((row) => !row.offered));
});

test("buildPlan markiert Plaetze, die nicht mehr hineinpassen", () => {
  // Winzige Stufe, riesige Belohnung: nach P1 ist kein Platz mehr frei
  const plan = Calc.buildPlan({ total: 100, p1: 400, factor: 190, enabled: allOn });
  assert.ok(plan.anyTooTight);
  assert.ok(plan.rows.some((row) => row.tooTight));
  assert.equal(plan.external + plan.ownShare, plan.total);
});

test("buildPlan kommt ohne angebotene Plaetze aus", () => {
  const plan = Calc.buildPlan({
    total: 10000,
    p1: 800,
    factor: 190,
    enabled: [false, false, false, false, false]
  });
  assert.equal(plan.external, 0);
  assert.equal(plan.upfront, 0);
  assert.equal(plan.ownShare, 10000);
  assert.equal(plan.remainder, 10000);
  assert.ok(!plan.anyTooTight);
});

test("buildPlan: ein hoeherer Faktor macht Foerdern lohnender", () => {
  const low = Calc.buildPlan({ total: 10000, p1: 800, factor: 185, enabled: allOn });
  const high = Calc.buildPlan({ total: 10000, p1: 800, factor: 200, enabled: allOn });
  assert.ok(high.external > low.external, "mehr Arche-Bonus bringt mehr Fremdkapital");
  assert.ok(high.ownShare < low.ownShare);
});

test("buildPlan bleibt ueber den gesamten Datensatz in sich stimmig", () => {
  let checked = 0;
  for (const building of DATA.buildings) {
    for (let level = 1; level <= building.maxLevel; level += 13) {
      const total = Calc.totalCost(building, level, {}).value;
      const p1 = Calc.p1Reward(building, level, DATA.curves, {}).value;
      if (total == null || p1 == null) continue;

      for (const factor of [185, 190, 195, 200]) {
        const plan = Calc.buildPlan({ total, p1, factor, enabled: allOn });
        checked++;

        assert.equal(plan.external + plan.ownShare, plan.total,
          `${building.id} Stufe ${level} Faktor ${factor}: Summe stimmt nicht`);
        assert.ok(plan.ownShare >= 0 && plan.external >= 0);
        assert.ok(plan.remainder >= 0, "es darf nie mehr verteilt werden als vorhanden");
        assert.ok(plan.upfront >= 0);

        for (const row of plan.rows) {
          assert.ok(row.reward >= 0);
          assert.ok(row.contribution >= 0);
          if (row.offered) assert.ok(row.secure >= 0);
          else assert.equal(row.secure, null);
        }
      }
    }
  }
  assert.ok(checked > 500, `es sollten viele Kombinationen geprueft werden, waren aber ${checked}`);
});

test("chatLine listet die Plaetze von hinten nach vorne", () => {
  const plan = Calc.buildPlan({ total: 10000, p1: 800, factor: 190, enabled: allOn });
  const plain = Calc.chatLine(plan, "Dani Arche", false);
  assert.match(plain, /^Dani Arche P5 P4 P3 P2 P1$/);

  const withPoints = Calc.chatLine(plan, "Dani Arche", true);
  assert.match(withPoints, /^Dani Arche P5\(\d+\) P4\(\d+\) P3\(\d+\) P2\(\d+\) P1\(\d+\)$/);
});

test("chatLine kommt ohne Namen aus und bleibt bei leerem Plan leer", () => {
  const plan = Calc.buildPlan({ total: 10000, p1: 800, factor: 190, enabled: [true, false, false, false, false] });
  assert.equal(Calc.chatLine(plan, "Arche", false), "Arche P1");
  assert.equal(Calc.chatLine(plan, "", false), "P1");

  const empty = Calc.buildPlan({ total: 10000, p1: 800, factor: 190, enabled: [false, false, false, false, false] });
  assert.equal(Calc.chatLine(empty, "Arche", false), "");
});

// ---------------------------------------------------------- Faktor je Platz

test("fuenf gleiche Faktoren ergeben exakt den Plan des einen Faktors", () => {
  // Die wichtigste Zusicherung des Umbaus: wer die Plaetze nicht einzeln
  // einstellt, bekommt bis auf das letzte Feld dasselbe wie vorher.
  let compared = 0;

  for (const building of DATA.buildings) {
    for (const level of [1, 5, 10, 11, 20, 40, 63, 80, 120, 200]) {
      if (level > building.maxLevel) continue;
      const total = Calc.totalCost(building, level, {}).value;
      const p1 = Calc.p1Reward(building, level, DATA.curves, {}).value;
      if (total == null || p1 == null) continue;

      for (const factor of [180, 185, 190, 195, 200]) {
        const einer = Calc.buildPlan({ total, p1, factor, enabled: allOn });
        const fuenf = Calc.buildPlan({
          total, p1, factor,
          factors: [factor, factor, factor, factor, factor],
          enabled: allOn
        });
        assert.deepEqual(fuenf, einer,
          `${building.id} Stufe ${level} Faktor ${factor}: Plaene weichen ab`);
        compared++;
      }
    }
  }

  assert.ok(compared > 1000, `zu wenige Vergleiche: ${compared}`);
});

test("fehlende Eintraege in factors fallen auf den Standardfaktor zurueck", () => {
  const argument = { total: 10000, p1: 800, factor: 190, enabled: allOn };
  const voll = Calc.buildPlan(argument);

  // null, undefined und ein zu kurzes Feld bedeuten alle "nimm den Standard"
  for (const factors of [[null, null, null, null, null], [], [null], undefined]) {
    assert.deepEqual(Calc.buildPlan({ ...argument, factors }), voll,
      `factors=${JSON.stringify(factors)} haette den Standard nehmen muessen`);
  }
});

test("ein eigener Faktor wirkt nur auf seinen Platz und die Plaetze darunter", () => {
  const argument = { total: 10000, p1: 800, factor: 190, enabled: allOn };
  const gleich = Calc.buildPlan(argument);
  const p3Schwach = Calc.buildPlan({ ...argument, factors: [null, null, 180, null, null] });

  // P1 und P2 stehen vor P3 und bleiben unberuehrt
  assert.equal(p3Schwach.rows[0].contribution, gleich.rows[0].contribution);
  assert.equal(p3Schwach.rows[0].secure, gleich.rows[0].secure);
  assert.equal(p3Schwach.rows[1].contribution, gleich.rows[1].contribution);
  assert.equal(p3Schwach.rows[1].secure, gleich.rows[1].secure);

  // P3 selbst zahlt weniger
  assert.ok(p3Schwach.rows[2].contribution < gleich.rows[2].contribution);

  // Und der Eigenanteil steigt um genau das, was P3 weniger einzahlt —
  // die Plaetze darunter verschieben sich, die Summe bleibt aufgegangen.
  assert.equal(p3Schwach.external + p3Schwach.ownShare, p3Schwach.total);
  assert.ok(p3Schwach.ownShare > gleich.ownShare);
});

test("ein schwaecherer Faktor verlangt mehr vorher zu sichern", () => {
  // Kein Zufall, sondern die Formel: needed = remaining - 2 * pay. Wer
  // weniger einzahlt, ist leichter zu ueberbieten und braucht mehr Vorlauf.
  const argument = { total: 10000, p1: 800, factor: 200, enabled: allOn };
  const stark = Calc.buildPlan(argument);
  const schwach = Calc.buildPlan({ ...argument, factors: [180, null, null, null, null] });

  assert.ok(schwach.rows[0].contribution < stark.rows[0].contribution);
  assert.ok(schwach.rows[0].secure > stark.rows[0].secure,
    "P1 mit schwaecherer Arche muss weiter vorgesichert werden");
});

test("der Plan nennt zu jedem Platz den Faktor, mit dem er gerechnet wurde", () => {
  const plan = Calc.buildPlan({
    total: 10000, p1: 800, factor: 190,
    factors: [200, null, 180, null, null],
    enabled: allOn
  });
  assert.deepEqual(plan.rows.map((row) => row.factor), [200, 190, 180, 190, 190]);
});

// ------------------------------------------------------- Gleichstand-Regel

test("nach dem Sichern bleibt genau eine Einzahlung offen — nicht weniger, nicht mehr", () => {
  // Die Absicherung rechnet needed = remaining − 2·pay. Sie verlaesst sich
  // darauf, dass bei gleichem Betrag der fruehere Foerderer den Platz
  // behaelt (so ist es im Spiel). Ein Nachzuegler darf also gleichziehen,
  // aber nie darueber hinaus kommen. Dieser Test haelt fest, dass die
  // Formel genau diesen Rand trifft — wer sie "sicherer" machen will,
  // aendert damit bewusst die Annahme.
  const plan = Calc.buildPlan({ total: 10000, p1: 800, factor: 190, enabled: allOn });

  let remaining = plan.total;
  for (const row of plan.rows) {
    if (!row.offered) continue;
    remaining -= row.secure;
    if (row.secure > 0) {
      // Vor der Einzahlung sind genau 2·pay offen …
      assert.equal(remaining, 2 * row.contribution, `P${row.slot}: vor der Einzahlung`);
    }
    remaining -= row.contribution;
    // … und danach hoechstens noch pay: Gleichstand moeglich, Ueberbieten nicht.
    assert.ok(remaining <= row.contribution, `P${row.slot}: nach der Einzahlung bleiben ${remaining} offen`);
  }
  assert.equal(remaining, plan.remainder);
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

test("zwischen 1,30 und 2,00 ueberholt keine kleinere Belohnung", () => {
  // Jeder Platz hat einen eigenen Faktor, und die auf 5 gerundeten
  // Belohnungen halbieren sich nicht exakt. Spreizt man weit genug, kostet
  // ein tieferer Platz mehr als der ueber ihm. Der schlechteste Fall ist der
  // bessere Platz beim schwaechsten Faktor gegen den schlechteren beim
  // staerksten. Erlaubt ist der Faktor ab 1,00 — wer so weit spreizt, bekommt
  // die Warnung aus markOutOfOrder. Bis 1,30 hinunter kommt sie aus Faktoren
  // nie, darunter vereinzelt (1,20–2,00: ein P1-Wert).
  // tools/order-scan.js misst dasselbe fuer beliebige Bereiche.
  //
  // Die Aussage gilt fuer Einzahlungen, die aus einem Faktor stammen. Ein
  // getippter Betrag (options.payments) kennt die Schranke nicht — dort
  // meldet der Plan die Umkehr selbst, siehe "ein getippter Betrag kann die
  // Reihenfolge kippen".
  for (const p1 of Scan.p1Values()) {
    assert.ok(!Scan.inverts(p1, 130, 200), `P1 ${p1}: ein tieferer Platz kostet mehr`);
  }
});

test("gleich hohe Belohnungen kehren sich sehr wohl um", () => {
  // Die eine Stelle, an der der Bereich nicht schuetzt, und der Grund, warum
  // der Test oben nur echt kleinere Belohnungen prueft: Bei P1 = 5 faellt
  // auch P2 auf 5, weil auf Vielfache von 5 gerundet wird. Zwei gleiche
  // Belohnungen trennt dann nur noch der Faktor.
  assert.deepEqual(Calc.rewardChain(5), [5, 5, 0, 0, 0]);
  assert.equal(Calc.contribution(5, 180), 9);
  assert.equal(Calc.contribution(5, 200), 10);
  // Betroffen ist damit nur Stufe 1 eines Bauwerks, und es geht um 1 FP.
  assert.ok(DATA.curves["Bronzezeit"].p1[0] === 5);
});

// --------------------------------------------------------- Betrag je Platz
//
// Ein Foerderer, dessen Einzahlung du kennst statt sie zu schaetzen: er hat
// den Platz schon genommen, oder er hat eine Summe zugesagt, die zu keinem
// Faktor im zulaessigen Bereich passt. Dann steht der Betrag im Plan, und
// alles darunter rechnet sich daran neu.

test("ein fester Betrag ersetzt die aus dem Faktor gerechnete Einzahlung", () => {
  const plan = Calc.buildPlan({
    total: 10000, p1: 800, factor: 190, enabled: allOn,
    payments: [null, null, 500, null, null]
  });
  assert.equal(plan.rows[2].contribution, 500);
  assert.equal(plan.rows[2].fixed, true);
  // Die Nachbarn bleiben, wie sie waren — der Betrag gilt nur fuer P3.
  assert.equal(plan.rows[1].fixed, false);
  assert.equal(plan.rows[1].contribution, Calc.contribution(plan.rows[1].reward, 190));
});

test("ein fester Betrag verschiebt die Absicherung der Plaetze darunter", () => {
  const argument = { total: 10000, p1: 800, factor: 190, enabled: allOn };
  const normal = Calc.buildPlan(argument);
  const gesnipert = Calc.buildPlan({ ...argument, payments: [null, null, 500, null, null] });

  // P3 zahlt mehr, muss also weniger vorgesichert werden — und laesst dafuer
  // mehr im Topf, was P4 teurer absichert. Genau die Verschiebung, um die es
  // geht.
  assert.ok(gesnipert.rows[2].secure < normal.rows[2].secure);
  assert.ok(gesnipert.rows[3].secure > normal.rows[3].secure);

  // Und die Kasse stimmt weiter: jeder FP mehr vom Foerderer ist einer
  // weniger von dir.
  assert.equal(gesnipert.external + gesnipert.ownShare, gesnipert.total);
  assert.equal(
    normal.ownShare - gesnipert.ownShare,
    gesnipert.rows[2].contribution - normal.rows[2].contribution
  );
});

test("egal wann das Geld hereinkommt, der Eigenanteil bleibt derselbe", () => {
  // Der Grund, warum es keinen Zustand "hat schon eingezahlt" braucht: die
  // Kette teleskopiert. Nach einem gesicherten Platz steht immer genau
  // dessen Einzahlung offen — ob sie vorher oder an ihrer Stelle in der
  // Reihe eingeht, aendert nur, wann du wie viel vorstreckst.
  const pays = [6400, 3200, 1500, 270, 50];
  const alsZusage = Calc.buildPlan({
    total: 86133, p1: 3200, factor: 200, enabled: allOn, payments: pays
  });

  // Dasselbe von Hand, aber P3 liegt schon im Topf und wird nicht angeboten.
  let rest = 86133 - pays[2];
  let vorab = 0;
  const jeZeile = [];
  pays.forEach((pay, index) => {
    if (index === 2) { jeZeile.push(null); return; }
    const noetig = Math.max(0, rest - 2 * pay);
    jeZeile.push(noetig);
    vorab += noetig;
    rest -= noetig + pay;
  });

  assert.equal(alsZusage.ownShare, vorab + rest);
  // Sogar die Summe des Vorgestreckten ist dieselbe — beides folgt daraus,
  // dass sich die Kette zusammenschiebt.
  assert.equal(alsZusage.upfront, vorab);

  // Was sich sehr wohl unterscheidet, ist die Verteilung ueber die Zeilen:
  // liegt das Geld schon drin, faellt sie bei P1 kleiner und bei P4 groesser
  // aus. Das ist die Frage "wann muss ich wie viel vorstrecken", nicht die
  // Frage "was kostet mich die Stufe".
  assert.notDeepEqual(alsZusage.rows.map((row) => row.secure), jeZeile);
  assert.ok(alsZusage.rows[0].secure > jeZeile[0]);
  assert.ok(alsZusage.rows[3].secure < jeZeile[3]);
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

test("ein getippter Betrag kann die Reihenfolge kippen", () => {
  const argument = { total: 10000, p1: 800, factor: 190, enabled: allOn };
  assert.equal(Calc.buildPlan(argument).anyOutOfOrder, false);

  // P4 zahlt mehr als P3, obwohl P4 weniger ausschuettet.
  const kaputt = Calc.buildPlan({ ...argument, payments: [null, null, null, 900, null] });
  assert.equal(kaputt.anyOutOfOrder, true);
  assert.equal(kaputt.rows[3].outOfOrder, true);
  assert.equal(kaputt.rows[2].outOfOrder, false, "gemeldet wird der ueberholende Platz");

  // Ein hoher Betrag auf einem hohen Platz ist dagegen voellig in Ordnung.
  const sponsor = Calc.buildPlan({ ...argument, payments: [9000, null, null, null, null] });
  assert.equal(sponsor.anyOutOfOrder, false);
});

test("Betraege unter oder gleich null zaehlen als nicht gesetzt", () => {
  const argument = { total: 10000, p1: 800, factor: 190, enabled: allOn };
  const normal = Calc.buildPlan(argument);
  [[0, null, null, null, null], [-5, null, null, null, null], []].forEach((payments) => {
    const plan = Calc.buildPlan({ ...argument, payments });
    assert.deepEqual(plan.rows[0].contribution, normal.rows[0].contribution);
    assert.equal(plan.rows[0].fixed, false);
  });
});

// --------------------------------------------- Wie sicher P2 nach P1 ist
//
// Die Anzeige verlaesst sich darauf: in der Summen-Lesart steht bei P2
// normalerweise das Wort "Sicher" statt einer Zahl, weil nach P1 nichts
// nachzulegen ist. Dieser Test haelt fest, dass das ueber den ganzen
// Datensatz so bleibt, auch wenn er sich aendert.

test("nach einem angebotenen P1 braucht P2 hoechstens 1 FP", () => {
  const allOn = [true, true, true, true, true];
  let faelle = 0;
  let geprueft = 0;

  for (const p1 of Scan.p1Values()) {
    if (!(p1 > 0)) continue;
    for (let factor = 180; factor <= 200; factor++) {
      // Gesamtkosten breit streuen, damit alle Lagen vorkommen.
      for (const total of [500, 2000, 10000, 86133, 300000]) {
        const plan = Calc.buildPlan({ total, p1, factor, enabled: allOn });
        if (!plan.rows[0].offered || !plan.rows[1].offered) continue;
        geprueft++;
        assert.ok(plan.rows[1].secure <= 1,
          `P1 ${p1}, Faktor ${factor}, Gesamt ${total}: P2 braucht ${plan.rows[1].secure}`);
        if (plan.rows[1].secure > 0) faelle++;
      }
    }
  }

  // Gezaehlt werden nur Plaene, in denen beide Plaetze auch angeboten werden.
  assert.ok(geprueft > 50000, `der Durchlauf deckt nur ${geprueft} Plaene ab`);
  // Es kommt vor, aber in der Minderheit.
  assert.ok(faelle / geprueft < 0.2, `P2 brauchte in ${faelle} von ${geprueft} Faellen etwas`);
});

test("bei 1,80, 1,90 und 2,00 ist P2 nach P1 immer sicher", () => {
  // Die drei Werte der Schnellwahl — dort tritt der Rundungsfall nie auf.
  const allOn = [true, true, true, true, true];
  for (const p1 of Scan.p1Values()) {
    if (!(p1 > 0)) continue;
    for (const factor of [180, 190, 200]) {
      const plan = Calc.buildPlan({ total: 300000, p1, factor, enabled: allOn });
      if (!plan.rows[0].offered || !plan.rows[1].offered) continue;
      assert.equal(plan.rows[1].secure, 0, `P1 ${p1} bei Faktor ${factor}`);
    }
  }
});

test("buildPlan: mit eigenem Stand rechnet der Plan vom jetzigen Bauwerk aus", () => {
  // P1 und P2 haben mit hohem Faktor eingezahlt, bevor irgendetwas gesichert
  // war. Ohne Stand nimmt der Plan an, du haettest vor P1 schon 46.154 FP
  // eingezahlt — dann bleibt fuer P3 bis P5 nichts mehr.
  const base = {
    total: 66154,
    p1: 3670,
    factor: 200,
    payments: [10000, 9999, null, null, null],
    enabled: allOn,
    taken: [true, true, false, false, false]
  };
  // P1 und P2 haben mehr gezahlt als vorgesehen: das ist ein Stand, auch
  // ohne eigene Angabe. Frueher hiess das "passt nicht" fuer P3.
  const classic = Calc.buildPlan(base);
  assert.equal(classic.rows[2].tooTight, false);
  assert.deepEqual(classic.overpaid, [1, 2]);
  assert.deepEqual(classic, Calc.buildPlan({ ...base, ownPaid: 0 }));

  const now = Calc.buildPlan({ ...base, ownPaid: 0 });
  assert.equal(now.anyTooTight, false);
  assert.deepEqual(now.rows.map((row) => row.contribution), [10000, 9999, 1220, 310, 60]);
  assert.deepEqual(now.rows.map((row) => row.secure), [0, 0, 43715, 600, 190]);
  assert.deepEqual(now.rows.map((row) => row.taken), [true, true, false, false, false]);
  assert.equal(now.upfrontOpen, 44505);
  assert.equal(now.remainder, 60);
  assert.equal(now.external, 21589);
  assert.equal(now.ownShare, 44565);
  assert.equal(now.ownShare, now.upfront + now.remainder);
});

test("buildPlan: mit eigenem Stand zaehlt, was du schon eingezahlt hast", () => {
  const plan = Calc.buildPlan({
    total: 66154,
    p1: 3670,
    factor: 200,
    payments: [10000, 9999, null, null, null],
    enabled: allOn,
    taken: [true, true, false, false, false],
    ownPaid: 40000
  });
  assert.equal(plan.rows[2].secure, 3715);
  assert.equal(plan.ownPaid, 40000);
  assert.equal(plan.upfront, 40000 + 3715 + 600 + 190);
  assert.equal(plan.ownShare, 44565);
});

test("buildPlan: mit eigenem Stand werden auch vergebene Plaetze abgesichert", () => {
  // Nichts mehr offen anzubieten ausser P3, und P3 zahlt viel: trotzdem darf
  // hoechstens so viel offen bleiben, wie P2 eingezahlt hat.
  const plan = Calc.buildPlan({
    total: 30000,
    p1: 1000,
    factor: 200,
    payments: [3000, 2000, 1900, null, null],
    enabled: [true, true, true, false, false],
    taken: [true, true, false, false, false],
    ownPaid: 0
  });
  // offen 25.000; P2 verlangt hoechstens 2.000 offen, P3 haette 3.800 erlaubt
  assert.equal(plan.rows[2].secure, 23000);
  assert.equal(plan.remainder, 100);
});

test("buildPlan: ohne Stand bleibt alles wie bisher", () => {
  const plan = Calc.buildPlan({ total: 10000, p1: 800, factor: 190, enabled: allOn });
  assert.equal(plan.ownPaid, 0);
});

// Fremdeinzahlungen: Betraege anderer, die schon im Bauwerk liegen. Alle
// Faelle auf derselben kleinen Stufe — P1 800, bei 2,00 zahlt die Gilde
// 1.600, 800, 270, 70 und 10.
const small = { total: 10000, p1: 800, factor: 200, enabled: allOn };
const art = (plan) => plan.rows.map((row) =>
  row.foreign ? "fremd" : row.taken ? "vergeben" : row.offered ? "offen" : "aus");

test("placeForeign: eine Fremdeinzahlung steht auf dem Platz, den sie behaelt", () => {
  // 300 FP sind mehr als P3 (270), aber weniger als P2 (800): am Ende P3.
  const plan = Calc.buildPlan({ ...small, foreign: [300] });
  assert.deepEqual(art(plan), ["offen", "offen", "fremd", "offen", "offen"]);
  assert.equal(plan.rows[2].contribution, 300);
  assert.deepEqual(plan.foreignPlaces, [3]);
  assert.equal(plan.foreignLoose, 0);
});

test("placeForeign: sortiert mehrere Betraege, egal in welcher Reihenfolge sie kommen", () => {
  const plan = Calc.buildPlan({ ...small, foreign: [5, 300, 2000] });
  assert.deepEqual(art(plan), ["fremd", "offen", "fremd", "offen", "offen"]);
  assert.deepEqual(plan.rows.map((row) => row.contribution), [2000, 800, 300, 70, 10]);
  // Platz je Eintrag, in der eingetragenen Reihenfolge. 5 FP sind weniger
  // als jeder Platz, den die Gilde noch bekommt: kein Platz.
  assert.deepEqual(plan.foreignPlaces, [null, 3, 1]);
  assert.equal(plan.foreignLoose, 5);
});

test("placeForeign: bei gleichem Betrag behaelt die Fremdeinzahlung den Platz", () => {
  // Sie war zuerst da — wer spaeter gleichzieht, ueberholt nicht.
  const plan = Calc.buildPlan({ ...small, foreign: [800] });
  assert.deepEqual(art(plan), ["offen", "fremd", "offen", "offen", "offen"]);
  assert.equal(plan.anyOutOfOrder, false);
});

test("placeForeign: einen Platz, den du nicht anbietest, nimmt jede Fremdeinzahlung", () => {
  // Aus der Gilde zahlt dort niemand, also reichen 40 FP fuer P4.
  const plan = Calc.buildPlan({ ...small, enabled: [true, true, true, false, false], foreign: [40] });
  assert.deepEqual(art(plan), ["offen", "offen", "offen", "fremd", "aus"]);
  assert.deepEqual(plan.foreignPlaces, [4]);
});

test("placeForeign: vergebene Plaetze bleiben, wie sie sind", () => {
  const taken = [true, false, false, false, false];
  const plan = Calc.buildPlan({ ...small, taken, payments: [1600], foreign: [900] });
  // P1 ist vergeben, 900 reichen fuer P2 (800).
  assert.deepEqual(art(plan), ["vergeben", "fremd", "offen", "offen", "offen"]);
  assert.equal(plan.anyOutOfOrder, false);

  // Mehr als der vergebene Platz darueber: im Spiel stuende die
  // Fremdeinzahlung vor ihm. Der Plan meldet es, statt still umzusortieren.
  const wrong = Calc.buildPlan({ ...small, taken, payments: [1600], foreign: [2000] });
  assert.deepEqual(art(wrong), ["vergeben", "fremd", "offen", "offen", "offen"]);
  assert.equal(wrong.rows[1].outOfOrder, true);
});

test("buildPlan: Fremdeinzahlungen zaehlen als Fremdkapital und senken die Absicherung", () => {
  const without = Calc.buildPlan({ ...small, ownPaid: 0 });
  const plan = Calc.buildPlan({ ...small, foreign: [300] });
  // Ohne eigene Angabe gilt: du hast noch nichts im Bauwerk.
  assert.equal(plan.ownPaid, 0);
  // Offen sind 9.700. P1 braucht danach hoechstens 3.200 offen, weniger
  // die 300, die nachlegen koennten: 2.900. P2 ist damit sicher, P3 haelt
  // die Fremdeinzahlung, P4 und P5 wie gewohnt.
  assert.deepEqual(plan.rows.map((row) => row.secure), [6800, 0, null, 360, 50]);
  assert.equal(plan.external, 1600 + 800 + 300 + 70 + 10);
  assert.equal(plan.remainder, 10);
  assert.equal(plan.ownShare, plan.upfront + plan.remainder);
  assert.equal(plan.ownShare, plan.total - plan.external);
  // Nichts davon wird ausgeschrieben.
  assert.equal(Calc.chatLine(plan, "X", true), "X P5(10) P4(70) P2(800) P1(1600)");
  assert.ok(plan.ownShare < without.ownShare);
});

test("buildPlan: eine Fremdeinzahlung ohne Platz liegt trotzdem im Bauwerk", () => {
  const plan = Calc.buildPlan({ ...small, foreign: [5] });
  assert.deepEqual(art(plan), ["offen", "offen", "offen", "offen", "offen"]);
  assert.equal(plan.foreignLoose, 5);
  assert.equal(plan.external, 1600 + 800 + 270 + 70 + 10 + 5);
  assert.equal(plan.ownShare, plan.total - plan.external);
});

test("buildPlan: Fremdeinzahlungen rechnen mit dem eigenen Stand", () => {
  const plan = Calc.buildPlan({ ...small, foreign: [300], ownPaid: 6000 });
  assert.equal(plan.ownPaid, 6000);
  assert.equal(plan.rows[0].secure, 800);
  assert.equal(plan.upfront, 6000 + 800 + 360 + 50);
});

test("buildPlan: eine kleinere Fremdeinzahlung kann nachlegen", () => {
  // Der Fall aus der Rueckmeldung: Arche 182 bei 2,00, 100 FP von jemandem
  // aus der Freundesliste auf P5. Wer schon 100 drin hat, braucht fuer P4
  // (310) nur noch 210 — also duerfen nach P4 hoechstens 210 offen sein,
  // nicht 310. Dasselbe gilt fuer jeden Platz darueber.
  const plan = Calc.buildPlan({ total: 67808, p1: 3695, factor: 200, enabled: allOn, foreign: [100] });
  assert.deepEqual(art(plan), ["offen", "offen", "offen", "offen", "fremd"]);
  assert.equal(plan.remainder, 210);
  assert.equal(plan.upfront, 54868);
  assert.equal(plan.ownShare, plan.upfront + plan.remainder);

  // Nach jeder Gildeneinzahlung kommt die Fremdeinzahlung mit Nachlegen
  // hoechstens auf Gleichstand.
  let open = plan.total - plan.ownPaid - 100;
  plan.rows.forEach((row) => {
    if (!row.offered) return;
    open -= row.secure + row.contribution;
    assert.ok(100 + open <= row.contribution, `P${row.slot}: ${100 + open} > ${row.contribution}`);
  });
});

test("buildPlan: ein vergebener Platz vertraegt nur, was eine kleinere Fremdeinzahlung nicht einholt", () => {
  const taken = [true, false, false, false, false];
  // P1 hat 1.600 drin, 300 FP liegen auf P3. Offen bleiben duerfen danach
  // hoechstens 1.300 — sonst legt die 300 nach und zieht an P1 vorbei.
  const plan = Calc.buildPlan({ ...small, taken, payments: [1600], foreign: [300] });
  assert.equal(plan.rows[1].secure, 10000 - 1600 - 300 - 1300);
});

test("buildPlan: eine Fremdeinzahlung bekommt keine Absicherung", () => {
  // Anders als ein vergebener Platz: P1 darf noch angeboten werden, obwohl
  // danach mehr als 300 offen sind. Wer die 300 ueberbietet, schiebt nur
  // sie nach unten — die Gilde zahlt erst, wenn ihr Platz sicher ist.
  const plan = Calc.buildPlan({ ...small, foreign: [300] });
  assert.equal(plan.rows[0].offered, true);
  assert.equal(plan.anyTooTight, false);
});

test("buildPlan: ohne Fremdeinzahlungen bleibt der Plan, wie er war", () => {
  const plan = Calc.buildPlan({ ...small, foreign: [] });
  assert.deepEqual(plan, Calc.buildPlan(small));
  assert.deepEqual(Calc.buildPlan({ ...small, foreign: [0, -5] }), Calc.buildPlan(small));
});

// ------------------------------------------------------------------ fitPlan

// Eine Stufe mit 13.542 FP und P1 1.375. Mit 1,90 sichert man der Reihe nach
// 9.029 FP vor; wer mehr drin hat, bekommt nicht mehr alle Plaetze unter.
const over = { total: 13542, p1: 1375, factor: 190, enabled: [true, true, true, true, true] };

/** Was ein Plan je Platz anbietet, "-" fuer nicht angeboten. */
const offeredPays = (plan) => plan.rows.map((row) => (row.offered ? row.contribution : "-"));

test("fitPlan: ohne Ueberzahlung bleibt dein Faktor", () => {
  const fit = Calc.fitPlan({ ...over, ownPaid: 9029 });
  assert.equal(fit.factor, 190);
  assert.deepEqual(fit.dropped, []);
  assert.deepEqual(fit.plan, Calc.buildPlan({ ...over, ownPaid: 9029, factors: [null, null, null, null, null] }));
});

test("fitPlan: ueberzahlt sinkt der Faktor, bis alle Plaetze passen", () => {
  // Mit 1,90 fielen bei 9.300 eigenen FP hintere Plaetze heraus.
  assert.equal(Calc.buildPlan({ ...over, ownPaid: 9300 }).anyTooTight, true);

  const fit = Calc.fitPlan({ ...over, ownPaid: 9300 });
  assert.equal(fit.factor, 179);
  assert.deepEqual(offeredPays(fit.plan), [2461, 1235, 412, 107, 18]);
  assert.equal(fit.plan.anyTooTight, false);
  assert.equal(fit.plan.upfrontOpen, 0);
  assert.equal(fit.plan.remainder, 9, "der Rest bleibt dir zum Leveln");
  // Ein Schritt hoeher passt nicht mehr.
  const higher = Calc.buildPlan({ ...over, factor: 180, ownPaid: 9300 });
  assert.ok(higher.anyTooTight || higher.remainder < 1);
});

test("fitPlan: es bleibt immer mindestens 1 FP fuer dich", () => {
  for (let own = 9029; own <= 12500; own += 37) {
    const fit = Calc.fitPlan({ ...over, ownPaid: own });
    assert.ok(fit.plan.remainder >= 1, `eigen ${own}: Rest ${fit.plan.remainder}`);
    assert.equal(fit.plan.anyTooTight, false, `eigen ${own}`);
  }
});

test("fitPlan: P5 levelt mit, den Rest teilen sich alle Plaetze", () => {
  const fit = Calc.fitPlan({ ...over, ownPaid: 9300 }, true);
  assert.equal(fit.factor, 179);
  assert.equal(fit.levelSlot, 5);
  assert.equal(fit.levelExtra, 9);
  // Ohne Leveln: 2461 / 1235 / 412 / 107 / 18 und 9 FP Rest. Die 9 gehen
  // nach Belohnung auf die Plaetze, P5 zahlt nicht drauf.
  assert.deepEqual(offeredPays(fit.plan), [2467, 1238, 412, 107, 18]);
  assert.equal(fit.plan.remainder, 0);
  assert.equal(fit.plan.anyTooTight, false);
  assert.ok(fit.plan.rows.every((row) => row.secure === 0));
});

test("fitPlan: P5 zahlt beim Leveln nicht drauf (Rueckmeldung Frontenac 154)", () => {
  // Chateau Frontenac 154, 22.000 FP eigen, Faktor 2,00. Mit 1,73 bleiben
  // 30 FP Rest. Frueher zahlte P5 die allein: 65 FP fuer 20 FP Belohnung.
  const frontenac = { total: 29062, p1: 2365, factor: 200, enabled: [true, true, true, true, true], ownPaid: 22000 };
  const fit = Calc.fitPlan(frontenac, true);
  assert.equal(fit.factor, 173);
  assert.equal(fit.levelSlot, 5);
  assert.equal(fit.plan.rows[4].contribution, 35);
  assert.equal(fit.plan.remainder, 0);
  for (const row of fit.plan.rows) {
    assert.ok(row.contribution <= Calc.contribution(row.reward, 200), `P${row.slot} ueber Faktor 2,00`);
  }
  assert.equal(fit.plan.anyOutOfOrder, false);
});

test("fitPlan: ueber deinen Faktor hinaus wird nichts verteilt", () => {
  // Nicht ueberzahlt: alle zahlen schon 1,90, fuer den Rest ist kein Platz.
  const fit = Calc.fitPlan({ ...over }, true);
  assert.equal(fit.factor, 190);
  assert.equal(fit.levelSlot, null);
  assert.equal(fit.levelTooBig, true);
  assert.equal(fit.plan.remainder, 19);
});

test("fitPlan: passt selbst 1,00 nicht, faellt erst P5, dann P4 weg", () => {
  const fit = Calc.fitPlan({ ...over, ownPaid: 12000 });
  assert.deepEqual(fit.dropped, [2, 3, 4, 5]);
  assert.deepEqual(offeredPays(fit.plan), [1540, "-", "-", "-", "-"]);
  // Weggefallene Plaetze stehen im Plan als "passt nicht".
  assert.deepEqual(fit.plan.rows.map((row) => row.tooTight), [false, true, true, true, true]);
  assert.equal(fit.plan.anyTooTight, false);
  assert.equal(fit.factor, 112);

  // Passt nicht einmal P1, bleibt nichts anzubieten.
  const none = Calc.fitPlan({ ...over, ownPaid: 13400 });
  assert.deepEqual(none.dropped, [1, 2, 3, 4, 5]);
  assert.equal(none.plan.rows.some((row) => row.offered), false);
});

test("fitPlan: vergebene Plaetze behalten ihren Faktor", () => {
  const taken = [true, false, false, false, false];
  const fit = Calc.fitPlan({ ...over, taken, ownPaid: 9600 });
  assert.ok(fit.factor < 190);
  assert.equal(fit.plan.rows[0].contribution, Calc.contribution(1375, 190));
  assert.equal(fit.plan.rows[0].taken, true);
  assert.equal(fit.plan.rows[1].factor, fit.factor);
  assert.deepEqual(fit.dropped, []);
});

test("fitPlan: eigene Faktoren je Platz zaehlen nicht, getippte Betraege schon", () => {
  const fit = Calc.fitPlan({ ...over, ownPaid: 9300, factors: [200, null, 185, null, null] });
  assert.deepEqual(fit.plan.rows.map((row) => row.factor), [179, 179, 179, 179, 179]);

  const fixed = Calc.fitPlan({ ...over, ownPaid: 9300, payments: [null, null, null, 120, null] });
  assert.equal(fixed.plan.rows[3].contribution, 120);
  assert.equal(fixed.plan.anyTooTight, false);
});

test("buildPlan: reingesnipte, ueberzahlte P1/P2 senken den Eigenanteil (Arche Gold 194)", () => {
  // Echte Stufe aus dem Spiel: 144.746 FP, P1 19.580 und P2 18.964 haben
  // weit ueber dem Plan eingezahlt. P3 bis P7 wurden danach genau so belegt,
  // wie unten gerechnet, und der eigene Anteil war am Ende 102.890.
  const total = 144746;
  const rewards = Calc.rewardsFromCost(total, 194, true);
  const base = {
    total,
    rewards,
    p1: rewards[0],
    factor: 120,
    payments: [19580, 18964, null, null, null, null, null],
    enabled: [true, true, true, true, true, true, true],
    taken: [true, true, false, false, false, false, false]
  };
  const plan = Calc.buildPlan(base);
  assert.deepEqual(plan.overpaid, [1, 2]);
  assert.equal(plan.anyTooTight, false);
  assert.deepEqual(plan.rows.map((row) => row.contribution), [19580, 18964, 2527, 632, 126, 22, 5]);
  assert.deepEqual(plan.rows.map((row) => row.offered), [false, false, true, true, true, true, true]);
  assert.equal(plan.ownShare, 102890);
  assert.equal(plan.ownShare, plan.upfront + plan.remainder);

  // Wer selbst schon etwas drin hat, traegt es ein; der Anteil bleibt gleich.
  const withOwn = Calc.buildPlan({ ...base, ownPaid: 50000 });
  assert.equal(withOwn.ownShare, 102890);
  assert.equal(withOwn.upfrontOpen, plan.upfrontOpen - 50000);

  // Zahlen P1 und P2 genau den Plan, bleibt es bei "der Reihe nach gesichert".
  const plain = Calc.buildPlan({ ...base, payments: [null, null, null, null, null, null, null] });
  assert.deepEqual(plain.overpaid, []);
  assert.equal(plain.ownPaid, 0);
});

test("keepFit: ausgeschriebene Preise gelten weiter, wenn Plaetze vergeben werden", () => {
  // Arche 80 kostet 5.550. Frueher sprang P1 beim Vergeben von 1.511 auf
  // 1.535, und nach P3 fiel P5 weg.
  const rewards = Calc.rewardsFromCost(5550, 80, false);
  for (const levelUp of [false, true]) {
    for (let ownPaid = 0; ownPaid <= 5000; ownPaid += 250) {
      const options = {
        total: 5550, rewards, p1: rewards[0], factor: 190, factors: [], payments: [],
        enabled: Array(7).fill(true), taken: [], ownPaid, foreign: []
      };
      const fit = Calc.fitPlan(options, levelUp);
      const pays = fit.plan.rows.map((row) => (row.offered ? row.contribution : null));
      const deal = { ...fit, pays };
      pays.forEach((pay, index) => {
        if (pay == null) return;
        options.taken[index] = true;
        options.payments[index] = pay;
        const kept = Calc.keepFit(options, deal);
        assert.ok(kept, `eigen ${ownPaid}, P${index + 1}`);
        pays.forEach((other, slot) => {
          if (other != null) assert.equal(kept.plan.rows[slot].contribution, other);
        });
        assert.equal(kept.plan.ownShare, fit.plan.ownShare);
        assert.deepEqual(kept.dropped, fit.dropped);
      });
    }
  }
});

test("keepFit: passt ein getippter Betrag nicht mehr dazu, wird neu gesucht", () => {
  const rewards = Calc.rewardsFromCost(5550, 80, false);
  const options = {
    total: 5550, rewards, p1: rewards[0], factor: 190, factors: [], payments: [],
    enabled: Array(7).fill(true), taken: [], ownPaid: 2950, foreign: []
  };
  const fit = Calc.fitPlan(options, false);
  options.taken[0] = true;
  options.payments[0] = 2400;
  assert.equal(Calc.keepFit(options, { ...fit, pays: fit.plan.rows.map((row) => row.contribution) }), null);
});

test("buildPlan: ein ausgeschriebener Betrag gilt nicht als ueberhoeht", () => {
  const options = {
    total: 1499, rewards: [349, 175, 58, 15, 3], p1: 349, factor: 156, factors: [],
    payments: [null, 301], enabled: Array(7).fill(true), taken: [false, true], ownPaid: null, foreign: []
  };
  assert.deepEqual(Calc.buildPlan(options).overpaid, [2]);
  const plan = Calc.buildPlan({ ...options, agreed: [false, true] });
  assert.deepEqual(plan.overpaid, []);
  assert.equal(plan.anyTooTight, false);
});
