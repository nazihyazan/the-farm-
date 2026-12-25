//! Rust Farm: a desktop game that teaches Rust by programming a farm drone.
//!
//! The crate has three layers:
//! * a small interpreter for a Rust subset (`lexer`, `parser`, `resolver`, `interp`),
//! * the farm simulation the programs control (`farm`), and
//! * the desktop user interface (`app`), built with egui.

pub mod app;
pub mod ast;
pub mod farm;
pub mod features;
pub mod interp;
pub mod lessons;
pub mod lexer;
pub mod messages;
pub mod parser;
pub mod resolver;
pub mod runner;
pub mod save;
