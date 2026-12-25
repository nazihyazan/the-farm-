//! Locked features: loops, `if` and functions stay locked until the lesson that
//! introduces them is finished. The app passes in the lock texts.

use crate::ast::*;
use std::collections::HashMap;

/// feature name -> help text. A feature is locked when it has an entry.
pub type Locks = HashMap<String, String>;

pub fn feature_message(feature: &str) -> &'static str {
    match feature {
        "loops" => "Loops are locked. Your drone does things once, like a normal person.",
        "conditions" => "`if` is locked. Your drone isn't ready to make decisions.",
        _ => "Functions are locked. No delegating yet.",
    }
}

pub struct LockHit {
    pub feature: &'static str,
    pub pos: Pos,
}

/// The first use (by source position) of a feature that is currently locked.
pub fn find_locked(program: &Program, locks: &Locks) -> Option<LockHit> {
    let mut uses: Vec<LockHit> = Vec::new();
    for f in &program.fns {
        if f.name != "main" {
            uses.push(LockHit {
                feature: "functions",
                pos: f.pos,
            });
        }
        walk_block(&f.body, &mut uses);
    }
    uses.sort_by(|a, b| (a.pos.line, a.pos.col).cmp(&(b.pos.line, b.pos.col)));
    uses.into_iter().find(|u| locks.contains_key(u.feature))
}

fn walk_block(b: &Block, out: &mut Vec<LockHit>) {
    for s in &b.stmts {
        walk_stmt(s, out);
    }
}

fn walk_stmt(s: &Stmt, out: &mut Vec<LockHit>) {
    match &s.k {
        SK::While { body, .. } | SK::Loop { body } | SK::For { body, .. } => {
            out.push(LockHit {
                feature: "loops",
                pos: s.pos,
            });
            walk_block(body, out);
        }
        SK::If { then, els, .. } => {
            out.push(LockHit {
                feature: "conditions",
                pos: s.pos,
            });
            walk_block(then, out);
            if let Some(e) = els {
                walk_stmt(e, out);
            }
        }
        SK::Block(b) => walk_block(b, out),
        _ => {}
    }
}
