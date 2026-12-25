//! Tree-walking interpreter for the Rust subset. Farm actions go to the `Farm`,
//! so every drone action changes the farm the player sees.

use crate::ast::*;
use crate::farm::Farm;

#[derive(Debug, Clone, PartialEq)]
pub enum Value {
    Int(i64),
    Bool(bool),
    Str(String),
    /// (enum name, variant name), e.g. ("Direction", "East")
    Enum(String, String),
    /// (low, high, inclusive)
    Range(i64, i64, bool),
    Unit,
}

impl Value {
    pub fn display(&self) -> String {
        match self {
            Value::Int(v) => v.to_string(),
            Value::Bool(b) => b.to_string(),
            Value::Str(s) => s.clone(),
            Value::Enum(_, v) => v.clone(),
            Value::Range(lo, hi, inc) => {
                format!("{}..{}{}", lo, if *inc { "=" } else { "" }, hi)
            }
            Value::Unit => "()".to_string(),
        }
    }
}

/// A runtime error (a "panic") with the source position it happened at.
#[derive(Debug, Clone)]
pub struct RtErr {
    pub msg: String,
    pub line: usize,
    pub col: usize,
}

/// Non-local control flow: break, continue, return and errors.
pub enum Ctrl {
    Break,
    Continue,
    Return(Value),
    Err(RtErr),
}

type R<T> = Result<T, Ctrl>;

const MAX_STEPS: usize = 200_000;
const MAX_DEPTH: usize = 200;

fn rt<T>(msg: impl Into<String>, pos: Pos) -> R<T> {
    Err(Ctrl::Err(RtErr {
        msg: msg.into(),
        line: pos.line,
        col: pos.col,
    }))
}

struct Var {
    name: String,
    value: Value,
    mutable: bool,
}

pub struct Interp<'a> {
    program: &'a Program,
    farm: &'a mut Farm,
    /// Lines printed by `println!`.
    pub out: Vec<String>,
    scopes: Vec<Vec<Var>>,
    steps: usize,
    depth: usize,
}

fn as_int(v: &Value, pos: Pos) -> R<i64> {
    match v {
        Value::Int(i) => Ok(*i),
        _ => rt("expected an integer value here", pos),
    }
}

/// Integer arithmetic with overflow checks, so overflow reports an error instead of crashing.
fn arith(op: &str, x: i64, y: i64, pos: Pos) -> R<Value> {
    let r = match op {
        "+" | "+=" => x.checked_add(y).ok_or("add"),
        "-" | "-=" => x.checked_sub(y).ok_or("subtract"),
        "*" | "*=" => x.checked_mul(y).ok_or("multiply"),
        "/" | "/=" => {
            if y == 0 {
                return rt("attempt to divide by zero", pos);
            }
            x.checked_div(y).ok_or("divide")
        }
        "%" => {
            if y == 0 {
                return rt(
                    "attempt to calculate the remainder with a divisor of zero",
                    pos,
                );
            }
            x.checked_rem(y).ok_or("take the remainder of")
        }
        _ => return rt(format!("unsupported operator {}", op), pos),
    };
    match r {
        Ok(v) => Ok(Value::Int(v)),
        Err(what) => rt(format!("attempt to {} with overflow", what), pos),
    }
}

fn enum_arg(args: &[Value], i: usize, ty: &str) -> Result<String, String> {
    match args.get(i) {
        Some(Value::Enum(t, v)) if t.as_str() == ty => Ok(v.clone()),
        _ => Err(format!("expected a `{}` value such as {}::East", ty, ty)),
    }
}

impl<'a> Interp<'a> {
    pub fn new(program: &'a Program, farm: &'a mut Farm) -> Self {
        Interp {
            program,
            farm,
            out: Vec::new(),
            scopes: Vec::new(),
            steps: 0,
            depth: 0,
        }
    }

