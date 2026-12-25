//! Recursive-descent parser for the Rust subset.

use crate::ast::*;
use crate::lexer::{tokenize, SynErr, Tok, Token};

/// Parses a whole program (a list of `fn` items).
pub fn parse(src: &str) -> Result<Program, SynErr> {
    let toks = tokenize(src)?;
    let mut p = Parser { toks, p: 0 };
    p.program()
}

type PR<T> = Result<T, SynErr>;

struct Parser {
    toks: Vec<Token>,
    p: usize,
}

impl Parser {
    fn cur(&self) -> &Token {
        let i = self.p.min(self.toks.len() - 1);
        &self.toks[i]
    }

    fn at(&self, offset: usize) -> &Token {
        let i = (self.p + offset).min(self.toks.len() - 1);
        &self.toks[i]
    }

    fn bump(&mut self) -> Token {
        let t = self.cur().clone();
        if !matches!(t.tok, Tok::Eof) {
            self.p += 1;
        }
        t
    }

    fn is_op(&self, v: &str) -> bool {
        matches!(&self.cur().tok, Tok::Op(s) if s.as_str() == v)
    }

    fn is_op_at(&self, offset: usize, v: &str) -> bool {
        matches!(&self.at(offset).tok, Tok::Op(s) if s.as_str() == v)
    }

    fn is_kw(&self, v: &str) -> bool {
        matches!(&self.cur().tok, Tok::Id(s) if s.as_str() == v)
    }

    fn is_eof(&self) -> bool {
        matches!(self.cur().tok, Tok::Eof)
    }

    fn describe(t: &Token) -> String {
        match &t.tok {
            Tok::Eof => "end of file".to_string(),
            Tok::Str(s) => format!("\"{}\"", s),
            Tok::Int(v) => format!("`{}`", v),
            Tok::Id(s) | Tok::Op(s) => format!("`{}`", s),
        }
    }

    fn err_at(t: &Token, msg: String) -> SynErr {
        SynErr {
            msg,
            line: t.line,
            col: t.col,
        }
    }

    fn expect_op(&mut self, v: &str) -> PR<Token> {
        if self.is_op(v) {
            return Ok(self.bump());
        }
        let t = self.cur().clone();
        if v == ";" {
            // A missing semicolon is reported just after the previous token, like rustc does.
            let prev = if self.p > 0 {
                self.toks[self.p - 1].clone()
            } else {
                t.clone()
            };
            return Err(SynErr {
                msg: format!("expected `;`, found {}", Self::describe(&t)),
                line: prev.line,
                col: prev.col + prev.len.max(1),
            });
        }
        Err(Self::err_at(
            &t,
            format!("expected `{}`, found {}", v, Self::describe(&t)),
        ))
    }

    fn expect_id(&mut self, what: &str) -> PR<(String, Pos)> {
        let t = self.cur().clone();
        match &t.tok {
            Tok::Id(s) => {
                let name = s.clone();
                self.bump();
                Ok((
                    name,
                    Pos {
                        line: t.line,
                        col: t.col,
                    },
                ))
            }
            _ => Err(Self::err_at(
                &t,
                format!("expected {}, found {}", what, Self::describe(&t)),
            )),
        }
    }

    fn program(&mut self) -> PR<Program> {
        let mut fns = Vec::new();
        while !self.is_eof() {
            if self.is_kw("use") {
                while !self.is_op(";") && !self.is_eof() {
                    self.bump();
                }
                self.expect_op(";")?;
            } else if self.is_kw("fn") {
                fns.push(self.func()?);
            } else {
                let t = self.cur().clone();
                return Err(Self::err_at(
                    &t,
                    format!("expected item (`fn`), found {}", Self::describe(&t)),
                ));
            }
        }
        Ok(Program { fns })
    }

    fn parse_type(&mut self) -> PR<String> {
        if self.is_op("&") {
            self.bump();
        }
        let (name, _) = self.expect_id("type name")?;
        Ok(name)
    }

    fn func(&mut self) -> PR<FnDecl> {
        let kw = self.bump();
        let (name, _) = self.expect_id("function name")?;
        self.expect_op("(")?;
        let mut params = Vec::new();
        while !self.is_op(")") {
            let mut mutable = false;
            if self.is_kw("mut") {
                self.bump();
                mutable = true;
            }
            let (pname, _) = self.expect_id("parameter name")?;
            self.expect_op(":")?;
            self.parse_type()?;
            params.push(Param {
                name: pname,
                mutable,
            });
            if !self.is_op(")") {
                self.expect_op(",")?;
            }
        }
        self.bump();
        if self.is_op("->") {
            self.bump();
            self.parse_type()?;
        }
        let body = self.block()?;
        Ok(FnDecl {
            name,
            params,
            body,
            pos: Pos {
                line: kw.line,
                col: kw.col,
            },
        })
    }

