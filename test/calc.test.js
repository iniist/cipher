/**
 * Einheitentests fuer den Rechenkern, gerechnet mit den Belohnungen aus
 * rewardsFromCost. Die Belohnungsregel selbst prueft prestige.test.js, alle
 * Betraege auf einmal messlatte.test.js.
 */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const Calc = require("../calc.js");
const Messlatte = require("../tools/messlatte.js");

/** Festgehaltene Stufenkosten, unabhaengig vom naechsten Kosten-Import. */
const KOSTEN = Messlatte.lesen().kosten;

/** Die Angaben fuer buildPlan zu einer echten Stufe, alle Plaetze angeboten. */
function stufe(id, level, factor) {
  const total = KOSTEN[id][level - 1];
  const rewards = Calc.rewardsFromCost(total, level, Calc.isGold(id, level));
  return { total, rewards, factor, enabled: rewards.map(() => true) };
}

/** Jede Stufe jedes Bauwerks, `schritt` duennt aus. */
function* alleStufen(schritt = 1) {
  for (const [id, costs] of Object.entries(KOSTEN)) {
    for (let level = 1; level <= costs.length; level += schritt) yield [id, level];
  }
}

// Arche 80: 5.550 FP, Belohnungen 808 / 404 / 135 / 34 / 7. Bei 1,90 zahlt die
// Gilde 1.535 / 768 / 257 / 65 / 13, bei 2,00 1.616 / 808 / 270 / 68 / 14.
const arche = stufe("The_Arc", 80, 190);
const arche2 = stufe("The_Arc", 80, 200);

/** Was ein Plan je Platz anbietet, "-" fuer nicht angeboten. */
const offeredPays = (plan) => plan.rows.map((row) => (row.offered ? row.contribution : "-"));
const art = (plan) => plan.rows.map((row) =>
  row.foreign ? "fremd" : row.taken ? "vergeben" : row.offered ? "offen" : "aus");

test("die Beispielstufe hat die Betraege, auf denen die Tests unten beruhen", () => {
  assert.equal(arche.total, 5550);
  assert.deepEqual(arche.rewards, [808, 404, 135, 34, 7]);
  assert.deepEqual(offeredPays(Calc.buildPlan(arche)), [1535, 768, 257, 65, 13]);
  assert.deepEqual(offeredPays(Calc.buildPlan(arche2)), [1616, 808, 270, 68, 14]);
});

test("contribution rundet mit dem Arche-Faktor kaufmaennisch", () => {
  assert.equal(Calc.contribution(100, 190), 190);
  assert.equal(Calc.contribution(35, 190), 67, "66,5 wird aufgerundet");
  assert.equal(Calc.contribution(7, 192), 13, "13,44 wird abgerundet");
  assert.equal(Calc.contribution(0, 200), 0);
});

// ------------------------------------------------------------ Absicherung
//
// Die Spielregel, unabhaengig von der Formel in calc.js nachgestellt: Plaetze
// gehen nach dem Betrag, bei Gleichstand bleibt vorn, wer zuerst da war. Ein
// Angreifer kann alles einzahlen, was noch offen ist — neu oder obendrauf auf
// das, was er schon drin hat.

/** Der hoechste Betrag, auf den es ein Angreifer von unterhalb `pay` bringt. */
function angriff(offen, fremde, pay) {
  return offen + Math.max(0, ...fremde.filter((amount) => amount < pay));
}

