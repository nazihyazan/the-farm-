// AST node types for the Rust subset.

export interface Pos {
  line: number;
  col: number;
}

export type Expr =
  | (Pos & { k: "int"; v: number })
  | (Pos & { k: "bool"; v: boolean })
  | (Pos & { k: "str"; v: string })
  | (Pos & { k: "var"; name: string })
  | (Pos & { k: "call"; name: string; args: Expr[] })
  | (Pos & { k: "path"; enumName: string; variant: string })
  | (Pos & { k: "unary"; op: "-" | "!"; e: Expr })
  | (Pos & { k: "bin"; op: string; l: Expr; r: Expr })
  | (Pos & { k: "range"; lo: Expr; hi: Expr; inclusive: boolean });

export interface Block {
  stmts: Stmt[];
  tail?: Expr;
  pos: Pos;
}

export type Stmt =
  | (Pos & { k: "let"; name: string; mut: boolean; init?: Expr })
  | (Pos & { k: "assign"; name: string; op: string; value: Expr; namePos: Pos })
  | (Pos & { k: "expr"; e: Expr })
  | (Pos & { k: "if"; cond: Expr; then: Block; else?: Block | Stmt })
  | (Pos & { k: "while"; cond: Expr; body: Block })
  | (Pos & { k: "loop"; body: Block })
  | (Pos & { k: "for"; name: string; iter: Expr; body: Block })
  | (Pos & { k: "return"; value?: Expr })
  | (Pos & { k: "break" })
  | (Pos & { k: "continue" })
  | (Pos & { k: "print"; fmt: string; args: Expr[] });

export interface FnDecl extends Pos {
  name: string;
  params: { name: string; mut: boolean; type: string }[];
  retType?: string;
  body: Block;
}

export interface Program {
  fns: FnDecl[];
}
