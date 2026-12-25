// Locked features: loops, `if` and functions stay locked until the lesson
// that introduces them is finished. The app passes in the lock texts.
import type { Block, Program, Stmt } from "./ast";

export type Feature = "loops" | "conditions" | "functions";

export const FEATURE_MESSAGE: Record<Feature, string> = {
  loops: "Loops are locked. Your drone does things once, like a normal person.",
  conditions: "`if` is locked. Your drone isn't ready to make decisions.",
  functions: "Functions are locked. No delegating yet.",
};

/** feature -> help text, present only for locked features. */
export type Locks = Partial<Record<Feature, string>>;

export interface LockHit {
  feature: Feature;
  line: number;
  col: number;
}

/** First use (by source position) of a feature that is currently locked. */
export function findLockedFeature(program: Program, locks: Locks): LockHit | undefined {
  const uses: LockHit[] = [];
  const add = (feature: Feature, pos: { line: number; col: number }) =>
    uses.push({ feature, line: pos.line, col: pos.col });

  const walkBlock = (b: Block) => {
    for (const s of b.stmts) walkStmt(s);
  };
  const walkStmt = (s: Stmt) => {
    switch (s.k) {
      case "while":
      case "loop":
      case "for":
        add("loops", s);
        walkBlock(s.body);
        return;
      case "if":
        add("conditions", s);
        walkBlock(s.then);
        if (s.else) {
          if ("stmts" in s.else) walkBlock(s.else);
          else walkStmt(s.else);
        }
        return;
      default:
        return;
    }
  };

  for (const f of program.fns) {
    if (f.name !== "main") add("functions", f);
    walkBlock(f.body);
  }
  uses.sort((a, b) => a.line - b.line || a.col - b.col);
  return uses.find((u) => locks[u.feature] !== undefined);
}
