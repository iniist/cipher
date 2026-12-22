/*!
 * cipher — Rechenkern
 *
 * Reine Funktionen ohne DOM- und ohne Speicherzugriff. Alles, was hier drin
 * steht, laesst sich isoliert testen (siehe test/calc.test.js).
 *
 * Begriffe:
 *   Gesamtkosten   Forge-Punkte, die eine Stufe insgesamt kostet.
 *   P1..P5         Die fuenf Maezen-Plaetze. P1 zahlt am meisten Belohnung aus.
 *   Faktor         Arche-Bonus als Ganzzahl in Prozent (190 = 1,90).
 *   Einzahlen      Was ein Foerderer zahlen muss, um den Platz zu bekommen.
 *   Sichern        Was du selbst vorab einzahlst, damit der Platz nicht
 *                  ueberboten werden kann.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CipherCalc = factory();
})(typeof self !== "undefined" ? self : globalThis, function () {
  "use strict";

  /** Anzahl der Maezen-Plaetze. */
  var SLOTS = 5;

  /** Toleranz gegen Gleitkomma-Rauschen beim Runden. */
  var EPSILON = 1e-7;

  // ------------------------------------------------- Prestige (ab 5.11.2026)

  /**
   * Die 21 Bauwerke mit Gold-Kategorie (InnoGames-Support, Artikel 7009).
   * Alle anderen bleiben Kupfer und enden bei Stufe 200.
   */
  var GOLD_BUILDINGS = {
    "Statue_of_Zeus": true, "Colosseum": true, "Cathedral_of_Aachen": true,
    "St._Mark's_Basilica": true, "Castel_del_Monte": true, "Deal_Castle": true,
    "Royal_Albert_Hall": true, "Alcatraz": true, "Château_Frontenac": true,
    "Lotus_Temple": true, "The_Arc": true, "Arctic_Orangery": true,
    "Seed_Vault": true, "The_Kraken": true, "The_Blue_Galaxy": true,
    "Terracotta_Army": true, "Himeji_Castle": true, "The_Virgo_Project": true,
    "Space_Carrier": true, "Observatory": true, "Shattered_Horizon_Siphon": true
  };

  /** Hoechste Stufe eines Bauwerks ohne Gold-Kategorie. */
  var COPPER_MAX_LEVEL = 200;

  /** Ab dieser geförderten Stufe ist ein Gold-Bauwerk in der Gold-Kategorie. */
  var GOLD_FROM_LEVEL = 101;

  /**
   * Anteil der Stufenkosten, der an die Maezen geht (Artikel 7011), nach der
   * Stufe, die gefoerdert wird. Oberhalb von 500 nennt der Artikel keinen
   * Wert; es gilt der letzte.
   */
  var REWARD_SHARES = [[9, 25], [39, 30], [69, 40], [100, 25], [200, 15],
    [300, 10], [400, 7], [Infinity, 5]];

  /**
   * Ob eine Stufe zur Gold-Kategorie gehoert.
   * @param {string} buildingId
   * @param {number} level Die Stufe, die gefoerdert wird
   * @returns {boolean}
   */
  function isGold(buildingId, level) {
    return GOLD_BUILDINGS[buildingId] === true && level >= GOLD_FROM_LEVEL;
  }

  /** Ob ein Bauwerk ueberhaupt eine Gold-Kategorie hat. */
  function hasGold(buildingId) {
    return GOLD_BUILDINGS[buildingId] === true;
  }

  /** Hoechste Stufe, die sich foerdern laesst; null heisst ohne Grenze. */
  function maxLevelOf(buildingId) {
    return hasGold(buildingId) ? null : COPPER_MAX_LEVEL;
  }

  /** Maezen-Anteil an den Stufenkosten in Prozent. */
  function rewardShare(level) {
    for (var i = 0; i < REWARD_SHARES.length; i++) {
      if (level <= REWARD_SHARES[i][0]) return REWARD_SHARES[i][1];
    }
    return REWARD_SHARES[REWARD_SHARES.length - 1][1];
  }

  /**
   * Kategorie, Zahl der Plaetze und Maezen-Anteil einer Stufe; dazu die
   * Anteile der Nachbarstufen, wo sie sich unterscheiden.
   * @param {string} buildingId
   * @param {number} level Die Stufe, die gefoerdert wird
   * @returns {{gold:boolean, slots:number, share:number,
   *   before:{level:number, share:number}|null,
   *   after:{level:number, share:number, gold:boolean}|null}}
   */
  function levelInfo(buildingId, level) {
    var gold = isGold(buildingId, level);
    var share = rewardShare(level);
    var before = null;
    var after = null;
    if (level > 1 && rewardShare(level - 1) !== share) {
      before = { level: level - 1, share: rewardShare(level - 1) };
    }
    var max = maxLevelOf(buildingId);
    if (!(max && level >= max)) {
      var nextGold = isGold(buildingId, level + 1);
      if (rewardShare(level + 1) !== share || nextGold !== gold) {
        after = { level: level + 1, share: rewardShare(level + 1), gold: nextGold };
      }
    }
    return { gold: gold, slots: gold ? 7 : 5, share: share, before: before, after: after };
  }

  /**
   * Wie sich der Topf auf die Plaetze verteilt: die alte Kette
   * P(k) = P(k-1) / k, ungerundet und auf 1 normiert. Bei 5 Plaetzen
   * 58,25 / 29,13 / 9,71 / 2,43 / 0,49 %, bei 7 dazu 0,08 und 0,01 %.
   * @param {number} slots 5 (Kupfer) oder 7 (Gold)
   * @returns {number[]}
   */
  function placeWeights(slots) {
    var raw = [];
    var term = 1;
    var sum = 0;
    for (var k = 1; k <= slots; k++) {
      term = k === 1 ? 1 : term / k;
      raw.push(term);
      sum += term;
    }
    return raw.map(function (value) { return value / sum; });
  }

  /**
   * Eine Belohnung so runden, wie das Spiel sie anzeigt: kaufmaennisch auf
   * ganze FP. 1 und 3 FP lassen sich nicht auszahlen (Artikel 7011), dort
   * steht der naechste Wert. Abgelesen: Castel del Monte Stufe 112, P6
   * gerechnet 2,76 -> 4; Alcatraz Stufe 122, P7 gerechnet 0,66 -> 2.
   */
  function roundReward(value) {
    var rounded = Math.floor(value + 0.5 + EPSILON);
    return rounded === 1 || rounded === 3 ? rounded + 1 : rounded;
  }

  /**
   * Die Belohnungen aller Plaetze aus den Gesamtkosten einer Stufe.
   *
   * Jeder Platz wird einzeln aus dem Topf gerechnet, nicht aus P1 hergeleitet:
   * Platz k = rund(Kosten x Anteil x Gewicht k). Ueber P1 gerechnet laege zum
   * Beispiel HYDRA Stufe 89 P2 bei 2080 statt 2079.
   *
   * @param {number} cost Gesamtkosten der Stufe
   * @param {number} level Die Stufe, die gefoerdert wird
   * @param {boolean} gold Ob die Stufe zur Gold-Kategorie gehoert (7 Plaetze)
   * @returns {number[]} 5 oder 7 Belohnungen
   */
  function rewardsFromCost(cost, level, gold) {
    var pot = cost * rewardShare(level) / 100;
    return placeWeights(gold ? 7 : 5).map(function (weight) {
      return roundReward(pot * weight);
    });
  }

  /**
   * Was ein Foerderer fuer einen Platz einzahlen muss.
   * Das Spiel rundet den mit dem Arche-Faktor multiplizierten Wert ab,
   * rechnet aber intern mit halben Punkten — daher das "+ 50".
   * @param {number} reward Belohnung des Platzes
   * @param {number} factor Arche-Faktor in Prozent (z. B. 190)
   * @returns {number}
   */
  function contribution(reward, factor) {
    return Math.floor((reward * factor + 50) / 100);
  }

  /**
   * Plaetze markieren, die einen Platz ueber sich ueberholen: kleinere
   * Belohnung, aber hoehere Einzahlung. Das entsteht nur durch getippte
   * Betraege oder weit gespreizte Faktoren unter 1,30. Gleich hohe
   * Belohnungen zaehlen nicht.
   * @param {Array<object>} rows
   * @returns {boolean} ob mindestens eine Zeile ueberholt
   */
  function markOutOfOrder(rows) {
    var any = false;
    rows.forEach(function (row, index) {
      for (var above = 0; above < index; above++) {
        if (rows[above].reward > row.reward && rows[above].contribution < row.contribution) {
          row.outOfOrder = true;
          any = true;
          return;
        }
      }
    });
    return any;
  }

  /**
   * Fremdeinzahlungen den Plaetzen zuordnen, die sie am Ende halten.
   *
   * Das Spiel vergibt die Plaetze nach dem Betrag. Von P1 abwaerts bekommt
   * die groesste noch offene Fremdeinzahlung den Platz, sobald sie mindestens
   * so viel hat, wie die Gilde dort zahlen wuerde — bei Gleichstand behaelt
   * ihn, wer zuerst da war, also sie.
   *
   * Ein vergebener Platz bleibt, wie er ist. Einen nicht angebotenen nimmt
   * jede Fremdeinzahlung. Wer keinen Platz bekommt, liegt trotzdem im
   * Bauwerk.
   *
   * @param {number[]} amounts Fremdeinzahlungen, in beliebiger Reihenfolge
   * @param {number[]} rewards Belohnung je Platz
   * @param {number[]} payments Geplante Einzahlung der Gilde je Platz
   * @param {boolean[]} enabled Welche Plaetze angeboten werden
   * @param {boolean[]} taken Welche Plaetze schon vergeben sind
   * @returns {{bySlot:Array<number|null>, places:Array<number|null>,
   *            loose:number, total:number}}
   *   `bySlot` je Platz der Betrag einer Fremdeinzahlung oder null,
   *   `places` je Fremdeinzahlung (Reihenfolge wie `amounts`) der Platz 1-5
   *   oder null, `loose` die Summe ohne Platz, `total` die Summe aller.
   */
  function placeForeign(amounts, rewards, payments, enabled, taken) {
    var order = amounts.map(function (amount, index) { return index; });
    // Groesste zuerst; bei gleichem Betrag in der eingetragenen Reihenfolge.
    order.sort(function (a, b) { return amounts[b] - amounts[a] || a - b; });

    var bySlot = [];
    var places = amounts.map(function () { return null; });
    var next = 0;
    for (var index = 0; index < rewards.length; index++) {
      bySlot.push(null);
      if (!(rewards[index] > 0) || next >= order.length) continue;
      if (enabled[index] && taken[index]) continue;
      var amount = amounts[order[next]];
      var guild = enabled[index] ? payments[index] : 0;
      if (amount < guild) continue;
      bySlot[index] = amount;
      places[order[next]] = index + 1;
      next++;
    }

    var loose = 0;
    var total = 0;
    amounts.forEach(function (amount, index) {
      total += amount;
      if (places[index] == null) loose += amount;
    });
    return { bySlot: bySlot, places: places, loose: loose, total: total };
  }

  /**
   * Den Foerderplan fuer eine Stufe berechnen.
   *
   * Idee: Die Plaetze werden von P1 abwaerts vergeben. Bevor ein Platz
   * angeboten wird, muss der Fortschritt so weit sein, dass niemand mehr
   * ueberbieten kann — genau das ist der Betrag unter "vorher sichern".
   * Was am Ende uebrig bleibt, zahlst du selbst ein und levelst damit.
   *
   * Jeder Platz kann seinen eigenen Arche-Faktor haben, denn der Bonus
   * gehoert dem Foerderer, nicht dem Bauwerk. Die Absicherung traegt das
   * ohne Zutun: `needed` rechnet mit der Einzahlung *dieses* Platzes, ein
   * schwaecherer Faktor bedeutet also automatisch mehr vorher sichern —
   * was stimmt, weil ein kleinerer Beitrag leichter zu ueberbieten ist.
   *
   * @param {object} options
   * @param {number} options.total Gesamtkosten der Stufe
   * @param {number[]} options.rewards Belohnung je Platz, siehe rewardsFromCost
   * @param {number} options.factor Arche-Faktor in Prozent, gilt fuer jeden
   *   Platz ohne eigenen Wert
   * @param {Array<number|null>} [options.factors] Faktor je Platz; null oder
   *   fehlend heisst: options.factor gilt
   * @param {Array<number|null>} [options.payments] Fester Betrag je Platz, der
   *   die aus dem Faktor gerechnete Einzahlung ersetzt. Gedacht fuer einen
   *   Foerderer, dessen Einzahlung du kennst statt sie zu schaetzen — etwa
   *   weil er den Platz schon genommen hat.
   * @param {boolean[]} [options.agreed] Welche festen Betraege so ausgeschrieben
   *   waren. Sie gelten nie als ueberhoeht, auch wenn der Faktor danach sinkt.
   * @param {boolean[]} options.enabled Welche Plaetze angeboten werden (Laenge 5)
   * @param {boolean[]} [options.taken] Welche Plaetze schon vergeben sind.
   *   Ein vergebener Platz wird nicht mehr ausgeschrieben, bleibt aber in der
   *   Rechnung: seine Einzahlung zaehlt als Fremdkapital, seine Absicherung
   *   ist schon geleistet. Gilt nur fuer Plaetze, die auch `enabled` sind —
   *   wer einen Platz nicht anbietet, hat ihn auch nicht vergeben.
   * @param {number|null} [options.ownPaid] Was du selbst schon im Bauwerk hast.
   *   Fehlt die Zahl, nimmt der Plan an, dass du vor jedem vergebenen Platz
   *   der Reihe nach abgesichert hast. Mit der Zahl rechnet er vom Stand aus,
   *   der jetzt im Bauwerk ist: vergebene Plaetze sind mit ihrer Einzahlung
   *   drin, ohne dass davor etwas gesichert sein muss — so wie wenn P1 und P2
   *   eingezahlt haben, bevor du selbst etwas eingezahlt hast. Die offenen
   *   Plaetze werden von dort aus abgesichert, und zwar so, dass auch die
   *   vergebenen nicht mehr ueberboten werden koennen.
   * @param {number[]} [options.foreign] Einzahlungen anderer, die schon im
   *   Bauwerk liegen: Fremdeinzahler und Sniper, die keiner aus der Gilde
   *   ist und keinen ausgeschriebenen Platz genommen haben. Ihre Plaetze
   *   ergeben sich aus dem Betrag, siehe placeForeign. Mit Fremdeinzahlungen
   *   rechnet der Plan vom jetzigen Stand aus; fehlt options.ownPaid, gilt 0.
   * @returns {{
   *   rows: Array<{slot:number, reward:number, factor:number, contribution:number,
   *                offered:boolean, taken:boolean, foreign:boolean, secure:number|null,
   *                tooTight:boolean, fixed:boolean, outOfOrder:boolean}>,
   *   total:number, external:number, ownShare:number, ownPaid:number,
   *   upfront:number, upfrontOpen:number, remainder:number,
   *   foreignPlaces:Array<number|null>, foreignLoose:number,
   *   anyTooTight:boolean, anyOutOfOrder:boolean
   * }}
   *   `foreignPlaces` nennt fuer jede Fremdeinzahlung in der Reihenfolge von
   *   options.foreign den Platz (1-5), den sie haelt, oder null;
   *   `foreignLoose` ist die Summe der Fremdeinzahlungen ohne Platz.
   *   `overpaid` nennt die vergebenen Plaetze (1-7), die mehr eingezahlt
   *   haben als vorgesehen; mit ihnen rechnet der Plan vom jetzigen Stand aus.
   *   `upfront` ist die ganze Vorleistung, auch die vor schon vergebenen
   *   Plaetzen; `upfrontOpen` nur die, die fuer noch offene Plaetze aussteht.
   */
  function buildPlan(options) {
    var total = options.total;
    var factors = options.factors || [];
    var fixed = options.payments || [];
    var enabled = options.enabled;
    var taken = options.taken || [];
    var agreed = options.agreed || [];
    var ownPaid = options.ownPaid != null && options.ownPaid >= 0 ? Math.floor(options.ownPaid) : null;
    var foreign = (options.foreign || []).map(Math.floor).filter(function (amount) {
      return amount > 0;
    });
    // Fremdeinzahlungen sind ein Stand, keine Reihenfolge: wer sie eintraegt,
    // beschreibt das Bauwerk, wie es jetzt ist. Ohne eigene Angabe hast du
    // darin noch nichts.
    if (foreign.length && ownPaid == null) ownPaid = 0;

    /** Der Faktor, der fuer diesen Platz tatsaechlich gilt. */
    function factorFor(index) {
      return factors[index] != null ? factors[index] : options.factor;
    }

    var rewards = options.rewards;

    /** Ob dieser Platz einen getippten Betrag hat statt eines gerechneten. */
    function isFixed(index) { return fixed[index] > 0; }

    // Was die Foerderer tatsaechlich einzahlen — das steht so im Plan.
    var payments = rewards.map(function (reward, index) {
      return isFixed(index) ? Math.floor(fixed[index]) : contribution(reward, factorFor(index));
    });

    // Vergebene Plaetze, die mehr eingezahlt haben als vorgesehen (gesnipt).
    // "Der Reihe nach gesichert" kann dann nicht stimmen, dein Anteil reichte
    // dafuer nicht (Arche Gold 194: P1 19.580, P2 18.964). Wie
    // Fremdeinzahlungen beschreiben sie den jetzigen Stand; ohne Angabe hast
    // du darin nichts.
    var overpaid = [];
    rewards.forEach(function (reward, index) {
      if (!enabled[index] || !taken[index] || !isFixed(index) || !(reward > 0)) return;
      if (agreed[index]) return;
      if (Math.floor(fixed[index]) > contribution(reward, factorFor(index))) overpaid.push(index + 1);
    });
    if (overpaid.length && ownPaid == null) ownPaid = 0;

    var placed = placeForeign(foreign, rewards, payments, enabled, taken);

    /**
     * Der Plan von Anfang an: vor jedem Platz wird der Reihe nach gesichert.
     */
    function planInOrder() {
      var remaining = total;
      var upfront = 0; // Was du zahlst, bevor alle Plaetze vergeben sind
      var upfrontOpen = 0; // Davon der Teil fuer Plaetze, die noch offen sind
      var external = 0; // Was die Foerderer zusammen einzahlen
      var anyTooTight = false;

      var rows = rewards.map(function (reward, index) {
        var pay = payments[index];
        var row = {
          slot: index + 1,
          reward: reward,
          factor: factorFor(index),
          contribution: pay,
          offered: Boolean(enabled[index]) && reward > 0,
          taken: false,
          foreign: false,
          secure: null,
          tooTight: false,
          fixed: isFixed(index),
          outOfOrder: false
        };
        if (!row.offered) return row;

        // Ein Platz ist sicher, sobald hoechstens noch 2x seine Einzahlung offen
        // ist: nach der Einzahlung bleibt dann genau `pay` uebrig, ein Nachzuegler
        // kann also hoechstens gleichziehen, nie ueberbieten.
        //
        // Das setzt die Spielregel voraus, dass bei gleichem Betrag der fruehere
        // Foerderer den Platz behaelt. So ist es in Forge of Empires; wuerde das
        // Spiel Gleichstand anders aufloesen, muesste hier `2 * pay - 1` stehen.
        var needed = Math.max(0, remaining - 2 * payments[index]);
        if (remaining - needed < pay) {
          // Der Platz passt rechnerisch nicht mehr in die verbleibende Stufe.
          row.offered = false;
          row.tooTight = true;
          anyTooTight = true;
          return row;
        }

        upfront += needed;
        remaining -= needed;
        row.secure = needed;
        remaining -= pay;
        external += pay;

        // Ein vergebener Platz ist durchgerechnet wie ein angebotener — nur
        // ausgeschrieben wird er nicht mehr, und seine Absicherung ist
        // schon eingezahlt.
        if (taken[index]) {
          row.offered = false;
          row.taken = true;
        } else {
          upfrontOpen += needed;
        }
        return row;
      });

      return {
        rows: rows,
        total: total,
        external: external,
        ownShare: upfront + remaining,
        ownPaid: 0,
        upfront: upfront,
        upfrontOpen: upfrontOpen,
        remainder: remaining,
        foreignPlaces: [],
        foreignLoose: 0,
        overpaid: [],
        anyTooTight: anyTooTight,
        anyOutOfOrder: markOutOfOrder(rows)
      };
    }

    /**
     * Den Plan vom jetzigen Stand aus rechnen. Ein vergebener Platz ist
     * sicher, sobald hoechstens noch seine Einzahlung offen ist; der erste
     * offene Platz sichert die vergebenen darum mit ab.
     */
    function planFromNow() {
      /**
       * Die groesste Fremdeinzahlung unter `pay`. Sie koennte nachlegen und
       * an einem Platz mit dieser Einzahlung vorbeiziehen; eine groessere
       * liegt ohnehin schon vor ihm.
       */
      function foreignBelow(pay) {
        var most = 0;
        foreign.forEach(function (amount) {
          if (amount < pay) most = Math.max(most, amount);
        });
        return most;
      }

      var rows = rewards.map(function (reward, index) {
        var inPlay = Boolean(enabled[index]) && reward > 0;
        var other = placed.bySlot[index];
        return {
          slot: index + 1,
          reward: reward,
          factor: factorFor(index),
          contribution: other != null ? other : payments[index],
          offered: inPlay && !taken[index] && other == null,
          taken: inPlay && Boolean(taken[index]),
          foreign: other != null,
          secure: null,
          tooTight: false,
          fixed: other != null || isFixed(index),
          outOfOrder: false
        };
      });

      // Fremdeinzahlungen werden nicht abgesichert: Wer sie ueberbietet,
      // schiebt nur sie nach unten.
      //
      // Eine kleinere kann aber nachlegen: Wer schon 100 drin hat, braucht
      // bis zu einem Platz mit 310 nur noch 210. Nach der Einzahlung eines
      // Gildenplatzes darf darum hoechstens seine Einzahlung abzueglich der
      // groessten kleineren Fremdeinzahlung offen sein. Dann reicht es nur
      // zum Gleichstand, und den gewinnt, wer zuerst da war.
      var external = placed.total;
      var cap = Infinity; // Hoechstens so viel darf offen sein, damit kein vergebener Platz faellt
      rows.forEach(function (row) {
        if (!row.taken) return;
        external += row.contribution;
        row.secure = 0;
        cap = Math.min(cap, row.contribution - foreignBelow(row.contribution));
      });

      var remaining = Math.max(0, total - ownPaid - external);
      var upfrontOpen = 0;
      var anyTooTight = false;

      rows.forEach(function (row, index) {
        if (!row.offered) return;
        var pay = row.contribution;
        // Wie im Plan ohne Stand: nach der Einzahlung bleibt hoechstens `pay`
        // offen, weniger die groesste kleinere Fremdeinzahlung. Dazu darf nie
        // mehr offen sein, als ein vergebener Platz vertraegt.
        var target = Math.max(0, 2 * payments[index] - foreignBelow(row.contribution));
        var needed = Math.max(0, remaining - Math.min(target, cap));
        if (remaining - needed < pay) {
          row.offered = false;
          row.tooTight = true;
          anyTooTight = true;
          return;
        }
        upfrontOpen += needed;
        remaining -= needed + pay;
        row.secure = needed;
        external += pay;
      });

      return {
        rows: rows,
        total: total,
        external: external,
        ownShare: total - external,
        ownPaid: ownPaid,
        upfront: ownPaid + upfrontOpen,
        upfrontOpen: upfrontOpen,
        remainder: remaining,
        foreignPlaces: placed.places,
        foreignLoose: placed.loose,
        overpaid: overpaid,
        anyTooTight: anyTooTight,
        anyOutOfOrder: markOutOfOrder(rows)
      };
    }

    return ownPaid != null ? planFromNow() : planInOrder();
  }

  /** Kleinster Faktor, den fitPlan versucht — derselbe wie im Eingabefeld. */
  var FIT_MIN = 100;

  /**
   * Den Faktor so weit senken, dass alle angebotenen Plaetze passen — fuer
   * den Fall, dass du schon mehr im Bauwerk hast als noetig.
   *
   * Gesucht wird der hoechste gemeinsame Faktor bis options.factor, bei dem
   * kein offener Platz herausfaellt und mindestens 1 FP zum Leveln bleibt.
   * Eigene Faktoren offener Plaetze ruhen; vergebene Plaetze und getippte
   * Betraege bleiben, wie sie sind.
   *
   * Passt selbst 1,00 nicht, faellt der hinterste offene Platz weg und die
   * Suche beginnt von vorn. Immer von unten: Wer unter einer Luecke einzahlt,
   * rueckt im Spiel auf und bekommt die hoehere Belohnung.
   *
   * Mit `levelUp` schliesst der letzte angebotene Platz die Stufe ab. Den
   * Rest teilen sich alle offenen Plaetze nach ihrer Belohnung, keiner ueber
   * options.factor; allein zahlte der letzte drauf. Reicht das nicht, sagt es
   * `levelTooBig`.
   *
   * @param {object} options Wie bei buildPlan; options.factor ist die Obergrenze
   * @param {boolean} [levelUp] Ob der letzte Platz die Stufe abschliessen soll
   * @returns {{plan:object, factor:number, dropped:number[], levelSlot:number|null,
   *            levelExtra:number, levelTooBig:boolean}}
   *   `factor` der gefundene Faktor, `dropped` die weggefallenen Plaetze (1-5),
   *   `levelSlot` der Platz, der die Stufe abschliesst, und `levelExtra`, was
   *   er dafuer mehr zahlt.
   */
  function fitPlan(options, levelUp) {
    var cap = options.factor;
    var factors = options.factors || [];
    var taken = options.taken || [];
    var enabled = options.enabled.slice();
    var dropped = [];
    var minRest = levelUp ? 0 : 1;

    function planAt(factor, payments) {
      return buildPlan(Object.assign({}, options, {
        factor: factor,
        factors: enabled.map(function (on, index) {
          if (!(on && taken[index])) return null;
          return factors[index] != null ? factors[index] : cap;
        }),
        payments: payments || options.payments,
        enabled: enabled.slice()
      }));
    }

    /** Der hinterste Platz, den der Plan anbieten will oder nicht unterbringt. */
    function lastOpen(plan) {
      for (var index = plan.rows.length - 1; index >= 0; index--) {
        var row = plan.rows[index];
        if (row.offered || row.tooTight) return index;
      }
      return -1;
    }

    for (;;) {
      for (var factor = cap; factor >= FIT_MIN; factor--) {
        var plan = planAt(factor);
        if (plan.anyTooTight || plan.remainder < minRest) continue;
        var result = {
          plan: plan, factor: factor, dropped: dropped,
          levelSlot: null, levelExtra: 0, levelTooBig: false
        };
        if (levelUp) addRest(result);
        return markDropped(result);
      }
      var drop = lastOpen(planAt(FIT_MIN));
      if (drop < 0) break;
      enabled[drop] = false;
      dropped.unshift(drop + 1);
    }
    // Nichts mehr anzubieten: der Plan mit deinem Faktor, so wie er ist.
    return markDropped({
      plan: planAt(cap), factor: cap, dropped: dropped,
      levelSlot: null, levelExtra: 0, levelTooBig: false
    });

    /**
     * Weggefallene Plaetze stehen im Plan wie solche, die nicht passen —
     * angeboten waren sie ja. anyTooTight bleibt, wie es ist: das meldet,
     * dass der gefundene Plan selbst etwas nicht unterbringt.
     */
    function markDropped(result) {
      dropped.forEach(function (slot) { result.plan.rows[slot - 1].tooTight = true; });
      return result;
    }

    /**
     * Den Rest auf die offenen Plaetze verteilen, bis der letzte die Stufe
     * abschliesst. Was vor ihm noch zu sichern waere, zaehlt mit. Hoehere
     * Einzahlungen verschieben die Absicherung, darum wird mehrfach
     * gerechnet.
     */
    function addRest(result) {
      var plan = result.plan;
      var last = -1;
      plan.rows.forEach(function (row, index) { if (row.offered) last = index; });
      if (last < 0) return;
      var fixed = options.payments || [];
      var payments = fixed.slice();
      var spread = 0;

      for (var round = 0; round < 10; round++) {
        var extra = plan.rows[last].secure + plan.remainder;
        if (extra === 0) break;

        // Wer mitzahlen kann: offene Plaetze ohne getippten Betrag, jeder
        // hoechstens bis zu deinem Faktor.
        var open = [];
        plan.rows.forEach(function (row, index) {
          if (row.offered && !(fixed[index] > 0)) open.push(index);
        });
        var room = open.map(function (index) {
          var row = plan.rows[index];
          return Math.max(0, contribution(row.reward, cap) - row.contribution);
        });
        var roomTotal = room.reduce(function (sum, value) { return sum + value; }, 0);
        if (roomTotal < extra) {
          result.levelTooBig = true;
          return;
        }

        // Nach Belohnung aufteilen, abgerundet; was beim Runden uebrig
        // bleibt, geht von oben nach unten je 1 FP dazu.
        var rewardTotal = open.reduce(function (sum, index) { return sum + plan.rows[index].reward; }, 0);
        var share = open.map(function (index, k) {
          return Math.min(room[k], Math.floor(extra * plan.rows[index].reward / rewardTotal));
        });
        var left = extra - share.reduce(function (sum, value) { return sum + value; }, 0);
        while (left > 0) {
          for (var k = 0; k < open.length && left > 0; k++) {
            if (share[k] < room[k]) { share[k]++; left--; }
          }
        }
        open.forEach(function (index, k) {
          payments[index] = plan.rows[index].contribution + share[k];
        });
        spread += extra;

        plan = planAt(result.factor, payments);
        if (plan.anyTooTight) return;
      }
      if (plan.remainder !== 0 || plan.rows[last].secure !== 0 || !plan.rows[last].offered) return;

      result.plan = plan;
      result.levelSlot = last + 1;
      result.levelExtra = spread;
    }
  }

  /**
   * Eine Anpassung von fitPlan weiterfuehren, nachdem Plaetze vergeben sind:
   * Die ausgeschriebenen Betraege gelten weiter. Neu gesucht kaemen andere
   * heraus, als im Chat stehen und gezahlt sind.
   * @param {object} options Wie bei fitPlan
   * @param {{factor:number, pays:Array<number|null>, dropped:number[],
   *   levelSlot:number|null, levelExtra:number, levelTooBig:boolean}} deal
   *   Was ausgeschrieben wurde; ein getippter Betrag in options.payments geht vor
   * @returns {object|null} Wie bei fitPlan; null, wenn die Betraege nicht
   *   mehr passen und neu gesucht werden muss
   */
  function keepFit(options, deal) {
    var typed = options.payments || [];
    var taken = options.taken || [];
    var plan = buildPlan(Object.assign({}, options, {
      // Eigene Faktoren ruhen fuer offene Plaetze, wie bei fitPlan.
      factors: (options.factors || []).map(function (own, index) { return taken[index] ? own : null; }),
      payments: options.enabled.map(function (on, index) {
        return typed[index] > 0 ? typed[index] : deal.pays[index];
      }),
      enabled: options.enabled.map(function (on, index) {
        return on && deal.dropped.indexOf(index + 1) < 0;
      })
    }));
    if (plan.anyTooTight) return null;
    plan.rows.forEach(function (row, index) {
      if (deal.dropped.indexOf(row.slot) >= 0) row.tooTight = true;
      if (row.foreign || typed[index] > 0) return;
      // Die Betraege sind gerechnet, nicht getippt: der Faktor gehoert wie
      // bei fitPlan in die Chat-Zeile. Nur wo der Rest verteilt wurde, trifft
      // ihn kein Faktor genau.
      row.factor = deal.factor;
      row.fixed = deal.levelSlot != null;
    });
    return {
      plan: plan, factor: deal.factor, dropped: deal.dropped.slice(),
      levelSlot: deal.levelSlot, levelExtra: deal.levelExtra, levelTooBig: deal.levelTooBig
    };
  }

  /**
   * Die Zeile fuer den Foerderchat bauen.
   * @param {object} plan Ergebnis von buildPlan
   * @param {string} heading Name und Bauwerk, z. B. "Dani Arche"
   * @param {boolean} withPoints Einzahlungsbetraege mit ausgeben
   * @returns {string} Leerer String, wenn kein Platz angeboten wird
   */
  function chatLine(plan, heading, withPoints, withFactor) {
    var offered = plan.rows.filter(function (row) { return row.offered; }).reverse();
    if (!offered.length) return "";
    var parts = offered.map(function (row) {
      return withPoints ? "P" + row.slot + "(" + row.contribution + ")" : "P" + row.slot;
    });
    var line = [heading, parts.join(" ")].filter(Boolean).join(" ");
    var factor = withFactor ? chatFactor(offered) : "";
    return factor ? line + " ... " + factor : line;
  }

  /**
   * Der Faktor fuer die Chat-Zeile, so wie Gilden ihn schreiben: mit Punkt
   * und mindestens einer Nachkommastelle — "1.9", "2.0", "1.92". Zaehlen
   * nur die Plaetze, die mit einem Faktor rechnen; ein getippter Betrag hat
   * keinen. Rechnen sie mit verschiedenen Faktoren, steht die Spanne da.
   * @param {Array} rows angebotene Zeilen aus buildPlan
   * @returns {string} leer, wenn kein Platz mit einem Faktor rechnet
   */
  function chatFactor(rows) {
    var factors = rows.filter(function (row) { return !row.fixed; })
      .map(function (row) { return row.factor; });
    if (!factors.length) return "";
    var low = Math.min.apply(null, factors);
    var high = Math.max.apply(null, factors);
    function text(value) {
      return (value / 100).toFixed(2).replace(/(\.\d)0$/, "$1");
    }
    return low === high ? text(low) : text(low) + "-" + text(high);
  }

  return {
    SLOTS: SLOTS,
    MAX_SLOTS: 7,
    GOLD_FROM_LEVEL: GOLD_FROM_LEVEL,
    COPPER_MAX_LEVEL: COPPER_MAX_LEVEL,
    isGold: isGold,
    hasGold: hasGold,
    maxLevelOf: maxLevelOf,
    rewardShare: rewardShare,
    levelInfo: levelInfo,
    placeWeights: placeWeights,
    roundReward: roundReward,
    rewardsFromCost: rewardsFromCost,
    contribution: contribution,
    buildPlan: buildPlan,
    fitPlan: fitPlan,
    keepFit: keepFit,
    placeForeign: placeForeign,
    chatLine: chatLine
  };
});