    /// Runs `fn main`. Returns the error that stopped the program, if any.
    pub fn run_main(&mut self) -> Result<(), RtErr> {
        let program = self.program;
        let main = match program.fns.iter().find(|f| f.name == "main") {
            Some(m) => m,
            None => {
                return Err(RtErr {
                    msg: "`main` function not found".to_string(),
                    line: 1,
                    col: 1,
                })
            }
        };
        match self.call_user(main, Vec::new(), main.pos) {
            Ok(_) => Ok(()),
            Err(Ctrl::Err(e)) => Err(e),
            Err(_) => Ok(()),
        }
    }

    fn tick(&mut self, pos: Pos) -> R<()> {
        self.steps += 1;
        if self.steps > MAX_STEPS {
            return rt(
                "the program ran for too long (is a `while` or `loop` missing a way to stop?)",
                pos,
            );
        }
        Ok(())
    }

    fn push_scope(&mut self) {
        self.scopes.push(Vec::new());
    }

    fn pop_scope(&mut self) {
        self.scopes.pop();
    }

    fn define(&mut self, name: String, value: Value, mutable: bool) {
        if self.scopes.is_empty() {
            self.scopes.push(Vec::new());
        }
        if let Some(scope) = self.scopes.last_mut() {
            scope.push(Var {
                name,
                value,
                mutable,
            });
        }
    }

    fn lookup(&self, name: &str) -> Option<Value> {
        for scope in self.scopes.iter().rev() {
            for v in scope.iter().rev() {
                if v.name.as_str() == name {
                    return Some(v.value.clone());
                }
            }
        }
        None
    }

    /// Position of a variable as (scope index, variable index).
    fn locate(&self, name: &str) -> Option<(usize, usize)> {
        for si in (0..self.scopes.len()).rev() {
            for vi in (0..self.scopes[si].len()).rev() {
                if self.scopes[si][vi].name.as_str() == name {
                    return Some((si, vi));
                }
            }
        }
        None
    }

    fn call_user(&mut self, f: &'a FnDecl, args: Vec<Value>, pos: Pos) -> R<Value> {
        if self.depth >= MAX_DEPTH {
            return rt(
                "stack overflow: a function called itself too many times",
                pos,
            );
        }
        self.depth += 1;
        let saved = std::mem::take(&mut self.scopes);
        let mut scope = Vec::new();
        for (p, a) in f.params.iter().zip(args.into_iter()) {
            scope.push(Var {
                name: p.name.clone(),
                value: a,
                mutable: p.mutable,
            });
        }
        self.scopes.push(scope);
        let result = self.exec_block(&f.body);
        self.scopes = saved;
        self.depth -= 1;
        match result {
            Ok(v) => Ok(v),
            Err(Ctrl::Return(v)) => Ok(v),
            Err(e) => Err(e),
        }
    }

    fn exec_block(&mut self, b: &Block) -> R<Value> {
        self.push_scope();
        let r = self.block_body(b);
        self.pop_scope();
        r
    }

    fn block_body(&mut self, b: &Block) -> R<Value> {
        for s in &b.stmts {
            self.exec(s)?;
        }
        match &b.tail {
            Some(e) => self.eval(e),
            None => Ok(Value::Unit),
        }
    }

    fn eval_bool(&mut self, e: &Expr) -> R<bool> {
        let v = self.eval(e)?;
        match v {
            Value::Bool(b) => Ok(b),
            _ => rt("expected a `bool` condition", e.pos),
        }
    }

