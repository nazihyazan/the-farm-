// Public API: compile (checks only) and run (checks + execute on a farm).
import { parse } from "./parser";
import { resolve, Diagnostic } from "./resolver";
import { evaluate, RuntimeError } from "./evaluator";
import { Farm, Frame, Scenario } from "../farm/world";
import { SyntaxError_ } from "./lexer";
import { findLockedFeature, FEATURE_MESSAGE, Locks } from "./features";
import type { Program } from "./ast";

export type { Diagnostic } from "./resolver";

export interface CompileResult {
  ok: boolean;
  diagnostics: Diagnostic[];
}

/** Returns a compile error when the program uses a locked feature. */
function lockDiagnostic(program: Program, locks: Locks): Diagnostic[] {
  const hit = findLockedFeature(program, locks);
  if (!hit) return [];
  return [
    {
      level: "error",
      code: "LOCK",
      message: FEATURE_MESSAGE[hit.feature],
      line: hit.line,
      col: hit.col,
      help: locks[hit.feature],
    },
  ];
}

export function compile(source: string, locks: Locks = {}): CompileResult {
  try {
    const program = parse(source);
    const diagnostics = [...lockDiagnostic(program, locks), ...resolve(program)];
    return { ok: !diagnostics.some((d) => d.level === "error"), diagnostics };
  } catch (e) {
    if (e instanceof SyntaxError_) {
      const hint = (e as SyntaxError_ & { hint?: string }).hint;
      return {
        ok: false,
        diagnostics: [{ level: "error", message: e.message, line: e.line, col: e.col, help: hint }],
      };
    }
    throw e;
  }
}

export interface RunResult extends CompileResult {
  output: string[];
  error?: { message: string; line: number; col: number };
  frames: Frame[];
  farm: Farm;
}

export function run(source: string, scenario: Scenario, locks: Locks = {}): RunResult {
  const farm = new Farm(scenario);
  let program;
  try {
    program = parse(source);
  } catch (e) {
    if (e instanceof SyntaxError_) {
      return {
        ok: false,
        diagnostics: [{ level: "error", message: e.message, line: e.line, col: e.col }],
        output: [],
        frames: farm.frames,
        farm,
      };
    }
    throw e;
  }
  const diagnostics = [...lockDiagnostic(program, locks), ...resolve(program)];
  if (diagnostics.some((d) => d.level === "error")) {
    return { ok: false, diagnostics, output: [], frames: farm.frames, farm };
  }
  const output: string[] = [];
  try {
    evaluate(program, farm, output);
    // Values changed after the last drone action (like a final `steps += 1`) are shown on the last frame.
    const last = farm.frames[farm.frames.length - 1];
    if (last && farm.scopeSource) last.vars = farm.scopeSource();
    return { ok: true, diagnostics, output, frames: farm.frames, farm };
  } catch (e) {
    if (e instanceof RuntimeError) {
      return {
        ok: true,
        diagnostics,
        output,
        error: { message: e.message, line: e.line, col: e.col },
        frames: farm.frames,
        farm,
      };
    }
    throw e;
  }
}
