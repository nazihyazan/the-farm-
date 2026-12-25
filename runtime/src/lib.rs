//! Oxide Acres runtime library.
//!
//! Player programs import everything from this crate with `use farm::*;`.
//! The public functions at the crate root are the drone API. Economy and
//! catalog helpers live in `farm::economy` for the game server to use.

pub mod economy;
pub mod sim;
pub mod types;

pub use sim::*;
pub use types::{
    Catalog, CostEntry, Direction, Entity, Event, GameState, Ground, Hat, Item, ItemDef, LevelDef,
    NewDrone, PlantKind, PlantState, Prereq, RunMeta, RunOutput, Stats, TechDef, Tile, TilePatch,
    Unlock, UnlockEvent,
};

/// Version of the save format.
pub const SAVE_VERSION: u32 = types::STATE_VERSION;
