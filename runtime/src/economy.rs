use crate::types::*;
use std::collections::BTreeMap;

pub fn c(item: Item, amount: u64) -> CostEntry {
    CostEntry { item, amount }
}

pub fn prereq(tech: Unlock, level: u32, label: &str) -> Prereq {
    Prereq {
        tech,
        level,
        label: label.to_string(),
    }
}

pub fn catalog() -> Catalog {
    let techs = vec![
        TechDef {
            id: Unlock::Plant,
            name: "Planting".into(),
            category: "Foundation".into(),
            icon: "sprout".into(),
            tagline: "Sow the first seed".into(),
            description: "Unlocks plant(). Grass can be sown anywhere; every other crop has its own research card.".into(),
            max_level: 1,
            prerequisites: vec![],
            levels: vec![LevelDef {
                cost: vec![c(Item::Hay, 8)],
                note: "Unlocks plant().".into(),
            }],
        },
        TechDef {
            id: Unlock::Expand,
            name: "Land Expansion".into(),
            category: "Foundation".into(),
            icon: "maximize".into(),
            tagline: "Double the field, clear the slate".into(),
            description: "Each expansion doubles the farm: 1 → 2 → 4 → 8 → 16 → 32. Expanding clears everything planted on the field.".into(),
            max_level: 5,
            prerequisites: vec![],
            levels: vec![
                LevelDef { cost: vec![c(Item::Hay, 25)], note: "Field grows to 2×2.".into() },
                LevelDef { cost: vec![c(Item::Hay, 70), c(Item::Wood, 30)], note: "Field grows to 4×4.".into() },
                LevelDef { cost: vec![c(Item::Hay, 180), c(Item::Wood, 90), c(Item::Carrot, 40)], note: "Field grows to 8×8.".into() },
                LevelDef { cost: vec![c(Item::Wood, 260), c(Item::Carrot, 180), c(Item::Pumpkin, 70)], note: "Field grows to 16×16.".into() },
                LevelDef { cost: vec![c(Item::Carrot, 450), c(Item::Pumpkin, 320), c(Item::Power, 250)], note: "Field grows to 32×32.".into() },
            ],
        },
        TechDef {
            id: Unlock::Speed,
            name: "Overclock".into(),
            category: "Foundation".into(),
            icon: "gauge".into(),
            tagline: "Every action, a little faster".into(),
            description: "Reduces the time every action and sensor takes by 12% per level, and speeds up shift playback. A shift always lasts 60 simulated seconds, so faster actions fit more work into it.".into(),
            max_level: 8,
            prerequisites: vec![],
            levels: vec![
                LevelDef { cost: vec![c(Item::Hay, 20)], note: "Actions take 0.88× time.".into() },
                LevelDef { cost: vec![c(Item::Hay, 45), c(Item::Wood, 20)], note: "Actions take 0.77× time.".into() },
                LevelDef { cost: vec![c(Item::Wood, 55), c(Item::Carrot, 25)], note: "Actions take 0.68× time.".into() },
                LevelDef { cost: vec![c(Item::Wood, 110), c(Item::Carrot, 70)], note: "Actions take 0.60× time.".into() },
                LevelDef { cost: vec![c(Item::Pumpkin, 60), c(Item::Power, 80)], note: "Actions take 0.53× time.".into() },
                LevelDef { cost: vec![c(Item::Pumpkin, 180), c(Item::Power, 180)], note: "Actions take 0.46× time.".into() },
                LevelDef { cost: vec![c(Item::Pumpkin, 450), c(Item::Gold, 40)], note: "Actions take 0.41× time.".into() },
                LevelDef { cost: vec![c(Item::Gold, 160), c(Item::Power, 450)], note: "Actions take 0.36× time. Peak overclock.".into() },
            ],
        },
        TechDef {
            id: Unlock::Grass,
            name: "Hay Cultivar".into(),
            category: "Crops".into(),
            icon: "wheat".into(),
            tagline: "More hay from every tuft".into(),
            description: "Each level adds +1 Hay to every grass harvest, including wild grass that regrows on grassland.".into(),
            max_level: 6,
            prerequisites: vec![prereq(Unlock::Plant, 1, "Planting")],
            levels: vec![
                LevelDef { cost: vec![c(Item::Hay, 15)], note: "Grass yields 2 Hay.".into() },
                LevelDef { cost: vec![c(Item::Hay, 50), c(Item::Wood, 15)], note: "Grass yields 3 Hay.".into() },
                LevelDef { cost: vec![c(Item::Wood, 60), c(Item::Carrot, 35)], note: "Grass yields 4 Hay.".into() },
                LevelDef { cost: vec![c(Item::Carrot, 120), c(Item::Wood, 100)], note: "Grass yields 5 Hay.".into() },
                LevelDef { cost: vec![c(Item::Hay, 300), c(Item::Pumpkin, 60)], note: "Grass yields 6 Hay.".into() },
                LevelDef { cost: vec![c(Item::Pumpkin, 220), c(Item::Power, 120)], note: "Grass yields 7 Hay.".into() },
            ],
        },
        TechDef {
            id: Unlock::Trees,
            name: "Trees".into(),
            category: "Crops".into(),
            icon: "trees".into(),
            tagline: "Bushes and timber".into(),
            description: "Level 1 unlocks Bush and Tree. Bushes take 4s; trees take 7s but grow slower beside other trees — plant them on a checkerboard. Each level adds +1 Wood to both harvests.".into(),
            max_level: 5,
            prerequisites: vec![prereq(Unlock::Plant, 1, "Planting")],
            levels: vec![
                LevelDef { cost: vec![c(Item::Hay, 40)], note: "Unlocks Bush and Tree. Bush yields 1 Wood, Tree yields 2.".into() },
                LevelDef { cost: vec![c(Item::Wood, 40), c(Item::Carrot, 20)], note: "Bush yields 2 Wood, Tree yields 3.".into() },
                LevelDef { cost: vec![c(Item::Wood, 100), c(Item::Carrot, 55)], note: "Bush yields 3 Wood, Tree yields 4.".into() },
                LevelDef { cost: vec![c(Item::Pumpkin, 70), c(Item::Power, 60)], note: "Bush yields 4 Wood, Tree yields 5.".into() },
                LevelDef { cost: vec![c(Item::Pumpkin, 260), c(Item::Gold, 35)], note: "Bush yields 5 Wood, Tree yields 6.".into() },
            ],
        },
        TechDef {
            id: Unlock::Carrots,
            name: "Carrots".into(),
            category: "Crops".into(),
            icon: "carrot".into(),
            tagline: "Break ground, plant roots".into(),
            description: "Level 1 unlocks Carrot. Till grassland into soil with till(), then plant. Each level adds +1 Carrot per harvest.".into(),
            max_level: 5,
            prerequisites: vec![prereq(Unlock::Plant, 1, "Planting")],
            levels: vec![
                LevelDef { cost: vec![c(Item::Hay, 35), c(Item::Wood, 20)], note: "Unlocks Carrot. Yields 2 Carrots.".into() },
                LevelDef { cost: vec![c(Item::Carrot, 25), c(Item::Wood, 30)], note: "Carrots yield 3.".into() },
                LevelDef { cost: vec![c(Item::Carrot, 80), c(Item::Pumpkin, 30)], note: "Carrots yield 4.".into() },
                LevelDef { cost: vec![c(Item::Pumpkin, 110), c(Item::Power, 70)], note: "Carrots yield 5.".into() },
                LevelDef { cost: vec![c(Item::Pumpkin, 280), c(Item::Gold, 30)], note: "Carrots yield 6.".into() },
            ],
        },
        TechDef {
            id: Unlock::Watering,
            name: "Watering".into(),
            category: "Crops".into(),
            icon: "droplets".into(),
            tagline: "Damp soil grows faster".into(),
            description: "Level 1 unlocks use_item(Item::Water). Water multiplies growth speed (0.6× when dry up to 1.9× when soaked) and slowly evaporates. Each level adds more water per use.".into(),
            max_level: 4,
            prerequisites: vec![prereq(Unlock::Plant, 1, "Planting")],
            levels: vec![
                LevelDef { cost: vec![c(Item::Hay, 30), c(Item::Wood, 20)], note: "Unlocks watering. Each use adds +0.37 water.".into() },
                LevelDef { cost: vec![c(Item::Wood, 70), c(Item::Carrot, 30)], note: "Each use adds +0.49 water.".into() },
                LevelDef { cost: vec![c(Item::Carrot, 90), c(Item::Pumpkin, 50)], note: "Each use adds +0.61 water.".into() },
                LevelDef { cost: vec![c(Item::Pumpkin, 150), c(Item::Power, 90)], note: "Each use adds +0.73 water.".into() },
            ],
        },
        TechDef {
            id: Unlock::Fertilizer,
            name: "Fertilizer".into(),
            category: "Crops".into(),
            icon: "flask".into(),
            tagline: "Instant growth, strange byproducts".into(),
            description: "Level 1 unlocks use_item(Item::Fertilizer). It instantly adds growth seconds to the crop under the drone and marks it fertilized. Harvesting a fertilized crop also yields Weird Substance. One dose per plant.".into(),
            max_level: 4,
            prerequisites: vec![prereq(Unlock::Watering, 1, "Watering")],
            levels: vec![
                LevelDef { cost: vec![c(Item::Wood, 40), c(Item::Carrot, 25)], note: "Unlocks Fertilizer. Adds +2.25s of growth.".into() },
                LevelDef { cost: vec![c(Item::Pumpkin, 55), c(Item::Carrot, 70)], note: "Adds +3.0s of growth.".into() },
                LevelDef { cost: vec![c(Item::Pumpkin, 170), c(Item::Power, 110)], note: "Adds +3.75s of growth.".into() },
                LevelDef { cost: vec![c(Item::Pumpkin, 320), c(Item::Gold, 35)], note: "Adds +4.5s of growth.".into() },
            ],
        },
        TechDef {
            id: Unlock::Pumpkins,
            name: "Pumpkins".into(),
            category: "Crops".into(),
            icon: "pumpkin".into(),
            tagline: "Fuse ripe squares, cube the payout".into(),
            description: "Mature pumpkins that fill a k×k square fuse into one block. Harvesting any tile clears that square and pays k² × min(k, 6) × level. About 1 in 5 pumpkins rot before maturing; planting over a dead pumpkin clears it.".into(),
            max_level: 5,
            prerequisites: vec![prereq(Unlock::Carrots, 1, "Carrots")],
            levels: vec![
                LevelDef { cost: vec![c(Item::Wood, 90), c(Item::Carrot, 50)], note: "Unlocks Pumpkin. Ripe squares pay k² × min(k, 6).".into() },
                LevelDef { cost: vec![c(Item::Pumpkin, 70), c(Item::Carrot, 60)], note: "Ripe squares pay 2 × k² × min(k, 6).".into() },
                LevelDef { cost: vec![c(Item::Pumpkin, 260), c(Item::Carrot, 150)], note: "Ripe squares pay 3 × k² × min(k, 6).".into() },
                LevelDef { cost: vec![c(Item::Pumpkin, 800), c(Item::Power, 350)], note: "Ripe squares pay 4 × k² × min(k, 6).".into() },
                LevelDef { cost: vec![c(Item::Pumpkin, 2200), c(Item::Gold, 100)], note: "Ripe squares pay 5 × k² × min(k, 6).".into() },
            ],
        },
        TechDef {
            id: Unlock::Sunflowers,
            name: "Sunflowers".into(),
            category: "Crops".into(),
            icon: "sun".into(),
            tagline: "Grow petals, harvest power".into(),
            description: "Sunflowers generate Power when harvested. Each has 7–15 petals; with 10+ mature sunflowers in the field, harvesting one tied for the highest petal count pays 5×. Each level adds +2 base Power.".into(),
            max_level: 4,
            prerequisites: vec![prereq(Unlock::Trees, 1, "Trees")],
            levels: vec![
                LevelDef { cost: vec![c(Item::Wood, 70), c(Item::Carrot, 45)], note: "Unlocks Sunflower and Power. Base yield 4.".into() },
                LevelDef { cost: vec![c(Item::Power, 80), c(Item::Pumpkin, 50)], note: "Base yield 6 Power.".into() },
                LevelDef { cost: vec![c(Item::Power, 240), c(Item::Pumpkin, 140)], note: "Base yield 8 Power.".into() },
                LevelDef { cost: vec![c(Item::Power, 650), c(Item::Gold, 45)], note: "Base yield 10 Power.".into() },
            ],
        },
        TechDef {
            id: Unlock::Megafarm,
            name: "Megafarm".into(),
            category: "Automation".into(),
            icon: "bot".into(),
            tagline: "One drone is never enough".into(),
            description: "Level 1 unlocks spawn_drone() and join(). A spawned drone starts on the tile where its parent called spawn_drone and runs its function on a new thread. Each level doubles the fleet: 2 → 4 → 8 → 16 drones.".into(),
            max_level: 4,
            prerequisites: vec![prereq(Unlock::Trees, 1, "Trees")],
            levels: vec![
                LevelDef { cost: vec![c(Item::Wood, 120), c(Item::Carrot, 70), c(Item::Power, 50)], note: "Unlocks drones. Fleet cap 2.".into() },
                LevelDef { cost: vec![c(Item::Pumpkin, 260), c(Item::Power, 180)], note: "Fleet cap 4.".into() },
                LevelDef { cost: vec![c(Item::Pumpkin, 900), c(Item::Gold, 70)], note: "Fleet cap 8.".into() },
                LevelDef { cost: vec![c(Item::Gold, 260), c(Item::Bone, 120), c(Item::Power, 1200)], note: "Fleet cap 16.".into() },
            ],
        },
        TechDef {
            id: Unlock::Cactus,
            name: "Cactus".into(),
            category: "Crops".into(),
            icon: "flower".into(),
            tagline: "Sort the field, harvest it at once".into(),
            description: "Cacti have sizes 1–10. A lone harvest pays size² × level. If neighbours are sorted (non-decreasing to North and East), harvesting one chain-harvests the whole sorted region. Use swap(Direction) and measure() to sort. Each level adds +1× multiplier.".into(),
            max_level: 4,
            prerequisites: vec![prereq(Unlock::Pumpkins, 1, "Pumpkins")],
            levels: vec![
                LevelDef { cost: vec![c(Item::Wood, 90), c(Item::Carrot, 70)], note: "Unlocks Cactus and swap(). Yield size².".into() },
                LevelDef { cost: vec![c(Item::Cactus, 80), c(Item::Carrot, 80)], note: "Yield 2 × size².".into() },
                LevelDef { cost: vec![c(Item::Cactus, 250), c(Item::Pumpkin, 300)], note: "Yield 3 × size².".into() },
                LevelDef { cost: vec![c(Item::Cactus, 800), c(Item::Gold, 80)], note: "Yield 4 × size².".into() },
            ],
        },
        TechDef {
            id: Unlock::Polyculture,
            name: "Polyculture".into(),
            category: "Automation".into(),
            icon: "heart-handshake".into(),
            tagline: "Good neighbours, bigger harvests".into(),
            description: "Unlocks get_companion(). Eligible crops request a specific companion on a neighbouring tile: Grass→Carrot, Carrot→Bush, Bush→Grass, Tree→Bush, Sunflower→Carrot. When that companion is present at harvest, gain +30% yield per level (rounded up).".into(),
            max_level: 3,
            prerequisites: vec![prereq(Unlock::Carrots, 1, "Carrots"), prereq(Unlock::Trees, 1, "Trees")],
            levels: vec![
                LevelDef { cost: vec![c(Item::Carrot, 100), c(Item::Wood, 100)], note: "Unlocks companions. Bonus +30%.".into() },
                LevelDef { cost: vec![c(Item::Pumpkin, 180), c(Item::Power, 140)], note: "Companion bonus +60%.".into() },
                LevelDef { cost: vec![c(Item::Pumpkin, 700), c(Item::Gold, 60)], note: "Companion bonus +90%.".into() },
            ],
        },
        TechDef {
            id: Unlock::Mazes,
            name: "Hedge Mazes".into(),
            category: "Frontier".into(),
            icon: "map".into(),
            tagline: "Feed a bush, grow a labyrinth".into(),
            description: "Level 1 unlocks use_item_n(Item::WeirdSubstance, dose). Feed a growing bush with a dose (size × 2^(level−1)) to turn the field into a hedge maze with a treasure. Harvest the treasure for Gold, or stand on it and feed another dose to re-roll. locate_treasure() reveals the chest from anywhere.".into(),
            max_level: 4,
            prerequisites: vec![prereq(Unlock::Trees, 1, "Trees"), prereq(Unlock::Pumpkins, 1, "Pumpkins")],
            levels: vec![
                LevelDef { cost: vec![c(Item::Wood, 150), c(Item::Carrot, 100), c(Item::Power, 80)], note: "Unlocks mazes. Dose size×1, gold size×20.".into() },
                LevelDef { cost: vec![c(Item::Gold, 35), c(Item::WeirdSubstance, 30)], note: "Dose and treasure value both double.".into() },
                LevelDef { cost: vec![c(Item::Gold, 160), c(Item::WeirdSubstance, 120)], note: "Dose and treasure value both double again.".into() },
                LevelDef { cost: vec![c(Item::Gold, 550), c(Item::WeirdSubstance, 400)], note: "Maximum maze payout.".into() },
            ],
        },
        TechDef {
            id: Unlock::Dinosaurs,
            name: "Dinosaurs".into(),
            category: "Frontier".into(),
            icon: "bone".into(),
            tagline: "Borrow a tail, earn some bones".into(),
            description: "Level 1 unlocks change_hat(Hat::Dinosaur). Each apple costs Cactus × 4 × level, is eaten by moving onto or off it, and grows the tail by one. Moving into your own tail fails. change_hat(Hat::Straw) — or the end of the shift — cashes the tail for length² × level Bones. locate_apple() finds the next snack.".into(),
            max_level: 3,
            prerequisites: vec![prereq(Unlock::Cactus, 1, "Cactus"), prereq(Unlock::Sunflowers, 1, "Sunflowers")],
            levels: vec![
                LevelDef { cost: vec![c(Item::Cactus, 120), c(Item::Carrot, 100), c(Item::Power, 90)], note: "Unlocks dino hat. Apples cost 4 Cactus, tail pays n² Bones.".into() },
                LevelDef { cost: vec![c(Item::Bone, 160), c(Item::Pumpkin, 350), c(Item::Gold, 40)], note: "Apples cost 8 Cactus, tail pays 2n² Bones.".into() },
                LevelDef { cost: vec![c(Item::Bone, 900), c(Item::Power, 700), c(Item::Gold, 200)], note: "Apples cost 12 Cactus, tail pays 3n² Bones.".into() },
            ],
        },
        TechDef {
            id: Unlock::Leaderboard,
            name: "The Leaderboard".into(),
            category: "Legacy".into(),
            icon: "trophy".into(),
            tagline: "Automate everything. Prove it.".into(),
            description: "The final badge: a farm that largely runs itself. Buying this marks the farm as legendary and lets you start a fresh rewrite with a permanent Legacy star.".into(),
            max_level: 1,
            prerequisites: vec![
                prereq(Unlock::Speed, 6, "Overclock 6"),
                prereq(Unlock::Megafarm, 2, "Megafarm 2"),
                prereq(Unlock::Polyculture, 1, "Polyculture"),
                prereq(Unlock::Mazes, 1, "Hedge Mazes"),
                prereq(Unlock::Dinosaurs, 1, "Dinosaurs"),
            ],
            levels: vec![
                LevelDef {
                    cost: vec![c(Item::Gold, 400), c(Item::Power, 800), c(Item::Pumpkin, 1500), c(Item::Bone, 600), c(Item::Cactus, 400)],
                    note: "Legendary status. Unlocks Rewrite (New Game+).".into(),
                },
            ],
        },
    ];

    let items = Item::all()
        .iter()
        .map(|&item| ItemDef {
            id: item,
            name: item.display_name().to_string(),
            icon: item.id().to_string(),
            description: item.description().to_string(),
        })
        .collect();

    Catalog {
        version: STATE_VERSION,
        shift_seconds: SHIFT_SECONDS,
        techs,
        items,
        initial_state: new_game(0),
    }
}

