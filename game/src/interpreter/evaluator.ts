// Tree-walking evaluator for the Rust subset. Farm actions are dispatched to
// the Farm world, so every drone action changes the farm the player sees.
import type { Block, Expr, FnDecl, Program, Stmt } from "./ast";
import { Farm, FarmError, EnumValue, ScopeVar } from "../farm/world";

export type Value = number | boolean | string | EnumValue | RangeValue | "unit";

export interface RangeValue {
  lo: number;
  hi: number;
  inclusive: boolean;
}

export class RuntimeError extends Error {
  constructor(message: string, public line: number, public col: number) {
    super(message);
  }
}

class BreakSignal {}
class ContinueSignal {}
class ReturnSignal {
  constructor(public value: Value) {}
}

const MAX_STEPS = 200_000;

interface Cell {
  value: Value;
  mut: boolean;
}

class Env {
  private vars = new Map<string, Cell>();
  constructor(readonly parent?: Env) {}
  define(name: string, value: Value, mut: boolean) {
    this.vars.set(name, { value, mut });
  }
  cell(name: string): Cell | undefined {
    return this.vars.get(name) ?? this.parent?.cell(name);
  }
  /** This block's own names, in the order they were declared. */
  own(): [string, Cell][] {
    return [...this.vars.entries()];
  }
}

/**
 * Lists the names visible from env, outermost first. A name that is shadowed
 * in an inner block shows its inner value, once, in its first position.
 */
export function snapshotScope(env: Env): ScopeVar[] {
  const chain: Env[] = [];
  for (let e: Env | undefined = env; e; e = e.parent) chain.unshift(e);
  const seen = new Map<string, { name: string; cell: Cell }>();
  for (const scope of chain) {
    for (const [name, cell] of scope.own()) seen.set(name, { name, cell });
  }
  // A name that starts with _ is a throwaway (like the loop's `_`), so the tag does not show it.
  return [...seen.values()].filter((c) => !c.name.startsWith("_")).map((c) => describe(c.name, c.cell));
}

function describe(name: string, c: Cell): ScopeVar {
  const v = c.value;
  const base = { name, mut: c.mut };
  if (typeof v === "number") return { ...base, type: "int", tone: "number", text: String(v) };
  if (typeof v === "boolean") return { ...base, type: "bool", tone: "flag", text: String(v) };
  if (v === "unit") return { ...base, type: "()", tone: "unit", text: "()" };
  if (typeof v === "string") return { ...base, type: "&str", tone: "text", text: `"${v}"` };
  if (typeof v === "object" && v !== null && "lo" in v) {
    return { ...base, type: "Range", tone: "range", text: display(v) };
  }
  const en = v as EnumValue;
  if (en.enumName === "Entity") return { ...base, type: "Entity", tone: "entity", text: en.variant, entity: en.variant };
  return { ...base, type: en.enumName, tone: "enum", text: en.variant };
}

export function display(v: Value): string {
  if (v === "unit") return "()";
  if (typeof v === "object" && v !== null && "variant" in v) return v.variant;
  if (typeof v === "object" && v !== null && "lo" in v) return `${v.lo}..${v.inclusive ? "=" : ""}${v.hi}`;
  return String(v);
}