    fn eval(&mut self, e: &Expr) -> R<Value> {
        self.tick(e.pos)?;
        match &e.k {
            EK::Int(v) => Ok(Value::Int(*v)),
            EK::Bool(b) => Ok(Value::Bool(*b)),
            EK::Str(s) => Ok(Value::Str(s.clone())),
            EK::Var(name) => match self.lookup(name) {
                Some(v) => Ok(v),
                None => rt(format!("cannot find value `{}`", name), e.pos),
            },
            EK::Path(en, v) => Ok(Value::Enum(en.clone(), v.clone())),
            EK::Range(lo, hi, inc) => {
                let a = self.eval(lo)?;
                let b = self.eval(hi)?;
                let a = as_int(&a, e.pos)?;
                let b = as_int(&b, e.pos)?;
                Ok(Value::Range(a, b, *inc))
            }
            EK::Unary(op, x) => {
                let v = self.eval(x)?;
                if op.as_str() == "-" {
                    let n = as_int(&v, e.pos)?;
                    Ok(Value::Int(-n))
                } else {
                    match v {
                        Value::Bool(b) => Ok(Value::Bool(!b)),
                        _ => rt("cannot apply `!` to this value", e.pos),
                    }
                }
            }
            EK::Bin(op, l, r) => self.eval_bin(op, l, r, e.pos),
            EK::Call(name, args) => {
                let mut vals = Vec::with_capacity(args.len());
                for a in args {
                    vals.push(self.eval(a)?);
                }
                let program = self.program;
                if let Some(f) = program.fns.iter().find(|f| f.name.as_str() == name.as_str()) {
                    return self.call_user(f, vals, e.pos);
                }
                self.call_farm(name, vals, e.pos)
            }
        }
    }

    fn eval_bin(&mut self, op: &str, l: &Expr, r: &Expr, pos: Pos) -> R<Value> {
        if op == "&&" {
            if !self.eval_bool(l)? {
                return Ok(Value::Bool(false));
            }
            return Ok(Value::Bool(self.eval_bool(r)?));
        }
        if op == "||" {
            if self.eval_bool(l)? {
                return Ok(Value::Bool(true));
            }
            return Ok(Value::Bool(self.eval_bool(r)?));
        }
        let a = self.eval(l)?;
        let b = self.eval(r)?;
        if op == "==" {
            return Ok(Value::Bool(a == b));
        }
        if op == "!=" {
            return Ok(Value::Bool(a != b));
        }
        if op == "+" {
            if let (Value::Str(x), Value::Str(y)) = (&a, &b) {
                return Ok(Value::Str(format!("{}{}", x, y)));
            }
        }
        let x = as_int(&a, pos)?;
        let y = as_int(&b, pos)?;
        match op {
            "<" => Ok(Value::Bool(x < y)),
            "<=" => Ok(Value::Bool(x <= y)),
            ">" => Ok(Value::Bool(x > y)),
            ">=" => Ok(Value::Bool(x >= y)),
            _ => arith(op, x, y, pos),
        }
    }

    fn call_farm(&mut self, name: &str, args: Vec<Value>, pos: Pos) -> R<Value> {
        self.farm.current_line = pos.line;
        let res: Result<Value, String> = match name {
            "move_dir" => enum_arg(&args, 0, "Direction")
                .and_then(|d| self.farm.move_dir(&d))
                .map(|_| Value::Unit),
            "till" => self.farm.till().map(|_| Value::Unit),
            "plant" => enum_arg(&args, 0, "Entity")
                .and_then(|k| self.farm.plant(&k))
                .map(|_| Value::Unit),
            "harvest" => self.farm.harvest().map(|_| Value::Unit),
            "wait" => self.farm.wait().map(|_| Value::Unit),
            "can_harvest" => Ok(Value::Bool(self.farm.can_harvest())),
            "get_pos_x" => Ok(Value::Int(self.farm.x as i64)),
            "get_pos_y" => Ok(Value::Int(self.farm.y as i64)),
            "get_ground_type" => Ok(Value::Enum(
                "GroundType".to_string(),
                self.farm.ground_name(),
            )),
            "get_entity_type" => Ok(Value::Enum("Entity".to_string(), self.farm.entity_name())),
            "get_tick" => Ok(Value::Int(self.farm.tick)),
            "get_harvested" => Ok(Value::Int(self.farm.harvested)),
            _ => Err(format!("unknown function `{}`", name)),
        };
        match res {
            Ok(v) => Ok(v),
            Err(msg) => rt(msg, pos),
        }
    }

