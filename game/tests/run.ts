// Verifies the interpreter, the compile checks and every lesson's solution.
import { compile, run } from "../src/interpreter";
import { LESSONS } from "../src/lessons/lessons";
import { funnyFor } from "../src/farm/messages";
import { EMPTY_STATS, achievements, newlyUnlocked } from "../src/farm/achievements";
import { wordsIn } from "../src/farm/glossary";
import { carryFrom, scenarioWithCarry, type CarryState } from "../src/farm/carry";
import { renderChecks } from "./render";

let failures = 0;
const check = (name: string, cond: boolean, detail = "") => {
  if (cond) console.log(`  ok   ${name}`);
  else {
    failures++;
    console.log(`  FAIL ${name} ${detail}`);
  }
};

// Lessons are played in order, so a carry lesson starts from the farm the lesson before it finished with.
console.log("Lesson solutions");
let carried: CarryState | null = null;
for (const l of LESSONS) {
  const r = run(l.solution, l.carry ? scenarioWithCarry(l.scenario, carried) : l.scenario);
  if (r.ok && !r.error) carried = carryFrom(r.farm);
  const detail = r.error ? `runtime: ${r.error.message}` : r.diagnostics.map((d) => d.message).join("; ");
  const goalsOk = l.goals.every((g) => g.check(r, l.solution));
  const failed = l.goals.filter((g) => !g.check(r, l.solution)).map((g) => g.text);
  check(`${l.id}: solution compiles and passes goals`, r.ok && !r.error && goalsOk, `${detail} ${failed.join(", ")}`);
}
// A lesson must not be solved by its starter or by doing nothing: that would mark it complete for free.
for (const l of LESSONS) {
  const starter = run(l.starter, l.scenario);
  const idle = run("fn main() {}", l.scenario);
  const passes = (r: ReturnType<typeof run>, src: string) => l.goals.every((g) => {
    try {
      return g.check(r, src);
    } catch {
      return false;
    }
  });
  check(`${l.id}: the starter does not already pass`, !passes(starter, l.starter));
  check(`${l.id}: an empty main does not pass`, !passes(idle, "fn main() {}"));
}

console.log("Progression locks");
// The farm each lesson starts from when the lessons are played in order.
const carriedBefore: (CarryState | null)[] = [];
{
  let saved: CarryState | null = null;
  for (const l of LESSONS) {
    carriedBefore.push(saved);
    const r = run(l.solution, l.carry ? scenarioWithCarry(l.scenario, saved) : l.scenario);
    if (r.ok && !r.error) saved = carryFrom(r.farm);
  }
}
{
  const { FEATURE_UNLOCK_LESSON } = await import("../src/lessons/lessons");
  for (let i = 0; i < LESSONS.length; i++) {
    const done = LESSONS.slice(0, i).map((l) => l.id);
    const locks: Record<string, string> = {};
    for (const [f, id] of Object.entries(FEATURE_UNLOCK_LESSON)) {
      if (!done.includes(id)) locks[f] = "locked";
    }
    const r = run(LESSONS[i].solution, LESSONS[i].carry ? scenarioWithCarry(LESSONS[i].scenario, carriedBefore[i] ?? null) : LESSONS[i].scenario, locks as never);
    check(`${LESSONS[i].id}: solution works with the locks at its position`, r.ok && !r.error, JSON.stringify(r.diagnostics));
  }
}

console.log("Compile errors");
const expectCode = (name: string, src: string, msg: RegExp) => {
  const c = compile(src);
  const hit = c.diagnostics.find((d) => msg.test(d.message));
  check(name, !c.ok && !!hit, JSON.stringify(c.diagnostics));
};
expectCode("missing main", "fn helper() {}", /main/);
expectCode("missing semicolon", "fn main() {\n    move_dir(Direction::East)\n    till();\n}", /expected `;`/);
expectCode("unknown variable", "fn main() {\n    println!(\"{}\", count);\n}", /cannot find value `count`/);
expectCode("immutable assign", "fn main() {\n    let n = 0;\n    n = 1;\n}", /immutable variable `n`/);
expectCode("wrong argument count", "fn main() {\n    move_dir();\n}", /takes 1 argument/);
expectCode("unknown variant", "fn main() {\n    move_dir(Direction::Up);\n}", /no variant named `Up`/);
expectCode("unknown type", "fn main() {\n    move_dir(Left::East);\n}", /undeclared type `Left`/);
expectCode("break outside loop", "fn main() {\n    break;\n}", /outside of a loop/);
expectCode("unclosed block", "fn main() {\n    till();\n", /never closed/);