/** Den Plan der Reihe nach durchspielen und jeden Platz angreifen. */
function angreifen(plan, options, wo) {
  const fremde = options.foreign || [];
  const vergeben = plan.rows.filter((row) => row.taken);
  const mitStand = options.ownPaid != null || fremde.length > 0;
  let offen = plan.total;
  if (mitStand) {
    offen -= plan.ownPaid + fremde.reduce((a, b) => a + b, 0) +
      vergeben.reduce((sum, row) => sum + row.contribution, 0);
  }

  for (const row of plan.rows) {
    if (!row.offered && !(row.taken && !mitStand)) continue;
    const pay = row.contribution;
    offen -= row.secure;
    assert.ok(offen >= pay, `${wo} P${row.slot}: passt nicht mehr hinein`);

    const faellt = (rest) => angriff(rest - pay, fremde, pay) > pay ||
      (mitStand && vergeben.some((other) => angriff(rest, fremde, other.contribution) > other.contribution));
    assert.ok(!faellt(offen), `${wo} P${row.slot}: laesst sich ueberbieten`);
    if (row.secure > 0) assert.ok(faellt(offen + 1), `${wo} P${row.slot}: sichert mehr als noetig`);
    offen -= pay;
  }
  assert.equal(offen, plan.remainder, `${wo}: Rest`);
}

test("kein Platz laesst sich ueberbieten, und keiner sichert 1 FP zu viel", () => {
  let plaene = 0;
  for (const [id, level] of alleStufen()) {
    for (const factor of [100, 120, 190, 200]) {
      const basis = stufe(id, level, factor);
      const pays = basis.rewards.map((reward) => Calc.contribution(reward, factor));
      const lagen = {
        "alle offen": {},
        "P1 vergeben": { taken: [true] },
        "P2 aus": { enabled: basis.enabled.map((on, index) => index !== 1) },
        "eigener Stand": { ownPaid: Math.floor(basis.total * 0.2) },
        "P1 vergeben mit Stand": { taken: [true], ownPaid: 0 },
        "Fremder legt nach": { foreign: [Math.ceil(pays[1] * 0.6)] },
        "P1 vergeben, Fremder legt nach": {
          taken: [true], payments: [Math.ceil(pays[0] * 0.75)], foreign: [Math.ceil(pays[1] * 0.3)]
        }
      };
      for (const [lage, abweichung] of Object.entries(lagen)) {
        const options = { ...basis, ...abweichung };
        angreifen(Calc.buildPlan(options), options, `${id} ${level}, ${factor}, ${lage}`);
        plaene++;
      }
    }
  }
  assert.ok(plaene > 400000, `nur ${plaene} Plaene`);
});

test("jeder FP ist verteilt, nichts ist negativ", () => {
  for (const [id, level] of alleStufen()) {
    for (const factor of [100, 190, 200]) {
      const plan = Calc.buildPlan(stufe(id, level, factor));
      const wo = `${id} Stufe ${level} Faktor ${factor}`;
      assert.equal(plan.external + plan.ownShare, plan.total, wo);
      assert.equal(plan.upfront + plan.remainder, plan.ownShare, wo);
      assert.ok(plan.ownShare >= 0 && plan.external >= 0 && plan.remainder >= 0 && plan.upfront >= 0, wo);
      // Nur auf Stufe 1 (44 FP) bleiben nach dem Runden 3 FP fuer 4 FP von P3.
      if (level > 1) assert.equal(plan.anyTooTight, false, wo);
      for (const row of plan.rows) {
        assert.equal(row.offered || row.tooTight, row.reward > 0, `${wo} P${row.slot}`);
        assert.equal(row.secure == null, !row.offered, `${wo} P${row.slot}`);
      }
    }
  }
});

test("nach P1 braucht P2 hoechstens 3 FP", () => {
  // Die Belohnungen halbieren sich bis auf das Runden. Darum steht bei P2 fast
  // immer "Sicher" oder ein winziger Betrag.
  for (const [id, level] of alleStufen()) {
    for (const factor of [100, 120, 190, 200]) {
      const [first, second] = Calc.buildPlan(stufe(id, level, factor)).rows;
      if (first.offered && second.offered) assert.ok(second.secure <= 3, `${id} ${level} ${factor}: ${second.secure}`);
    }
  }
});

// ---------------------------------------------------- Angeboten, vergeben, aus

test("buildPlan laesst abgewaehlte Plaetze aus", () => {
  const plan = Calc.buildPlan({ ...arche, enabled: [true, false, true, false, false] });
  assert.deepEqual(offeredPays(plan), [1535, "-", 257, "-", "-"]);
  assert.equal(plan.external, 1535 + 257);
  assert.equal(plan.ownShare, 5550 - 1535 - 257);
});

