// ranges.json 판정기 (JS). lib/ranges.py 와 같은 로직 — build/check.py 가 두 판정기를 대조한다.
//
//   const db = Ranges.index(await (await fetch("ranges.json")).json());
//   const spot = db.byId["open/openraising_40_100bb/co"];
//   const r = Ranges.resolve(spot, "AJo", { stack: 55 });     // {act:{raise:1}, ...} 또는 null(기록 없음)
//   const f = Ranges.followup(spot, "AJo", r, "vs_raise", { stack: 55, pos: "ip" });
//
// null = 차트가 그 상황을 말하지 않음 -> 출제/채점하지 말 것.
(function (root) {
  const RANKS = "AKQJT98765432";
  const HANDS = [];
  for (let i = 0; i < 13; i++)
    for (let j = 0; j < 13; j++)
      HANDS.push(i === j ? RANKS[i] + RANKS[j]
        : i < j ? RANKS[i] + RANKS[j] + "s" : RANKS[j] + RANKS[i] + "o");

  const CMP = { lt: (a, b) => a < b, le: (a, b) => a <= b, gt: (a, b) => a > b, ge: (a, b) => a >= b };
  const has = (v) => v !== null && v !== undefined;

  // true / false / null(판정에 필요한 정보가 ctx 에 없음)
  function match(when, ctx) {
    if (!when) return true;
    if (when.hands && !when.hands.includes(ctx.hand)) return false;
    if (when.after && ctx.after !== when.after) return false;
    if (when.stack) {
      if (!has(ctx.stack)) return null;
      const [lo, hi] = when.stack;
      if ((has(lo) && ctx.stack < lo) || (has(hi) && ctx.stack >= hi)) return false;
    }
    if (when.size) {
      if (!has(ctx.size)) return null;
      if (!CMP[when.size[0]](ctx.size, when.size[1])) return false;
    }
    if (when.pos) {
      if (!has(ctx.pos)) return null;
      if (ctx.pos !== when.pos) return false;
    }
    return true;
  }

  function first(rules, ctx) {
    for (const rule of rules || []) {
      const m = match(rule.when, ctx);
      if (m === null) return null;
      if (m) return rule.act ? rule : null;
    }
    return null;
  }

  function resolve(spot, hand, { stack = null, size = null } = {}) {
    if (!has(stack) && spot.stack && spot.stack[0] === spot.stack[1]) stack = spot.stack[0];
    if (!has(size)) size = spot.open_size;
    const idx = spot.grid[hand];
    if (idx < 0) return { act: { [spot.white]: 1 } };
    return first(spot.legend[idx].rules, { hand, stack, size });
  }

  function followup(spot, hand, firstRule, situation, { stack = null, size = null, pos = null, after = null } = {}) {
    if (!firstRule || !firstRule.then) return null;
    if (!has(after)) after = bestActions(firstRule)[0];
    return first(firstRule.then[situation], { hand, stack, size, pos, after });
  }

  function bestActions(rule) {
    if (!rule) return [];
    const top = Math.max(...Object.values(rule.act));
    return Object.keys(rule.act).filter((a) => rule.act[a] === top);
  }

  function index(db) {
    db.byId = Object.fromEntries(db.spots.map((s) => [s.id, s]));
    return db;
  }

  function comboCount(hand) {
    return hand.length === 2 ? 6 : hand[2] === "s" ? 4 : 12;
  }

  // No card removal: each of the 169 classes expands to 6/4/12 real combos.
  // A preceding action can restrict and frequency-weight a follow-up range.
  function countCombos(ruleForHand, weightForHand = () => 1) {
    const result = { actions: {}, unknown: 0, total: 0 };
    for (const hand of HANDS) {
      const combos = comboCount(hand) * weightForHand(hand);
      if (!(combos > 0)) continue;
      result.total += combos;
      const rule = ruleForHand(hand);
      if (!rule) { result.unknown += combos; continue; }
      for (const [action, frequency] of Object.entries(rule.act)) {
        result.actions[action] = (result.actions[action] || 0) + combos * frequency;
      }
    }
    return result;
  }

  // Training convention for the breakdown only. Never changes a chart action.
  const VALUE_3BET_HANDS = Object.freeze(["AA", "AKs", "AKo", "KK", "QQ"]);

  // A 4-bet call or 5-bet alone doesn't establish the original 3-bet intent.
  function threeBetGroup(label, hand, rules, stack) {
    const rule = rules.get(hand);
    // This label explicitly assigns value at 25bb+. Only the continuation
    // was inferred by the dataset. Other inferred raises stay unclassified.
    if (rule.src === "inferred" && !(label === "3B Value 25bb+ / Jam <25bb" && stack >= 25))
      return "unclear";
    // Two different 3B clauses: the deep-stack one only specifies a call.
    if (label === "3B Value + Broke / 3B + Call 4B 75bb+" && (stack == null || stack >= 75))
      return "unclear";
    const value = /\b3b(?:et)?\s*\/?\s*value\b/i.test(label);
    const bluff = /\b(?:3b(?:et)?\s*\/?\s*bluff|bluff\s*3b(?:et)?)\b/i.test(label);
    if (value && bluff) return "unclear";
    if (value) return "value";
    if (bluff) return "bluff";

    // A weak 3B/Fold below a nearby pure flat is a candidate only.
    // Match suitedness, same or one higher top rank, and a better kicker.
    if (/^3B\s*\/\s*Fold$/i.test(label) && /[2-9][so]$/.test(hand)) {
      const high = RANKS.indexOf(hand[0]), low = RANKS.indexOf(hand[1]);
      for (let i = Math.max(0, high - 1); i <= high; i++) {
        for (let j = i + 1; j < low; j++) {
          const flat = rules.get(RANKS[i] + RANKS[j] + hand[2]);
          if (flat?.act.call === 1 && flat.src !== "inferred") return "candidate";
        }
      }
    }
    return "unclear";
  }

  // Use the exact rules resolved for the displayed stack and open size.
  function countThreeBets(spot, rules, stack) {
    if (spot.kind !== "vs_open") return null;
    const groups = {};
    for (const key of ["value", "bluff", "candidate", "unclear"]) {
      groups[key] = { combos: 0, hands: [] };
    }
    groups.value.byConvention = [];
    for (const [hand, rule] of rules) {
      if (!(rule?.act.raise > 0)) continue;
      const label = spot.legend[spot.grid[hand]]?.label || "";
      let key = threeBetGroup(label, hand, rules, stack);
      if (key !== "value" && VALUE_3BET_HANDS.includes(hand)) {
        groups.value.byConvention.push(hand);
        key = "value";
      }
      groups[key].combos += comboCount(hand) * rule.act.raise;
      groups[key].hands.push(hand);
    }
    return groups;
  }

  const api = { HANDS, VALUE_3BET_HANDS, resolve, followup, bestActions, index, comboCount, countCombos, countThreeBets };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Ranges = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