pub fn max_level(tech: Unlock) -> u32 {
    match tech {
        Unlock::Plant | Unlock::Leaderboard => 1,
        Unlock::Expand => 5,
        Unlock::Grass => 6,
        Unlock::Speed => 8,
        Unlock::Trees | Unlock::Carrots | Unlock::Pumpkins => 5,
        Unlock::Watering | Unlock::Fertilizer | Unlock::Sunflowers | Unlock::Megafarm | Unlock::Cactus | Unlock::Mazes => 4,
        Unlock::Polyculture | Unlock::Dinosaurs => 3,
    }
}

pub fn tech_def(tech: Unlock) -> TechDef {
    catalog()
        .techs
        .into_iter()
        .find(|t| t.id == tech)
        .expect("every unlock has a catalog entry")
}

pub fn tech_cost(tech: Unlock, current_level: u32) -> Option<Vec<CostEntry>> {
    if current_level >= max_level(tech) {
        return None;
    }
    tech_def(tech).levels.get(current_level as usize).map(|l| l.cost.clone())
}

pub fn prereqs_met(state: &GameState, tech: Unlock) -> bool {
    tech_def(tech)
        .prerequisites
        .iter()
        .all(|p| state.level(p.tech) >= p.level)
}

pub fn missing_prereqs(state: &GameState, tech: Unlock) -> Vec<String> {
    tech_def(tech)
        .prerequisites
        .iter()
        .filter(|p| state.level(p.tech) < p.level)
        .map(|p| p.label.clone())
        .collect()
}