export function evaluate(program: Program, farm: Farm, output: string[]): void {
  const fns = new Map<string, FnDecl>(program.fns.map((f) => [f.name, f]));
  let steps = 0;

  const fail = (msg: string, at: { line: number; col: number }): never => {
    throw new RuntimeError(msg, at.line, at.col);
  };
  const tick = (at: { line: number }) => {
    steps++;
    if (steps > MAX_STEPS) {
      throw new RuntimeError(
        "the program ran for too long (is a `while` or `loop` missing a way to stop?)",
        at.line,
        1,
      );
    }
  };

  const callFarm = (name: string, args: Value[], at: { line: number; col: number }): Value => {
    farm.currentLine = at.line;
    try {
      switch (name) {
        case "move_dir":
          farm.moveDir(args[0] as EnumValue);
          return "unit";
        case "till":
          farm.till();
          return "unit";
        case "plant":
          farm.plant(args[0] as EnumValue);
          return "unit";
        case "harvest":
          farm.harvest();
          return "unit";
        case "wait":
          farm.wait();
          return "unit";
        case "can_harvest":
          return farm.canHarvest();
        case "mow":
          farm.mow();
          return "unit";
        case "can_move":
          return farm.canMove(args[0] as EnumValue);
        case "get_pos_x":
          return farm.posX();
        case "get_pos_y":
          return farm.posY();
        case "get_ground_type":
          return farm.groundType();
        case "get_entity_type":
          return farm.entityType();
        case "get_tick":
          return farm.getTick();
        case "get_harvested":
          return farm.getHarvested();
      }
    } catch (e) {
      if (e instanceof FarmError) fail(e.message, at);
      throw e;
    }
    return fail(`unknown function \`${name}\``, at);
  };

  const truthy = (v: Value, at: { line: number; col: number }): boolean => {
    if (typeof v !== "boolean") fail("expected a `bool` condition", at);
    return v as boolean;
  };

  const evalExpr = (e: Expr, env: Env): Value => {
    tick(e);
    switch (e.k) {
      case "int":
        return e.v;
      case "bool":
        return e.v;
      case "str":
        return e.v;
      case "var": {
        const c = env.cell(e.name);
        if (!c) fail(`cannot find value \`${e.name}\``, e);
        return (c as Cell).value;
      }
      case "path":
        return { enumName: e.enumName, variant: e.variant };
      case "range":
        return {
          lo: num(evalExpr(e.lo, env), e),
          hi: num(evalExpr(e.hi, env), e),
          inclusive: e.inclusive,
        };
      case "unary": {
        const v = evalExpr(e.e, env);
        if (e.op === "-") return -num(v, e);
        if (typeof v !== "boolean") fail("cannot apply `!` to this value", e);
        return !v;
      }
      case "bin":
        return evalBin(e, env);
      case "call": {
        const args = e.args.map((a) => evalExpr(a, env));
        if (fns.has(e.name)) return callUser(fns.get(e.name) as FnDecl, args, e);
        return callFarm(e.name, args, e);
      }
    }
  };

  const evalBin = (e: Extract<Expr, { k: "bin" }>, env: Env): Value => {
    if (e.op === "&&") return truthy(evalExpr(e.l, env), e) && truthy(evalExpr(e.r, env), e);
    if (e.op === "||") return truthy(evalExpr(e.l, env), e) || truthy(evalExpr(e.r, env), e);
    const l = evalExpr(e.l, env);
    const r = evalExpr(e.r, env);
    if (e.op === "==") return same(l, r);
    if (e.op === "!=") return !same(l, r);
    if (typeof l === "string" && typeof r === "string") {
      if (e.op === "+") return l + r;
    }
    const a = num(l, e);
    const b = num(r, e);
    switch (e.op) {
      case "+":
        return a + b;
      case "-":
        return a - b;
      case "*":
        return a * b;
      case "/":
        if (b === 0) fail("attempt to divide by zero", e);
        return Math.trunc(a / b);
      case "%":
        if (b === 0) fail("attempt to calculate the remainder with a divisor of zero", e);
        return a % b;
      case "<":
        return a < b;
      case "<=":
        return a <= b;
      case ">":
        return a > b;
      case ">=":
        return a >= b;
    }
    return fail(`unsupported operator ${e.op}`, e);
  };

  const num = (v: Value, at: { line: number; col: number }): number => {
    if (typeof v !== "number") fail("expected an integer value here", at);
    return v as number;
  };

  const same = (a: Value, b: Value): boolean => {
    if (typeof a === "object" && typeof b === "object" && a && b && "variant" in a && "variant" in b) {
      return a.enumName === b.enumName && a.variant === b.variant;
    }
    return a === b;
  };

  const callUser = (f: FnDecl, args: Value[], at: { line: number; col: number }): Value => {
    const env = new Env();
    f.params.forEach((p, i) => env.define(p.name, args[i], p.mut));
    try {
      const v = execBlock(f.body, env);
      return v;
    } catch (sig) {
      if (sig instanceof ReturnSignal) return sig.value;
      throw sig;
    } finally {
      void at;
    }
  };

  const execBlock = (b: Block, parent: Env): Value => {
    const env = new Env(parent);
    for (const s of b.stmts) execStmt(s, env);
    return b.tail ? evalExpr(b.tail, env) : "unit";
  };

  const execStmt = (s: Stmt, env: Env): void => {
    tick(s);
    farm.currentLine = s.line;
    // Every farm action records the names in scope at that moment.
    farm.scopeSource = () => snapshotScope(env);
    switch (s.k) {
      case "let":
        env.define(s.name, s.init ? evalExpr(s.init, env) : "unit", s.mut);
        return;
      case "assign": {
        const c = env.cell(s.name);
        if (!c) fail(`cannot find value \`${s.name}\``, s);
        const v = evalExpr(s.value, env);
        if (s.op === "=") {
          c!.value = v;
        } else {
          const cur = c!.value;
          if (s.op === "+=" && typeof cur === "string") c!.value = cur + String(v);
          else {
            const a = num(cur, s);
            const b = num(v, s);
            c!.value = s.op === "+=" ? a + b : s.op === "-=" ? a - b : s.op === "*=" ? a * b : Math.trunc(a / b);
          }
        }
        return;
      }
      case "expr":
        evalExpr(s.e, env);
        return;
      case "if": {
        if (truthy(evalExpr(s.cond, env), s)) {
          execBlock(s.then, env);
        } else if (s.else) {
          if ("stmts" in s.else) execBlock(s.else, env);
          else execStmt(s.else, env);
        }
        return;
      }
      case "while":
        while (truthy(evalExpr(s.cond, env), s)) {
          tick(s);
          try {
            execBlock(s.body, env);
          } catch (sig) {
            if (sig instanceof BreakSignal) break;
            if (sig instanceof ContinueSignal) continue;
            throw sig;
          }
        }
        return;
      case "loop":
        for (;;) {
          tick(s);
          try {
            execBlock(s.body, env);
          } catch (sig) {
            if (sig instanceof BreakSignal) break;
            if (sig instanceof ContinueSignal) continue;
            throw sig;
          }
        }
        return;
      case "for": {
        const range = evalExpr(s.iter, env);
        if (typeof range !== "object" || !range || !("lo" in range)) fail("`for` needs a range such as 0..4", s);
        const r = range as RangeValue;
        const end = r.inclusive ? r.hi : r.hi - 1;
        for (let i = r.lo; i <= end; i++) {
          tick(s);
          const inner = new Env(env);
          inner.define(s.name, i, false);
          try {
            execBlock(s.body, inner);
          } catch (sig) {
            if (sig instanceof BreakSignal) break;
            if (sig instanceof ContinueSignal) continue;
            throw sig;
          }
        }
        return;
      }
      case "return":
        throw new ReturnSignal(s.value ? evalExpr(s.value, env) : "unit");
      case "break":
        throw new BreakSignal();
      case "continue":
        throw new ContinueSignal();
      case "print": {
        const parts = s.fmt.split("{}");
        if (parts.length - 1 !== s.args.length) {
          fail(`${s.args.length} arguments but the format string has ${parts.length - 1} \`{}\``, s);
        }
        let out = parts[0].replace(/\{\{/g, "{").replace(/\}\}/g, "}");
        s.args.forEach((a, i) => {
          out += display(evalExpr(a, env)) + parts[i + 1].replace(/\{\{/g, "{").replace(/\}\}/g, "}");
        });
        output.push(out);
        return;
      }
    }
  };

  // Run main() from the top.
  const main = fns.get("main");
  if (!main) throw new RuntimeError("`main` function not found", 1, 1);
  callUser(main, [], main);
}