console.log("Runtime errors");
const rt = (name: string, src: string, msg: RegExp) => {
  const r = run(src, { width: 4, height: 4 });
  check(name, !!r.error && msg.test(r.error.message), JSON.stringify(r.error ?? r.diagnostics));
};
rt("harvest before ripe", "fn main() {\n    till();\n    plant(Entity::Carrot);\n    harvest();\n}", /not ripe/);
rt("plant on grass", "fn main() {\n    plant(Entity::Grass);\n}", /needs Soil/);
rt("divide by zero", "fn main() {\n    let z = 0;\n    println!(\"{}\", 4 / z);\n}", /divide by zero/);
rt("infinite loop stopped", "fn main() {\n    while true {\n    }\n}", /ran for too long/);
rt("farm action limit", "fn main() {\n    loop {\n        wait();\n    }\n}", /shift is over/);

console.log("Language basics");
const out = (src: string) => {
  const r = run(src, { width: 4, height: 4 });
  return { output: r.output, error: r.error?.message, ok: r.ok };
};
check("arithmetic and precedence", out('fn main() { println!("{}", 2 + 3 * 4); }').output[0] === "14");
check("if/else chain", out('fn main() { let x = 5; if x > 10 { println!("big"); } else if x > 3 { println!("mid"); } else { println!("small"); } }').output[0] === "mid");
check("break and continue", out('fn main() { let mut s = 0; for i in 0..10 { if i == 2 { continue; } if i == 5 { break; } s += i; } println!("{}", s); }').output[0] === "8");
check("inclusive range", out("fn main() { for i in 1..=3 { println!(\"{}\", i); } }").output.join(",") === "1,2,3");
check("recursion", out("fn fact(n: i32) -> i32 { if n <= 1 { return 1; } n * fact(n - 1) } fn main() { println!(\"{}\", fact(5)); }").output[0] === "120");
check("frames record each named value with its type", (() => {
  const r = run("fn main() { let n = 3; let ok = true; let mut s = 1; s += 1; move_dir(Direction::East); wait(); }", { width: 4, height: 4 });
  const last = r.frames.at(-1)?.vars ?? [];
  const n = last.find((v) => v.name === "n");
  const flag = last.find((v) => v.name === "ok");
  const s2 = last.find((v) => v.name === "s");
  return n?.type === "int" && n.text === "3" && flag?.type === "bool" && flag.text === "true" && s2?.mut === true && s2.text === "2";
})());
check("shadowing shows the inner value once", (() => {
  const r = run("fn main() { let x = 1; if x == 1 { let x = 5; wait(); } }", { width: 4, height: 4 });
  const xs = (r.frames.at(-1)?.vars ?? []).filter((v) => v.name === "x");
  return xs.length === 1 && xs[0].text === "5";
})());
check("entity values carry their crop name for the tag", (() => {
  const r = run("fn main() { let seed = Entity::Tomato; wait(); }", { width: 4, height: 4 });
  const v = (r.frames.at(-1)?.vars ?? []).find((x) => x.name === "seed");
  return v?.tone === "entity" && v.entity === "Tomato";
})());
check("escaped braces", out('fn main() { println!("{{ok}} {}", 1); }').output[0] === "{ok} 1");

console.log("Locked features");
const lockedRun = (src: string, locks: Record<string, string>) =>
  run(src, { width: 4, height: 4 }, locks as never);
const loopSrc = "fn main() {\n    for _ in 0..2 {\n        move_dir(Direction::East);\n    }\n}\n";
const lockedLoop = lockedRun(loopSrc, { loops: 'Finish "Counting Steps" to unlock loops.' });
check("loops blocked while locked", !lockedLoop.ok && lockedLoop.diagnostics[0]?.code === "LOCK", JSON.stringify(lockedLoop.diagnostics));
check("lock points at the loop line", lockedLoop.diagnostics[0]?.line === 2, String(lockedLoop.diagnostics[0]?.line));
check("loops allowed when unlocked", lockedRun(loopSrc, {}).ok);
check("lock does not block other features", lockedRun("fn main() {\n    move_dir(Direction::East);\n}", { loops: "x" }).ok);
check("function lock blocks helpers", !lockedRun("fn helper() {}\nfn main() {}", { functions: "x" }).ok);
check("main alone is never a function lock", lockedRun("fn main() {}", { functions: "x" }).ok);

