/**
 * Harvest Trials — Leagues 3 & 4 (Engineer League and Mastery League).
 * Eight trials each: cactus engineering, drones, mazes, dinosaurs, big fields
 * and the Solar Guild finale.
 */

import type { TrialSeed } from './trialsShared';
import { harvestedOf, nonePlanted } from './trialsShared';
import {
  countMatches,
  hayOf,
  itemOf,
  statOf,
} from './academyShared';

const SOIL = 'soil' as const;

type CactusTile = [number, { plant: 'cactus'; mature: true; variant: number }];

/** Builds row-major Cactus tiles from a flat list of variants. */
function cactusTiles(grid: number[]): CactusTile[] {
  return grid.map((variant, i) => [i, { plant: 'cactus' as const, mature: true as const, variant }]);
}

const GRASS_8x8 = Array.from({ length: 64 }, (_, i) => [i, { plant: 'grass', mature: true }] as [number, { plant: 'grass'; mature: true }]);
const GRASS_16x16 = Array.from({ length: 256 }, (_, i) => [i, { plant: 'grass', mature: true }] as [number, { plant: 'grass'; mature: true }]);

/** 8×8 checkerboard: even parity (x + y even) is Grass, odd parity is Carrot. */
const CHECKER_8x8 = Array.from({ length: 64 }, (_, i) => {
  const x = i % 8;
  const y = Math.floor(i / 8);
  return (x + y) % 2 === 0
    ? ([i, { plant: 'grass', mature: true }] as [number, { plant: 'grass'; mature: true }])
    : ([i, { plant: 'carrot', mature: true }] as [number, { plant: 'carrot'; mature: true }]);
});

/** 8×8 Solar Guild layout: even parity is a 15-petal Sunflower, odd parity a Carrot. */
const SOLAR_8x8 = Array.from({ length: 64 }, (_, i) => {
  const x = i % 8;
  const y = Math.floor(i / 8);
  return (x + y) % 2 === 0
    ? ([i, { plant: 'sunflower', mature: true, variant: 15 }] as [
        number,
        { plant: 'sunflower'; mature: true; variant: number },
      ])
    : ([i, { plant: 'carrot', mature: true }] as [number, { plant: 'carrot'; mature: true }]);
});

/** Two 8×8 cactus bands: rows 0–3 and rows 4–7 both ramp 1→4. */
const CROWN_8x8 = cactusTiles([
  ...Array.from({ length: 8 }, () => 1),
  ...Array.from({ length: 8 }, () => 2),
  ...Array.from({ length: 8 }, () => 3),
  ...Array.from({ length: 8 }, () => 4),
  ...Array.from({ length: 8 }, () => 1),
  ...Array.from({ length: 8 }, () => 2),
  ...Array.from({ length: 8 }, () => 3),
  ...Array.from({ length: 8 }, () => 4),
]);

const BUBBLE_SORT_RUST = `use farm::*;

fn main() {
    loop {
        let mut changed = false;
        // Row passes: swap neighbours West→East until every row is ascending.
        for _ in 0..4 {
            for _ in 0..3 {
                if measure() > measure_dir(Direction::East) {
                    if swap(Direction::East) {
                        changed = true;
                    }
                }
                move_dir(Direction::East);
            }
            move_dir(Direction::East);
            move_dir(Direction::North);
        }
        // Column passes: swap neighbours South→North until every column is ascending.
        for _ in 0..4 {
            for _ in 0..3 {
                if measure() > measure_dir(Direction::North) {
                    if swap(Direction::North) {
                        changed = true;
                    }
                }
                move_dir(Direction::North);
            }
            move_dir(Direction::North);
            move_dir(Direction::East);
        }
        if !changed {
            break;
        }
    }
    harvest();
    println!("cactus={}", num_items(Item::Cactus));
}
`;

const MAZE_DFS_RUST = `use farm::*;

fn idx(x: u32, y: u32) -> u32 {
    y * get_world_size() + x
}

fn opposite(d: Direction) -> Direction {
    match d {
        Direction::North => Direction::South,
        Direction::South => Direction::North,
        Direction::East => Direction::West,
        Direction::West => Direction::East,
    }
}

fn explore(seen: &mut u64) -> bool {
    if get_entity_type() == Some(Entity::Treasure) {
        return true;
    }
    for d in [Direction::North, Direction::East, Direction::South, Direction::West] {
        if can_move(d) {
            move_dir(d);
            let ni = idx(get_pos_x(), get_pos_y());
            if *seen & (1u64 << ni) == 0 {
                *seen |= 1u64 << ni;
                if explore(seen) {
                    return true;
                }
            }
            move_dir(opposite(d));
        }
    }
    false
}

fn main() {
    use_item(Item::WeirdSubstance);
    let mut seen = 0u64;
    let start = idx(get_pos_x(), get_pos_y());
    seen |= 1u64 << start;
    if explore(&mut seen) {
        harvest();
    }
    println!("gold={}", num_items(Item::Gold));
}
`;

const DINO_CRAWL_RUST = `use farm::*;

fn crawl(tx: u32, ty: u32) {
    let mut guard = 0;
    while (get_pos_x() != tx || get_pos_y() != ty) && guard < 48 {
        guard += 1;
        let px = get_pos_x();
        let py = get_pos_y();
        if px < tx && can_move(Direction::East) {
            move_dir(Direction::East);
        } else if px > tx && can_move(Direction::West) {
            move_dir(Direction::West);
        } else if py < ty && can_move(Direction::North) {
            move_dir(Direction::North);
        } else if py > ty && can_move(Direction::South) {
            move_dir(Direction::South);
        } else if py < ty && can_move(Direction::North) {
            move_dir(Direction::North);
        } else if py > ty && can_move(Direction::South) {
            move_dir(Direction::South);
        } else if can_move(Direction::East) {
            move_dir(Direction::East);
        } else if can_move(Direction::West) {
            move_dir(Direction::West);
        } else if can_move(Direction::North) {
            move_dir(Direction::North);
        } else if can_move(Direction::South) {
            move_dir(Direction::South);
        }
    }
}

fn main() {
    change_hat(Hat::Dinosaur);
    move_dir(Direction::East); // step off the starting tile to eat the first apple
    for _ in 0..TRIAL_APPLES {
        if let Some((ax, ay)) = locate_apple() {
            crawl(ax, ay);
        } else {
            break;
        }
    }
    change_hat(Hat::Straw);
    println!("bones={}", num_items(Item::Bone));
}
`;


