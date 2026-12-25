//! Every reference solution must pass its own goals, and the lock rules must hold.

use rust_farm::features::Locks;
use rust_farm::lessons::{lessons, FEATURE_UNLOCK};
use rust_farm::runner::run;
use std::collections::HashMap;

/// Locks for a player who has finished every lesson before `index`.
fn locks_before(index: usize) -> Locks {
    let all = lessons();
    let done: Vec<&str> = all[..index].iter().map(|l| l.id).collect();
    let mut out: Locks = HashMap::new();
    for (feature, unlock) in FEATURE_UNLOCK.iter() {
        if !done.contains(unlock) {
            out.insert(feature.to_string(), format!("locked until {}", unlock));
        }
    }
    out
}

#[test]
fn every_solution_passes_its_goals() {
    for (i, l) in lessons().iter().enumerate() {
        let locks = locks_before(i);
        let r = run(l.solution, &l.scenario, &locks);
        assert!(
            r.compiled,
            "{}: solution does not compile: {:?}",
            l.id,
            r.diagnostics
        );
        assert!(r.error.is_none(), "{}: runtime error: {:?}", l.id, r.error);
        for g in &l.goals {
            assert!((g.check)(&r, l.solution), "{}: goal failed: {}", l.id, g.text);
        }
    }
}

#[test]
fn solutions_never_use_a_feature_locked_at_their_position() {
    // A solution may only use a feature whose unlock lesson comes earlier.
    for (i, l) in lessons().iter().enumerate() {
        let locks = locks_before(i);
        let r = run(l.solution, &l.scenario, &locks);
        assert!(
            r.diagnostics.iter().all(|d| d.code.as_deref() != Some("LOCK")),
            "{} is blocked by a lock: {:?}",
            l.id,
            r.diagnostics.iter().map(|d| d.message.clone()).collect::<Vec<_>>()
        );
    }
}

#[test]
fn loops_are_locked_at_the_start() {
    let l = &lessons()[0];
    let src = "fn main() {\n    for _ in 0..2 {\n        wait();\n    }\n}\n";
    let r = run(src, &l.scenario, &locks_before(0));
    assert!(!r.compiled);
    assert_eq!(r.diagnostics[0].code.as_deref(), Some("LOCK"));
    assert_eq!(r.diagnostics[0].line, 2);
}

#[test]
fn if_is_locked_until_for_walk() {
    let l = &lessons()[0];
    let src = "fn main() {\n    if true {\n        wait();\n    }\n}\n";
    let r = run(src, &l.scenario, &locks_before(3));
    assert_eq!(r.diagnostics[0].code.as_deref(), Some("LOCK"));
    let r2 = run(src, &l.scenario, &locks_before(4));
    assert!(r2.compiled);
}

#[test]
fn functions_are_locked_until_if_ground() {
    let l = &lessons()[0];
    let src = "fn helper() {\n}\n\nfn main() {\n    helper();\n}\n";
    let r = run(src, &l.scenario, &locks_before(4));
    assert_eq!(r.diagnostics[0].code.as_deref(), Some("LOCK"));
    let r2 = run(src, &l.scenario, &locks_before(6));
    assert!(r2.compiled);
}