test("buildPlan kommt ohne angebotene Plaetze aus", () => {
  const plan = Calc.buildPlan({ ...arche, enabled: [false, false, false, false, false] });
  assert.equal(plan.external, 0);
  assert.equal(plan.upfront, 0);
  assert.equal(plan.ownShare, 5550);
  assert.equal(plan.remainder, 5550);
  assert.equal(plan.anyTooTight, false);
});

test("vergebene Plaetze bleiben Fremdkapital", () => {
  const all = Calc.buildPlan(arche);
  const rest = Calc.buildPlan({ ...arche, taken: [true, true, false, false, false] });

  assert.deepEqual(art(rest), ["vergeben", "vergeben", "offen", "offen", "offen"]);
  assert.equal(rest.external, all.external);
  assert.equal(rest.ownShare, all.ownShare);
  assert.equal(rest.upfront, all.upfront);
  // Die Absicherung der offenen Plaetze rechnet ab dem Stand nach P2.
  assert.deepEqual(rest.rows.map((row) => row.secure), all.rows.map((row) => row.secure));
  assert.equal(rest.upfrontOpen, all.rows[2].secure + all.rows[3].secure + all.rows[4].secure);
  assert.equal(all.upfrontOpen, all.upfront);
});

test("vergeben zaehlt nur fuer angebotene Plaetze", () => {
  const plan = Calc.buildPlan({ ...arche, enabled: [false, true, true, true, true], taken: [true] });
  assert.equal(plan.rows[0].taken, false);
  assert.equal(plan.rows[0].offered, false);
  assert.equal(plan.rows[0].secure, null);
});

test("ein Platz ohne Belohnung wird nicht angeboten", () => {
  // Castel del Monte 112 zahlt auf P7 nichts aus.
  const plan = Calc.buildPlan(stufe("Castel_del_Monte", 112, 100));
  assert.equal(plan.rows[6].reward, 0);
  assert.equal(plan.rows[6].offered, false);
  assert.equal(plan.rows[5].offered, true);
});

test("Plaetze, die nicht mehr hineinpassen, sind markiert", () => {
  // Offen sind 1.050 FP: P1 (1.535) passt nicht, die uebrigen schon.
  const plan = Calc.buildPlan({ ...arche, ownPaid: 4500 });
  assert.equal(plan.anyTooTight, true);
  assert.equal(plan.rows[0].tooTight, true);
  assert.equal(plan.rows[1].offered, true);
  assert.equal(plan.external + plan.ownShare, plan.total);
});

// ------------------------------------------------------------- Chat-Zeile

test("chatLine listet die offenen Plaetze von hinten nach vorne", () => {
  const plan = Calc.buildPlan(arche);
  assert.equal(Calc.chatLine(plan, "Dani Arche", false), "Dani Arche P5 P4 P3 P2 P1");
  assert.equal(Calc.chatLine(plan, "Dani Arche", true), "Dani Arche P5(13) P4(65) P3(257) P2(768) P1(1535)");
  assert.equal(Calc.chatLine(plan, "", false), "P5 P4 P3 P2 P1");

  const vergeben = Calc.buildPlan({ ...arche, taken: [true, true] });
  assert.equal(Calc.chatLine(vergeben, "Dani", false), "Dani P5 P4 P3");
  const leer = Calc.buildPlan({ ...arche, enabled: [false, false, false, false, false] });
  assert.equal(Calc.chatLine(leer, "Arche", false), "");
});

// ---------------------------------------------------------- Faktor je Platz

test("lauter gleiche Faktoren ergeben den Plan des einen Faktors", () => {
  for (const [id, level] of alleStufen(7)) {
    for (const factor of [100, 120, 190]) {
      const basis = stufe(id, level, factor);
      assert.deepEqual(Calc.buildPlan({ ...basis, factors: basis.rewards.map(() => factor) }),
        Calc.buildPlan(basis), `${id} Stufe ${level} Faktor ${factor}`);
    }
  }
});

