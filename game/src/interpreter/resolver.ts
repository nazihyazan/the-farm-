// Compile-time checks: names, mutability, arity and enum variants.
// These produce the red "compile error" messages before the program runs.
import type { Block, Expr, Program, Stmt } from "./ast";
import { enumVariants } from "../farm/world";

export interface Diagnostic {
  level: "error" | "warning";
  code?: string;
  message: string;
  line: number;
  col: number;
  help?: string;
}

// Built-in drone functions: name -> number of arguments.
export const BUILTINS: Record<string, number> = {
  move_dir: 1,
  till: 0,
  plant: 1,
  harvest: 0,
  wait: 0,
  can_harvest: 0,
  can_move: 1,
  mow: 0,
  get_pos_x: 0,
  get_pos_y: 0,
  get_ground_type: 0,
  get_entity_type: 0,
  get_tick: 0,
  get_harvested: 0,
};

interface VarInfo {
  mut: boolean;
}

export function resolve(program: Program): Diagnostic[] {
  const diags: Diagnostic[] = [];
  const fnArity = new Map<string, number>();
  for (const f of program.fns) {
    if (BUILTINS[f.name] !== undefined) {
      diags.push(err("E0428", `the name \`${f.name}\` is already the name of a farm action`, f, `rename your function`));
    } else if (fnArity.has(f.name)) {
      diags.push(err("E0428", `the name \`${f.name}\` is defined multiple times`, f));
    }
    fnArity.set(f.name, f.params.length);
  }
  if (!program.fns.some((f) => f.name === "main")) {
    diags.push({
      level: "error",
      code: "E0601",
      message: "`main` function not found in this program",
      line: 1,
      col: 1,
      help: "add `fn main() { ... }` — the drone starts running there",
    });
  }

  const scopes: Map<string, VarInfo>[] = [];
  let loopDepth = 0;
  const declare = (name: string, mut: boolean) => scopes[scopes.length - 1].set(name, { mut });
  const lookup = (name: string): VarInfo | undefined => {
    for (let i = scopes.length - 1; i >= 0; i--) {
      const v = scopes[i].get(name);
      if (v) return v;
    }
    return undefined;
  };

  const checkExpr = (e: Expr) => {
    switch (e.k) {
      case "int":
      case "bool":
      case "str":
        return;
      case "var":
        if (!lookup(e.name)) {
          diags.push(
            err("E0425", `cannot find value \`${e.name}\` in this scope`, e, `declare it first with \`let ${e.name} = ...;\``),
          );
        }
        return;
      case "call": {
        e.args.forEach(checkExpr);
        const arity = BUILTINS[e.name] ?? fnArity.get(e.name);
        if (arity === undefined) {
          diags.push(err("E0425", `cannot find function \`${e.name}\` in this scope`, e));
        } else if (arity !== e.args.length) {
          diags.push(
            err(
              "E0061",
              `this function takes ${arity} argument${arity === 1 ? "" : "s"} but ${e.args.length} ${e.args.length === 1 ? "argument was" : "arguments were"} supplied`,
              e,
            ),
          );
        }
        return;
      }
      case "path": {
        const variants = enumVariants(e.enumName);
        if (!variants) {
          diags.push(err("E0433", `failed to resolve: use of undeclared type \`${e.enumName}\``, e, "the types are Direction, Entity and GroundType"));
        } else if (!variants.includes(e.variant)) {
          diags.push(
            err("E0599", `no variant named \`${e.variant}\` found for enum \`${e.enumName}\``, e, `try one of: ${variants.join(", ")}`),
          );
        }
        return;
      }
      case "unary":
        checkExpr(e.e);
        return;
      case "bin":
        checkExpr(e.l);
        checkExpr(e.r);
        return;
      case "range":
        checkExpr(e.lo);
        checkExpr(e.hi);
        return;
    }
  };

  const checkBlock = (b: Block, newScope = true) => {
    if (newScope) scopes.push(new Map());
    for (const s of b.stmts) checkStmt(s);
    if (b.tail) checkExpr(b.tail);
    if (newScope) scopes.pop();
  };

  const checkStmt = (s: Stmt) => {
    switch (s.k) {
      case "let":
        if (s.init) checkExpr(s.init);
        declare(s.name, s.mut);
        return;
      case "assign": {
        checkExpr(s.value);
        const v = lookup(s.name);
        if (!v) {
          diags.push(err("E0425", `cannot find value \`${s.name}\` in this scope`, { line: s.namePos.line, col: s.namePos.col }));
        } else if (!v.mut) {
          diags.push(
            err(
              "E0384",
              `cannot assign twice to immutable variable \`${s.name}\``,
              { line: s.namePos.line, col: s.namePos.col },
              `make it mutable: \`let mut ${s.name} = ...;\``,
            ),
          );
        }
        return;
      }
      case "expr":
        checkExpr(s.e);
        return;
      case "if":
        checkExpr(s.cond);
        checkBlock(s.then);
        if (s.else) {
          if ("stmts" in s.else) checkBlock(s.else);
          else checkStmt(s.else);
        }
        return;
      case "while":
        checkExpr(s.cond);
        loopDepth++;
        checkBlock(s.body);
        loopDepth--;
        return;
      case "loop":
        loopDepth++;
        checkBlock(s.body);
        loopDepth--;
        return;
      case "for":
        checkExpr(s.iter);
        loopDepth++;
        scopes.push(new Map());
        declare(s.name, false);
        checkBlock(s.body, false);
        scopes.pop();
        loopDepth--;
        return;
      case "return":
        if (s.value) checkExpr(s.value);
        return;
      case "break":
      case "continue":
        if (loopDepth === 0) {
          diags.push(err("E0268", `\`${s.k}\` outside of a loop`, s));
        }
        return;
      case "print":
        s.args.forEach(checkExpr);
        return;
    }
  };

  for (const f of program.fns) {
    scopes.length = 0;
    scopes.push(new Map());
    for (const p of f.params) declare(p.name, p.mut);
    loopDepth = 0;
    checkBlock(f.body, false);
  }
  return diags.sort((a, b) => a.line - b.line || a.col - b.col);
}

function err(code: string, message: string, at: { line: number; col: number }, help?: string): Diagnostic {
  return { level: "error", code, message, line: at.line, col: at.col, help };
}