pub fn can_afford(state: &GameState, cost: &[CostEntry]) -> bool {
    cost.iter().all(|e| state.amount(e.item) >= e.amount)
}

/// Attempts to buy one level of `tech`. On success the cost is deducted, the
/// level increments, stats are updated, and expansions reset the field.
pub fn purchase(state: &mut GameState, tech: Unlock) -> Result<Vec<CostEntry>, String> {
    let level = state.level(tech);
    let Some(cost) = tech_cost(tech, level) else {
        return Err(format!("{} is already at maximum level.", tech_def(tech).name));
    };
    let missing = missing_prereqs(state, tech);
    if !missing.is_empty() {
        return Err(format!("Requires: {}.", missing.join(", ")));
    }
    for entry in &cost {
        if state.amount(entry.item) < entry.amount {
            return Err(format!(
                "Not enough {}: need {}, have {}.",
                entry.item.display_name(),
                entry.amount,
                state.amount(entry.item)
            ));
        }
    }
    for entry in &cost {
        let slot = state.resources.entry(entry.item).or_insert(0);
        *slot = slot.saturating_sub(entry.amount);
    }
    let new_level = level + 1;
    state.unlocks.insert(tech, new_level);
    state.stats.unlocks_bought += 1;
    if tech == Unlock::Expand {
        reset_field(state, new_level);
    }
    Ok(cost)
}

