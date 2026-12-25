/**
 * Rust Trail Academy — Chapters 3–4 (Branching & Sensing, Types & Functions),
 * lessons 11–22.
 */

import type { LessonSeed } from './academyShared';
import {
  finalPos,
  hayOf,
  itemOf,
  plantAt,
  sameLines,
  srcMatches,
  statOf,
  tileAt,
} from './academyShared';

export const LESSONS_BRANCHING_AND_TYPES: LessonSeed[] = [
  // -------------------------------------------------------------------------
  // Chapter 3 — Branching & Sensing
  // -------------------------------------------------------------------------
  {
    id: 'if-harvest',
    chapter: 3,
    title: 'If It’s Ripe',
    xp: 120,
    minutes: 6,
    concept: 'if',
    summary: 'Let a condition decide which tiles to harvest, till and replant.',
    objective:
      'Walk the 4 tiles of the top row. Two hold ripe Grass and two are empty Soil. Use `if can_harvest()` so only ripe tiles are harvested, tilled and replanted, then print `hay=2`.',
    starter: `use farm::*;

fn main() {
    for _ in 0..4 {
        harvest();
        till();
        plant(Entity::Grass);
        move_dir(Direction::East);
    }
    println!("hay={}", num_items(Item::Hay));
}
`,
    solution: `use farm::*;

fn main() {
    for _ in 0..4 {
        if can_harvest() {
            harvest();
            till();
            plant(Entity::Grass);
        }
        move_dir(Direction::East);
    }
    println!("hay={}", num_items(Item::Hay));
}
`,
    hints: [
      'The starter works every tile blindly: it tills and plants the two empty Soil beds as well.',
      'can_harvest() is true only where a ripe crop is standing. Wrap the three actions in if can_harvest() { ... }.',
      'Keep move_dir(Direction::East) outside the if so the drone always steps to the next tile.',
    ],
    goals: [
      'Prints `hay=2`',
      'Harvests only the 2 ripe grasses',
      'Tills and replants exactly the 2 ripe tiles',
      'Leaves the 2 empty Soil tiles untouched',
      'Guards the work with `if can_harvest()`',
    ],
    spec: {
      size: 4,
      ground: 'soil',
      unlocks: { plant: 1 },
      tiles: [
        [0, { ground: 'grassland', plant: 'grass', mature: true }],
        [1, { ground: 'soil' }],
        [2, { ground: 'grassland', plant: 'grass', mature: true }],
        [3, { ground: 'soil' }],
      ],
    },
    evaluate: (e) => [
      sameLines(e.lines, ['hay=2']),
      hayOf(e.state) === 2 && statOf(e.state, 'total_harvests') === 2,
      statOf(e.state, 'tills') === 2 && statOf(e.state, 'plants_planted') === 2,
      plantAt(e.state, 1, 0) === null &&
        plantAt(e.state, 3, 0) === null &&
        tileAt(e.state, 1, 0).ground === 'soil' &&
        tileAt(e.state, 3, 0).ground === 'soil',
      srcMatches(e.src, /\bif\s+can_harvest\s*\(\s*\)/),
    ],
  },
  {
    id: 'if-else-ground',
    chapter: 3,
    title: 'Ground Truth',
    xp: 120,
    minutes: 6,
    concept: 'if / else',
    summary: 'Read the ground type and print a different word for each kind.',
    objective:
      'Walk the 2×2 plot and print one line per tile: `grassland` on Grassland and `soil` on Soil, in walking order. The plot holds Grassland, Soil, Soil, Grassland — so print `grassland`, `soil`, `soil`, `grassland`.',
    starter: `use farm::*;

fn main() {
    for _ in 0..2 {
        for _ in 0..2 {
            println!("grassland");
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
            if get_ground_type() == Ground::Grassland {
                println!("grassland");
            } else {
                println!("soil");
            }
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
}
`,
    hints: [
      'get_ground_type() returns Ground::Grassland or Ground::Soil.',
      'An if / else expression can choose between two println! calls.',
      'The nested loop walks East across each row, then North to the next row: (0,0), (1,0), (0,1), (1,1).',
    ],
    goals: [
      'Prints `grassland`, `soil`, `soil`, `grassland` in order',
      'Reads the ground with `get_ground_type()`',
      'Branches with both `if` and `else`',
      'Walks the whole 2×2 plot',
    ],
    spec: {
      size: 2,
      ground: 'grassland',
      tiles: [
        [0, { ground: 'grassland' }],
        [1, { ground: 'soil' }],
        [2, { ground: 'soil' }],
        [3, { ground: 'grassland' }],
      ],
    },
    evaluate: (e) => [
      sameLines(e.lines, ['grassland', 'soil', 'soil', 'grassland']),
      srcMatches(e.src, /get_ground_type\s*\(\s*\)/),
      srcMatches(e.src, /\bif\b/) && srcMatches(e.src, /\belse\b/),
      statOf(e.state, 'moves') >= 4,
    ],
  },
  {
    id: 'and-logic',
    chapter: 3,
    title: 'And Logic',
    xp: 130,
    minutes: 7,
    concept: '&&',
    summary: 'Harvest only ripe crops that are also standing on Grassland.',
    objective:
      'The 2×2 plot has ripe grass on Grassland at (0,0) and (1,1), ripe grass on Soil at (1,0), and an empty Grassland tile at (0,1). Harvest only when the crop is ripe AND the ground is Grassland, count the harvests, and print `count=2 hay=2`.',
    starter: `use farm::*;

fn main() {
    let mut count = 0;
    for _ in 0..2 {
        for _ in 0..2 {
            if can_harvest() {
                harvest();
                count += 1;
            }
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    println!("count={} hay={}", count, num_items(Item::Hay));
}
`,
    solution: `use farm::*;

fn main() {
    let mut count = 0;
    for _ in 0..2 {
        for _ in 0..2 {
            if can_harvest() && get_ground_type() == Ground::Grassland {
                harvest();
                count += 1;
            }
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    println!("count={} hay={}", count, num_items(Item::Hay));
}
`,
    hints: [
      'The starter harvests 3 crops because it ignores the ground under the crop.',
      'Combine two conditions with &&: both sides must be true for the block to run.',
      'if can_harvest() && get_ground_type() == Ground::Grassland skips the ripe crop on Soil at (1, 0).',
    ],
    goals: [
      'Prints `count=2 hay=2`',
      'Harvests exactly 2 Hay',
      'Leaves the ripe grass on Soil at (1, 0) unharvested',
      'Combines conditions with `&&`',
    ],
    spec: {
      size: 2,
      tiles: [
        [0, { ground: 'grassland', plant: 'grass', mature: true }],
        [1, { ground: 'soil', plant: 'grass', mature: true }],
        [2, { ground: 'grassland' }],
        [3, { ground: 'grassland', plant: 'grass', mature: true }],
      ],
    },
    evaluate: (e) => [
      sameLines(e.lines, ['count=2 hay=2']),
      hayOf(e.state) === 2 && statOf(e.state, 'total_harvests') === 2,
      plantAt(e.state, 1, 0) === 'grass',
      srcMatches(e.src, /&&/),
    ],
  },
  {
    id: 'else-if-appraiser',
    chapter: 3,
    title: 'Crop Appraiser',
    xp: 130,
    minutes: 8,
    concept: 'else if',
    summary: 'Classify four tiles as grass, root, empty, or still growing.',
    objective:
      'Walk the 4 tiles of the top row and print one label each: `grass` for ripe Grass, `root` for a ripe Carrot, `empty` for no crop, and `growing` for a crop that is not ready to harvest yet. The row holds ripe grass, ripe carrot, empty Soil, and unripe grass — print `grass`, `root`, `empty`, `growing`.',
    starter: `use farm::*;

fn main() {
    for _ in 0..4 {
        match get_entity_type() {
            Some(Entity::Grass) => println!("grass"),
            Some(Entity::Carrot) => println!("root"),
            None => println!("empty"),
            _ => println!("other"),
        }
        move_dir(Direction::East);
    }
}
`,
    solution: `use farm::*;

fn main() {
    for _ in 0..4 {
        let entity = get_entity_type();
        if entity.is_none() {
            println!("empty");
        } else if !can_harvest() {
            println!("growing");
        } else if entity == Some(Entity::Grass) {
            println!("grass");
        } else if entity == Some(Entity::Carrot) {
            println!("root");
        } else {
            println!("unknown");
        }
        move_dir(Direction::East);
    }
}
`,
    hints: [
      'The starter only looks at the entity type, so the unripe grass at x=3 prints grass instead of growing.',
      'Check the special cases first: is there no crop at all (is_none)? Then, is it not harvestable yet (!can_harvest())?',
      'An if / else if / else chain lets you test conditions in order; can_harvest() separates ripe crops from growing ones.',
    ],
    goals: [
      'Prints `grass`, `root`, `empty`, `growing` in order',
      'Separates ripe crops from growing ones with `can_harvest()`',
      'Uses an `else if` chain with a final `else`',
      'Reads the crop with `get_entity_type()`',
    ],
    spec: {
      size: 4,
      ground: 'soil',
      tiles: [
        [0, { ground: 'grassland', plant: 'grass', mature: true }],
        [1, { ground: 'soil', plant: 'carrot', mature: true }],
        [2, { ground: 'soil' }],
        [3, { ground: 'grassland', plant: 'grass', growth: 0, water: 0 }],
      ],
    },
    evaluate: (e) => [
      sameLines(e.lines, ['grass', 'root', 'empty', 'growing']),
      srcMatches(e.src, /can_harvest\s*\(\s*\)/),
      srcMatches(e.src, /\belse\s+if\b/) && srcMatches(e.src, /\belse\b/),
      srcMatches(e.src, /get_entity_type\s*\(\s*\)/),
    ],
  },
  {
    id: 'match-entity',
    chapter: 3,
    title: 'Match the Harvest',
    xp: 140,
    minutes: 8,
    concept: 'match',
    summary: 'Use match on Option<Entity> to harvest grass, trees, and carrots by kind.',
    objective:
      'The top row holds ripe Grass, Tree, Carrot, and an empty Soil tile. Use `match` on `get_entity_type()`: harvest Grass and print `cut`, harvest Tree and print `chop`, harvest Carrot and print `pick`, and print `leave` for anything else.',
    starter: `use farm::*;

fn main() {
    for _ in 0..4 {
        if get_entity_type() == Some(Entity::Grass) {
            harvest();
            println!("cut");
        } else if get_entity_type() == Some(Entity::Tree) {
            harvest();
            println!("chop");
        } else {
            println!("leave");
        }
        move_dir(Direction::East);
    }
}
`,
    solution: `use farm::*;

fn main() {
    for _ in 0..4 {
        match get_entity_type() {
            Some(Entity::Grass) => {
                harvest();
                println!("cut");
            }
            Some(Entity::Tree) => {
                harvest();
                println!("chop");
            }
            Some(Entity::Carrot) => {
                harvest();
                println!("pick");
            }
            _ => println!("leave"),
        }
        move_dir(Direction::East);
    }
}
`,
    hints: [
      'The starter forgets Carrot entirely, so the carrot tile falls through to leave.',
      'match get_entity_type() gives you Option<Entity>: match Some(Entity::Grass), Some(Entity::Tree), Some(Entity::Carrot), and use _ for everything else.',
      'Each arm returns a value or runs a block; the wildcard _ catches the empty tile.',
      'Trees give 2 Wood and Carrots give 1 Carrot at the base research level.',
    ],
    goals: [
      'Prints `cut`, `chop`, `pick`, `leave` in order',
      'Harvests the grass, tree, and carrot for 1 Hay, 2 Wood, and 1 Carrot',
      'Uses `match` with arms for `Some(Entity::Tree)` and `Some(Entity::Carrot)`',
    ],
    spec: {
      size: 4,
      ground: 'soil',
      tiles: [
        [0, { ground: 'grassland', plant: 'grass', mature: true }],
        [1, { ground: 'grassland', plant: 'tree', mature: true }],
        [2, { ground: 'soil', plant: 'carrot', mature: true }],
        [3, { ground: 'soil' }],
      ],
    },
    evaluate: (e) => [
      sameLines(e.lines, ['cut', 'chop', 'pick', 'leave']),
      hayOf(e.state) === 1 &&
        itemOf(e.state, 'wood') === 2 &&
        itemOf(e.state, 'carrot') === 1 &&
        statOf(e.state, 'total_harvests') === 3,
      srcMatches(e.src, /\bmatch\b/) &&
        srcMatches(e.src, /Some\s*\(\s*Entity::Tree\s*\)/) &&
        srcMatches(e.src, /Some\s*\(\s*Entity::Carrot\s*\)/),
    ],
  },
  {
    id: 'break-water',
    chapter: 3,
    title: 'Break for Water',
    xp: 150,
    minutes: 6,
    concept: 'loop / break',
    summary: 'Stop walking as soon as the soil gets too dry.',
    objective:
      'The top row has soil moisture 0.9, 0.7, 0.4, and 0.2 at x=0..3. Walk East with a `loop`, and as soon as `get_water()` drops below 0.5, print `dry at x=2` and stop with `break`.',
    starter: `use farm::*;

fn main() {
    for _ in 0..4 {
        if get_water() < 0.5 {
            println!("dry at x={}", get_pos_x());
        }
        move_dir(Direction::East);
    }
}
`,
    solution: `use farm::*;

fn main() {
    loop {
        if get_water() < 0.5 {
            println!("dry at x={}", get_pos_x());
            break;
        }
        move_dir(Direction::East);
    }
}
`,
    hints: [
      'The starter prints both dry tiles (x=2 and x=3) and keeps walking until it wraps to x=0.',
      'loop { ... } repeats forever until something inside it breaks out.',
      'Put break right after the println! inside the if, so the drone stops at x=2 and never visits x=3.',
      'Water values: x=0 is 0.9, x=1 is 0.7, x=2 is 0.4, x=3 is 0.2.',
    ],
    goals: [
      'Prints exactly `dry at x=2`',
      'Stops the loop with `break`',
      'Ends the program at x=2, y=0',
      'Reads moisture with `get_water()`',
    ],
    spec: {
      size: 4,
      tiles: [
        [0, { water: 0.9 }],
        [1, { water: 0.7 }],
        [2, { water: 0.4 }],
        [3, { water: 0.2 }],
      ],
    },
    evaluate: (e) => {
      const end = finalPos(e.res);
      return [
        sameLines(e.lines, ['dry at x=2']),
        srcMatches(e.src, /\bbreak\b/),
        end.x === 2 && end.y === 0,
        srcMatches(e.src, /get_water\s*\(\s*\)/),
      ];
    },
  },

  // -------------------------------------------------------------------------
  // Chapter 4 — Types & Functions
  // -------------------------------------------------------------------------
  {
    id: 'typed-arithmetic',
    chapter: 4,
    title: 'Typed Arithmetic',
    xp: 150,
    minutes: 6,
    concept: 'as f64',
    summary: 'Fix Rust’s strict number types by casting u64 into f64.',
    objective:
      'The silo holds 12 Hay and the price is 2.5 per bale. The starter fails to compile because Rust will not multiply a `u64` by an `f64`. Cast the Hay to `f64` so the program prints `total=30.0`.',
    starter: `use farm::*;

fn main() {
    let hay = num_items(Item::Hay);
    let price = 2.5;
    let total = hay * price;
    println!("total={:.1}", total);
}
`,
    solution: `use farm::*;

fn main() {
    let hay = num_items(Item::Hay);
    let price = 2.5;
    let total: f64 = hay as f64 * price;
    println!("total={:.1}", total);
}
`,
    hints: [
      'Read the compiler error: E0277 says u64 cannot be multiplied by {float}. Rust never converts number types silently.',
      'The as keyword casts a value: hay as f64 turns the u64 count into a floating-point number.',
      'let total: f64 = hay as f64 * price; then {:.1} formats 30.0 with one decimal place.',
    ],
    goals: [
      'Prints `total=30.0`',
      'Casts the Hay count with `as f64`',
      'Reads Hay with `num_items(Item::Hay)` without spending it',
    ],
    spec: { size: 1, resources: { hay: 12 } },
    evaluate: (e) => [
      sameLines(e.lines, ['total=30.0']),
      srcMatches(e.src, /\bas\s+f64\b/),
      srcMatches(e.src, /num_items\s*\(\s*Item::Hay\s*\)/) && hayOf(e.state) === 12,
    ],
  },
  {
    id: 'fn-greet',
    chapter: 4,
    title: 'Greet Function',
    xp: 150,
    minutes: 7,
    concept: 'fn &str',
    summary: 'Move repeated printing into a reusable function that takes text.',
    objective:
      'Print `Hello, Rust!` and `Hello, Farmer!`. The starter prints both directly — refactor it so the greetings come from calling a helper `fn greet(name: &str)` twice.',
    starter: `use farm::*;

fn main() {
    println!("Hello, Rust!");
    println!("Hello, Farmer!");
}
`,
    solution: `use farm::*;

fn greet(name: &str) {
    println!("Hello, {}!", name);
}

fn main() {
    greet("Rust");
    greet("Farmer");
}
`,
    hints: [
      'A function that borrows text takes a &str parameter: fn greet(name: &str) { ... }.',
      'Inside greet, use the parameter in the format string: println!("Hello, {}!", name);',
      'Call greet("Rust"); and greet("Farmer"); from main. The lesson checks that greet is both declared and called.',
    ],
    goals: [
      'Prints `Hello, Rust!` then `Hello, Farmer!`',
      'Declares `fn greet(name: &str)`',
      'Calls `greet` at least twice',
    ],
    spec: { size: 1 },
    evaluate: (e) => [
      sameLines(e.lines, ['Hello, Rust!', 'Hello, Farmer!']),
      srcMatches(e.src, /\bfn\s+greet\s*\(\s*\w+\s*:\s*&str\s*\)/),
      (e.src.match(/\bgreet\s*\(/g) ?? []).length >= 3,
    ],
  },
  {
    id: 'fn-harvest-if-ready',
    chapter: 4,
    title: 'Harvest Helper',
    xp: 170,
    minutes: 8,
    concept: '-> bool',
    summary: 'Write a function that returns whether it actually harvested a crop.',
    objective:
      'One grass tile at (0,0) is still unripe; the other three are ripe. Fix `harvest_if_ready` so it returns `true` only when it really harvests, then count the successful harvests and print `harvested=3`.',
    starter: `use farm::*;

fn harvest_if_ready() {
    if can_harvest() {
        harvest();
    }
}

fn main() {
    let mut harvested = 0;
    for _ in 0..2 {
        for _ in 0..2 {
            harvest_if_ready();
            harvested += 1;
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    println!("harvested={}", harvested);
}
`,
    solution: `use farm::*;

fn harvest_if_ready() -> bool {
    if can_harvest() {
        harvest();
        true
    } else {
        false
    }
}

fn main() {
    let mut harvested = 0;
    for _ in 0..2 {
        for _ in 0..2 {
            if harvest_if_ready() {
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
      'The starter counts every tile it visits, even the unripe one, because harvest_if_ready returns nothing.',
      'Give the function a return type: fn harvest_if_ready() -> bool.',
      'The last expression of a block is its value: true after harvest() and false in the else branch. Then only increment when if harvest_if_ready() is true.',
    ],
    goals: [
      'Prints `harvested=3`',
      'Harvests 3 Hay from the ripe tiles',
      'Declares `fn harvest_if_ready() -> bool`',
      'Leaves the unharvested tile intact',
    ],
    spec: {
      size: 2,
      tiles: [
        [0, { plant: 'grass', growth: 0.25 }],
        [1, { plant: 'grass', mature: true }],
        [2, { plant: 'grass', mature: true }],
        [3, { plant: 'grass', mature: true }],
      ],
    },
    evaluate: (e) => [
      sameLines(e.lines, ['harvested=3']),
      hayOf(e.state) === 3 && statOf(e.state, 'total_harvests') === 3,
      srcMatches(e.src, /\bfn\s+harvest_if_ready\s*\(\s*\)\s*->\s*bool\b/),
      plantAt(e.state, 0, 0) === 'grass',
    ],
  },
  {
    id: 'fn-silo-value',
    chapter: 4,
    title: 'Silo Value',
    xp: 150,
    minutes: 6,
    concept: 'fn params',
    summary: 'Pass values into a function and return a computed result.',
    objective:
      'The starter adds instead of multiplying, so it prints `total=19`. Change `silo_value(hay, price)` so it multiplies its two `u64` parameters and prints `total=30` for the two calls.',
    starter: `use farm::*;

fn silo_value(hay: u64, price: u64) -> u64 {
    hay + price
}

fn main() {
    let total = silo_value(12, 2) + silo_value(3, 2);
    println!("total={}", total);
}
`,
    solution: `use farm::*;

fn silo_value(hay: u64, price: u64) -> u64 {
    hay * price
}

fn main() {
    let total = silo_value(12, 2) + silo_value(3, 2);
    println!("total={}", total);
}
`,
    hints: [
      'silo_value(12, 2) should be 24 and silo_value(3, 2) should be 6, adding up to 30.',
      'Replace the + operator with * in the function body.',
      'No semicolon after hay * price: the expression is the function’s return value.',
    ],
    goals: [
      'Prints `total=30`',
      'Declares `fn silo_value(hay: u64, price: u64) -> u64`',
      'Multiplies the two parameters and returns the product',
    ],
    spec: { size: 1 },
    evaluate: (e) => [
      sameLines(e.lines, ['total=30']),
      srcMatches(e.src, /\bfn\s+silo_value\s*\(\s*hay\s*:\s*u64\s*,\s*price\s*:\s*u64\s*\)\s*->\s*u64\b/),
      srcMatches(e.src, /(\bhay\s*\*\s*price\b|\bprice\s*\*\s*hay\b)/),
    ],
  },
  {
    id: 'tuple-field-info',
    chapter: 4,
    title: 'Tuple Field Info',
    xp: 160,
    minutes: 7,
    concept: 'tuples',
    summary: 'Return two values at once and unpack them with a tuple pattern.',
    objective:
      'Fix `field_info(size)` so it returns `(side, side * side)` instead of `(side, side + side)`. Then the loop prints `4x4 has 16 tiles` and `8x8 has 64 tiles`.',
    starter: `use farm::*;

fn field_info(size: u32) -> (u32, u32) {
    (size, size + size)
}

fn main() {
    for size in [get_world_size(), 8] {
        let (side, tiles) = field_info(size);
        println!("{}x{} has {} tiles", side, side, tiles);
    }
}
`,
    solution: `use farm::*;

fn field_info(size: u32) -> (u32, u32) {
    (size, size * size)
}

fn main() {
    for size in [get_world_size(), 8] {
        let (side, tiles) = field_info(size);
        println!("{}x{} has {} tiles", side, side, tiles);
    }
}
`,
    hints: [
      'A tuple groups values of different or repeated types: (u32, u32) is a pair of u32 values.',
      'The number of tiles on a square field is size * size: 4 → 16 and 8 → 64.',
      'let (side, tiles) = field_info(size); destructures the returned tuple into two bindings.',
    ],
    goals: [
      'Prints `4x4 has 16 tiles` then `8x8 has 64 tiles`',
      'Returns a tuple with signature `-> (u32, u32)`',
      'Destructures the tuple with `let (side, tiles) = ...`',
      'Reads the live field size with `get_world_size()`',
    ],
    spec: { size: 4 },
    evaluate: (e) => [
      sameLines(e.lines, ['4x4 has 16 tiles', '8x8 has 64 tiles']),
      srcMatches(e.src, /->\s*\(\s*u32\s*,\s*u32\s*\)/),
      srcMatches(e.src, /\blet\s*\(\s*\w+\s*,\s*\w+\s*\)\s*=/),
      srcMatches(e.src, /get_world_size\s*\(\s*\)/),
    ],
  },
  {
    id: 'triangular',
    chapter: 4,
    title: 'Triangular Numbers',
    xp: 180,
    minutes: 8,
    concept: 'ranges + fns',
    summary: 'Sum 1 through n inside a function — and catch the off-by-one.',
    objective:
      'The starter sums `1..n`, so T(10) is 45 and T(100) is 4950. Fix `triangular(n)` to include `n` and print `T(10) = 55` and `T(100) = 5050`.',
    starter: `use farm::*;

fn triangular(n: u64) -> u64 {
    let mut sum = 0;
    for i in 1..n {
        sum += i;
    }
    sum
}

fn main() {
    println!("T(10) = {}", triangular(10));
    println!("T(100) = {}", triangular(100));
}
`,
    solution: `use farm::*;

fn triangular(n: u64) -> u64 {
    let mut sum = 0;
    for i in 1..=n {
        sum += i;
    }
    sum
}

fn main() {
    println!("T(10) = {}", triangular(10));
    println!("T(100) = {}", triangular(100));
}
`,
    hints: [
      'The triangular number T(n) is 1 + 2 + ... + n. The loop currently stops one short of n.',
      'Use an inclusive range: for i in 1..=n.',
      'With 1..=10 the sum is 55; with 1..=100 it is 5050.',
    ],
    goals: [
      'Prints `T(10) = 55` and `T(100) = 5050`',
      'Declares `fn triangular(n: u64) -> u64`',
      'Uses an inclusive range `1..=n`',
    ],
    spec: { size: 1 },
    evaluate: (e) => [
      sameLines(e.lines, ['T(10) = 55', 'T(100) = 5050']),
      srcMatches(e.src, /\bfn\s+triangular\s*\(\s*n\s*:\s*u64\s*\)\s*->\s*u64\b/),
      srcMatches(e.src, /1\s*\.\.=\s*n/),
    ],
  },
];