test("fehlende Eintraege in factors fallen auf den Standardfaktor zurueck", () => {
  for (const factors of [[null, null, null, null, null], [], [null], undefined]) {
    assert.deepEqual(Calc.buildPlan({ ...arche, factors }), Calc.buildPlan(arche), JSON.stringify(factors));
  }
});

test("ein eigener Faktor wirkt nur auf seinen Platz und die Plaetze darunter", () => {
  const gleich = Calc.buildPlan(arche);
  const schwach = Calc.buildPlan({ ...arche, factors: [null, null, 180, null, null] });

  assert.deepEqual(schwach.rows.slice(0, 2), gleich.rows.slice(0, 2));
  assert.deepEqual(schwach.rows.map((row) => row.factor), [190, 190, 180, 190, 190]);
  // P3 zahlt 243 statt 257; um die 14 FP steigt der Eigenanteil.
  assert.equal(schwach.rows[2].contribution, 243);
  assert.equal(schwach.ownShare, gleich.ownShare + 14);
  // Ein kleinerer Beitrag ist leichter zu ueberbieten: mehr sichern.
  assert.equal(schwach.rows[2].secure, gleich.rows[2].secure + 28);
});

test("zwischen 1,30 und 2,00 ueberholt keine kleinere Belohnung", () => {
  // Darauf verlaesst sich die Warnung in app.js: In diesem Bereich meldet sie
  // nur getippte Betraege. Der schlechteste Fall ist der bessere Platz mit dem
  // schwaechsten gegen den schlechteren mit dem staerksten Faktor.
  for (const [id, level] of alleStufen()) {
    const { rewards } = stufe(id, level, 190);
    rewards.forEach((better, index) => {
      for (const worse of rewards.slice(index + 1)) {
        if (better > worse) {
          assert.ok(Calc.contribution(better, 130) >= Calc.contribution(worse, 200), `${id} ${level}: ${better}/${worse}`);
        }
      }
    });
  }
});

// --------------------------------------------------------- Betrag je Platz

test("ein getippter Betrag ersetzt den gerechneten und verschiebt die Plaetze darunter", () => {
  const normal = Calc.buildPlan(arche);
  const plan = Calc.buildPlan({ ...arche, payments: [null, null, 500, null, null] });

  assert.deepEqual(plan.rows.map((row) => row.contribution), [1535, 768, 500, 65, 13]);
  assert.deepEqual(plan.rows.map((row) => row.fixed), [false, false, true, false, false]);
  // Vor P3 sind 767 offen: 500 sind schon sicher, 257 brauchen noch 253.
  assert.equal(normal.rows[2].secure, 253);
  assert.equal(plan.rows[2].secure, 0);
  // Danach bleiben 267 statt 257, also braucht P4 10 FP mehr.
  assert.equal(plan.rows[3].secure, normal.rows[3].secure + 10);
  assert.equal(normal.ownShare - plan.ownShare, 500 - 257);
});

test("egal wann das Geld hereinkommt, der Eigenanteil bleibt derselbe", () => {
  // P3 als Zusage an seiner Stelle, oder schon vorab im Topf: Es aendert nur,
  // wann du wie viel vorstreckst.
  const pays = [1616, 808, 500, 68, 14];
  const zusage = Calc.buildPlan({ ...arche2, payments: pays });

  let rest = 5550 - pays[2];
  let vorab = 0;
  [pays[0], pays[1], pays[3], pays[4]].forEach((pay) => {
    const noetig = Math.max(0, rest - 2 * pay);
    vorab += noetig;
    rest -= noetig + pay;
  });
  assert.equal(zusage.upfront, vorab);
  assert.equal(zusage.ownShare, vorab + rest);
});