pub fn reset_field(state: &mut GameState, expand_level: u32) {
    let size = 1u32 << expand_level.min(5);
    state.size = size;
    let n = (size * size) as usize;
    let water = 0.3f32;
    let rate = water_growth_multiplier(water);
    let mut tiles = Vec::with_capacity(n);
    for _ in 0..n {
        let mut grass = PlantState::simple(PlantKind::Grass, 1.0, 0);
        grass.rate = rate;
        tiles.push(Tile {
            ground: Ground::Grassland,
            plant: Some(grass),
            water,
            bare: 0.0,
        });
    }
    state.tiles = tiles;
}

pub fn new_game(legacy: u32) -> GameState {
    let mut state = GameState {
        version: STATE_VERSION,
        size: 1,
        time: 0.0,
        rng: 0x9E37_79B9_7F4A_7C15,
        resources: BTreeMap::new(),
        unlocks: BTreeMap::new(),
        tiles: Vec::new(),
        stats: Stats::default(),
        legacy,
    };
    reset_field(&mut state, 0);
    state.stats.rewrites = legacy as u64;
    state
}

pub fn water_growth_multiplier(water: f32) -> f64 {
    (0.6 + 1.35 * water.clamp(0.0, 1.0) as f64).clamp(0.6, 1.95)
}

