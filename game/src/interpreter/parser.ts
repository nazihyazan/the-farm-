// Recursive-descent parser for the Rust subset.
import { tokenize, Token, SyntaxError_ } from "./lexer";
import type { Block, Expr, FnDecl, Program, Stmt } from "./ast";

export function parse(src: string): Program {
  return new Parser(tokenize(src)).parseProgram();
}

class Parser {
  private p = 0;
  constructor(private toks: Token[]) {}

  private peek(o = 0): Token {
    return this.toks[Math.min(this.p + o, this.toks.length - 1)];
  }
  private next(): Token {
    const t = this.toks[this.p];
    if (t.kind !== "eof") this.p++;
    return t;
  }
  private isOp(v: string, o = 0): boolean {
    const t = this.peek(o);
    return t.kind === "op" && t.value === v;
  }
  private isKw(v: string): boolean {
    const t = this.peek();
    return t.kind === "id" && t.value === v;
  }
  private describe(t: Token): string {
    if (t.kind === "eof") return "end of file";
    if (t.kind === "str") return `"${t.value}"`;
    return `\`${t.value}\``;
  }
  private expectOp(v: string, hint?: string): Token {
    if (!this.isOp(v)) {
      const t = this.peek();
      const at = this.prevEnd();
      const err = new SyntaxError_(
        `expected \`${v}\`, found ${this.describe(t)}`,
        v === ";" ? at.line : t.line,
        v === ";" ? at.col : t.col,
        undefined,
      );
      if (hint) (err as SyntaxError_ & { hint?: string }).hint = hint;
      throw err;
    }
    return this.next();
  }
  private prevEnd(): { line: number; col: number } {
    // Position just after the previous token, used for "expected `;`" errors.
    const prev = this.toks[Math.max(this.p - 1, 0)];
    return { line: prev.line, col: prev.col + Math.max(prev.value.length, 1) };
  }
  private expectId(what = "identifier"): Token {
    const t = this.peek();
    if (t.kind !== "id") {
      throw new SyntaxError_(`expected ${what}, found ${this.describe(t)}`, t.line, t.col);
    }
    return this.next();
  }

  parseProgram(): Program {
    const fns: FnDecl[] = [];
    while (this.peek().kind !== "eof") {
      if (this.isKw("use")) {
        while (!this.isOp(";") && this.peek().kind !== "eof") this.next();
        this.expectOp(";");
      } else if (this.isKw("fn")) {
        fns.push(this.parseFn());
      } else {
        const t = this.peek();
        throw new SyntaxError_(
          `expected item (\`fn\`), found ${this.describe(t)}`,
          t.line,
          t.col,
        );
      }
    }
    return { fns };
  }

  private parseType(): string {
    if (this.isOp("&")) this.next();
    return this.expectId("type name").value;
  }

  private parseFn(): FnDecl {
    const kw = this.next(); // fn
    const name = this.expectId("function name");
    this.expectOp("(");
    const params: FnDecl["params"] = [];
    while (!this.isOp(")")) {
      let mut = false;
      if (this.isKw("mut")) {
        this.next();
        mut = true;
      }
      const pname = this.expectId("parameter name");
      this.expectOp(":");
      const type = this.parseType();
      params.push({ name: pname.value, mut, type });
      if (!this.isOp(")")) this.expectOp(",");
    }
    this.next();
    let retType: string | undefined;
    if (this.isOp("->")) {
      this.next();
      retType = this.parseType();
    }
    const body = this.parseBlock();
    return { name: name.value, params, retType, body, line: kw.line, col: kw.col };
  }

  private parseBlock(): Block {
    const open = this.expectOp("{");
    const block: Block = { stmts: [], pos: { line: open.line, col: open.col } };
    while (!this.isOp("}")) {
      if (this.peek().kind === "eof") {
        throw new SyntaxError_("this block is never closed: expected `}`", open.line, open.col);
      }
      const s = this.parseStmt(block);
      if (s) block.stmts.push(s);
    }
    this.next();
    return block;
  }

