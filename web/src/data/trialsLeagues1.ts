/**
 * Harvest Trials — Leagues 1 & 2 (Sprout Circuit and Market League).
 * Eight trials each, introducing movement, loops, sensing, crops and tools.
 */

import {
  allGround,
  allTiles,
  harvestedOf,
  nonePlanted,
  plantedEverywhere,
  type TrialSeed,
} from './trialsShared';
import { hayOf, itemOf, plantAt, statOf } from './academyShared';

const SOIL4 = 'soil' as const;
const SOIL2 = 'soil' as const;

export const TRIALS_SPROUT_CIRCUIT: TrialSeed[] = [
  // 1 ───────────────────────────────────────────────────────────────────────
  {
    id: 'first-cut',
    league: 1,
    title: 'First Cut',
    concept: 'harvest + loops',
    summary: 'Walk every tile of a 2×2 plot and harvest the wild grass.',
    objective:
      'All 4 tiles of the 2×2 plot hold ripe wild Grass. Fix the starter so the drone visits **every** tile and harvests all 4 crops, banking 4 Hay.',
    starter: `use farm::*;

fn main() {
    for _ in 0..2 {
        harvest();
        move_dir(Direction::East);
        move_dir(Direction::North);
    }
    println!("hay={}", num_items(Item::Hay));
}
`,
    solution: `use farm::*;

fn main() {
    for _ in 0..2 {
        for _ in 0..2 {
            harvest();
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    println!("hay={}", num_items(Item::Hay));
}
`,
    hints: [
      'The starter harvests a diagonal: after moving East it immediately moves North. A 2×2 plot needs one East move per row and one North move between rows.',
      'Use two nested loops: `for _ in 0..2 { for _ in 0..2 { harvest(); move_dir(Direction::East); } move_dir(Direction::North); }`.',
      'Four harvests in a 2×2 loop give exactly 4 Hay. Print `num_items(Item::Hay)` to confirm.',
    ],
    goals: ['Harvest all 4 Grass tiles (4 Hay banked)', 'The 2×2 field is completely cleared'],
    spec: { size: 2, ground: SOIL2, tiles: [[0, { plant: 'grass', mature: true }], [1, { plant: 'grass', mature: true }], [2, { plant: 'grass', mature: true }], [3, { plant: 'grass', mature: true }]] },
    evaluate: (e) => [itemOf(e.state, 'hay') >= 4 && statOf(e.state, 'total_harvests') >= 4, nonePlanted(e.state)],
    gold: 12,
    silver: 20,
  },
  // 2 ───────────────────────────────────────────────────────────────────────
  {
    id: 'till-and-sow',
    league: 1,
    title: 'Till & Sow',
    concept: 'till + plant',
    summary: 'Turn grassland into Soil and plant Grass on all four tiles.',
    objective:
      'The 2×2 plot is empty Grassland and Planting is unlocked. Write a routine that tills each tile into Soil **and** plants `Entity::Grass` on it. Every tile must end as Soil with Grass growing.',
    starter: `use farm::*;

fn main() {
    for _ in 0..2 {
        for _ in 0..2 {
            till();
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
}
`,
    solution: `use farm::*;

fn main() {
    for _ in 0..2 {
        for _ in 0..2 {
            till();
            plant(Entity::Grass);
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
}
`,
    hints: [
      'The starter tills the whole plot but never sows anything — the tiles end as bare Soil.',
      'Right after `till();` add `plant(Entity::Grass);`. Grass can be planted on Soil or Grassland.',
      'The stats panel grades you: 4 tills and 4 plantings, with Grass on every tile at the end.',
    ],
    goals: ['All 4 tiles are Soil', 'Grass is planted on every tile', 'Till and plant all 4 tiles (4 tills + 4 plantings)'],
    spec: { size: 2, ground: 'grassland', bare: -30, unlocks: { plant: 1, grass: 1 } },
    evaluate: (e) => [allGround(e.state, 'soil'), plantedEverywhere(e.state, 'grass'), statOf(e.state, 'tills') >= 4 && statOf(e.state, 'plants_planted') >= 4],
    gold: 16,
    silver: 24,
  },
  // 3 ───────────────────────────────────────────────────────────────────────
  {
    id: 'ripen-check',
    league: 1,
    title: 'Ripen Check',
    concept: 'can_harvest + if',
    summary: 'Only harvest the tiles that are actually ripe.',
    objective:
      'Of the four tiles, two hold ripe Grass, one is still growing and one is empty. Check `can_harvest()` before harvesting, count only real harvests and print `harvested=2`.',
    starter: `use farm::*;

fn main() {
    let mut harvested = 0;
    for _ in 0..2 {
        for _ in 0..2 {
            harvest();
            harvested += 1;
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    println!("harvested={}", harvested);
}
`,
    solution: `use farm::*;

fn main() {
    let mut harvested = 0;
    for _ in 0..2 {
        for _ in 0..2 {
            if can_harvest() {
                harvest();
                harvested += 1;
            }
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    println!("harvested={}", harvested);
}
`,
    hints: [
      'The starter counts every tile it visits — including the empty one and the one that is still growing.',
      'Wrap both the `harvest()` and the counter in `if can_harvest() { ... }`.',
      '`can_harvest()` returns `true` only for a mature crop. With the check, the counter should print `harvested=2`.',
    ],
    goals: ['Print `harvested=2`', 'Harvest exactly the 2 ripe crops (2 Hay banked)', 'Use `can_harvest()` before harvesting'],
    spec: { size: 2, ground: SOIL2, tiles: [[0, { plant: 'grass', mature: true }], [1, { plant: 'grass', growth: 0.3 }], [3, { plant: 'grass', mature: true }]] },
    evaluate: (e) => [e.lines.includes('harvested=2'), hayOf(e.state) === 2 && statOf(e.state, 'total_harvests') === 2, /can_harvest\s*\(/.test(e.src)],
    gold: 15,
    silver: 22,
  },
  // 4 ───────────────────────────────────────────────────────────────────────
  {
    id: 'double-row',
    league: 1,
    title: 'Double Row',
    concept: 'nested loops',
    summary: 'Scale your harvest loop from 2×2 to the full 4×4 field.',
    objective:
      'The 4×4 plot is ripe from edge to edge. The starter only walks one row; extend it with nested loops so every one of the 16 tiles is harvested for 16 Hay.',
    starter: `use farm::*;

fn main() {
    for _ in 0..4 {
        harvest();
        move_dir(Direction::East);
    }
    println!("hay={}", num_items(Item::Hay));
}
`,
    solution: `use farm::*;

fn main() {
    for _ in 0..4 {
        for _ in 0..4 {
            harvest();
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    println!("hay={}", num_items(Item::Hay));
}
`,
    hints: [
      'The starter harvests the bottom row and stops. The field has 4 rows now, not 1.',
      'Put the existing East loop inside an outer `for _ in 0..4` that ends with `move_dir(Direction::North);`.',
      'After 4 East moves and 1 North move you are back at the left edge, one row higher — ready for the next row.',
    ],
    goals: ['Harvest all 16 tiles (16 Hay banked)', 'The 4×4 field is completely cleared'],
    spec: { size: 4, ground: SOIL4, tiles: Array.from({ length: 16 }, (_, i) => [i, { plant: 'grass', mature: true }] as [number, { plant: 'grass'; mature: true }]) },
    evaluate: (e) => [hayOf(e.state) >= 16 && statOf(e.state, 'total_harvests') >= 16, nonePlanted(e.state)],
    gold: 40,
    silver: 56,
  },
  // 5 ───────────────────────────────────────────────────────────────────────
  {
    id: 'first-furrow',
    league: 1,
    title: 'First Furrow',
    concept: 'carrots + waiting',
    summary: 'Grow your first Carrot crop from bare grassland.',
    objective:
      'Carrots need Soil and time. Till all four tiles, plant `Entity::Carrot` on each, wait until every crop is ripe, then harvest the full crop. Four Carrots × 2 yield = 8 Carrot in the silo.',
    starter: `use farm::*;

fn main() {
    for _ in 0..2 {
        for _ in 0..2 {
            till();
            plant(Entity::Carrot);
            harvest();
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    println!("carrots={}", num_items(Item::Carrot));
}
`,
    solution: `use farm::*;

fn main() {
    for _ in 0..2 {
        for _ in 0..2 {
            till();
            plant(Entity::Carrot);
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    for _ in 0..2 {
        for _ in 0..2 {
            while !can_harvest() {
            }
            harvest();
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
}
`,
    hints: [
      'The starter calls `harvest()` immediately after planting — the seed has not grown yet, so the harvest fails.',
      'Split the work into two passes: first till and plant every tile, then walk the plot again and harvest.',
      'Each `can_harvest()` call lets a little time pass. `while !can_harvest() {}` waits on a tile until it is ripe, and then `harvest()` succeeds.',
    ],
    goals: ['Plant Carrot on all 4 tiles', 'All 4 tiles are Soil', 'Harvest all 4 Carrots (8 Carrot banked)'],
    spec: { size: 2, ground: 'grassland', bare: -30, unlocks: { plant: 1, carrots: 1 } },
    evaluate: (e) => [statOf(e.state, 'plants_planted') >= 4, allGround(e.state, 'soil'), harvestedOf(e.state, 'carrot') >= 8 && itemOf(e.state, 'carrot') >= 8 && statOf(e.state, 'total_harvests') >= 4],
    gold: 118,
    silver: 150,
  },
  // 6 ───────────────────────────────────────────────────────────────────────
  {
    id: 'half-grown',
    league: 1,
    title: 'Half Grown',
    concept: 'while !can_harvest',
    summary: 'Patience pays: wait for slow tiles instead of swinging early.',
    objective:
      'Two Grass tiles are ripe, one is almost ready and one has just sprouted. The starter harvests each tile once and banks only 2 Hay. Wait on every tile with `while !can_harvest()` so all 4 are harvested.',
    starter: `use farm::*;

fn main() {
    for _ in 0..2 {
        for _ in 0..2 {
            harvest();
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    println!("hay={}", num_items(Item::Hay));
}
`,
    solution: `use farm::*;

fn main() {
    for _ in 0..2 {
        for _ in 0..2 {
            while !can_harvest() {
            }
            harvest();
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    println!("hay={}", num_items(Item::Hay));
}
`,
    hints: [
      'The starter swings once per tile and walks on. The first two tiles are not ripe yet, so those harvests fail.',
      'Replace the bare `harvest();` with `while !can_harvest() {}` followed by `harvest();`.',
      'Every `can_harvest()` check costs 0.05s of shift time, so the loop naturally waits until the tile ripens.',
    ],
    goals: ['Harvest all 4 Grass tiles (4 Hay banked)', 'The field is completely cleared', 'Wait for ripeness with `while !can_harvest()`'],
    spec: { size: 2, ground: SOIL2, tiles: [[0, { plant: 'grass', growth: 0.8 }], [1, { plant: 'grass', growth: 0.1 }], [2, { plant: 'grass', mature: true }], [3, { plant: 'grass', mature: true }]] },
    evaluate: (e) => [hayOf(e.state) >= 4 && statOf(e.state, 'total_harvests') >= 4, nonePlanted(e.state), /while\s*!\s*can_harvest\s*\(\s*\)/.test(e.src)],
    gold: 24,
    silver: 34,
  },
  // 7 ───────────────────────────────────────────────────────────────────────
  {
    id: 'square-dance',
    league: 1,
    title: 'Square Dance',
    concept: 'functions',
    summary: 'Package harvest-and-replant into a reusable `tend()` function.',
    objective:
      'Grass regrows only if you sow it again. Write `fn tend()` that harvests the current tile if it is ripe and plants fresh Grass if the tile is empty. Sweep the 4×4 plot twice: 16 tiles × 2 sweeps yield 64 Hay.',
    starter: `use farm::*;

fn main() {
    for _ in 0..4 {
        for _ in 0..4 {
            harvest();
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
}
`,
    solution: `use farm::*;

fn tend() {
    if can_harvest() {
        harvest();
    }
    if get_entity_type().is_none() {
        plant(Entity::Grass);
    }
}

fn main() {
    for _ in 0..2 {
        for _ in 0..4 {
            for _ in 0..4 {
                tend();
                move_dir(Direction::East);
            }
            move_dir(Direction::North);
        }
    }
}
`,
    hints: [
      'The starter harvests the 16 first-growth crops (32 Hay) and never replants — one sweep is not enough.',
      'In `tend()`, harvest only when `can_harvest()` is true. Then, whether you harvested or not, `get_entity_type().is_none()` means the tile is bare, so `plant(Entity::Grass)` there.',
      'Wrap the 4×4 sweep in an extra `for _ in 0..2` loop. After the first sweep every tile was just sown; during the second sweep each one is ripe again (2 Hay per tile per sweep).',
    ],
    goals: ['Harvest all 32 Grass crops across 2 sweeps (64 Hay banked)', 'Replant at least 32 times (every harvested tile resown)', 'All 16 tiles hold Grass at the end'],
    spec: { size: 4, ground: SOIL4, unlocks: { plant: 1, grass: 1 }, tiles: Array.from({ length: 16 }, (_, i) => [i, { plant: 'grass', mature: true }] as [number, { plant: 'grass'; mature: true }]) },
    evaluate: (e) => [hayOf(e.state) >= 64 && harvestedOf(e.state, 'hay') >= 64, statOf(e.state, 'plants_planted') >= 32, plantedEverywhere(e.state, 'grass')],
    gold: 176,
    silver: 220,
  },
  // 8 ───────────────────────────────────────────────────────────────────────
  {
    id: 'sprout-sprint',
    league: 1,
    title: 'Sprout Sprint',
    concept: 'economy loop',
    summary: 'Run a two-lap Grass farm and bank 80 Hay in one shift.',
    objective:
      'Your Grass Cultivar is level 2, so every harvest yields 3 Hay. Bank at least 80 Hay by harvesting and replanting in laps, keep all 16 tiles sown, and finish within 45 simulated seconds.',
    starter: `use farm::*;

fn main() {
    for _ in 0..4 {
        for _ in 0..4 {
            harvest();
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
}
`,
    solution: `use farm::*;

fn tend() {
    if can_harvest() {
        harvest();
    }
    if get_entity_type().is_none() {
        plant(Entity::Grass);
    }
}

fn main() {
    for _ in 0..2 {
        for _ in 0..4 {
            for _ in 0..4 {
                tend();
                move_dir(Direction::East);
            }
            move_dir(Direction::North);
        }
    }
    println!("hay={}", num_items(Item::Hay));
}
`,
    hints: [
      'One harvest-only lap banks 48 Hay (16 × 3). You need a second lap — which means replanting on the first.',
      'Reuse the `tend()` pattern: harvest if `can_harvest()`, then plant Grass if `get_entity_type().is_none()`.',
      'Grass ripens in about a second, so by the time the second lap reaches a tile it is ready again. Finish the loop by the 45-second mark.',
    ],
    goals: ['Bank at least 80 Hay', 'Replant at least 16 times', 'Finish within 45 simulated seconds'],
    spec: { size: 4, ground: SOIL4, unlocks: { plant: 1, grass: 2 }, tiles: Array.from({ length: 16 }, (_, i) => [i, { plant: 'grass', mature: true }] as [number, { plant: 'grass'; mature: true }]) },
    evaluate: (e) => [hayOf(e.state) >= 80 && harvestedOf(e.state, 'hay') >= 80, statOf(e.state, 'plants_planted') >= 16, e.meta.time_end <= 45],
    gold: 176,
    silver: 220,
  },
];

export const TRIALS_MARKET_LEAGUE: TrialSeed[] = [
  // 9 ───────────────────────────────────────────────────────────────────────
  {
    id: 'timber-line',
    league: 2,
    title: 'Timber Line',
    concept: 'Bush + Wood',
    summary: 'Plant a full Bush orchard and harvest 32 Wood.',
    objective:
      'Trees research is level 2: every Bush now yields 2 Wood and every Tree 3. Plant `Entity::Bush` on all 16 Soil tiles, wait for the slow 4-second crop and harvest the lot for 32 Wood.',
    starter: `use farm::*;

fn main() {
    for _ in 0..4 {
        plant(Entity::Bush);
        move_dir(Direction::East);
    }
    for _ in 0..4 {
        while !can_harvest() {
        }
        harvest();
        move_dir(Direction::East);
    }
    println!("wood={}", num_items(Item::Wood));
}
`,
    solution: `use farm::*;

fn main() {
    for _ in 0..4 {
        for _ in 0..4 {
            plant(Entity::Bush);
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    for _ in 0..4 {
        for _ in 0..4 {
            while !can_harvest() {
            }
            harvest();
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    println!("wood={}", num_items(Item::Wood));
}
`,
    hints: [
      'The starter only plants the bottom row — 4 Bushes = 8 Wood. The whole 4×4 plot needs Bushes.',
      'Use nested loops for planting as well: 4 rows of 4 `plant(Entity::Bush)` calls.',
      'Bushes take 4 seconds to grow. Wait with `while !can_harvest() {}` on each tile before harvesting. 16 Bushes × 2 Wood = 32 Wood.',
    ],
    goals: ['Plant Bush on all 16 tiles', 'Harvest all 16 Bushes (32 Wood banked)'],
    spec: { size: 4, ground: SOIL4, unlocks: { plant: 1, trees: 2 } },
    evaluate: (e) => [statOf(e.state, 'plants_planted') >= 16 && itemOf(e.state, 'wood') >= 32, harvestedOf(e.state, 'wood') >= 32 && statOf(e.state, 'total_harvests') >= 16],
    gold: 96,
    silver: 130,
  },
  // 10 ──────────────────────────────────────────────────────────────────────
  {
    id: 'watered-clock',
    league: 2,
    title: 'Watered Clock',
    concept: 'use_item(Water)',
    summary: 'Beat the dry clock by watering thirsty Carrots.',
    objective:
      'Harvest all 4 Carrots (8 Carrot) **within 9.5 simulated seconds**. Dry Soil grows Carrots at 1.0× — too slow. Watering Lv 1 adds +0.37 moisture with `use_item(Item::Water)`, pushing growth up to about 1.5×.',
    starter: `use farm::*;

fn main() {
    for _ in 0..2 {
        for _ in 0..2 {
            till();
            plant(Entity::Carrot);
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    for _ in 0..2 {
        for _ in 0..2 {
            while !can_harvest() {
            }
            harvest();
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    println!("carrots={}", num_items(Item::Carrot));
}
`,
    solution: `use farm::*;

fn main() {
    for _ in 0..2 {
        for _ in 0..2 {
            till();
            plant(Entity::Carrot);
            use_item(Item::Water);
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    for _ in 0..2 {
        for _ in 0..2 {
            while !can_harvest() {
            }
            harvest();
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    println!("carrots={}", num_items(Item::Carrot));
}
`,
    hints: [
      'Run the starter first: the Carrots do grow, but the dry plot takes about 10.4 seconds — over the 9.5-second limit.',
      'Growth rate is `0.6 + 1.35 × water`. Right after `plant(Entity::Carrot);` add `use_item(Item::Water);` to jump the tile’s moisture from 0.30 to 0.67.',
      'Water every tile right after planting. The whole wet crop is harvested around 8.6 seconds — under the 9.5-second goal.',
    ],
    goals: ['Harvest all 4 Carrots (8 Carrot banked)', 'Finish within 9.5 simulated seconds', 'Water the Carrots with `use_item(Item::Water)`'],
    spec: { size: 2, ground: 'grassland', bare: -30, unlocks: { plant: 1, carrots: 1, watering: 1 } },
    evaluate: (e) => [itemOf(e.state, 'carrot') >= 8 && statOf(e.state, 'total_harvests') >= 4, e.meta.time_end <= 9.5, /use_item\s*\(\s*Item::Water\s*\)/.test(e.src)],
    gold: 72,
    silver: 96,
  },
  // 11 ──────────────────────────────────────────────────────────────────────
  {
    id: 'weird-harvest',
    league: 2,
    title: 'Weird Harvest',
    concept: 'use_item(Fertilizer)',
    summary: 'Fertilize Carrots to speed them up and harvest Weird Substance.',
    objective:
      'Fertilizer Lv 1 instantly adds 2.25s of growth to a living crop and marks it. A fertilized crop drops Weird Substance worth half its yield (at least 1). Fertilize all four Carrots, harvest 8 Carrot and collect 4 Weird Substance.',
    starter: `use farm::*;

fn main() {
    for _ in 0..2 {
        for _ in 0..2 {
            till();
            plant(Entity::Carrot);
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    for _ in 0..2 {
        for _ in 0..2 {
            while !can_harvest() {
            }
            harvest();
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    println!("carrots={} weird={}", num_items(Item::Carrot), num_items(Item::WeirdSubstance));
}
`,
    solution: `use farm::*;

fn main() {
    for _ in 0..2 {
        for _ in 0..2 {
            till();
            plant(Entity::Carrot);
            use_item(Item::Fertilizer);
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    for _ in 0..2 {
        for _ in 0..2 {
            while !can_harvest() {
            }
            harvest();
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    println!("carrots={} weird={}", num_items(Item::Carrot), num_items(Item::WeirdSubstance));
}
`,
    hints: [
      'The starter harvests 8 Carrot, but unfertilized crops never drop Weird Substance — `weird=0`.',
      'Add `use_item(Item::Fertilizer);` while standing on each planted tile. It only works on a living, immature crop, so call it right after planting.',
      'A fertilized crop is marked for life: when harvested, it drops `(yield / 2).max(1)` Weird Substance. Each Carrot yields 2, so you get 1 Weird Substance per tile — 4 in total.',
    ],
    goals: ['Harvest 4 Carrots (8 Carrot banked)', 'Collect 4 Weird Substance from fertilized crops'],
    spec: { size: 2, ground: 'grassland', bare: -30, unlocks: { plant: 1, carrots: 1, fertilizer: 1 } },
    evaluate: (e) => [itemOf(e.state, 'carrot') >= 8 && statOf(e.state, 'total_harvests') >= 4, itemOf(e.state, 'weird_substance') >= 4 && statOf(e.state, 'total_harvests') >= 4],
    gold: 68,
    silver: 92,
  },
  // 12 ──────────────────────────────────────────────────────────────────────
  {
    id: 'pumpkin-square',
    league: 2,
    title: 'Pumpkin Square',
    concept: "get_entity_type + DeadPumpkin",
    summary: 'Grow a fused 2×2 Pumpkin cluster and survive pumpkin rot.',
    objective:
      'Ripe Pumpkins in a touching square fuse at harvest: a 2×2 cluster (side k = 2) pays k² × min(k, 6) = 8 Pumpkin in one harvest. But one in five seeds is doomed and rots into a `DeadPumpkin` at maturity. Grow a healthy 2×2 square at the corner, replacing any rotted seed, then harvest it for 8 Pumpkin.',
    starter: `use farm::*;

fn go_to(x: u32, y: u32) {
    while get_pos_x() < x {
        move_dir(Direction::East);
    }
    while get_pos_x() > x {
        move_dir(Direction::West);
    }
    while get_pos_y() < y {
        move_dir(Direction::North);
    }
    while get_pos_y() > y {
        move_dir(Direction::South);
    }
}

fn main() {
    // Four spaced-out pumpkins — none of them touch, so each stays a 1×1 crop.
    for x in 0..2 {
        for y in 0..2 {
            go_to(x * 2, y * 2);
            plant(Entity::Pumpkin);
        }
    }
    for x in 0..2 {
        for y in 0..2 {
            go_to(x * 2, y * 2);
            while get_entity_type() == Some(Entity::Pumpkin) && !can_harvest() {
            }
            harvest();
        }
    }
}
`,
    solution: `use farm::*;

fn go_to(x: u32, y: u32) {
    while get_pos_x() < x {
        move_dir(Direction::East);
    }
    while get_pos_x() > x {
        move_dir(Direction::West);
    }
    while get_pos_y() < y {
        move_dir(Direction::North);
    }
    while get_pos_y() > y {
        move_dir(Direction::South);
    }
}

fn plant_square() {
    for x in 0..2 {
        for y in 0..2 {
            go_to(x, y);
            plant(Entity::Pumpkin);
        }
    }
}

fn main() {
    plant_square();
    loop {
        // Wait until no tile in the square is still a growing Pumpkin.
        loop {
            let mut growing = false;
            for x in 0..2 {
                for y in 0..2 {
                    go_to(x, y);
                    if get_entity_type() == Some(Entity::Pumpkin) && !can_harvest() {
                        growing = true;
                    }
                }
            }
            if !growing {
                break;
            }
        }
        // Replace any seed that rotted into a DeadPumpkin.
        let mut rotted = false;
        for x in 0..2 {
            for y in 0..2 {
                go_to(x, y);
                if get_entity_type() == Some(Entity::DeadPumpkin) {
                    plant(Entity::Pumpkin);
                    rotted = true;
                }
            }
        }
        if !rotted {
            break;
        }
    }
    go_to(0, 0);
    harvest();
    println!("pumpkins={}", num_items(Item::Pumpkin));
}
`,
    hints: [
      'The starter spaces its pumpkins two tiles apart, so every harvest is a single 1×1 Pumpkin (1 Pumpkin each).',
      'Plant four Pumpkins on a touching 2×2 block, e.g. `(0,0) (1,0) (0,1) (1,1)`. Ripe neighbours fuse into a square when you harvest any tile in it.',
      'A seed can be doomed: at maturity it becomes `DeadPumpkin`. After the square matures, scan the 4 tiles; for every `Entity::DeadPumpkin` plant a fresh `Entity::Pumpkin` and wait again. When no rotted tiles remain, harvest at `(0,0)` — a 2×2 square pays 8 Pumpkin (check `max_fusion` = 4 in the results).',
    ],
    goals: ['Grow a fused 2×2 Pumpkin square (`max_fusion` ≥ 4)', 'Harvest the square for 8 Pumpkin'],
    spec: { size: 4, ground: SOIL4, unlocks: { plant: 1, pumpkins: 1 } },
    evaluate: (e) => [statOf(e.state, 'max_fusion') >= 4, statOf(e.state, 'total_harvests') >= 1 && harvestedOf(e.state, 'pumpkin') >= 8 && itemOf(e.state, 'pumpkin') >= 8],
    gold: 72,
    silver: 105,
  },
  // 13 ──────────────────────────────────────────────────────────────────────
  {
    id: 'power-plant',
    league: 2,
    title: 'Power Plant',
    concept: 'Sunflower + Power',
    summary: 'Fill the plot with Sunflowers for a burst of Power.',
    objective:
      'Sunflowers research is level 1: every mature Sunflower pays 2 + 2 × level = 4 Power. Plant `Entity::Sunflower` on all 16 Soil tiles, wait for them to bloom and harvest all 16 for at least 64 Power.',
    starter: `use farm::*;

fn main() {
    for _ in 0..4 {
        plant(Entity::Sunflower);
        move_dir(Direction::East);
    }
    for _ in 0..4 {
        while !can_harvest() {
        }
        harvest();
        move_dir(Direction::East);
    }
    println!("power={}", num_items(Item::Power));
}
`,
    solution: `use farm::*;

fn main() {
    for _ in 0..4 {
        for _ in 0..4 {
            plant(Entity::Sunflower);
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    for _ in 0..4 {
        for _ in 0..4 {
            while !can_harvest() {
            }
            harvest();
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    println!("power={}", num_items(Item::Power));
}
`,
    hints: [
      'The starter only fills the bottom row — 4 Sunflowers × 4 Power = 16 Power.',
      'Plant with nested 4×4 loops, exactly like the harvest sweep. Sunflowers need Soil; this plot is already tilled.',
      'Sunflowers take 5 seconds to bloom. Wait with `while !can_harvest() {}` and harvest all 16. Bonus: a field of 10+ bloomed Sunflowers can trigger a ×5 Solar Bloom on maximum-petal blooms — any extra Power only helps.',
    ],
    goals: ['Plant Sunflower on all 16 tiles', 'Harvest all 16 Sunflowers (at least 64 Power banked)'],
    spec: { size: 4, ground: SOIL4, unlocks: { plant: 1, sunflowers: 1 } },
    evaluate: (e) => [statOf(e.state, 'plants_planted') >= 16, itemOf(e.state, 'power') >= 64 && statOf(e.state, 'total_harvests') >= 16],
    gold: 96,
    silver: 130,
  },
  // 14 ──────────────────────────────────────────────────────────────────────
  {
    id: 'royal-petals',
    league: 2,
    title: 'Royal Petals',
    concept: 'measure + max petals',
    summary: 'Harvest the biggest blooms while ten Sunflowers still stand.',
    objective:
      'All 16 Sunflowers here are mature with 9, 11, 13 or 15 petals (read them with `measure()`). A Sunflower harvested while at least 10 Sunflowers still stand — and while it ties the field’s highest petal count — pays ×5 Power. Sunflower Lv 2 pays 6 base, so a ×5 harvest is 30. Harvest the 15s first, then the 13s, then the rest: bank at least 240 Power.',
    starter: `use farm::*;

fn main() {
    // Row-major harvest: high-petal blooms are wasted while the field still has 15s.
    for _ in 0..4 {
        for _ in 0..4 {
            harvest();
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    println!("power={}", num_items(Item::Power));
}
`,
    solution: `use farm::*;

fn sweep(target: i64) {
    for _ in 0..4 {
        for _ in 0..4 {
            if can_harvest() && (target < 0 || measure() == target) {
                harvest();
            }
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
}

fn main() {
    sweep(15); // 4 royal blooms: ×5 each (field still has 13–16 mature Sunflowers)
    sweep(13); // 3 of these are still harvested with 10+ standing: ×5 each
    sweep(-1); // clear whatever is left
    println!("power={}", num_items(Item::Power));
}
`,
    hints: [
      'The starter is a blind harvest: only the 15s it happens to reach early get the ×5 bonus — about 144 Power.',
      'Use `measure()`: Sunflowers report their petal count (9, 11, 13 or 15) without harvesting. The ×5 bonus needs two things at harvest time: 10+ mature Sunflowers still standing, and petals equal to the highest count still standing.',
      'Harvest in passes. First visit every tile and harvest only where `measure() == 15` (4 harvests, all ×5). Then pass again for `measure() == 13` (3 of them are still at 10+ standing → ×5). Finally clear the rest. 7 × 30 + 9 × 6 = 264 Power.',
    ],
    goals: ['Harvest all 16 Sunflowers', 'Bank at least 240 Power (trigger the ×5 Solar Bloom at least 6 times)', 'Read petals with `measure()`'],
    spec: {
      size: 4,
      ground: SOIL4,
      unlocks: { plant: 1, sunflowers: 2 },
      tiles: [15, 9, 13, 11, 9, 15, 11, 13, 13, 11, 15, 9, 11, 13, 9, 15].map(
        (variant, i) => [i, { plant: 'sunflower', mature: true, variant }] as [number, { plant: 'sunflower'; mature: true; variant: number }],
      ),
    },
    evaluate: (e) => [statOf(e.state, 'total_harvests') >= 16 && nonePlanted(e.state), itemOf(e.state, 'power') >= 240 && harvestedOf(e.state, 'power') >= 240, /measure\s*\(/.test(e.src)],
    gold: 160,
    silver: 205,
  },
  // 15 ──────────────────────────────────────────────────────────────────────
  {
    id: 'companion-order',
    league: 2,
    title: 'Companion Order',
    concept: 'get_companion',
    summary: 'Harvest Grass before its companion Carrot disappears.',
    objective:
      'Polyculture links Grass to a Carrot neighbour. Every Grass tile on this 4×4 checkerboard has its companion Carrot alive right now, worth +30% (2 → 3 Hay). If you harvest the Carrot first, the bonus is gone. Harvest all 8 Grass before the 8 Carrots: 24 Hay and 16 Carrot.',
    starter: `use farm::*;

fn main() {
    // One blind row-major sweep: half of the Grass loses its Carrot before it is cut.
    for _ in 0..4 {
        for _ in 0..4 {
            harvest();
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    println!("hay={} carrot={}", num_items(Item::Hay), num_items(Item::Carrot));
}
`,
    solution: `use farm::*;

fn main() {
    // Pass 1: harvest every Grass tile while all of its Carrot companions still live.
    for _ in 0..4 {
        for _ in 0..4 {
            if let Some((wanted, _, _)) = get_companion() {
                if wanted == Entity::Carrot {
                    harvest(); // this tile is Grass — cut it now, its Carrot stays alive
                }
            }
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    // Pass 2: now harvest all the Carrots.
    for _ in 0..4 {
        for _ in 0..4 {
            if get_entity_type() == Some(Entity::Carrot) {
                harvest();
            }
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    println!("hay={} carrot={}", num_items(Item::Hay), num_items(Item::Carrot));
}
`,
    hints: [
      'The starter cuts everything in one sweep — that banks 20 Hay instead of 24, because some Grass tiles are harvested after their Carrot is already gone.',
      'Grass wants a Carrot companion, so do two sweeps. In the first sweep harvest only tiles that are **not** `Entity::Carrot` (call `get_companion()` to see the link).',
      'With all Carrots alive, all 8 Grass tiles pay 2 + ceil(2 × 0.30) = 3 Hay → 24 Hay. The second sweep collects all 8 Carrots for 16 Carrot.',
    ],
    goals: ['Bank 24 Hay (all 8 Grass harvested beside a living Carrot)', 'Harvest all 8 Carrots (16 Carrot banked)', 'Inspect companions with `get_companion()`'],
    spec: {
      size: 4,
      ground: SOIL4,
      unlocks: { plant: 1, grass: 1, carrots: 1, polyculture: 1 },
      tiles: Array.from({ length: 16 }, (_, i) => {
        const x = i % 4;
        const y = Math.floor(i / 4);
        return (x + y) % 2 === 0
          ? ([i, { plant: 'grass', mature: true }] as [number, { plant: 'grass'; mature: true }])
          : ([i, { plant: 'carrot', mature: true }] as [number, { plant: 'carrot'; mature: true }]);
      }),
    },
    evaluate: (e) => [itemOf(e.state, 'hay') >= 24 && harvestedOf(e.state, 'hay') >= 24, itemOf(e.state, 'carrot') >= 16 && harvestedOf(e.state, 'carrot') >= 16 && statOf(e.state, 'total_harvests') >= 16, /get_companion\s*\(/.test(e.src)],
    gold: 96,
    silver: 130,
  },
  // 16 ──────────────────────────────────────────────────────────────────────
  {
    id: 'expand-line',
    league: 2,
    title: 'Expansion Line',
    concept: 'unlock(Unlock::Expand)',
    summary: 'Spend your savings mid-shift to quadruple the farm.',
    objective:
      'You start on a 2×2 plot holding 70 Hay and 30 Wood — the exact price of Land Expansion Lv 2. Call `unlock(Unlock::Expand)` to grow the field to 4×4, wait for the fresh wild Grass to ripen, then harvest all 16 tiles for 48 Hay.',
    starter: `use farm::*;

fn main() {
    for _ in 0..2 {
        for _ in 0..2 {
            harvest();
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    println!("hay={}", num_items(Item::Hay));
}
`,
    solution: `use farm::*;

fn main() {
    unlock(Unlock::Expand); // 70 Hay + 30 Wood → fresh 4×4 wild Grass
    while !can_harvest() {
    } // the newly sprouted Grass needs a moment to ripen
    for _ in 0..4 {
        for _ in 0..4 {
            harvest();
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    println!("hay={}", num_items(Item::Hay));
}
`,
    hints: [
      'The starter never expands: the 2×2 plot is bare, so it finishes with the 70 Hay it started with and a 2×2 field.',
      'Call `unlock(Unlock::Expand)` first. `unlock` buys the next level of a research topic using silo resources — no turn is spent, and no time passes.',
      'Expanding resets the field: you get a 4×4 Grassland covered in fresh wild Grass, but it starts at 0 growth and needs about a second to ripen. Wait once with `while !can_harvest() {}` at the corner before sweeping. Grass Cultivar Lv 2 pays 3 Hay per tile → 48 Hay, plus whatever you had left after paying.',
    ],
    goals: ['Unlock Land Expansion Lv 2 (field grows to 4×4)', 'Harvest all 16 fresh Grass tiles (at least 48 Hay banked)'],
    spec: { size: 2, ground: 'grassland', bare: -30, unlocks: { plant: 1, grass: 2, expand: 1 }, resources: { hay: 70, wood: 30 } },
    evaluate: (e) => [(e.state.unlocks.expand ?? 0) >= 2 && e.state.size === 4 && statOf(e.state, 'unlocks_bought') >= 1, itemOf(e.state, 'hay') >= 48 && statOf(e.state, 'total_harvests') >= 16],
    gold: 62,
    silver: 84,
  },
];
