//! Ties the pieces together: parse, check (including locks), then run on a farm.

use crate::ast::Program;
use crate::farm::{Farm, Scenario};
use crate::features::{feature_message, find_locked, Locks};
use crate::interp::{Interp, RtErr};
use crate::parser::parse;
use crate::lexer::SynErr;
use crate::resolver::{resolve, Diag};

pub struct RunResult {
    /// True when the program passed all compile-time checks.
    pub compiled: bool,
    pub diagnostics: Vec<Diag>,
    pub output: Vec<String>,
    pub error: Option<RtErr>,
    pub farm: Farm,
}

impl RunResult {
    /// Compiled and finished without a runtime error.
    pub fn succeeded(&self) -> bool {
        self.compiled && self.error.is_none()
    }
}

fn syntax_diag(e: SynErr) -> Diag {
    Diag {
        code: None,
        message: e.msg,
        line: e.line,
        col: e.col,
        help: None,
    }
}

/// Compiles and runs `source` on a farm built from `scenario`.
pub fn run(source: &str, scenario: &Scenario, locks: &Locks) -> RunResult {
    let mut farm = Farm::new(scenario);

    let program: Program = match parse(source) {
        Ok(p) => p,
        Err(e) => {
            return RunResult {
                compiled: false,
                diagnostics: vec![syntax_diag(e)],
                output: Vec::new(),
                error: None,
                farm,
            }
        }
    };

    let mut diags: Vec<Diag> = Vec::new();
    if let Some(hit) = find_locked(&program, locks) {
        diags.push(Diag {
            code: Some("LOCK".to_string()),
            message: feature_message(hit.feature).to_string(),
            line: hit.pos.line,
            col: hit.pos.col,
            help: locks.get(hit.feature).cloned(),
        });
    }
    diags.extend(resolve(&program));
    if !diags.is_empty() {
        return RunResult {
            compiled: false,
            diagnostics: diags,
            output: Vec::new(),
            error: None,
            farm,
        };
    }

    let (output, error) = {
        let mut it = Interp::new(&program, &mut farm);
        let outcome = it.run_main();
        let out = std::mem::take(&mut it.out);
        (out, outcome.err())
    };

    RunResult {
        compiled: true,
        diagnostics: Vec::new(),
        output,
        error,
        farm,
    }
}