test("ein getippter Betrag kann die Reihenfolge kippen", () => {
  assert.equal(Calc.buildPlan(arche).anyOutOfOrder, false);
  const kaputt = Calc.buildPlan({ ...arche, payments: [null, null, null, 300, null] });
  assert.equal(kaputt.anyOutOfOrder, true);
  assert.equal(kaputt.rows[3].outOfOrder, true);
  assert.equal(kaputt.rows[2].outOfOrder, false, "gemeldet wird der ueberholende Platz");
  // Viel auf einem hohen Platz ist in Ordnung.
  assert.equal(Calc.buildPlan({ ...arche, payments: [3000] }).anyOutOfOrder, false);
});

test("Betraege unter oder gleich null zaehlen als nicht gesetzt", () => {
  for (const payments of [[0], [-5], []]) {
    assert.deepEqual(Calc.buildPlan({ ...arche, payments }), Calc.buildPlan(arche));
  }
});

// ---------------------------------------------------------- Eigener Stand

test("gesnipte Plaetze sind ein Stand: leer heisst 0 eigene FP", () => {
  // P1 und P2 zahlen 2.500 und 2.499 statt 1.616 und 808. Offen sind 551:
  // P3 vertraegt 540, P4 danach 136, P5 28.
  const base = { ...arche2, payments: [2500, 2499], taken: [true, true] };
  const plan = Calc.buildPlan(base);
  assert.deepEqual(plan.overpaid, [1, 2]);
  assert.deepEqual(plan, Calc.buildPlan({ ...base, ownPaid: 0 }));
  assert.deepEqual(plan.rows.map((row) => row.contribution), [2500, 2499, 270, 68, 14]);
  assert.deepEqual(plan.rows.map((row) => row.secure), [0, 0, 11, 134, 40]);
  assert.equal(plan.upfrontOpen, 185);
  assert.equal(plan.remainder, 14);
  assert.equal(plan.ownShare, 199);
  assert.equal(plan.external, 5351);
});

test("mit eigenem Stand zaehlt, was du schon eingezahlt hast", () => {
  const plan = Calc.buildPlan({ ...arche2, payments: [2500, 2499], taken: [true, true], ownPaid: 10 });
  assert.equal(plan.rows[2].secure, 1);
  assert.equal(plan.ownPaid, 10);
  assert.equal(plan.upfront, 10 + 1 + 134 + 40);
  assert.equal(plan.ownShare, 199);
});

test("mit eigenem Stand werden auch vergebene Plaetze abgesichert", () => {
  // P3 zahlt 900 und vertruege 1.800 offen, P2 mit 1.000 aber nur 1.000.
  const plan = Calc.buildPlan({
    ...arche2, payments: [2000, 1000, 900], enabled: [true, true, true, false, false],
    taken: [true, true], ownPaid: 0
  });
  assert.equal(plan.rows[2].secure, 5550 - 3000 - 1000);
  assert.equal(plan.remainder, 100);
});

test("ohne Angaben ist der eigene Stand 0", () => {
  assert.equal(Calc.buildPlan(arche).ownPaid, 0);
});

test("reingesnipte P1/P2 senken den Eigenanteil (Arche Gold 194)", () => {
  // Echte Stufe aus dem Spiel: P3 bis P7 wurden genau so belegt, und der
  // eigene Anteil war am Ende 102.890.
  const rewards = Calc.rewardsFromCost(144746, 194, true);
  const base = {
    total: 144746, rewards, factor: 120, payments: [19580, 18964],
    enabled: rewards.map(() => true), taken: [true, true]
  };
  const plan = Calc.buildPlan(base);
  assert.deepEqual(plan.overpaid, [1, 2]);
  assert.equal(plan.anyTooTight, false);
  assert.deepEqual(plan.rows.map((row) => row.contribution), [19580, 18964, 2527, 632, 126, 22, 5]);
  assert.equal(plan.ownShare, 102890);

  const withOwn = Calc.buildPlan({ ...base, ownPaid: 50000 });
  assert.equal(withOwn.ownShare, 102890);
  assert.equal(withOwn.upfrontOpen, plan.upfrontOpen - 50000);

  // Zahlen P1 und P2 genau den Plan, bleibt es bei "der Reihe nach gesichert".
  assert.deepEqual(Calc.buildPlan({ ...base, payments: [] }).overpaid, []);
});

