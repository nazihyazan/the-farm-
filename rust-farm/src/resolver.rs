//! Compile-time checks: names, mutability, argument counts and enum variants.
//! These produce the red compile errors shown before a program runs.

use crate::ast::*;
use std::collections::HashMap;

#[derive(Debug, Clone)]
pub struct Diag {
    pub code: Option<String>,
    pub message: String,
    pub line: usize,
    pub col: usize,
    pub help: Option<String>,
}

/// Number of arguments for each built-in drone function.
pub fn builtin_arity(name: &str) -> Option<usize> {
    match name {
        "move_dir" | "plant" => Some(1),
        "till" | "harvest" | "wait" | "can_harvest" | "get_pos_x" | "get_pos_y"
        | "get_ground_type" | "get_entity_type" | "get_tick" | "get_harvested" => Some(0),
        _ => None,
    }
}

/// Variants of the enums that a program may name.
pub fn enum_variants(name: &str) -> Option<&'static [&'static str]> {
    match name {
        "Direction" => Some(&["North", "East", "South", "West"]),
        "Entity" => Some(&["None", "Grass", "Carrot"]),
        "GroundType" => Some(&["Grassland", "Soil"]),
        _ => None,
    }
}

/// Returns every compile error in the program, sorted by position.
pub fn resolve(program: &Program) -> Vec<Diag> {
    let mut r = Resolver {
        diags: Vec::new(),
        fn_arity: HashMap::new(),
        scopes: Vec::new(),
        loop_depth: 0,
    };
    r.run(program);
    r.diags.sort_by(|a, b| (a.line, a.col).cmp(&(b.line, b.col)));
    r.diags
}

struct Resolver {
    diags: Vec<Diag>,
    fn_arity: HashMap<String, usize>,
    /// Each scope holds (name, is_mutable) pairs.
    scopes: Vec<Vec<(String, bool)>>,
    loop_depth: usize,
}

impl Resolver {
    fn err(&mut self, code: &str, message: String, pos: Pos, help: Option<String>) {
        self.diags.push(Diag {
            code: Some(code.to_string()),
            message,
            line: pos.line,
            col: pos.col,
            help,
        });
    }

    fn run(&mut self, program: &Program) {
        for f in &program.fns {
            if builtin_arity(&f.name).is_some() {
                self.err(
                    "E0428",
                    format!("the name `{}` is already the name of a farm action", f.name),
                    f.pos,
                    Some("rename your function".to_string()),
                );
            } else if self.fn_arity.contains_key(&f.name) {
                self.err(
                    "E0428",
                    format!("the name `{}` is defined multiple times", f.name),
                    f.pos,
                    None,
                );
            }
            self.fn_arity.insert(f.name.clone(), f.params.len());
        }

        if !program.fns.iter().any(|f| f.name == "main") {
            self.diags.push(Diag {
                code: Some("E0601".to_string()),
                message: "`main` function not found in this program".to_string(),
                line: 1,
                col: 1,
                help: Some("add `fn main() { ... }`, the drone starts running there".to_string()),
            });
        }

        for f in &program.fns {
            self.scopes.clear();
            let params: Vec<(String, bool)> = f
                .params
                .iter()
                .map(|p| (p.name.clone(), p.mutable))
                .collect();
            self.scopes.push(params);
            self.loop_depth = 0;
            self.block(&f.body, false);
        }
    }

    fn declare(&mut self, name: String, mutable: bool) {
        if let Some(scope) = self.scopes.last_mut() {
            scope.push((name, mutable));
        }
    }

    /// Returns Some(is_mutable) when the name is in scope.
    fn find_var(&self, name: &str) -> Option<bool> {
        for scope in self.scopes.iter().rev() {
            for (n, m) in scope.iter().rev() {
                if n.as_str() == name {
                    return Some(*m);
                }
            }
        }
        None
    }

