//! The syntax tree for the Rust subset.

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct Pos {
    pub line: usize,
    pub col: usize,
}

#[derive(Debug, Clone)]
pub struct Expr {
    pub k: EK,
    pub pos: Pos,
}

#[derive(Debug, Clone)]
pub enum EK {
    Int(i64),
    Bool(bool),
    Str(String),
    Var(String),
    Call(String, Vec<Expr>),
    /// `Enum::Variant`
    Path(String, String),
    Unary(String, Box<Expr>),
    Bin(String, Box<Expr>, Box<Expr>),
    /// `lo..hi` or `lo..=hi` (the flag is true for `..=`).
    Range(Box<Expr>, Box<Expr>, bool),
}

#[derive(Debug, Clone)]
pub struct Block {
    pub stmts: Vec<Stmt>,
    /// The final expression without a semicolon, which is the block's value.
    pub tail: Option<Expr>,
    pub pos: Pos,
}

#[derive(Debug, Clone)]
pub struct Stmt {
    pub k: SK,
    pub pos: Pos,
}

#[derive(Debug, Clone)]
pub enum SK {
    Let {
        name: String,
        mutable: bool,
        init: Option<Expr>,
    },
    Assign {
        name: String,
        op: String,
        value: Expr,
        name_pos: Pos,
    },
    Expr(Expr),
    If {
        cond: Expr,
        then: Block,
        /// Either a `SK::Block` or a nested `SK::If` (for `else if`).
        els: Option<Box<Stmt>>,
    },
    While {
        cond: Expr,
        body: Block,
    },
    Loop {
        body: Block,
    },
    For {
        name: String,
        iter: Expr,
        body: Block,
    },
    Return(Option<Expr>),
    Break,
    Continue,
    Print {
        fmt: String,
        args: Vec<Expr>,
    },
    Block(Block),
}

#[derive(Debug, Clone)]
pub struct Param {
    pub name: String,
    pub mutable: bool,
}

#[derive(Debug, Clone)]
pub struct FnDecl {
    pub name: String,
    pub params: Vec<Param>,
    pub body: Block,
    pub pos: Pos,
}

#[derive(Debug, Clone)]
pub struct Program {
    pub fns: Vec<FnDecl>,
}