    fn block(&mut self) -> PR<Block> {
        let open = self.expect_op("{")?;
        let mut b = Block {
            stmts: Vec::new(),
            tail: None,
            pos: Pos {
                line: open.line,
                col: open.col,
            },
        };
        while !self.is_op("}") {
            if self.is_eof() {
                return Err(SynErr {
                    msg: "this block is never closed: expected `}`".to_string(),
                    line: open.line,
                    col: open.col,
                });
            }
            if let Some(s) = self.stmt(&mut b)? {
                b.stmts.push(s);
            }
        }
        self.bump();
        Ok(b)
    }

    /// Parses one statement. Returns `None` when the expression became the block's tail.
    fn stmt(&mut self, b: &mut Block) -> PR<Option<Stmt>> {
        let t = self.cur().clone();
        let pos = Pos {
            line: t.line,
            col: t.col,
        };
        if self.is_op(";") {
            self.bump();
            return Ok(None);
        }

        if let Tok::Id(word) = &t.tok {
            match word.as_str() {
                "let" => {
                    self.bump();
                    let mut mutable = false;
                    if self.is_kw("mut") {
                        self.bump();
                        mutable = true;
                    }
                    let (name, _) = self.expect_id("variable name")?;
                    if self.is_op(":") {
                        self.bump();
                        self.parse_type()?;
                    }
                    let mut init = None;
                    if self.is_op("=") {
                        self.bump();
                        init = Some(self.expr()?);
                    }
                    self.expect_op(";")?;
                    return Ok(Some(Stmt {
                        k: SK::Let {
                            name,
                            mutable,
                            init,
                        },
                        pos,
                    }));
                }
                "if" => {
                    let s = self.if_stmt()?;
                    return Ok(Some(s));
                }
                "while" => {
                    self.bump();
                    let cond = self.expr()?;
                    let body = self.block()?;
                    return Ok(Some(Stmt {
                        k: SK::While { cond, body },
                        pos,
                    }));
                }
                "loop" => {
                    self.bump();
                    let body = self.block()?;
                    return Ok(Some(Stmt {
                        k: SK::Loop { body },
                        pos,
                    }));
                }
                "for" => {
                    self.bump();
                    let (name, _) = self.expect_id("loop variable")?;
                    if !self.is_kw("in") {
                        let c = self.cur().clone();
                        return Err(Self::err_at(
                            &c,
                            format!("expected `in`, found {}", Self::describe(&c)),
                        ));
                    }
                    self.bump();
                    let iter = self.expr()?;
                    let body = self.block()?;
                    return Ok(Some(Stmt {
                        k: SK::For { name, iter, body },
                        pos,
                    }));
                }
                "return" => {
                    self.bump();
                    let mut value = None;
                    if !self.is_op(";") {
                        value = Some(self.expr()?);
                    }
                    self.expect_op(";")?;
                    return Ok(Some(Stmt {
                        k: SK::Return(value),
                        pos,
                    }));
                }
                "break" => {
                    self.bump();
                    self.expect_op(";")?;
                    return Ok(Some(Stmt {
                        k: SK::Break,
                        pos,
                    }));
                }
                "continue" => {
                    self.bump();
                    self.expect_op(";")?;
                    return Ok(Some(Stmt {
                        k: SK::Continue,
                        pos,
                    }));
                }
                "println" if self.is_op_at(1, "!") => {
                    self.bump();
                    self.bump();
                    self.expect_op("(")?;
                    let fmt_tok = self.cur().clone();
                    let fmt = match &fmt_tok.tok {
                        Tok::Str(s) => s.clone(),
                        _ => {
                            return Err(Self::err_at(
                                &fmt_tok,
                                "format argument must be a string literal".to_string(),
                            ))
                        }
                    };
                    self.bump();
                    let mut args = Vec::new();
                    while self.is_op(",") {
                        self.bump();
                        if self.is_op(")") {
                            break;
                        }
                        args.push(self.expr()?);
                    }
                    self.expect_op(")")?;
                    self.expect_op(";")?;
                    return Ok(Some(Stmt {
                        k: SK::Print { fmt, args },
                        pos,
                    }));
                }
                _ => {}
            }
        }

        // Assignment: `name = expr;`, `name += expr;` and friends.
        if let Tok::Id(name) = &t.tok {
            let next_op: Option<String> = match &self.at(1).tok {
                Tok::Op(o) => Some(o.clone()),
                _ => None,
            };
            if let Some(op) = next_op {
                if ["=", "+=", "-=", "*=", "/="].contains(&op.as_str()) {
                    let name = name.clone();
                    self.bump();
                    self.bump();
                    let value = self.expr()?;
                    self.expect_op(";")?;
                    return Ok(Some(Stmt {
                        k: SK::Assign {
                            name,
                            op,
                            value,
                            name_pos: pos,
                        },
                        pos,
                    }));
                }
            }
        }

        let e = self.expr()?;
        if self.is_op(";") {
            self.bump();
            return Ok(Some(Stmt {
                k: SK::Expr(e),
                pos,
            }));
        }
        if self.is_op("}") {
            b.tail = Some(e);
            return Ok(None);
        }
        self.expect_op(";")?;
        Ok(None)
    }