test("ein so ausgeschriebener Betrag gilt nicht als gesnipt", () => {
  const options = { ...stufe("Notre_Dame", 42, 156), payments: [null, 301], taken: [false, true] };
  assert.deepEqual(Calc.buildPlan(options).overpaid, [2]);
  const plan = Calc.buildPlan({ ...options, agreed: [false, true] });
  assert.deepEqual(plan.overpaid, []);
  assert.equal(plan.anyTooTight, false);
});

// ----------------------------------------------------- Fremdeinzahlungen

test("eine Fremdeinzahlung steht auf dem Platz, den sie behaelt", () => {
  // 300 FP sind mehr als P3 (270), aber weniger als P2 (808).
  const plan = Calc.buildPlan({ ...arche2, foreign: [300] });
  assert.deepEqual(art(plan), ["offen", "offen", "fremd", "offen", "offen"]);
  assert.equal(plan.rows[2].contribution, 300);
  assert.deepEqual(plan.foreignPlaces, [3]);
  assert.equal(plan.foreignLoose, 0);
});

test("mehrere Fremde werden sortiert, egal in welcher Reihenfolge sie kommen", () => {
  const plan = Calc.buildPlan({ ...arche2, foreign: [5, 300, 2000] });
  assert.deepEqual(art(plan), ["fremd", "offen", "fremd", "offen", "offen"]);
  assert.deepEqual(plan.rows.map((row) => row.contribution), [2000, 808, 300, 68, 14]);
  // 5 FP sind weniger als jeder Platz der Gilde: kein Platz.
  assert.deepEqual(plan.foreignPlaces, [null, 3, 1]);
  assert.equal(plan.foreignLoose, 5);
});

test("bei gleichem Betrag behaelt die Fremdeinzahlung den Platz", () => {
  const plan = Calc.buildPlan({ ...arche2, foreign: [808] });
  assert.deepEqual(art(plan), ["offen", "fremd", "offen", "offen", "offen"]);
  assert.equal(plan.anyOutOfOrder, false);
  assert.deepEqual(Calc.buildPlan({ ...arche2, foreign: [807] }).foreignPlaces, [3]);
});

test("einen Platz, den du nicht anbietest, nimmt jede Fremdeinzahlung", () => {
  const plan = Calc.buildPlan({ ...arche2, enabled: [true, true, true, false, false], foreign: [40] });
  assert.deepEqual(art(plan), ["offen", "offen", "offen", "fremd", "aus"]);
  assert.deepEqual(plan.foreignPlaces, [4]);
});

test("vergebene Plaetze verschiebt eine Fremdeinzahlung nicht", () => {
  const plan = Calc.buildPlan({ ...arche2, taken: [true], payments: [1616], foreign: [900] });
  assert.deepEqual(art(plan), ["vergeben", "fremd", "offen", "offen", "offen"]);
  assert.equal(plan.anyOutOfOrder, false);

  // Mehr als der vergebene Platz darueber: im Spiel stuende sie vor ihm. Der
  // Plan meldet es, statt still umzusortieren.
  const wrong = Calc.buildPlan({ ...arche2, taken: [true], payments: [1616], foreign: [2000] });
  assert.deepEqual(art(wrong), ["vergeben", "fremd", "offen", "offen", "offen"]);
  assert.equal(wrong.rows[1].outOfOrder, true);
});

test("Fremdeinzahlungen zaehlen als Fremdkapital und senken die Absicherung", () => {
  // Offen sind 5.250. Vor P1 duerfen es 3.232 sein, weniger die 300, die
  // nachlegen koennten: 2.932. Damit ist auch P2 sicher.
  const plan = Calc.buildPlan({ ...arche2, foreign: [300] });
  assert.equal(plan.ownPaid, 0);
  assert.deepEqual(plan.rows.map((row) => row.secure), [2318, 0, null, 372, 40]);
  assert.equal(plan.external, 1616 + 808 + 300 + 68 + 14);
  assert.equal(plan.remainder, 14);
  assert.equal(plan.ownShare, plan.upfront + plan.remainder);
  assert.equal(Calc.chatLine(plan, "X", true), "X P5(14) P4(68) P2(808) P1(1616)");

  const mitStand = Calc.buildPlan({ ...arche2, foreign: [300], ownPaid: 2000 });
  assert.equal(mitStand.rows[0].secure, 318);
  assert.equal(mitStand.upfront, 2000 + 318 + 372 + 40);
});