console.log("Funny messages");
check("not ripe", funnyFor("the crop is not ripe yet: check can_harvest() first") === "Not ripe. Staring won't help.");
check("unknown error falls through", funnyFor("something else") === undefined);

console.log("Achievements");
{
  const none = achievements(EMPTY_STATS);
  check("nothing unlocked at start", none.every((a) => !a.unlocked));
  const firstRun = { ...EMPTY_STATS, runs: 1 };
  const got = newlyUnlocked(EMPTY_STATS, firstRun).map((a) => a.id);
  check("first run unlocks First Steps only", got.length === 1 && got[0] === "first-run", got.join(","));
  check("no repeat announcements", newlyUnlocked(firstRun, { ...firstRun, runs: 2 }).length === 0);
  const half = achievements({ ...EMPTY_STATS, harvests: 25 }).find((a) => a.id === "bumper-crop")!;
  check("progress is fractional", Math.abs(half.progress - 0.5) < 1e-9, String(half.progress));
  const capped = achievements({ ...EMPTY_STATS, harvests: 999 }).find((a) => a.id === "bumper-crop")!;
  check("progress is capped at 1", capped.progress === 1);
  const master = achievements({ ...EMPTY_STATS, lessonsDone: 3, lessonsTotal: 3 }).find((a) => a.id === "master-farmer")!;
  check("master farmer when all lessons done", master.unlocked);
  check("no trophy when no lessons exist yet", !achievements(EMPTY_STATS).find((a) => a.id === "master-farmer")!.unlocked);
}

console.log("Mazes");
{
  const hedgeGround = [["Grassland", "Hedge"] as const];
  const bump = run("fn main() {\n    move_dir(Direction::East);\n}\n", { width: 2, height: 1, ground: [[...hedgeGround[0]]] });
  check("walking into a hedge fails", !bump.ok || !!bump.error, JSON.stringify(bump.error));
  check("hedge bump explains the fix", /can_move/.test(bump.error?.message ?? ""), bump.error?.message ?? "");
  const sense = run("fn main() {\n    if can_move(Direction::East) {\n        println!(\"open\");\n    } else {\n        println!(\"blocked\");\n    }\n}\n", { width: 2, height: 1, ground: [[...hedgeGround[0]]] });
  check("can_move reports a hedge", sense.ok && sense.output[0] === "blocked", JSON.stringify(sense.output));
  check("hedge message is friendly", funnyFor("a hedge is in the way: check can_move() before you move") !== undefined);
}

console.log("Grass and mowing");
{
  const grassRun = run("fn main() {\n    mow();\n    wait();\n    wait();\n}\n", { width: 2, height: 1 });
  check("mow runs on grassland", grassRun.ok && !grassRun.error, JSON.stringify(grassRun.error));
  const cut = grassRun.frames.find((f) => f.action === "mow");
  check("mow cuts the grass to stubble", !!cut && cut.grass[0] < 0.2, String(cut?.grass[0]));
  const last = grassRun.frames[grassRun.frames.length - 1];
  check("grass grows back over time", last.grass[0] > cut!.grass[0], `${cut?.grass[0]} -> ${last.grass[0]}`);
  const soilMow = run("fn main() {\n    till();\n    mow();\n}\n", { width: 2, height: 1 });
  check("mow on soil is refused", !soilMow.ok || !!soilMow.error, JSON.stringify(soilMow.error));
  check("full grass at the start", run("fn main() {}\n", { width: 2, height: 1 }).frames[0].grass[0] === 1);
}

console.log("Glossary");
{
  const words = wordsIn("let seed = Entity::Carrot; for _ in 0..4 { plant(seed); }").map((w) => w.word);
  check("finds let", words.includes("let"));
  check("finds ::", words.includes("::"));
  check("finds for", words.includes("for"));
  check("ignores words not used", !words.includes("while"));
}

console.log("Render modules");
renderChecks(check);

console.log(failures === 0 ? "\nAll checks passed." : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
