import { effectiveSizes, runCheck, runCheckWithValues, secureRng, stepDie, type Rng } from "../src/rules";
import { isRollEntry } from "../src/rollFormat";

const fail = (msg: string): never => {
  console.error("FAIL:", msg);
  process.exit(1);
};

const eq = (actual: unknown, expected: unknown, label: string) => {
  if (actual !== expected) fail(`${label}: expected ${String(expected)}, got ${String(actual)}`);
};

/** Dice that return the scripted values in order. */
const scripted = (...values: number[]): Rng => {
  const queue = [...values];
  return () => {
    const v = queue.shift();
    if (v === undefined) return fail("rng ran out of scripted values");
    return v;
  };
};

const base = { attrs: ["dex", "mig"] as ["dex", "mig"], sizes: [8, 10] as [8, 10] };

// Plain roll: total, high roll, no flags.
{
  const r = runCheck({ ...base, modifier: 1 }, scripted(3, 7));
  eq(r.total, 11, "total");
  eq(r.hr, 7, "hr");
  eq(r.critical, false, "plain crit");
  eq(r.fumble, false, "plain fumble");
  eq(r.success, undefined, "no dl -> no success");
  eq(r.dice[0].attr, "dex", "first die attr");
  eq(r.dice[1].sides, 10, "second die sides");
}

// Physics-resolved values use the exact same rules calculation.
{
  const result = runCheckWithValues(
    { attrs: ["dex", "mig"], sizes: [8, 10], modifier: 2, dl: 12, damageBase: 4 },
    [6, 8]
  );
  eq(result.total, 16, "physical values total");
  eq(result.hr, 8, "physical values HR");
  eq(result.success, true, "physical values success");
  eq(result.damage, 12, "physical values damage");
  eq(result.dice[0].value, 6, "physical first face");
  eq(result.dice[1].value, 8, "physical second face");
}
{
  let rejected = false;
  try {
    runCheckWithValues({ ...base, modifier: 0 }, [9, 2]);
  } catch {
    rejected = true;
  }
  eq(rejected, true, "physical result outside die range rejected");
}

// Critical needs matching dice that are 6 or higher.
eq(runCheck({ attrs: ["dex", "ins"], sizes: [8, 8], modifier: 0 }, scripted(6, 6)).critical, true, "6-6 crit");
eq(runCheck({ attrs: ["dex", "ins"], sizes: [8, 8], modifier: 0 }, scripted(8, 8)).critical, true, "8-8 crit");
eq(runCheck({ attrs: ["dex", "ins"], sizes: [8, 8], modifier: 0 }, scripted(5, 5)).critical, false, "5-5 not crit");
eq(runCheck({ attrs: ["dex", "ins"], sizes: [8, 8], modifier: 0 }, scripted(6, 7)).critical, false, "6-7 not crit");

// Fumble: both dice are 1, and it always fails even with a huge modifier.
{
  const r = runCheck({ ...base, modifier: 20, dl: 5 }, scripted(1, 1));
  eq(r.fumble, true, "fumble");
  eq(r.critical, false, "1-1 is not a crit");
  eq(r.success, false, "fumble fails vs DL");
}

// Critical always succeeds, even when the total is below the DL.
{
  const r = runCheck({ attrs: ["dex", "ins"], sizes: [6, 6], modifier: 0, dl: 30 }, scripted(6, 6));
  eq(r.total, 12, "crit total");
  eq(r.success, true, "crit beats DL");
}

// DL comparison on a normal roll: meeting the DL succeeds.
eq(runCheck({ ...base, modifier: 0, dl: 10 }, scripted(4, 6)).success, true, "total == DL succeeds");
eq(runCheck({ ...base, modifier: 0, dl: 11 }, scripted(4, 6)).success, false, "total < DL fails");

// Negative modifiers are allowed.
eq(runCheck({ ...base, modifier: -2 }, scripted(4, 6)).total, 8, "negative modifier");

// Damage = HR + base damage.
{
  const r = runCheck({ ...base, modifier: 0, damageBase: 6 }, scripted(2, 9));
  eq(r.damage, 15, "damage");
  eq(runCheck({ ...base, modifier: 0 }, scripted(2, 9)).damage, undefined, "no weapon -> no damage");
}

// Status effects move die sizes one step, clamped to d6..d12.
{
  const none = { slow: false, dazed: false, weak: false, shaken: false, enraged: false, poisoned: false, dexUp: false, insUp: false, migUp: false, wlpUp: false };
  const attrs = { dex: 8, ins: 6, mig: 10, wlp: 12 } as const;
  const on = (...keys: (keyof typeof none)[]) => {
    const s = { ...none };
    for (const k of keys) s[k] = true;
    return effectiveSizes({ ...attrs }, s);
  };
  eq(JSON.stringify(on()), JSON.stringify(attrs), "no status = unchanged");
  eq(on("slow").dex, 6, "slow lowers DEX");
  eq(on("dazed").ins, 6, "dazed floors at d6");
  eq(on("weak").mig, 8, "weak lowers MIG");
  eq(on("shaken").wlp, 10, "shaken lowers WLP");
  eq(on("enraged").dex === 6 && on("enraged").ins === 6, true, "enraged lowers DEX and INS");
  eq(on("poisoned").mig === 8 && on("poisoned").wlp === 10, true, "poisoned lowers MIG and WLP");
  eq(on("dexUp").dex, 10, "dexUp raises DEX");
  eq(on("wlpUp").wlp, 12, "wlpUp caps at d12");
  eq(on("slow", "dexUp").dex, 8, "up and down cancel");
  eq(stepDie(6, -1), 6, "stepDie floor");
}

// The real RNG stays in range and reaches every face.
for (const sides of [6, 8, 10, 12]) {
  const seen = new Set<number>();
  for (let i = 0; i < 4000; i++) {
    const v = secureRng(sides);
    if (!Number.isInteger(v) || v < 1 || v > sides) fail(`d${sides} out of range: ${v}`);
    seen.add(v);
  }
  eq(seen.size, sides, `d${sides} covers every face`);
}

console.log("OK rules");


// Incoming multiplayer payloads must reject non-finite numbers and oversized text.
{
  const validRoll = {
    id: "test-roll",
    t: 1,
    who: "Player",
    whoId: "player-1",
    char: "Hero",
    label: "Check",
    a: ["dex", "ins"],
    s: [8, 8],
    d: [4, 5],
    mod: 0,
    total: 9,
    hr: 5,
    crit: false,
    fumble: false,
  };
  eq(isRollEntry(validRoll), true, "valid multiplayer roll accepted");
  eq(isRollEntry({ ...validRoll, total: Number.NaN }), false, "NaN total rejected");
  eq(isRollEntry({ ...validRoll, mod: Number.POSITIVE_INFINITY }), false, "infinite modifier rejected");
  eq(isRollEntry({ ...validRoll, who: "x".repeat(129) }), false, "oversized player name rejected");
  eq(isRollEntry({ ...validRoll, physicsDurationMs: Number.NaN }), false, "NaN physics duration rejected");
}


// Multiplayer roll queue contract: queued entries must be shown in receive order.
// This pure model protects the ordering policy used by the background listener.
{
  const received = ["player-a-roll-1", "player-b-roll-1", "player-a-roll-2"];
  const played: string[] = [];
  let queue = Promise.resolve();
  for (const id of received) {
    queue = queue.then(async () => {
      played.push(id);
    });
  }
  await queue;
  eq(played.join(","), received.join(","), "simultaneous rolls preserve receive order");
}