test("eine Fremdeinzahlung ohne Platz liegt trotzdem im Bauwerk", () => {
  const plan = Calc.buildPlan({ ...arche2, foreign: [5] });
  assert.deepEqual(art(plan), ["offen", "offen", "offen", "offen", "offen"]);
  assert.equal(plan.foreignLoose, 5);
  assert.equal(plan.external, 1616 + 808 + 270 + 68 + 14 + 5);
});

test("ein vergebener Platz vertraegt nur, was ein kleinerer Fremder nicht einholt", () => {
  // P1 hat 1.200 drin, ein Fremder 300: Offen bleiben duerfen 900.
  const plan = Calc.buildPlan({ ...arche2, taken: [true], payments: [1200], foreign: [300] });
  assert.equal(plan.rows[1].secure, 5550 - 1200 - 300 - 900);
});

test("leere und negative Fremdeinzahlungen zaehlen nicht", () => {
  for (const foreign of [[], [0, -5]]) {
    assert.deepEqual(Calc.buildPlan({ ...arche2, foreign }), Calc.buildPlan(arche2));
  }
});

// ------------------------------------------------------- Faktor anpassen
//
// Der Reihe nach sichert man auf Arche 80 bei 1,90 insgesamt 2.899 FP. Wer
// mehr drin hat, bekommt nicht mehr alle Plaetze unter.

test("fitPlan: ohne Ueberzahlung bleibt dein Faktor", () => {
  assert.equal(Calc.buildPlan(arche).upfront, 2899);
  const fit = Calc.fitPlan({ ...arche, ownPaid: 2899 });
  assert.equal(fit.factor, 190);
  assert.deepEqual(fit.dropped, []);
  assert.deepEqual(fit.plan, Calc.buildPlan({ ...arche, ownPaid: 2899 }));
});

test("fitPlan: ueberzahlt sinkt der Faktor, bis alle Plaetze passen", () => {
  // Offen sind 2.600. Bei 1,87 zahlt die Gilde 2.595, bei 1,88 waeren es 2.610.
  assert.equal(Calc.buildPlan({ ...arche, ownPaid: 2950 }).anyTooTight, true);
  const fit = Calc.fitPlan({ ...arche, ownPaid: 2950 });
  assert.equal(fit.factor, 187);
  assert.deepEqual(offeredPays(fit.plan), [1511, 755, 252, 64, 13]);
  assert.equal(fit.plan.anyTooTight, false);
  assert.equal(fit.plan.upfrontOpen, 0);
  assert.equal(fit.plan.remainder, 5);
});

test("fitPlan: es bleibt immer mindestens 1 FP fuer dich", () => {
  for (let own = 2899; own <= 5500; own += 17) {
    const fit = Calc.fitPlan({ ...arche, ownPaid: own });
    assert.ok(fit.plan.remainder >= 1, `eigen ${own}: Rest ${fit.plan.remainder}`);
    assert.equal(fit.plan.anyTooTight, false, `eigen ${own}`);
  }
});

test("fitPlan: P5 levelt mit, den Rest teilen sich alle Plaetze nach Belohnung", () => {
  const fit = Calc.fitPlan({ ...arche, ownPaid: 2950 }, true);
  assert.equal(fit.factor, 187);
  assert.equal(fit.levelSlot, 5);
  assert.equal(fit.levelExtra, 5);
  assert.deepEqual(offeredPays(fit.plan), [1514, 757, 252, 64, 13]);
  assert.equal(fit.plan.remainder, 0);
  assert.ok(fit.plan.rows.every((row) => row.secure === 0));
});

