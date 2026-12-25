// Verifies the interpreter, the compile checks and every lesson's solution.
import { compile, run } from "../src/interpreter";
import { LESSONS } from "../src/lessons/lessons";

let failures = 0;
const check = (name: string, cond: boolean, detail = "") => {
  if (cond) console.log(`  ok   ${name}`);
  else {
    failures++;
    console.log(`  FAIL ${name} ${detail}`);
  }
};

console.log("Lesson solutions");
for (const l of LESSONS) {
  const r = run(l.solution, l.scenario);
  const detail = r.error ? `runtime: ${r.error.message}` : r.diagnostics.map((d) => d.message).join("; ");
  const goalsOk = l.goals.every((g) => g.check(r, l.solution));
  const failed = l.goals.filter((g) => !g.check(r, l.solution)).map((g) => g.text);
  check(`${l.id}: solution compiles and passes goals`, r.ok && !r.error && goalsOk, `${detail} ${failed.join(", ")}`);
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
check("escaped braces", out('fn main() { println!("{{ok}} {}", 1); }').output[0] === "{ok} 1");

console.log(failures === 0 ? "\nAll checks passed." : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
