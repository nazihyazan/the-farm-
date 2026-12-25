use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

pub const STATE_VERSION: u32 = 1;
pub const SHIFT_SECONDS: f64 = 60.0;
pub const BASE_ACTION_COST: f64 = 0.25;
pub const BASE_SENSOR_COST: f64 = 0.05;
pub const SPEED_DECAY: f64 = 0.88;
pub const MAX_EVENTS: usize = 25_000;
pub const MAX_TRACE: usize = 40_000;
pub const MAX_API_CALLS: u64 = 90_000;

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
#[serde(rename_all = "snake_case")]
pub enum Item {
    Hay,
    Wood,
    Carrot,
    Pumpkin,
    Power,
    Cactus,
    Gold,
    Bone,
    WeirdSubstance,
    Water,
    Fertilizer,
}

impl Item {
    pub fn all() -> [Item; 9] {
        [
            Item::Hay,
            Item::Wood,
            Item::Carrot,
            Item::Pumpkin,
            Item::Power,
            Item::Cactus,
            Item::Gold,
            Item::Bone,
            Item::WeirdSubstance,
        ]
    }

    pub fn id(self) -> &'static str {
        match self {
            Item::Hay => "hay",
            Item::Wood => "wood",
            Item::Carrot => "carrot",
            Item::Pumpkin => "pumpkin",
            Item::Power => "power",
            Item::Cactus => "cactus",
            Item::Gold => "gold",
            Item::Bone => "bone",
            Item::WeirdSubstance => "weird_substance",
            Item::Water => "water",
            Item::Fertilizer => "fertilizer",
        }
    }

    pub fn display_name(self) -> &'static str {
        match self {
            Item::Hay => "Hay",
            Item::Wood => "Wood",
            Item::Carrot => "Carrot",
            Item::Pumpkin => "Pumpkin",
            Item::Power => "Power",
            Item::Cactus => "Cactus",
            Item::Gold => "Gold",
            Item::Bone => "Bone",
            Item::WeirdSubstance => "Weird Substance",
            Item::Water => "Water",
            Item::Fertilizer => "Fertilizer",
        }
    }

    pub fn description(self) -> &'static str {
        match self {
            Item::Hay => "Dried grass. The first currency of every farm.",
            Item::Wood => "Chopped from bushes and trees. Builds bigger farms.",
            Item::Carrot => "Root currency that likes damp soil.",
            Item::Pumpkin => "Fused clusters cube their harvest. Mind the rot.",
            Item::Power => "Sunflower electricity. Pays for late-game automation.",
            Item::Cactus => "Sorted cacti chain-harvest for quadratic payouts.",
            Item::Gold => "Treasure pulled out of hedge mazes.",
            Item::Bone => "Bones left behind by a very long dinosaur tail.",
            Item::WeirdSubstance => "A fertilized byproduct that grows mazes.",
            Item::Water => "Tool item used with use_item(Item::Water).",
            Item::Fertilizer => "Tool item used with use_item(Item::Fertilizer).",
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
#[serde(rename_all = "snake_case")]
pub enum Unlock {
    Plant,
    Expand,
    Grass,
    Speed,
    Trees,
    Carrots,
    Watering,
    Fertilizer,
    Pumpkins,
    Sunflowers,
    Megafarm,
    Cactus,
    Polyculture,
    Mazes,
    Dinosaurs,
    Leaderboard,
}

impl Unlock {
    pub fn all() -> [Unlock; 16] {
        [
            Unlock::Plant,
            Unlock::Expand,
            Unlock::Grass,
            Unlock::Speed,
            Unlock::Trees,
            Unlock::Carrots,
            Unlock::Watering,
            Unlock::Fertilizer,
            Unlock::Pumpkins,
            Unlock::Sunflowers,
            Unlock::Megafarm,
            Unlock::Cactus,
            Unlock::Polyculture,
            Unlock::Mazes,
            Unlock::Dinosaurs,
            Unlock::Leaderboard,
        ]
    }
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum Direction {
    North,
    East,
    South,
    West,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum Ground {
    Grassland,
    Soil,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum Entity {
    Grass,
    Bush,
    Tree,
    Carrot,
    Pumpkin,
    Sunflower,
    Cactus,
    DeadPumpkin,
    Hedge,
    Treasure,
    Apple,
    Dinosaur,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum Hat {
    Straw,
    Dinosaur,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum PlantKind {
    Grass,
    Bush,
    Tree,
    Carrot,
    Pumpkin,
    DeadPumpkin,
    Sunflower,
    Cactus,
    Hedge,
    Treasure,
    Apple,
    Dinosaur,
}

impl PlantKind {
    pub fn as_entity(self) -> Entity {
        match self {
            PlantKind::Grass => Entity::Grass,
            PlantKind::Bush => Entity::Bush,
            PlantKind::Tree => Entity::Tree,
            PlantKind::Carrot => Entity::Carrot,
            PlantKind::Pumpkin => Entity::Pumpkin,
            PlantKind::DeadPumpkin => Entity::DeadPumpkin,
            PlantKind::Sunflower => Entity::Sunflower,
            PlantKind::Cactus => Entity::Cactus,
            PlantKind::Hedge => Entity::Hedge,
            PlantKind::Treasure => Entity::Treasure,
            PlantKind::Apple => Entity::Apple,
            PlantKind::Dinosaur => Entity::Dinosaur,
        }
    }

    pub fn is_special(self) -> bool {
        matches!(
            self,
            PlantKind::Hedge
                | PlantKind::Treasure
                | PlantKind::Apple
                | PlantKind::Dinosaur
                | PlantKind::DeadPumpkin
        )
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct PlantState {
    pub kind: PlantKind,
    #[serde(default)]
    pub growth: f64,
    #[serde(default)]
    pub needed: f64,
    #[serde(default)]
    pub rate: f64,
    #[serde(default)]
    pub variant: u32,
    #[serde(default)]
    pub doomed: bool,
    #[serde(default)]
    pub fertilized: bool,
}

impl PlantState {
    pub fn simple(kind: PlantKind, needed: f64, variant: u32) -> Self {
        Self {
            kind,
            growth: 0.0,
            needed,
            rate: 0.0,
            variant,
            doomed: false,
            fertilized: false,
        }
    }

    pub fn special(kind: PlantKind) -> Self {
        Self {
            kind,
            growth: 0.0,
            needed: 0.0,
            rate: 0.0,
            variant: 0,
            doomed: false,
            fertilized: false,
        }
    }

    pub fn is_mature(&self) -> bool {
        if self.kind.is_special() {
            return matches!(self.kind, PlantKind::DeadPumpkin);
        }
        self.growth + 1e-9 >= self.needed
    }

    pub fn progress(&self) -> f64 {
        if self.kind.is_special() {
            return 1.0;
        }
        if self.needed <= 0.0 {
            return 0.0;
        }
        (self.growth / self.needed).clamp(0.0, 1.0)
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Tile {
    pub ground: Ground,
    #[serde(default)]
    pub plant: Option<PlantState>,
    #[serde(default)]
    pub water: f32,
    /// Seconds this grassland tile has been bare. Wild grass sprouts after 0.5s.
    #[serde(default)]
    pub bare: f32,
}

impl Tile {
    pub fn grassland(water: f32) -> Self {
        Self {
            ground: Ground::Grassland,
            plant: None,
            water,
            bare: 0.0,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct Stats {
    #[serde(default)]
    pub harvested: BTreeMap<Item, u64>,
    #[serde(default)]
    pub shift_harvests: u64,
    #[serde(default)]
    pub total_harvests: u64,
    #[serde(default)]
    pub plants_planted: u64,
    #[serde(default)]
    pub moves: u64,
    #[serde(default)]
    pub tills: u64,
    #[serde(default)]
    pub unlocks_bought: u64,
    #[serde(default)]
    pub shifts: u64,
    #[serde(default)]
    pub total_actions: u64,
    #[serde(default)]
    pub max_fusion: u64,
    #[serde(default)]
    pub best_chain: u64,
    #[serde(default)]
    pub mazes_solved: u64,
    #[serde(default)]
    pub longest_tail: u64,
    #[serde(default)]
    pub bones_earned: u64,
    #[serde(default)]
    pub rewrites: u64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct GameState {
    #[serde(default = "default_version")]
    pub version: u32,
    pub size: u32,
    #[serde(default)]
    pub time: f64,
    #[serde(default = "default_rng")]
    pub rng: u64,
    #[serde(default)]
    pub resources: BTreeMap<Item, u64>,
    #[serde(default)]
    pub unlocks: BTreeMap<Unlock, u32>,
    pub tiles: Vec<Tile>,
    #[serde(default)]
    pub stats: Stats,
    #[serde(default)]
    pub legacy: u32,
}

fn default_version() -> u32 {
    STATE_VERSION
}

fn default_rng() -> u64 {
    0x9E37_79B9_7F4A_7C15
}

impl GameState {
    pub fn level(&self, tech: Unlock) -> u32 {
        *self.unlocks.get(&tech).unwrap_or(&0)
    }

    pub fn amount(&self, item: Item) -> u64 {
        *self.resources.get(&item).unwrap_or(&0)
    }

    pub fn add_item(&mut self, item: Item, amount: u64) {
        let slot = self.resources.entry(item).or_insert(0);
        *slot = slot.saturating_add(amount);
    }

    pub fn idx(&self, x: u32, y: u32) -> usize {
        let s = self.size.max(1);
        (y.wrapping_rem(s) * s + x.wrapping_rem(s)) as usize
    }

    pub fn in_bounds(&self, x: i64, y: i64) -> bool {
        let s = self.size as i64;
        x >= 0 && y >= 0 && x < s && y < s
    }

    pub fn wrap(&self, x: i64, y: i64) -> (u32, u32) {
        let s = self.size as i64;
        (x.rem_euclid(s) as u32, y.rem_euclid(s) as u32)
    }

    pub fn step(&self, x: u32, y: u32, dir: Direction) -> (u32, u32) {
        let (dx, dy) = match dir {
            Direction::North => (0, 1),
            Direction::East => (1, 0),
            Direction::South => (0, -1),
            Direction::West => (-1, 0),
        };
        self.wrap(x as i64 + dx, y as i64 + dy)
    }

    pub fn step_checked(&self, x: u32, y: u32, dir: Direction) -> Option<(u32, u32)> {
        let (dx, dy) = match dir {
            Direction::North => (0, 1),
            Direction::East => (1, 0),
            Direction::South => (0, -1),
            Direction::West => (-1, 0),
        };
        let nx = x as i64 + dx;
        let ny = y as i64 + dy;
        if self.in_bounds(nx, ny) {
            Some((nx as u32, ny as u32))
        } else {
            None
        }
    }

    pub fn next_random(&mut self) -> u64 {
        let mut x = self.rng;
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        self.rng = x;
        x
    }

    pub fn rand_range(&mut self, lo: u64, hi_inclusive: u64) -> u64 {
        if hi_inclusive <= lo {
            return lo;
        }
        let span = hi_inclusive - lo + 1;
        lo + (self.next_random() % span)
    }

    pub fn has_maze(&self) -> bool {
        self.tiles.iter().any(|t| {
            t.plant
                .as_ref()
                .map(|p| matches!(p.kind, PlantKind::Hedge | PlantKind::Treasure))
                .unwrap_or(false)
        })
    }

    pub fn treasure_pos(&self) -> Option<(u32, u32)> {
        let s = self.size as usize;
        self.tiles.iter().position(|t| {
            t.plant
                .as_ref()
                .map(|p| p.kind == PlantKind::Treasure)
                .unwrap_or(false)
        }).map(|i| ((i % s) as u32, (i / s) as u32))
    }

    pub fn find_plants(&self, kind: PlantKind) -> Vec<(u32, u32)> {
        let s = self.size as usize;
        let mut out = Vec::new();
        for (i, t) in self.tiles.iter().enumerate() {
            if t.plant.as_ref().map(|p| p.kind == kind).unwrap_or(false) {
                out.push(((i % s) as u32, (i / s) as u32));
            }
        }
        out
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct TilePatch {
    pub i: usize,
    pub tile: Tile,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct UnlockEvent {
    pub tech: Unlock,
    pub level: u32,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct NewDrone {
    pub id: u32,
    pub x: u32,
    pub y: u32,
}

/// One timed API call made by a drone. `line`/`col` are 1-based positions in
/// the player's source (the runtime captures the caller via `#[track_caller]`).
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct TraceStep {
    pub t0: f64,
    pub t1: f64,
    pub drone: u32,
    #[serde(default)]
    pub line: u32,
    #[serde(default)]
    pub col: u32,
    pub api: String,
    /// "move", "sense", "spawn", "leave", or the event kind of an action.
    pub kind: String,
    #[serde(default)]
    pub from_x: u32,
    #[serde(default)]
    pub from_y: u32,
    #[serde(default)]
    pub to_x: u32,
    #[serde(default)]
    pub to_y: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub spawned: Option<u32>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Event {
    pub t: f64,
    pub kind: String,
    #[serde(default)]
    pub drone: u32,
    #[serde(default)]
    pub x: u32,
    #[serde(default)]
    pub y: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub res: BTreeMap<Item, i64>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub patches: Vec<TilePatch>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub unlock: Option<UnlockEvent>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub new_drone: Option<NewDrone>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub snapshot: Option<GameState>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct RunMeta {
    pub actions: u64,
    pub api_calls: u64,
    pub time_start: f64,
    pub time_end: f64,
    pub shift_seconds: f64,
    pub budget_hit: bool,
    pub unlock_count: usize,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct RunOutput {
    pub state: GameState,
    pub events: Vec<Event>,
    pub meta: RunMeta,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub trace: Vec<TraceStep>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct CostEntry {
    pub item: Item,
    pub amount: u64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct LevelDef {
    pub cost: Vec<CostEntry>,
    pub note: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct TechDef {
    pub id: Unlock,
    pub name: String,
    pub category: String,
    pub icon: String,
    pub tagline: String,
    pub description: String,
    pub max_level: u32,
    pub prerequisites: Vec<Prereq>,
    pub levels: Vec<LevelDef>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Prereq {
    pub tech: Unlock,
    pub level: u32,
    pub label: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct ItemDef {
    pub id: Item,
    pub name: String,
    pub icon: String,
    pub description: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Catalog {
    pub version: u32,
    pub shift_seconds: f64,
    pub techs: Vec<TechDef>,
    pub items: Vec<ItemDef>,
    pub initial_state: GameState,
}