test("fitPlan: beim Leveln zahlt kein Platz ueber deinem Faktor", () => {
  let gelevelt = 0;
  for (const [id, level] of alleStufen(9)) {
    const basis = stufe(id, level, 200);
    const fit = Calc.fitPlan({ ...basis, ownPaid: Math.floor(basis.total * 0.75) }, true);
    if (!fit.levelSlot) continue;
    gelevelt++;
    assert.equal(fit.plan.remainder, 0);
    assert.equal(fit.plan.anyOutOfOrder, false);
    for (const row of fit.plan.rows) {
      if (row.offered) assert.ok(row.contribution <= Calc.contribution(row.reward, 200), `${id} ${level} P${row.slot}`);
    }
  }
  assert.ok(gelevelt > 100, `nur ${gelevelt} Stufen gelevelt`);

  // Nicht ueberzahlt: alle zahlen schon 1,90, fuer den Rest ist kein Platz.
  const voll = Calc.fitPlan(arche, true);
  assert.equal(voll.factor, 190);
  assert.equal(voll.levelSlot, null);
  assert.equal(voll.levelTooBig, true);
  assert.equal(voll.plan.remainder, 13);
});

test("fitPlan: passt selbst 1,00 nicht, faellt erst P5, dann P4 weg", () => {
  // Offen sind 1.350, alle fuenf kosten bei 1,00 schon 1.388.
  const fit = Calc.fitPlan({ ...arche, ownPaid: 4200 });
  assert.deepEqual(fit.dropped, [4, 5]);
  assert.equal(fit.factor, 100);
  assert.deepEqual(offeredPays(fit.plan), [808, 404, 135, "-", "-"]);
  assert.deepEqual(fit.plan.rows.map((row) => row.tooTight), [false, false, false, true, true]);
  assert.equal(fit.plan.anyTooTight, false);

  // Passt nicht einmal P1, bleibt nichts anzubieten.
  const none = Calc.fitPlan({ ...arche, ownPaid: 4800 });
  assert.deepEqual(none.dropped, [1, 2, 3, 4, 5]);
  assert.equal(none.plan.rows.some((row) => row.offered), false);
});

test("fitPlan: vergebene Plaetze behalten ihren Faktor", () => {
  // P1 hat 1.535 gezahlt, offen sind 1.065: 1,83 fuer den Rest.
  const fit = Calc.fitPlan({ ...arche, taken: [true], ownPaid: 2950 });
  assert.equal(fit.plan.rows[0].contribution, 1535);
  assert.equal(fit.factor, 183);
  assert.deepEqual(offeredPays(fit.plan), ["-", 739, 247, 62, 13]);
  assert.deepEqual(fit.dropped, []);
});

test("fitPlan: eigene Faktoren je Platz zaehlen nicht, getippte Betraege schon", () => {
  const fit = Calc.fitPlan({ ...arche, ownPaid: 2950, factors: [200, null, 185, null, null] });
  assert.deepEqual(fit.plan.rows.map((row) => row.factor), [187, 187, 187, 187, 187]);
  const fixed = Calc.fitPlan({ ...arche, ownPaid: 2950, payments: [null, null, null, 120, null] });
  assert.equal(fixed.plan.rows[3].contribution, 120);
  assert.equal(fixed.plan.anyTooTight, false);
});

test("keepFit: ausgeschriebene Preise gelten weiter, wenn Plaetze vergeben werden", () => {
  for (const levelUp of [false, true]) {
    for (let ownPaid = 0; ownPaid <= 5000; ownPaid += 250) {
      const options = { ...arche, factors: [], payments: [], taken: [], ownPaid, foreign: [] };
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
  const options = { ...arche, taken: [], ownPaid: 2950 };
  const fit = Calc.fitPlan(options, false);
  const deal = { ...fit, pays: fit.plan.rows.map((row) => row.contribution) };
  assert.equal(Calc.keepFit({ ...options, taken: [true], payments: [2400] }, deal), null);
});