  // Returns a statement, or undefined when the expression became the block tail.
  private parseStmt(block: Block): Stmt | undefined {
    const t = this.peek();
    const pos = { line: t.line, col: t.col };
    if (this.isOp(";")) {
      this.next();
      return undefined;
    }
    if (t.kind === "id") {
      switch (t.value) {
        case "let": {
          this.next();
          let mut = false;
          if (this.isKw("mut")) {
            this.next();
            mut = true;
          }
          const name = this.expectId("variable name");
          if (this.isOp(":")) {
            this.next();
            this.parseType();
          }
          let init: Expr | undefined;
          if (this.isOp("=")) {
            this.next();
            init = this.parseExpr();
          }
          this.expectOp(";");
          return { k: "let", name: name.value, mut, init, line: pos.line, col: pos.col };
        }
        case "if":
          return this.parseIf();
        case "while": {
          this.next();
          const cond = this.parseExpr();
          const body = this.parseBlock();
          return { k: "while", cond, body, ...pos };
        }
        case "loop": {
          this.next();
          const body = this.parseBlock();
          return { k: "loop", body, ...pos };
        }
        case "for": {
          this.next();
          const name = this.expectId("loop variable");
          if (!this.isKw("in")) {
            throw new SyntaxError_(`expected \`in\`, found ${this.describe(this.peek())}`, this.peek().line, this.peek().col);
          }
          this.next();
          const iter = this.parseExpr();
          const body = this.parseBlock();
          return { k: "for", name: name.value, iter, body, ...pos };
        }
        case "return": {
          this.next();
          let value: Expr | undefined;
          if (!this.isOp(";")) value = this.parseExpr();
          this.expectOp(";");
          return { k: "return", value, ...pos };
        }
        case "break":
          this.next();
          this.expectOp(";");
          return { k: "break", ...pos };
        case "continue":
          this.next();
          this.expectOp(";");
          return { k: "continue", ...pos };
        case "println": {
          if (this.isOp("!", 1)) {
            this.next();
            this.next();
            this.expectOp("(");
            const fmtTok = this.peek();
            if (fmtTok.kind !== "str") {
              throw new SyntaxError_("format argument must be a string literal", fmtTok.line, fmtTok.col);
            }
            this.next();
            const args: Expr[] = [];
            while (this.isOp(",")) {
              this.next();
              if (this.isOp(")")) break;
              args.push(this.parseExpr());
            }
            this.expectOp(")");
            this.expectOp(";");
            return { k: "print", fmt: fmtTok.value, args, ...pos };
          }
          break;
        }
      }
      // Assignment: name = expr;  name += expr;
      if (t.kind === "id" && this.peek(1).kind === "op") {
        const op = this.peek(1).value;
        if (["=", "+=", "-=", "*=", "/="].includes(op)) {
          this.next();
          this.next();
          const value = this.parseExpr();
          this.expectOp(";");
          return { k: "assign", name: t.value, op, value, namePos: pos, line: pos.line, col: pos.col };
        }
      }
    }
    const e = this.parseExpr();
    if (this.isOp(";")) {
      this.next();
      return { k: "expr", e, ...pos };
    }
    if (this.isOp("}")) {
      block.tail = e;
      return undefined;
    }
    this.expectOp(";");
    return undefined;
  }

  private parseIf(): Stmt {
    const kw = this.next(); // if
    const cond = this.parseExpr();
    const then = this.parseBlock();
    let els: Block | Stmt | undefined;
    if (this.isKw("else")) {
      this.next();
      if (this.isKw("if")) {
        els = this.parseIf();
      } else {
        els = this.parseBlock();
      }
    }
    return { k: "if", cond, then, else: els, line: kw.line, col: kw.col };
  }

  // ---- expressions (lowest to highest precedence) ----
  parseExpr(): Expr {
    return this.parseRange();
  }

  private parseRange(): Expr {
    const lo = this.parseOr();
    if (this.isOp("..") || this.isOp("..=")) {
      const op = this.next();
      const hi = this.parseOr();
      return { k: "range", lo, hi, inclusive: op.value === "..=", line: op.line, col: op.col };
    }
    return lo;
  }

  private binLevel(ops: string[], sub: () => Expr): Expr {
    let l = sub();
    while (this.peek().kind === "op" && ops.includes(this.peek().value)) {
      const op = this.next();
      const r = sub();
      l = { k: "bin", op: op.value, l, r, line: op.line, col: op.col };
    }
    return l;
  }
  private parseOr(): Expr {
    return this.binLevel(["||"], () => this.parseAnd());
  }
  private parseAnd(): Expr {
    return this.binLevel(["&&"], () => this.parseCmp());
  }
  private parseCmp(): Expr {
    return this.binLevel(["==", "!=", "<", "<=", ">", ">="], () => this.parseAdd());
  }
  private parseAdd(): Expr {
    return this.binLevel(["+", "-"], () => this.parseMul());
  }
  private parseMul(): Expr {
    return this.binLevel(["*", "/", "%"], () => this.parseUnary());
  }
  private parseUnary(): Expr {
    if (this.isOp("-") || this.isOp("!")) {
      const op = this.next();
      const e = this.parseUnary();
      return { k: "unary", op: op.value as "-" | "!", e, line: op.line, col: op.col };
    }
    return this.parsePrimary();
  }

  private parsePrimary(): Expr {
    const t = this.peek();
    const pos = { line: t.line, col: t.col };
    if (t.kind === "int") {
      this.next();
      return { k: "int", v: Number(t.value), ...pos };
    }
    if (t.kind === "str") {
      this.next();
      return { k: "str", v: t.value, ...pos };
    }
    if (this.isOp("(")) {
      this.next();
      const e = this.parseExpr();
      this.expectOp(")");
      return e;
    }
    if (t.kind === "id") {
      if (t.value === "true" || t.value === "false") {
        this.next();
        return { k: "bool", v: t.value === "true", ...pos };
      }
      this.next();
      if (this.isOp("::")) {
        this.next();
        const variant = this.expectId("variant name");
        return { k: "path", enumName: t.value, variant: variant.value, ...pos };
      }
      if (this.isOp("(")) {
        this.next();
        const args: Expr[] = [];
        while (!this.isOp(")")) {
          args.push(this.parseExpr());
          if (!this.isOp(")")) this.expectOp(",");
        }
        this.next();
        return { k: "call", name: t.value, args, ...pos };
      }
      return { k: "var", name: t.value, ...pos };
    }
    throw new SyntaxError_(`expected expression, found ${this.describe(t)}`, t.line, t.col);
  }
}