    fn exec(&mut self, s: &Stmt) -> R<()> {
        self.tick(s.pos)?;
        self.farm.current_line = s.pos.line;
        match &s.k {
            SK::Let {
                name,
                mutable,
                init,
            } => {
                let v = match init {
                    Some(e) => self.eval(e)?,
                    None => Value::Unit,
                };
                self.define(name.clone(), v, *mutable);
                Ok(())
            }
            SK::Assign {
                name,
                op,
                value,
                name_pos,
            } => {
                let rhs = self.eval(value)?;
                let (si, vi) = match self.locate(name) {
                    Some(x) => x,
                    None => return rt(format!("cannot find value `{}`", name), *name_pos),
                };
                if !self.scopes[si][vi].mutable {
                    return rt(
                        format!("cannot assign twice to immutable variable `{}`", name),
                        *name_pos,
                    );
                }
                let newv = if op.as_str() == "=" {
                    rhs
                } else {
                    let cur = self.scopes[si][vi].value.clone();
                    compound(&cur, op, &rhs, *name_pos)?
                };
                self.scopes[si][vi].value = newv;
                Ok(())
            }
            SK::Expr(e) => {
                self.eval(e)?;
                Ok(())
            }
            SK::If { cond, then, els } => {
                if self.eval_bool(cond)? {
                    self.exec_block(then)?;
                } else if let Some(e) = els {
                    self.exec(e)?;
                }
                Ok(())
            }
            SK::While { cond, body } => {
                loop {
                    self.tick(s.pos)?;
                    if !self.eval_bool(cond)? {
                        break;
                    }
                    match self.exec_block(body) {
                        Ok(_) | Err(Ctrl::Continue) => {}
                        Err(Ctrl::Break) => break,
                        Err(e) => return Err(e),
                    }
                }
                Ok(())
            }
            SK::Loop { body } => {
                loop {
                    self.tick(s.pos)?;
                    match self.exec_block(body) {
                        Ok(_) | Err(Ctrl::Continue) => {}
                        Err(Ctrl::Break) => break,
                        Err(e) => return Err(e),
                    }
                }
                Ok(())
            }
            SK::For { name, iter, body } => {
                let range = self.eval(iter)?;
                let (lo, hi, inc) = match range {
                    Value::Range(a, b, c) => (a, b, c),
                    _ => return rt("`for` needs a range such as 0..4", s.pos),
                };
                let end = if inc { hi } else { hi.saturating_sub(1) };
                let mut i = lo;
                while i <= end {
                    self.tick(s.pos)?;
                    self.push_scope();
                    self.define(name.clone(), Value::Int(i), false);
                    let res = self.exec_block(body);
                    self.pop_scope();
                    match res {
                        Ok(_) | Err(Ctrl::Continue) => {}
                        Err(Ctrl::Break) => break,
                        Err(e) => return Err(e),
                    }
                    i += 1;
                }
                Ok(())
            }
            SK::Return(v) => {
                let val = match v {
                    Some(e) => self.eval(e)?,
                    None => Value::Unit,
                };
                Err(Ctrl::Return(val))
            }
            SK::Break => Err(Ctrl::Break),
            SK::Continue => Err(Ctrl::Continue),
            SK::Print { fmt, args } => {
                let parts: Vec<&str> = fmt.split("{}").collect();
                if parts.len() - 1 != args.len() {
                    return rt(
                        format!(
                            "{} arguments but the format string has {} placeholders",
                            args.len(),
                            parts.len() - 1
                        ),
                        s.pos,
                    );
                }
                let mut out = String::new();
                for (i, part) in parts.iter().enumerate() {
                    out.push_str(&part.replace("{{", "{").replace("}}", "}"));
                    if i < args.len() {
                        let v = self.eval(&args[i])?;
                        out.push_str(&v.display());
                    }
                }
                self.out.push(out);
                Ok(())
            }
            SK::Block(b) => {
                self.exec_block(b)?;
                Ok(())
            }
        }
    }
}

/// Applies `+=`, `-=`, `*=` or `/=`.
fn compound(cur: &Value, op: &str, rhs: &Value, pos: Pos) -> R<Value> {
    if op == "+=" {
        if let Value::Str(a) = cur {
            return Ok(Value::Str(format!("{}{}", a, rhs.display())));
        }
    }
    let a = as_int(cur, pos)?;
    let b = as_int(rhs, pos)?;
    arith(op, a, b, pos)
}