export const TRIALS_ENGINEER_LEAGUE: TrialSeed[] = [
  // 17 ──────────────────────────────────────────────────────────────────────
  {
    id: 'cactus-chain',
    league: 3,
    title: 'Cactus Chain',
    concept: 'Cactus chains',
    summary: 'One harvest can clear a whole sorted field of Cacti.',
    objective:
      'Cacti are social: harvesting one also harvests its North/East neighbour when that neighbour has the same or a larger variant, and its South/West neighbour when it is the same or smaller — and the chain keeps going. This 4×4 field is sorted into four rows of variants 1, 2, 3 and 4, so a single `harvest()` chains all 16 Cacti for 240 Cactus. The starter only surveys the field; make it harvest.',
    starter: `use farm::*;

fn main() {
    // Survey only: measures every tile but never harvests.
    for _ in 0..4 {
        for _ in 0..4 {
            println!("measure={}", measure());
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
}
`,
    solution: `use farm::*;

fn main() {
    harvest(); // one harvest chains through all 16 connected Cacti
    println!("cactus={}", num_items(Item::Cactus));
}
`,
    hints: [
      'The starter walks all 16 tiles but never calls `harvest()` — the silo stays empty.',
      'You do not have to harvest each Cactus separately: a chain reaction spreads to neighbours with a compatible variant. Just call `harvest();` once.',
      'Cactus Lv 2 pays `variant² × 2` per Cactus. Rows 1–4 hold variants 1, 2, 3 and 4: `4 × (1 + 4 + 9 + 16) × 2 = 240 Cactus` from a single harvest.',
    ],
    goals: [
      'Trigger a chain of all 16 Cacti (`best_chain` = 16)',
      'Bank 240 Cactus from one harvest',
      'Leave the 4×4 field completely clear',
    ],
    spec: {
      size: 4,
      ground: SOIL,
      unlocks: { cactus: 2 },
      tiles: cactusTiles([1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4]),
    },
    evaluate: (e) => [
      statOf(e.state, 'best_chain') >= 16 && statOf(e.state, 'total_harvests') >= 1,
      itemOf(e.state, 'cactus') >= 240 && harvestedOf(e.state, 'cactus') >= 240,
      nonePlanted(e.state),
    ],
    gold: 2,
    silver: 8,
  },
  // 18 ──────────────────────────────────────────────────────────────────────
  {
    id: 'cactus-sort',
    league: 3,
    title: 'Cactus Sort',
    concept: 'swap + measure_dir',
    summary: 'Bubble-sort a scrambled Cactus field so one harvest chains it all.',
    objective:
      'This 4×4 Cactus field is scrambled: harvesting right away only chains 14 of the 16 Cacti. Use `measure()` and `measure_dir()` to compare neighbours and `swap()` to exchange them. Run row passes (West→East) and column passes (South→North) until nothing swaps, then harvest the sorted field in one 16-Cactus chain for all 374 Cactus. The field wraps, so after 4 moves East you are back at the left edge.',
    starter: `use farm::*;

fn main() {
    // Harvests before sorting: the chain stops after 14 Cacti.
    harvest();
    println!("cactus={}", num_items(Item::Cactus));
}
`,
    solution: BUBBLE_SORT_RUST,
    hints: [
      'The starter’s chain misses two Cacti. `swap(Direction::East)` exchanges the Cactus under the drone with the neighbour in that direction — use it whenever the pair is out of order.',
      'Sort each row ascending West→East: for each row compare `measure()` with `measure_dir(Direction::East)` and swap when the current tile is larger. After 4 East moves you wrap back to x = 0, so end the row with one more East move, then move North.',
      'Do the same for columns ascending South→North (`measure_dir(Direction::North)`), then repeat the row and column passes while any swap happened. A sorted grid is fully connected, so `harvest()` at the end clears every tile.',
    ],
    goals: [
      'Sort the field, then harvest all 16 Cacti in one chain (`best_chain` = 16)',
      'Bank all 374 Cactus',
      'Clear the entire 4×4 field',
    ],
    spec: {
      size: 4,
      ground: SOIL,
      unlocks: { cactus: 1 },
      tiles: cactusTiles([1, 3, 2, 4, 3, 3, 4, 5, 2, 4, 7, 9, 5, 6, 5, 7]),
    },
    evaluate: (e) => [
      statOf(e.state, 'best_chain') >= 16 && statOf(e.state, 'total_harvests') >= 1,
      itemOf(e.state, 'cactus') >= 374 && harvestedOf(e.state, 'cactus') >= 374,
      nonePlanted(e.state),
    ],
    gold: 200,
    silver: 270,
  },
  // 19 ──────────────────────────────────────────────────────────────────────
  {
    id: 'drone-squad',
    league: 3,
    title: 'Drone Squad',
    concept: 'spawn_drone + join',
    summary: 'Put all four drones to work on an 8×8 harvest.',
    objective:
      'Megafarm Lv 2 lets you run 4 drones at once. The 8×8 field is ripe from corner to corner. Spawn three helpers to harvest two rows each while the main drone takes the last two rows, then `join()`. Harvest all 64 tiles (64 Hay) and finish within 13 simulated seconds — one drone working alone needs about 34.',
    starter: `use farm::*;

fn main() {
    // One drone, eight rows: correct harvest, far too slow.
    for _ in 0..8 {
        for _ in 0..8 {
            harvest();
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    println!("hay={}", num_items(Item::Hay));
}
`,
    solution: `use farm::*;

// Harvests two full rows starting from the drone's current tile.
fn strip() {
    for _ in 0..2 {
        for _ in 0..8 {
            harvest();
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
}

fn main() {
    spawn_drone(strip); // rows 0–1, starts at (0, 0)
    for _ in 0..2 {
        move_dir(Direction::North);
    }
    spawn_drone(strip); // rows 2–3
    for _ in 0..2 {
        move_dir(Direction::North);
    }
    spawn_drone(strip); // rows 4–5
    for _ in 0..2 {
        move_dir(Direction::North);
    }
    strip(); // parent: rows 6–7
    join();
    println!("hay={}", num_items(Item::Hay));
}
`,
    hints: [
      'The starter harvests everything correctly, but 136 sequential actions take about 34 simulated seconds. You have 4 drones — use them.',
      '`spawn_drone(task)` deploys a helper on your current tile running a top-level `fn task()` with no arguments. On an 8-row field, four drones should each take 2 rows: a `strip()` that harvests 2 rows fits every drone.',
      'Call `spawn_drone(strip)` at (0,0), walk 2 tiles North and spawn again, repeat once more, then walk North twice and run `strip()` yourself. Finish with `join()` so the parent waits for all helpers.',
    ],
    goals: [
      'Harvest all 64 Grass tiles (64 Hay banked)',
      'Finish within 13 simulated seconds',
      'Command a squad with `spawn_drone(...)` and `join()`',
    ],
    spec: { size: 8, ground: SOIL, unlocks: { megafarm: 2 }, tiles: GRASS_8x8 },
    evaluate: (e) => [
      harvestedOf(e.state, 'hay') >= 64 && statOf(e.state, 'total_harvests') >= 64,
      hayOf(e.state) >= 64 && e.meta.time_end <= 13,
      /\bspawn_drone\s*\(/.test(e.src) && /\bjoin\s*\(\s*\)/.test(e.src),
    ],
    gold: 160,
    silver: 210,
  },
  // 20 ──────────────────────────────────────────────────────────────────────
  {
    id: 'maze-runner',
    league: 3,
    title: 'Maze Runner',
    concept: 'Weird Substance + DFS',
    summary: 'Open a hedge maze and search it depth-first for the Treasure.',
    objective:
      'Standing on a Bush with 4 Weird Substance, `use_item(Item::WeirdSubstance)` turns the 4×4 field into a hedge maze and moves the drone to the entrance at (0,0). The Treasure hides at the farthest reachable cell and pays 80 Gold. Write a depth-first search: test `can_move(dir)`, move, track visited cells in a `u64` bitmask, and backtrack when a branch is exhausted. The starter triggers the maze, then harvests the entrance tile.',
    starter: `use farm::*;

fn main() {
    use_item(Item::WeirdSubstance); // opens the 4×4 maze
    harvest(); // (0,0) is the entrance, not the treasure
    println!("gold={}", num_items(Item::Gold));
}
`,
    solution: MAZE_DFS_RUST,
    hints: [
      'After `use_item(Item::WeirdSubstance)` the maze is a tree of corridors. You need to find the single tile holding `Entity::Treasure` and call `harvest()` while standing on it.',
      'Write `fn explore(seen: &mut u64) -> bool`. If `get_entity_type() == Some(Entity::Treasure)` return `true`. Otherwise try each of the four directions: if `can_move(d)`, `move_dir(d)`, mark the new tile in `seen`, and recurse. If the recursive call returns `true`, pass it straight back up.',
      'When a branch fails, step back with `move_dir(opposite(d))`. Index cells as `y * get_world_size() + x` and test visited with `*seen & (1u64 << ni) == 0`. The anchor Cell (0,0) is always open, and the border is always Hedge so wrapping cannot happen.',
    ],
    goals: [
      'Solve the hedge maze and harvest the Treasure',
      'Bank 80 Gold',
      'Open the maze with `use_item(Item::WeirdSubstance)`',
    ],
    spec: {
      size: 4,
      ground: SOIL,
      unlocks: { mazes: 1 },
      resources: { weird_substance: 4 },
      tiles: [[0, { plant: 'bush', mature: true }]],
    },
    evaluate: (e) => [
      statOf(e.state, 'mazes_solved') >= 1,
      itemOf(e.state, 'gold') >= 80 && harvestedOf(e.state, 'gold') >= 80,
      /use_item\s*\(\s*Item::WeirdSubstance\s*\)/.test(e.src),
    ],
    gold: 42,
    silver: 65,
  },
  // 21 ──────────────────────────────────────────────────────────────────────
  {
    id: 'apple-runner',
    league: 3,
    title: 'Apple Runner',
    concept: 'change_hat + locate_apple',
    summary: 'Steer a dinosaur to six apples and cash out the tail as Bone.',
    objective:
      '`change_hat(Hat::Dinosaur)` drops an Apple under the drone and costs 4 Cactus for the first one; each apple eaten grows the tail by one segment and costs another 4 Cactus to place the next. You start with 24 Cactus — exactly 6 apples. Follow `locate_apple()` to eat 6 apples without biting your own tail, then `change_hat(Hat::Straw)` to cash the 6-segment tail out for 6² × 1 = 36 Bone. The starter eats one apple and leaves.',
    starter: `use farm::*;

fn main() {
    change_hat(Hat::Dinosaur);
    move_dir(Direction::East); // eats the first apple: tail length 1
    change_hat(Hat::Straw); // cashes out 1² × 1 = 1 Bone
    println!("bones={}", num_items(Item::Bone));
}
`,
    solution: DINO_CRAWL_RUST.replace('TRIAL_APPLES', '8'),
    hints: [
      'While the dinosaur hat is on, `move_dir` cannot leave the field or step on the tail (except its very tip) — and `can_move(dir)` tells you which steps are safe before you take them.',
      'Loop: ask `locate_apple()` for the apple position, walk to it with a `crawl(tx, ty)` helper, and repeat. Moving off the first apple eats it and spawns the next one. With 24 Cactus you can eat exactly 6 apples.',
      'In `crawl`, prefer the step that reduces the distance to the apple (horizontal first, then vertical); if it is blocked by the tail, take the other axis. After the loop — or when `locate_apple()` returns `None` — call `change_hat(Hat::Straw)` to bank 36 Bone.',
    ],
    goals: [
      'Eat 6 apples to grow the tail to 6 segments',
      'Cash out with `change_hat(Hat::Straw)` for 36 Bone',
    ],
    spec: {
      size: 8,
      ground: SOIL,
      unlocks: { dinosaurs: 1 },
      resources: { cactus: 24 },
    },
    evaluate: (e) => [
      statOf(e.state, 'longest_tail') >= 6,
      itemOf(e.state, 'bone') >= 36 && statOf(e.state, 'bones_earned') >= 36,
    ],
    gold: 62,
    silver: 82,
  },
  // 22 ──────────────────────────────────────────────────────────────────────
  {
    id: 'frontier-8x8',
    league: 3,
    title: 'Frontier 8×8',
    concept: 'unlock + expand',
    summary: 'Buy Land Expansion Lv 3 mid-shift and harvest a whole new 8×8 farm.',
    objective:
      'You start on a 2×2 plot with exactly enough savings for Land Expansion Lv 3: 180 Hay, 90 Wood and 40 Carrot. Call `unlock(Unlock::Expand)` to grow the farm to 8×8, wait for the freshly sprouted wild Grass to ripen, then sweep all 64 tiles. Grass Cultivar Lv 2 pays 3 Hay each, so the new field is worth 192 Hay. The starter harvests the empty 2×2 plot and never expands.',
    starter: `use farm::*;

fn main() {
    // Starter: harvests the old 2×2 plot and never expands.
    for _ in 0..2 {
        for _ in 0..2 {
            harvest();
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    println!("size={}", get_world_size());
}
`,
    solution: `use farm::*;

fn main() {
    unlock(Unlock::Expand); // 180 Hay + 90 Wood + 40 Carrot → fresh 8×8 field
    while !can_harvest() {
    } // new wild Grass needs about a second to ripen
    for _ in 0..8 {
        for _ in 0..8 {
            harvest();
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    println!("hay={}", num_items(Item::Hay));
}
`,
    hints: [
      'The 2×2 plot is empty, so the starter finishes with nothing. The silo holds 180 Hay, 90 Wood and 40 Carrot — check `get_cost(Unlock::Expand)` if you are unsure.',
      '`unlock(Unlock::Expand)` buys the next level immediately and resets the field to an 8×8 Grassland covered in young wild Grass. It costs no turn — only the resources.',
      'Wait once with `while !can_harvest() {}` at the corner so the new Grass ripens, then sweep the field with two nested `0..8` loops. 64 harvests × 3 Hay = 192 Hay.',
    ],
    goals: [
      'Unlock Land Expansion Lv 3 (field grows to 8×8)',
      'Harvest all 64 fresh Grass tiles (192 Hay banked)',
    ],
    spec: {
      size: 2,
      ground: 'grassland',
      bare: -30,
      unlocks: { plant: 1, grass: 2, expand: 2 },
      resources: { hay: 180, wood: 90, carrot: 40 },
    },
    evaluate: (e) => [
      (e.state.unlocks.expand ?? 0) >= 3 && e.state.size === 8,
      hayOf(e.state) >= 192 && harvestedOf(e.state, 'hay') >= 192 && statOf(e.state, 'total_harvests') >= 64,
    ],
    gold: 170,
    silver: 220,
  },
  // 23 ──────────────────────────────────────────────────────────────────────
  {
    id: 'great-pumpkin',
    league: 3,
    title: 'Great Pumpkin',
    concept: '3×3 fusion + rot repair',
    summary: 'Grow a fused 3×3 Pumpkin square, replanting every rotted seed.',
    objective:
      'Pumpkins fuse into the largest all-ripe square when harvested: a 3×3 block (side k = 3) pays k² × k × level = 9 × 3 × 2 = 54 Pumpkin in one harvest. But one seed in five is doomed and rots into a `DeadPumpkin` at maturity. Plant a 3×3 block, wait for maturity, replant every `Entity::DeadPumpkin` tile until the whole square is healthy, then harvest at the corner for 54 Pumpkin (`max_fusion` = 9). The starter settles for a 2×2 square.',
    starter: `use farm::*;

fn go_to(x: u32, y: u32) {
    while get_pos_x() < x { move_dir(Direction::East); }
    while get_pos_x() > x { move_dir(Direction::West); }
    while get_pos_y() < y { move_dir(Direction::North); }
    while get_pos_y() > y { move_dir(Direction::South); }
}

fn wait_and_repair(x0: u32, y0: u32, w: u32) {
    loop {
        loop {
            let mut growing = false;
            for x in x0..x0 + w {
                for y in y0..y0 + w {
                    go_to(x, y);
                    if get_entity_type() == Some(Entity::Pumpkin) && !can_harvest() {
                        growing = true;
                    }
                }
            }
            if !growing { break; }
        }
        let mut rotted = false;
        for x in x0..x0 + w {
            for y in y0..y0 + w {
                go_to(x, y);
                if get_entity_type() == Some(Entity::DeadPumpkin) {
                    plant(Entity::Pumpkin);
                    rotted = true;
                }
            }
        }
        if !rotted { break; }
    }
}

fn main() {
    // Starter: only grows a 2×2 square — 4 × 2 × 2 = 16 Pumpkin.
    for x in 0..2 {
        for y in 0..2 {
            go_to(x, y);
            plant(Entity::Pumpkin);
        }
    }
    wait_and_repair(0, 0, 2);
    go_to(0, 0);
    harvest();
    println!("pumpkins={}", num_items(Item::Pumpkin));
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

fn main() {
    // Plant a touching 3×3 block at (0,0)…(2,2).
    for x in 0..3 {
        for y in 0..3 {
            go_to(x, y);
            plant(Entity::Pumpkin);
        }
    }
    loop {
        // 1. Wait until every living seed in the square has matured.
        loop {
            let mut growing = false;
            for x in 0..3 {
                for y in 0..3 {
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
        // 2. Replace every seed that rotted into a DeadPumpkin.
        let mut rotted = false;
        for x in 0..3 {
            for y in 0..3 {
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
      'A 2×2 square only fuses 4 tiles (16 Pumpkin at Lv 2). The trial wants a touching 3×3 block — plant Pumpkins on `(0,0)` through `(2,2)`.',
      'Doomed seeds look like growing Pumpkins until they mature — then they turn into `Entity::DeadPumpkin`. Scan the 9 tiles after the square matures; if any tile is `DeadPumpkin`, `plant(Entity::Pumpkin)` there (planting over a DeadPumpkin is allowed) and wait again.',
      'Repeat wait-and-repair until a full scan finds no `DeadPumpkin`. Then stand on any corner tile (e.g. `(0,0)`) and `harvest()` once: the whole 3×3 cluster is removed together and pays `3 × 3 × 3 × 2 = 54` Pumpkin.',
    ],
    goals: [
      'Grow a fused 3×3 Pumpkin square (`max_fusion` = 9)',
      'Harvest it for 54 Pumpkin (replace every rotted seed)',
    ],
    spec: { size: 4, ground: SOIL, unlocks: { plant: 1, pumpkins: 2 } },
    evaluate: (e) => [
      statOf(e.state, 'max_fusion') >= 9,
      harvestedOf(e.state, 'pumpkin') >= 54 && itemOf(e.state, 'pumpkin') >= 54 && statOf(e.state, 'total_harvests') >= 1,
    ],
    gold: 320,
    silver: 410,
  },
  // 24 ──────────────────────────────────────────────────────────────────────
  {
    id: 'drone-farm',
    league: 3,
    title: 'Drone Farm',
    concept: 'parallel farming',
    summary: 'Four drones each turn a 4×4 quadrant into a Grass farm.',
    objective:
      'The 8×8 plot is empty Grassland and Megafarm Lv 2 gives you 4 drones. Each drone should claim a 4×4 block: move to its corner, till and plant Grass on all 16 tiles, then wait for ripeness and harvest. Together the squad banks 64 × 3 = 192 Hay and finishes within 33 simulated seconds. The starter farms only the bottom-left block alone.',
    starter: `use farm::*;

fn go_to(x: u32, y: u32) {
    while get_pos_x() < x { move_dir(Direction::East); }
    while get_pos_x() > x { move_dir(Direction::West); }
    while get_pos_y() < y { move_dir(Direction::North); }
    while get_pos_y() > y { move_dir(Direction::South); }
}

fn main() {
    // Starter: one drone farms only the bottom-left 4×4 block.
    go_to(0, 0);
    for dy in 0..4 {
        for dx in 0..4 {
            go_to(dx, dy);
            till();
            plant(Entity::Grass);
        }
    }
    for dy in 0..4 {
        for dx in 0..4 {
            go_to(dx, dy);
            while !can_harvest() {
            }
            harvest();
        }
    }
    println!("hay={}", num_items(Item::Hay));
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

// Turn the 4×4 block whose bottom-left corner is (x0, y0) into a Grass farm.
fn farm_block(x0: u32, y0: u32) {
    go_to(x0, y0);
    for dy in 0..4 {
        for dx in 0..4 {
            go_to(x0 + dx, y0 + dy);
            till();
            plant(Entity::Grass);
        }
    }
    for dy in 0..4 {
        for dx in 0..4 {
            go_to(x0 + dx, y0 + dy);
            while !can_harvest() {
            }
            harvest();
        }
    }
}

fn block_ne() {
    farm_block(4, 0);
}

fn block_sw() {
    farm_block(0, 4);
}

fn block_se() {
    farm_block(4, 4);
}

fn main() {
    spawn_drone(block_ne);
    spawn_drone(block_sw);
    spawn_drone(block_se);
    farm_block(0, 0);
    join();
    println!("hay={}", num_items(Item::Hay));
}
`,
    hints: [
      'One drone needs about 80 simulated seconds to farm all 64 tiles — more than a shift. With 4 drones each taking one 4×4 quadrant the same work finishes in about 25 seconds.',
      'Write `fn farm_block(x0: u32, y0: u32)` that walks to the block corner, tills and plants every tile, then walks the block again and harvests each tile after `while !can_harvest() {}`.',
      '`spawn_drone` takes a function with **no arguments**, so add tiny wrappers: `fn block_ne() { farm_block(4, 0); }` and so on. Spawn three helpers at (0,0) — each walks to its own corner — then run `farm_block(0, 0)` yourself and call `join()`.',
    ],
    goals: [
      'Harvest 64 home-grown Grass tiles (192 Hay banked)',
      'Till and plant all 64 tiles',
      'Finish within 33 simulated seconds using the drone squad',
    ],
    spec: {
      size: 8,
      ground: 'grassland',
      bare: -30,
      unlocks: { plant: 1, grass: 2, megafarm: 2 },
    },
    evaluate: (e) => [
      harvestedOf(e.state, 'hay') >= 192 && statOf(e.state, 'total_harvests') >= 64,
      statOf(e.state, 'tills') >= 64 && statOf(e.state, 'plants_planted') >= 64,
      hayOf(e.state) >= 192 && e.meta.time_end <= 33,
    ],
    gold: 505,
    silver: 630,
  },
];

export const TRIALS_MASTERY_LEAGUE: TrialSeed[] = [
  // 25 ──────────────────────────────────────────────────────────────────────
  {
    id: 'cactus-crown',
    league: 4,
    title: 'Cactus Crown',
    concept: 'chain reading',
    summary: 'Read an 8×8 Cactus field and clear both of its bands.',
    objective:
      'This 8×8 field is built from two bands: rows 0–3 hold Cactus variants 1, 2, 3, 4 and rows 4–7 hold the same ramp again. A harvest chains through every Cactus connected by the chain rule (N/E neighbour ≥ current, S/W neighbour ≤ current). The two bands are separate chains of 32 Cacti each — the boundary between them and the wrap around the field both fail the rule. Harvest once in the bottom band, move North four tiles, and harvest the top band. Each band pays 480 Cactus, 960 in total. The starter only clears the bottom half.',
    starter: `use farm::*;

fn main() {
    harvest(); // clears only the band the drone starts in
    println!("cactus={}", num_items(Item::Cactus));
}
`,
    solution: `use farm::*;

fn main() {
    harvest(); // bottom band: rows 0–3, 32 Cacti → 480 Cactus
    for _ in 0..4 {
        move_dir(Direction::North);
    }
    harvest(); // top band: rows 4–7, 32 Cacti → 480 Cactus
    println!("cactus={}", num_items(Item::Cactus));
}
`,
    hints: [
      'The starter banks 480 Cactus and leaves the top half of the field standing. Check the numbers: each harvest chains 32 Cacti, but the field holds 64.',
      'Between row 3 (variant 4) and row 4 (variant 1), neither band’s edge satisfies the chain rule — and the wrap from row 7 back to row 0 fails it too. The two bands must be harvested separately.',
      'After the first `harvest()` you are still at (0,0). Move North 4 times to (0,4) — the bottom row of the top band — and call `harvest()` again. With Cactus Lv 2 each band pays `8 × (1 + 4 + 9 + 16) × 2 = 480`.',
    ],
    goals: [
      'Clear both 32-Cactus bands (two chain harvests, `best_chain` = 32)',
      'Bank 960 Cactus',
      'Leave all 64 tiles empty',
    ],
    spec: { size: 8, ground: SOIL, unlocks: { cactus: 2 }, tiles: CROWN_8x8 },
    evaluate: (e) => [
      statOf(e.state, 'best_chain') >= 32 && statOf(e.state, 'total_harvests') >= 2,
      itemOf(e.state, 'cactus') >= 960 && harvestedOf(e.state, 'cactus') >= 960,
      nonePlanted(e.state),
    ],
    gold: 12,
    silver: 20,
  },
  // 26 ──────────────────────────────────────────────────────────────────────
  {
    id: 'guild-harvest',
    league: 4,
    title: 'Guild Harvest',
    concept: 'polyculture field order',
    summary: 'Run an 8×8 Grass-and-Carrot guild in the right harvest order.',
    objective:
      'Polyculture Lv 2 links every Grass tile to a Carrot neighbour for +60% Hay (3 → 5), while Carrots want a Bush (none here) and pay 3 each. The 8×8 field alternates Grass on even `(x + y)` tiles and Carrot on odd tiles. If you harvest in one blind sweep, many Grass tiles lose their companion before you reach them. Harvest all 32 Grass first (160 Hay), then all 32 Carrots (96 Carrot), within the 60-second shift.',
    starter: `use farm::*;

fn main() {
    // One blind row-major sweep: some Grass loses its Carrot companion too early.
    for _ in 0..8 {
        for _ in 0..8 {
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
    // Pass 1: every Grass tile (even parity) while all Carrot companions live.
    for y in 0..8 {
        for x in 0..8 {
            if (x + y) % 2 == 0 {
                harvest();
            }
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    // Pass 2: now collect every Carrot (odd parity).
    for y in 0..8 {
        for x in 0..8 {
            if (x + y) % 2 != 0 {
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
      'The starter banks 128 Hay instead of 160: any Grass tile harvested after its Carrot companion has already been cut loses the +2 bonus.',
      'Harvest in two passes. Pass 1: visit every tile but call `harvest()` only when `(x + y) % 2 == 0` — those are the Grass tiles. All 32 Carrot companions are still alive, so every Grass pays 3 + 2 = 5 Hay.',
      'Pass 2 visits the tiles again and harvests only the odd-parity Carrots: 32 × 3 = 96 Carrot. Each pass takes 24 simulated seconds (64 moves + 32 harvests), so the whole run fits in the 60-second shift.',
    ],
    goals: [
      'Bank 160 Hay (harvest all 32 Grass beside a living Carrot companion)',
      'Harvest all 32 Carrots (96 Carrot banked)',
    ],
    spec: {
      size: 8,
      ground: SOIL,
      unlocks: { plant: 1, grass: 2, carrots: 2, polyculture: 2 },
      tiles: CHECKER_8x8,
    },
    evaluate: (e) => [
      hayOf(e.state) >= 160 && harvestedOf(e.state, 'hay') >= 160,
      itemOf(e.state, 'carrot') >= 96 && harvestedOf(e.state, 'carrot') >= 96 && statOf(e.state, 'total_harvests') >= 64,
    ],
    gold: 215,
    silver: 275,
  },
  // 27 ──────────────────────────────────────────────────────────────────────
  {
    id: 'maze-architect',
    league: 4,
    title: 'Maze Architect',
    concept: 'u64 bitmask DFS',
    summary: 'Crack an 8×8 hedge maze worth 320 Gold.',
    objective:
      'Maze Lv 2 turns 8 Weird Substance into a dose of 16 that grows an 8×8 hedge maze when used on a Bush. You hold exactly 16 Weird Substance. Search all 64 cells with a depth-first search tracked by a `u64` bitmask (cell index `y * 8 + x`, bit `1u64 << index`), harvest the Treasure for 320 Gold, and leave no Weird Substance behind. The starter opens the maze and guesses the entrance tile.',
    starter: `use farm::*;

fn main() {
    use_item(Item::WeirdSubstance); // opens the 8×8 maze
    harvest(); // the entrance is never the treasure
    println!("gold={}", num_items(Item::Gold));
}
`,
    solution: MAZE_DFS_RUST,
    hints: [
      'An 8×8 maze has 64 cells, so a single `u64` is a perfect visited set: cell `(x, y)` is bit `y * 8 + x` of your mask.',
      'Use the same recursive `explore(seen: &mut u64) -> bool` as Maze Runner: return `true` when `get_entity_type() == Some(Entity::Treasure)`, otherwise try every open direction with `can_move(d)`, mark the new cell before recursing, and step back with the opposite direction when a branch fails.',
      'Call `use_item(Item::WeirdSubstance)` first — it spends all 16 Weird Substance and moves you to the entrance. Once `explore` returns `true`, `harvest()` the Treasure: 8 × 20 × 2 = 320 Gold.',
    ],
    goals: [
      'Solve the 8×8 hedge maze and harvest the Treasure',
      'Bank 320 Gold',
      'Spend the full 16 Weird Substance to open the maze',
    ],
    spec: {
      size: 8,
      ground: SOIL,
      unlocks: { mazes: 2 },
      resources: { weird_substance: 16 },
      tiles: [[0, { plant: 'bush', mature: true }]],
    },
    evaluate: (e) => [
      statOf(e.state, 'mazes_solved') >= 1 && itemOf(e.state, 'weird_substance') === 0,
      itemOf(e.state, 'gold') >= 320 && harvestedOf(e.state, 'gold') >= 320,
      /use_item\s*\(\s*Item::WeirdSubstance\s*\)/.test(e.src),
    ],
    gold: 225,
    silver: 320,
  },
  // 28 ──────────────────────────────────────────────────────────────────────
  {
    id: 'drone-armada',
    league: 4,
    title: 'Drone Armada',
    concept: '8 drones on 16×16',
    summary: 'Command Megafarm Lv 3’s eight drones to sweep a 16×16 field.',
    objective:
      'A 16×16 field holds 256 ripe Grass tiles; Grass Cultivar Lv 1 pays 2 Hay each, so the sweep is worth 512 Hay. Megafarm Lv 3 gives you 8 drones. Give each drone a two-row strip (a `strip(y0)` helper that walks North to its row and sweeps two rows), spawn seven helpers, harvest your own strip and `join()`. Finish within 23 simulated seconds: one drone needs over two minutes, and even four drones miss the deadline.',
    starter: `use farm::*;

fn main() {
    // Starter: one drone grinds through all 16 rows sequentially.
    for _ in 0..16 {
        for _ in 0..16 {
            harvest();
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    println!("hay={}", num_items(Item::Hay));
}
`,
    solution: `use farm::*;

// Walk North to row y0, then sweep two full rows East-to-West wrapping each row.
fn strip(y0: u32) {
    while get_pos_y() != y0 {
        move_dir(Direction::North);
    }
    for _ in 0..2 {
        for _ in 0..16 {
            harvest();
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
}

fn strip_14() {
    strip(14);
}

fn strip_12() {
    strip(12);
}

fn strip_10() {
    strip(10);
}

fn strip_8() {
    strip(8);
}

fn strip_6() {
    strip(6);
}

fn strip_4() {
    strip(4);
}

fn strip_2() {
    strip(2);
}

fn main() {
    // Spawn the farthest strips first so the longest walk starts immediately.
    spawn_drone(strip_14);
    spawn_drone(strip_12);
    spawn_drone(strip_10);
    spawn_drone(strip_8);
    spawn_drone(strip_6);
    spawn_drone(strip_4);
    spawn_drone(strip_2);
    strip(0); // parent: rows 0–1
    join();
    println!("hay={}", num_items(Item::Hay));
}
`,
    hints: [
      'The starter needs 528 actions (about 132 seconds), so the shift ends with the field half cut. Megafarm Lv 3 unlocks 8 drones — one per two-row strip.',
      'Write `fn strip(y0: u32)`: first walk North until `get_pos_y() == y0`, then twice do `for _ in 0..16 { harvest(); move_dir(Direction::East); } move_dir(Direction::North);`. Sixteen East moves wrap back to x = 0, so each row starts at the left edge.',
      '`spawn_drone` needs a no-argument function, so create small wrappers `fn strip_2() { strip(2); }` … `strip_14()`. Spawn the farthest strips first (14, 12, 10, 8, 6, 4, 2), then run `strip(0)` yourself and `join()`.',
    ],
    goals: [
      'Harvest all 256 Grass tiles (512 Hay banked)',
      'Finish within 23 simulated seconds with the eight-drone armada',
      'Sweep the field with strips and `spawn_drone(...)` / `join()`',
    ],
    spec: { size: 16, ground: SOIL, unlocks: { grass: 1, megafarm: 3 }, tiles: GRASS_16x16 },
    evaluate: (e) => [
      harvestedOf(e.state, 'hay') >= 512 && hayOf(e.state) >= 512 && statOf(e.state, 'total_harvests') >= 256,
      e.meta.time_end <= 23,
      /\bspawn_drone\s*\(/.test(e.src) && /\bjoin\s*\(\s*\)/.test(e.src),
    ],
    gold: 605,
    silver: 760,
  },
  // 29 ──────────────────────────────────────────────────────────────────────
  {
    id: 'apple-baron',
    league: 4,
    title: 'Apple Baron',
    concept: 'long-tail routing',
    summary: 'Guide a Lv 2 dinosaur through eight apples without trapping it.',
    objective:
      'Dinosaurs Lv 2 pays 8 Bone per tail segment squared — and charges 8 Cactus for every apple. You hold 64 Cactus, exactly enough for 8 apples. Put on `Hat::Dinosaur`, steer to each apple reported by `locate_apple()` while avoiding your own growing tail, eat 8 apples, then switch to `Hat::Straw` to cash out 8² × 2 = 128 Bone. The starter just eats the starting apple.',
    starter: `use farm::*;

fn main() {
    change_hat(Hat::Dinosaur);
    move_dir(Direction::East); // eats the starting apple: tail length 1
    change_hat(Hat::Straw); // 1² × 2 = 2 Bone
    println!("bones={}", num_items(Item::Bone));
}
`,
    solution: DINO_CRAWL_RUST.replace('TRIAL_APPLES', '10'),
    hints: [
      'Each apple costs 8 Cactus and you have 64: eight apples grow the tail to 8 segments, worth 8² × 2 = 128 Bone when you put the Straw hat back on.',
      'Use the `crawl(tx, ty)` pattern from Apple Runner: move horizontally toward the apple first, then vertically, checking `can_move(dir)` before each step so you never bite your own tail. If the preferred step is blocked, try the other axis.',
      'After the eighth apple there is no Cactus left to spawn a ninth, so `locate_apple()` returns `None` and the loop ends. Call `change_hat(Hat::Straw)` to bank 128 Bone.',
    ],
    goals: [
      'Eat 8 apples to grow the tail to 8 segments',
      'Cash out with `change_hat(Hat::Straw)` for 128 Bone',
    ],
    spec: {
      size: 8,
      ground: SOIL,
      unlocks: { dinosaurs: 2 },
      resources: { cactus: 64 },
    },
    evaluate: (e) => [
      statOf(e.state, 'longest_tail') >= 8,
      itemOf(e.state, 'bone') >= 128 && statOf(e.state, 'bones_earned') >= 128,
    ],
    gold: 86,
    silver: 110,
  },
  // 30 ──────────────────────────────────────────────────────────────────────
  {
    id: 'cactus-master',
    league: 4,
    title: 'Cactus Master',
    concept: 'full-field sort',
    summary: 'Sort a badly scrambled 4×4 Cactus field in just two passes per direction.',
    objective:
      'This 4×4 field is more tangled than Cactus Sort: harvesting at once chains 15 Cacti and leaves one behind. Use `measure()`, `measure_dir()` and `swap()` to bubble-sort rows (West→East) and columns (South→North), repeating until a full round makes no swaps, then harvest the sorted field in one 16-Cactus chain for 374 Cactus.',
    starter: `use farm::*;

fn main() {
    // Harvests before sorting: 15 of 16 Cacti chain, one is stranded.
    harvest();
    println!("cactus={}", num_items(Item::Cactus));
}
`,
    solution: BUBBLE_SORT_RUST,
    hints: [
      'The starter banks almost everything but fails the chain goal: one Cactus is left standing. The field needs sorting on both axes.',
      'Reuse the Bubble Sort recipe: a row pass checks `measure() > measure_dir(Direction::East)` at x = 0, 1, 2 and swaps when needed, then moves East once more to wrap back to x = 0 and North to the next row. The column pass does the same with `Direction::North` and ends each column with an extra North move plus one East.',
      'Wrap both passes in `loop { let mut changed = false; … if !changed { break; } }`. Once a full round makes no swaps, the rows and columns are ascending, the Cacti form one connected chain, and a single `harvest()` clears the board.',
    ],
    goals: [
      'Repair the field with `measure` + `measure_dir` + `swap`',
      'Sort it so one harvest chains all 16 Cacti (`best_chain` = 16)',
      'Bank all 374 Cactus and clear the field',
    ],
    spec: {
      size: 4,
      ground: SOIL,
      unlocks: { cactus: 1, speed: 1 },
      tiles: cactusTiles([5, 4, 2, 3, 3, 3, 4, 4, 2, 1, 6, 7, 5, 5, 7, 9]),
    },
    evaluate: (e) => [
      statOf(e.state, 'best_chain') >= 16 && statOf(e.state, 'total_harvests') >= 1,
      itemOf(e.state, 'cactus') >= 374 && harvestedOf(e.state, 'cactus') >= 374,
      nonePlanted(e.state) && countMatches(e.src, /\bswap\s*\(/) >= 2,
    ],
    gold: 295,
    silver: 375,
  },
  // 31 ──────────────────────────────────────────────────────────────────────
  {
    id: 'frontier-16',
    league: 4,
    title: 'Frontier 16×16',
    concept: 'expansion + quadrants',
    summary: 'Expand to 16×16 and harvest 1,024 Hay with four drones.',
    objective:
      'Your 2×2 plot holds exactly the price of Land Expansion Lv 4: 260 Wood, 180 Carrot and 70 Pumpkin. Unlock the expansion to grow the farm to 16×16, then harvest the fresh wild Grass with a four-drone squad. Each drone owns one 8×8 quadrant: walk to its corner, wait for the crop to ripen, then sweep with nested loops. Grass Cultivar Lv 3 pays 4 Hay per tile, so the full field is 1,024 Hay. Finish within 46 simulated seconds.',
    starter: `use farm::*;

fn main() {
    unlock(Unlock::Expand); // grows to 16×16
    while !can_harvest() {
    }
    // Starter only cuts the bottom row of the new field.
    for _ in 0..16 {
        harvest();
        move_dir(Direction::East);
    }
    println!("hay={}", num_items(Item::Hay));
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

// Harvest the 8×8 quadrant whose bottom-left corner is (x0, y0).
fn quad(x0: u32, y0: u32) {
    go_to(x0, y0);
    while !can_harvest() {
    }
    for _ in 0..8 {
        for _ in 0..8 {
            harvest();
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
}

fn quad_se() {
    quad(8, 0);
}

fn quad_nw() {
    quad(0, 8);
}

fn quad_ne() {
    quad(8, 8);
}

fn main() {
    unlock(Unlock::Expand); // 260 Wood + 180 Carrot + 70 Pumpkin → 16×16
    spawn_drone(quad_se);
    spawn_drone(quad_nw);
    spawn_drone(quad_ne);
    quad(0, 0); // parent takes the bottom-left quadrant
    join();
    println!("hay={}", num_items(Item::Hay));
}
`,
    hints: [
      'Paying for the expansion leaves the silo empty, and the new 16×16 field starts as young wild Grass. One drone needs about 2 minutes for 256 tiles, so use Megafarm Lv 2’s four drones.',
      'Write `fn quad(x0: u32, y0: u32)`: `go_to(x0, y0)`, `while !can_harvest() {}`, then 8 rows of `for _ in 0..8 { harvest(); move_dir(Direction::East); } move_dir(Direction::North);`. Eight East moves in a row wrap back to the quadrant’s left column.',
      'Add no-argument wrappers for the three helper quadrants — `(8,0)`, `(0,8)` and `(8,8)` — spawn them first, then run `quad(0, 0)` yourself and `join()`. The whole field is 256 × 4 = 1,024 Hay.',
    ],
    goals: [
      'Unlock Land Expansion Lv 4 (field grows to 16×16)',
      'Harvest all 256 fresh Grass tiles (1,024 Hay banked)',
      'Finish within 46 simulated seconds with the four-drone squad',
    ],
    spec: {
      size: 2,
      ground: 'grassland',
      bare: -30,
      unlocks: { plant: 1, grass: 3, expand: 3, megafarm: 2 },
      resources: { wood: 260, carrot: 180, pumpkin: 70 },
    },
    evaluate: (e) => [
      (e.state.unlocks.expand ?? 0) >= 4 && e.state.size === 16,
      hayOf(e.state) >= 1024 && harvestedOf(e.state, 'hay') >= 1024 && statOf(e.state, 'total_harvests') >= 256,
      e.meta.time_end <= 46,
    ],
    gold: 610,
    silver: 740,
  },
  // 32 ──────────────────────────────────────────────────────────────────────
  {
    id: 'solar-guild',
    league: 4,
    title: 'Solar Guild Finale',
    concept: 'petal timing + companions',
    summary: 'Orchestrate 32 royal Sunflowers and their Carrot companions for 1,240 Power.',
    objective:
      'All 32 Sunflowers on the even `(x + y)` tiles are 15-petal blooms with a living Carrot companion on an odd tile; all 32 odd tiles hold mature Carrots. A Sunflower pays ×5 when harvested while 10 or more Sunflowers still stand and its petals equal the field maximum (15) — and Carrots give it +60% companion Power while they live. Harvest all 32 Sunflowers first: the first 23 pay (6 + 4) × 5 = 50 Power, the last 9 pay 10 each — 1,240 Power. Then harvest the 32 Carrots for 96 Carrot. The starter cuts everything in one blind sweep.',
    starter: `use farm::*;

fn main() {
    // Blind row-major sweep: Carrots fall early, breaking companions and the bloom timing.
    for _ in 0..8 {
        for _ in 0..8 {
            harvest();
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    println!("power={} carrot={}", num_items(Item::Power), num_items(Item::Carrot));
}
`,
    solution: `use farm::*;

fn main() {
    // Pass 1: Sunflowers only (even parity) — every Carrot companion stays alive.
    for y in 0..8 {
        for x in 0..8 {
            if (x + y) % 2 == 0 {
                harvest();
            }
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    // Pass 2: collect all 32 Carrots (odd parity).
    for y in 0..8 {
        for x in 0..8 {
            if (x + y) % 2 != 0 {
                harvest();
            }
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    println!("power={} carrot={}", num_items(Item::Power), num_items(Item::Carrot));
}
`,
    hints: [
      'The starter harvests Carrots right in the middle of the Sunflowers: Sunflowers lose their +4 companion bonus and fall below 10 standing far too early. Two separate passes fix both problems.',
      'Pass 1 harvests only even-parity tiles — the 32 Sunflowers — while all 32 Carrot companions are alive. Every Sunflower has 15 petals, so every harvest is a maximum-petal bloom.',
      'The ×5 Solar Bloom applies while at least 10 Sunflowers still stand (counting the one being harvested), so the first 23 harvests pay (6 + 4) × 5 = 50 and the last 9 pay 10: 23 × 50 + 9 × 10 = 1,240 Power. Pass 2 harvests the odd-parity Carrots: 32 × 3 = 96 Carrot.',
    ],
    goals: [
      'Harvest all 32 Sunflowers while keeping their Carrot companions alive',
      'Harvest all 32 Carrots (96 Carrot banked)',
      'Bank at least 1,240 Power and clear the field',
    ],
    spec: {
      size: 8,
      ground: SOIL,
      unlocks: { plant: 1, sunflowers: 2, carrots: 2, polyculture: 2 },
      tiles: SOLAR_8x8,
    },
    evaluate: (e) => [
      itemOf(e.state, 'power') >= 1240 && harvestedOf(e.state, 'power') >= 1240,
      itemOf(e.state, 'carrot') >= 96 && harvestedOf(e.state, 'carrot') >= 96 && statOf(e.state, 'total_harvests') >= 64,
      nonePlanted(e.state),
    ],
    gold: 215,
    silver: 275,
  },
];
