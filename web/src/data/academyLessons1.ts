/**
 * Rust Trail Academy — Chapters 1–2 (Getting Started, Loops), lessons 1–10.
 */

import type { LessonSeed } from './academyShared';
import {
  finalPos,
  hayOf,
  sameLines,
  srcMatches,
  statOf,
} from './academyShared';

export const LESSONS_GETTING_STARTED_AND_LOOPS: LessonSeed[] = [
  // -------------------------------------------------------------------------
  // Chapter 1 — Getting Started
  // -------------------------------------------------------------------------
  {
    id: 'hello-farm',
    chapter: 1,
    title: 'Hello, Farm!',
    xp: 50,
    minutes: 3,
    concept: 'println!',
    summary: 'Run your first real Rust program on the farm and print a greeting.',
    objective:
      'Print exactly `Hello, Farm!` so your drone sends its first message home. Every lesson compiles real Rust with rustc and runs on a training plot.',
    starter: `use farm::*;

fn main() {
    // TODO: print "Hello, Farm!" with println!
}
`,
    solution: `use farm::*;

fn main() {
    println!("Hello, Farm!");
}
`,
    hints: [
      'Rust prints a line with the println! macro — the exclamation mark is part of its name.',
      'Put the text in double quotes and end the statement with a semicolon: println!("Hello, Farm!");',
      'Press Run lesson (or Ctrl/Cmd + Enter) to compile and run it on the training plot.',
    ],
    goals: [
      'Prints exactly `Hello, Farm!`',
      'Uses the `println!` macro in your code',
    ],
    spec: { size: 1 },
    evaluate: (e) => [sameLines(e.lines, ['Hello, Farm!']), srcMatches(e.src, /\bprintln\s*!/)],
  },
  {
    id: 'first-move',
    chapter: 1,
    title: 'First Move',
    xp: 50,
    minutes: 4,
    concept: 'move_dir',
    summary: 'Move the drone one tile east and read its coordinates.',
    objective:
      'The starter moves North and lands on x=0 y=1. Change it so the drone moves one tile East instead, ends at x=1 y=0, and prints `x=1 y=0`.',
    starter: `use farm::*;

fn main() {
    move_dir(Direction::North);
    println!("x={} y={}", get_pos_x(), get_pos_y());
}
`,
    solution: `use farm::*;

fn main() {
    move_dir(Direction::East);
    println!("x={} y={}", get_pos_x(), get_pos_y());
}
`,
    hints: [
      'The drone always starts at x=0, y=0 on the 2×2 training plot.',
      'East increases x by one; North increases y by one. Choose the direction that lands on x=1, y=0.',
      'get_pos_x() and get_pos_y() return the drone’s current coordinates.',
    ],
    goals: [
      'Prints `x=1 y=0`',
      'Ends the program on tile (1, 0)',
      'Calls `move_dir` with `Direction::East`',
    ],
    spec: { size: 2 },
    evaluate: (e) => {
      const end = finalPos(e.res);
      return [
        sameLines(e.lines, ['x=1 y=0']),
        end.x === 1 && end.y === 0,
        srcMatches(e.src, /\bmove_dir\s*\(/) && srcMatches(e.src, /Direction::East/),
      ];
    },
  },
  {
    id: 'order-comments',
    chapter: 1,
    title: 'Order & Comments',
    xp: 60,
    minutes: 4,
    concept: '// comments',
    summary: 'Sequence two moves in the right order and document your intent.',
    objective:
      'Make the drone move North and then East so it finishes at x=1 y=1, print `1,1`, and leave a `//` comment explaining the move order.',
    starter: `use farm::*;

fn main() {
    move_dir(Direction::East);
    println!("{},{}", get_pos_x(), get_pos_y());
}
`,
    solution: `use farm::*;

fn main() {
    // North first, then East: order changes where the drone lands.
    move_dir(Direction::North);
    move_dir(Direction::East);
    println!("{},{}", get_pos_x(), get_pos_y());
}
`,
    hints: [
      'Statements run from top to bottom. The starter only reaches (1, 0).',
      'Add a move North before moving East, or move North then East — both must happen before printing.',
      'A comment starts with // and runs to the end of the line. The lesson checks that your code contains one.',
    ],
    goals: [
      'Prints `1,1`',
      'Ends the program on tile (1, 1)',
      'Makes exactly 2 moves',
      'Includes a `//` comment',
    ],
    spec: { size: 2 },
    evaluate: (e) => {
      const end = finalPos(e.res);
      return [
        sameLines(e.lines, ['1,1']),
        end.x === 1 && end.y === 1,
        statOf(e.state, 'moves') === 2,
        e.code.includes('//'),
      ];
    },
  },
  {
    id: 'wrap-around',
    chapter: 1,
    title: 'Wrap Around',
    xp: 60,
    minutes: 4,
    concept: 'world edges',
    summary: 'Step off the west edge and discover that the field wraps around.',
    objective:
      'The 4×4 field wraps at its edges. Move West, West, then South so the drone lands on x=2 y=3, and print `x=2 y=3`.',
    starter: `use farm::*;

fn main() {
    move_dir(Direction::West);
    move_dir(Direction::South);
    println!("x={} y={}", get_pos_x(), get_pos_y());
}
`,
    solution: `use farm::*;

fn main() {
    move_dir(Direction::West);
    move_dir(Direction::West);
    move_dir(Direction::South);
    println!("x={} y={}", get_pos_x(), get_pos_y());
}
`,
    hints: [
      'On a 4×4 field, moving West from x=0 wraps to x=3, and South from y=0 wraps to y=3.',
      'The starter makes two moves and lands on x=3 y=3. One more West move brings x to 2.',
      'Keep the South move last so y wraps to 3.',
    ],
    goals: [
      'Prints `x=2 y=3`',
      'Ends the program on tile (2, 3)',
      'Makes exactly 3 moves',
    ],
    spec: { size: 4 },
    evaluate: (e) => {
      const end = finalPos(e.res);
      return [
        sameLines(e.lines, ['x=2 y=3']),
        end.x === 2 && end.y === 3,
        statOf(e.state, 'moves') === 3,
      ];
    },
  },

  // -------------------------------------------------------------------------
  // Chapter 2 — Loops
  // -------------------------------------------------------------------------
  {
    id: 'for-range',
    chapter: 2,
    title: 'For Range',
    xp: 80,
    minutes: 5,
    concept: 'for … in 0..8',
    summary: 'Replace repeated move calls with a counted for loop.',
    objective:
      'On a 4×4 field, loop 8 times moving East so the drone wraps back to x=0 y=0, then print `x=0 y=0`.',
    starter: `use farm::*;

fn main() {
    move_dir(Direction::East);
    move_dir(Direction::East);
    println!("x={} y={}", get_pos_x(), get_pos_y());
}
`,
    solution: `use farm::*;

fn main() {
    for _ in 0..8 {
        move_dir(Direction::East);
    }
    println!("x={} y={}", get_pos_x(), get_pos_y());
}
`,
    hints: [
      'A Rust range like 0..8 counts 0, 1, 2, 3, 4, 5, 6, 7 — eight iterations in total.',
      'When you do not need the counter, name it _ so Rust does not warn about an unused variable.',
      'Eight East moves on a 4×4 field circle the drone back to its starting tile.',
    ],
    goals: [
      'Prints `x=0 y=0`',
      'Makes 8 moves in total',
      'Uses a `for` loop over `0..8`',
    ],
    spec: { size: 4 },
    evaluate: (e) => [
      sameLines(e.lines, ['x=0 y=0']),
      statOf(e.state, 'moves') === 8,
      srcMatches(e.src, /\bfor\s+_\s+in\s+0\s*\.\.\s*8\b/),
    ],
  },
  {
    id: 'mutable-counter',
    chapter: 2,
    title: 'Mutable Counter',
    xp: 80,
    minutes: 5,
    concept: 'let mut',
    summary: 'Fix Rust’s famous immutability error and count loop iterations.',
    objective:
      'The starter fails to compile because `count` is immutable. Make it mutable so the loop runs 10 East moves and prints `moves=10`.',
    starter: `use farm::*;

fn main() {
    let count = 0;
    for _ in 0..10 {
        move_dir(Direction::East);
        count += 1;
    }
    println!("moves={}", count);
}
`,
    solution: `use farm::*;

fn main() {
    let mut count = 0;
    for _ in 0..10 {
        move_dir(Direction::East);
        count += 1;
    }
    println!("moves={}", count);
}
`,
    hints: [
      'Read the compiler message: error[E0384] says `count` is assigned twice but was not declared as mutable.',
      'In Rust every binding is immutable unless you add the `mut` keyword: let mut count = 0;',
      'You do not need to change the loop — once `count` is mutable it reaches 10 and the drone makes 10 moves.',
    ],
    goals: [
      'Prints `moves=10`',
      'Makes 10 moves in total',
      'Declares the counter with `let mut count`',
    ],
    spec: { size: 4 },
    evaluate: (e) => [
      sameLines(e.lines, ['moves=10']),
      statOf(e.state, 'moves') === 10,
      srcMatches(e.src, /\blet\s+mut\s+count\b/),
    ],
  },
  {
    id: 'inclusive-sum',
    chapter: 2,
    title: 'Inclusive Range',
    xp: 80,
    minutes: 4,
    concept: '..=',
    summary: 'Spot the off-by-one and include the final number of a range.',
    objective:
      'The starter sums 1..5 and prints `sum=10`. Use an inclusive range so the sum includes 5 and prints `sum=15`.',
    starter: `use farm::*;

fn main() {
    let mut sum = 0;
    for n in 1..5 {
        sum += n;
    }
    println!("sum={}", sum);
}
`,
    solution: `use farm::*;

fn main() {
    let mut sum = 0;
    for n in 1..=5 {
        sum += n;
    }
    println!("sum={}", sum);
}
`,
    hints: [
      'In Rust, a..b stops before b, so 1..5 produces 1, 2, 3, 4.',
      'Two dots plus an equals sign, ..=, creates an inclusive range that includes the end value.',
      'Change 1..5 to 1..=5 and the sum becomes 1 + 2 + 3 + 4 + 5.',
    ],
    goals: ['Prints `sum=15`', 'Uses an inclusive range `..=`'],
    spec: { size: 1 },
    evaluate: (e) => [sameLines(e.lines, ['sum=15']), srcMatches(e.src, /\.\.=/)],
  },
  {
    id: 'nested-tiles',
    chapter: 2,
    title: 'Nested Tiles',
    xp: 100,
    minutes: 7,
    concept: 'nested for loops',
    summary: 'Cover a whole 4×4 field with nested loops: harvest, till, plant, step.',
    objective:
      'The 4×4 training plot is covered in ripe grass. Use nested loops to harvest, till and replant every one of the 16 tiles with fresh Grass, then print `hay=16`.',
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
        for _ in 0..4 {
            harvest();
            till();
            plant(Entity::Grass);
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    println!("hay={}", num_items(Item::Hay));
}
`,
    hints: [
      'One loop only walks the bottom row. The field has 4 rows, so you need an inner loop (columns) and an outer loop (rows).',
      'Each row: process 4 tiles and move East after each. At the end of the inner loop, move North once to start the next row.',
      'Order matters on each tile: harvest the ripe grass first, then till Grassland into Soil, then plant fresh Grass.',
      'Planting is already unlocked in this training plot (Planting Lv 1).',
    ],
    goals: [
      'Prints `hay=16`',
      'Harvests all 16 original grass tiles for 16 Hay',
      'Tills 16 tiles and plants 16 fresh grasses',
      'Every tile ends as Soil carrying Grass',
      'Uses nested `for` loops (at least two)',
    ],
    spec: {
      size: 4,
      unlocks: { plant: 1 },
      tiles: Array.from({ length: 16 }, (_, i) => [i, { plant: 'grass', mature: true }] as [number, { plant: 'grass'; mature: boolean }]),
    },
    evaluate: (e) => [
      sameLines(e.lines, ['hay=16']),
      hayOf(e.state) === 16 && statOf(e.state, 'total_harvests') === 16,
      statOf(e.state, 'tills') === 16 && statOf(e.state, 'plants_planted') === 16,
      e.state.tiles.every((t) => t.ground === 'soil' && t.plant?.kind === 'grass'),
      (e.src.match(/\bfor\b/g) ?? []).length >= 2,
    ],
  },
  {
    id: 'while-wait',
    chapter: 2,
    title: 'While You Wait',
    xp: 100,
    minutes: 6,
    concept: 'while',
    summary: 'Wait for an unripe crop with a while loop instead of giving up.',
    objective:
      'The single grass tile starts unripe. Use a `while` loop that waits until `can_harvest()` is true, then harvest it and print `harvested: 1`.',
    starter: `use farm::*;

fn main() {
    if can_harvest() {
        harvest();
    }
    println!("harvested: {}", num_items(Item::Hay));
}
`,
    solution: `use farm::*;

fn main() {
    // Each sensor call lets a little simulated time pass while the grass grows.
    while !can_harvest() {
        // keep waiting
    }
    harvest();
    println!("harvested: {}", num_items(Item::Hay));
}
`,
    hints: [
      'At the start the grass is still growing, so can_harvest() returns false and the starter skips the harvest.',
      'Every API call — including can_harvest() — advances simulated time a little, so the plant ripens while you poll.',
      'while !can_harvest() { } repeats the check until it flips to true. The well-watered tile ripens in about half a second.',
    ],
    goals: [
      'Prints `harvested: 1`',
      'Harvests 1 Hay from the unripe tile',
      'Waits with a `while` loop',
    ],
    spec: {
      size: 1,
      water: 1.0,
      tiles: [[0, { plant: 'grass', growth: 0, water: 1.0 }]],
    },
    evaluate: (e) => [
      sameLines(e.lines, ['harvested: 1']),
      hayOf(e.state) === 1 && statOf(e.state, 'total_harvests') === 1,
      srcMatches(e.src, /\bwhile\b/),
    ],
  },
  {
    id: 'nested-harvest',
    chapter: 2,
    title: 'Row by Row',
    xp: 100,
    minutes: 6,
    concept: 'nested loops',
    summary: 'Sweep a 2×2 plot with a nested loop that harvests every tile.',
    objective:
      'All four tiles of the 2×2 plot hold ripe grass. Use nested `for` loops to harvest the entire plot, then print `hay=4`.',
    starter: `use farm::*;

fn main() {
    for _ in 0..2 {
        harvest();
        move_dir(Direction::East);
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
      'The starter walks one row of two tiles and stops with only 2 Hay.',
      'Wrap the harvest-and-step pair in a second loop of 2 rows, and move North after each row.',
      'After the inner loop the drone is back at the west edge of the row because 2 East moves wrap the 2×2 field.',
    ],
    goals: [
      'Prints `hay=4`',
      'Harvests all 4 ripe tiles for 4 Hay',
      'Uses nested `for` loops (at least two)',
    ],
    spec: {
      size: 2,
      tiles: [
        [0, { plant: 'grass', mature: true }],
        [1, { plant: 'grass', mature: true }],
        [2, { plant: 'grass', mature: true }],
        [3, { plant: 'grass', mature: true }],
      ],
    },
    evaluate: (e) => [
      sameLines(e.lines, ['hay=4']),
      hayOf(e.state) === 4 && statOf(e.state, 'total_harvests') === 4,
      (e.src.match(/\bfor\b/g) ?? []).length >= 2,
    ],
  },
];