    fn if_stmt(&mut self) -> PR<Stmt> {
        let kw = self.bump();
        let pos = Pos {
            line: kw.line,
            col: kw.col,
        };
        let cond = self.expr()?;
        let then = self.block()?;
        let mut els: Option<Box<Stmt>> = None;
        if self.is_kw("else") {
            self.bump();
            if self.is_kw("if") {
                els = Some(Box::new(self.if_stmt()?));
            } else {
                let bpos = Pos {
                    line: self.cur().line,
                    col: self.cur().col,
                };
                let b = self.block()?;
                els = Some(Box::new(Stmt {
                    k: SK::Block(b),
                    pos: bpos,
                }));
            }
        }
        Ok(Stmt {
            k: SK::If { cond, then, els },
            pos,
        })
    }

    // ---- expressions, from the lowest precedence up ----

    pub fn expr(&mut self) -> PR<Expr> {
        let lo = self.or_expr()?;
        if self.is_op("..") || self.is_op("..=") {
            let t = self.bump();
            let hi = self.or_expr()?;
            let inclusive = t.tok == Tok::Op("..=".to_string());
            return Ok(Expr {
                k: EK::Range(Box::new(lo), Box::new(hi), inclusive),
                pos: Pos {
                    line: t.line,
                    col: t.col,
                },
            });
        }
        Ok(lo)
    }

    fn bin(&mut self, ops: &[&str], next: fn(&mut Parser) -> PR<Expr>) -> PR<Expr> {
        let mut l = next(self)?;
        loop {
            let t = self.cur().clone();
            let op = match &t.tok {
                Tok::Op(o) if ops.contains(&o.as_str()) => o.clone(),
                _ => break,
            };
            self.bump();
            let r = next(self)?;
            l = Expr {
                k: EK::Bin(op, Box::new(l), Box::new(r)),
                pos: Pos {
                    line: t.line,
                    col: t.col,
                },
            };
        }
        Ok(l)
    }

    fn or_expr(&mut self) -> PR<Expr> {
        self.bin(&["||"], Parser::and_expr)
    }

    fn and_expr(&mut self) -> PR<Expr> {
        self.bin(&["&&"], Parser::cmp_expr)
    }

    fn cmp_expr(&mut self) -> PR<Expr> {
        self.bin(&["==", "!=", "<", "<=", ">", ">="], Parser::add_expr)
    }

    fn add_expr(&mut self) -> PR<Expr> {
        self.bin(&["+", "-"], Parser::mul_expr)
    }

    fn mul_expr(&mut self) -> PR<Expr> {
        self.bin(&["*", "/", "%"], Parser::unary)
    }

    fn unary(&mut self) -> PR<Expr> {
        if self.is_op("-") || self.is_op("!") {
            let t = self.bump();
            let op: String = if t.tok == Tok::Op("-".to_string()) {
                "-".to_string()
            } else {
                "!".to_string()
            };
            let e = self.unary()?;
            return Ok(Expr {
                k: EK::Unary(op, Box::new(e)),
                pos: Pos {
                    line: t.line,
                    col: t.col,
                },
            });
        }
        self.primary()
    }

    fn primary(&mut self) -> PR<Expr> {
        let t = self.cur().clone();
        let pos = Pos {
            line: t.line,
            col: t.col,
        };
        match &t.tok {
            Tok::Int(v) => {
                self.bump();
                Ok(Expr { k: EK::Int(*v), pos })
            }
            Tok::Str(s) => {
                self.bump();
                Ok(Expr {
                    k: EK::Str(s.clone()),
                    pos,
                })
            }
            Tok::Op(o) if o.as_str() == "(" => {
                self.bump();
                let e = self.expr()?;
                self.expect_op(")")?;
                Ok(e)
            }
            Tok::Id(name) => {
                let name = name.clone();
                if name == "true" || name == "false" {
                    self.bump();
                    return Ok(Expr {
                        k: EK::Bool(name == "true"),
                        pos,
                    });
                }
                self.bump();
                if self.is_op("::") {
                    self.bump();
                    let (variant, _) = self.expect_id("variant name")?;
                    return Ok(Expr {
                        k: EK::Path(name, variant),
                        pos,
                    });
                }
                if self.is_op("(") {
                    self.bump();
                    let mut args = Vec::new();
                    while !self.is_op(")") {
                        args.push(self.expr()?);
                        if !self.is_op(")") {
                            self.expect_op(",")?;
                        }
                    }
                    self.bump();
                    return Ok(Expr {
                        k: EK::Call(name, args),
                        pos,
                    });
                }
                Ok(Expr {
                    k: EK::Var(name),
                    pos,
                })
            }
            _ => Err(Self::err_at(
                &t,
                format!("expected expression, found {}", Self::describe(&t)),
            )),
        }
    }
}