pub fn speed_factor(level: u32) -> f64 {
    SPEED_DECAY.powi(level as i32)
}

pub fn max_drones_for(level: u32) -> u32 {
    match level {
        0 => 1,
        1 => 2,
        2 => 4,
        3 => 8,
        _ => 16,
    }
}

pub fn water_per_use(level: u32) -> f32 {
    0.25 + 0.12 * level as f32
}

pub fn fertilizer_boost(level: u32) -> f64 {
    1.5 + 0.75 * level as f64
}

pub fn grass_yield(level: u32) -> u64 {
    1 + level as u64
}

pub fn bush_yield(level: u32) -> u64 {
    level.max(1) as u64
}

pub fn tree_yield(level: u32) -> u64 {
    level.max(1) as u64 + 1
}

pub fn carrot_yield(level: u32) -> u64 {
    level as u64 + 1
}

pub fn sunflower_yield(level: u32) -> u64 {
    2 * level as u64 + 2
}

pub fn cactus_multiplier(level: u32) -> u64 {
    level.max(1) as u64
}

pub fn maze_dose(state: &GameState) -> u64 {
    let lvl = state.level(Unlock::Mazes).max(1);
    state.size as u64 * (1u64 << (lvl - 1).min(10))
}

pub fn maze_gold(state: &GameState) -> u64 {
    let lvl = state.level(Unlock::Mazes).max(1);
    state.size as u64 * 20 * (1u64 << (lvl - 1).min(10))
}

pub fn apple_cost(state: &GameState) -> u64 {
    let lvl = state.level(Unlock::Dinosaurs).max(1);
    4 * lvl as u64
}

pub fn bone_yield(state: &GameState, tail_len: u64) -> u64 {
    let lvl = state.level(Unlock::Dinosaurs).max(1) as u64;
    tail_len * tail_len * lvl
}

pub fn polyculture_bonus(level: u32) -> f64 {
    0.3 * level as f64
}