    fn expr(&mut self, e: &Expr) {
        match &e.k {
            EK::Int(_) | EK::Bool(_) | EK::Str(_) => {}
            EK::Var(name) => {
                if self.find_var(name).is_none() {
                    self.err(
                        "E0425",
                        format!("cannot find value `{}` in this scope", name),
                        e.pos,
                        Some(format!("declare it first with `let {} = ...;`", name)),
                    );
                }
            }
            EK::Call(name, args) => {
                for a in args {
                    self.expr(a);
                }
                let arity = match builtin_arity(name) {
                    Some(n) => Some(n),
                    None => self.fn_arity.get(name).copied(),
                };
                match arity {
                    None => {
                        self.err(
                            "E0425",
                            format!("cannot find function `{}` in this scope", name),
                            e.pos,
                            None,
                        );
                    }
                    Some(n) if n != args.len() => {
                        let takes = if n == 1 { "argument" } else { "arguments" };
                        let supplied = if args.len() == 1 {
                            "argument was"
                        } else {
                            "arguments were"
                        };
                        self.err(
                            "E0061",
                            format!(
                                "this function takes {} {} but {} {} supplied",
                                n,
                                takes,
                                args.len(),
                                supplied
                            ),
                            e.pos,
                            None,
                        );
                    }
                    Some(_) => {}
                }
            }
            EK::Path(en, variant) => match enum_variants(en) {
                None => {
                    self.err(
                        "E0433",
                        format!("failed to resolve: use of undeclared type `{}`", en),
                        e.pos,
                        Some("the types are Direction, Entity and GroundType".to_string()),
                    );
                }
                Some(vs) => {
                    if !vs.contains(&variant.as_str()) {
                        self.err(
                            "E0599",
                            format!("no variant named `{}` found for enum `{}`", variant, en),
                            e.pos,
                            Some(format!("try one of: {}", vs.join(", "))),
                        );
                    }
                }
            },
            EK::Unary(_, x) => self.expr(x),
            EK::Bin(_, l, r) => {
                self.expr(l);
                self.expr(r);
            }
            EK::Range(l, r, _) => {
                self.expr(l);
                self.expr(r);
            }
        }
    }

    fn block(&mut self, b: &Block, new_scope: bool) {
        if new_scope {
            self.scopes.push(Vec::new());
        }
        for s in &b.stmts {
            self.stmt(s);
        }
        if let Some(t) = &b.tail {
            self.expr(t);
        }
        if new_scope {
            self.scopes.pop();
        }
    }

    fn stmt(&mut self, s: &Stmt) {
        match &s.k {
            SK::Let {
                name,
                mutable,
                init,
            } => {
                if let Some(e) = init {
                    self.expr(e);
                }
                self.declare(name.clone(), *mutable);
            }
            SK::Assign {
                name,
                value,
                name_pos,
                ..
            } => {
                self.expr(value);
                match self.find_var(name) {
                    None => {
                        self.err(
                            "E0425",
                            format!("cannot find value `{}` in this scope", name),
                            *name_pos,
                            None,
                        );
                    }
                    Some(false) => {
                        self.err(
                            "E0384",
                            format!("cannot assign twice to immutable variable `{}`", name),
                            *name_pos,
                            Some(format!("make it mutable: `let mut {} = ...;`", name)),
                        );
                    }
                    Some(true) => {}
                }
            }
            SK::Expr(e) => self.expr(e),
            SK::If { cond, then, els } => {
                self.expr(cond);
                self.block(then, true);
                if let Some(e) = els {
                    self.stmt(e);
                }
            }
            SK::While { cond, body } => {
                self.expr(cond);
                self.loop_depth += 1;
                self.block(body, true);
                self.loop_depth -= 1;
            }
            SK::Loop { body } => {
                self.loop_depth += 1;
                self.block(body, true);
                self.loop_depth -= 1;
            }
            SK::For { name, iter, body } => {
                self.expr(iter);
                self.loop_depth += 1;
                self.scopes.push(vec![(name.clone(), false)]);
                self.block(body, false);
                self.scopes.pop();
                self.loop_depth -= 1;
            }
            SK::Return(v) => {
                if let Some(e) = v {
                    self.expr(e);
                }
            }
            SK::Break => {
                if self.loop_depth == 0 {
                    self.err("E0268", "`break` outside of a loop".to_string(), s.pos, None);
                }
            }
            SK::Continue => {
                if self.loop_depth == 0 {
                    self.err("E0268", "`continue` outside of a loop".to_string(), s.pos, None);
                }
            }
            SK::Print { args, .. } => {
                for a in args {
                    self.expr(a);
                }
            }
            SK::Block(b) => self.block(b, true),
        }
    }
}
