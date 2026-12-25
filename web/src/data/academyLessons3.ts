/**
 * Rust Trail Academy — Chapters 5–6 (Collections & Iterators, Advanced &
 * Automation), lessons 23–35.
 */

import type { LessonSeed } from './academyShared';
import {
  hayOf,
  sameLines,
  srcMatches,
  statOf,
} from './academyShared';

export const LESSONS_COLLECTIONS_AND_AUTOMATION: LessonSeed[] = [
  // -------------------------------------------------------------------------
  // Chapter 5 — Collections & Iterators
  // -------------------------------------------------------------------------
  {
    id: 'array-ledger',
    chapter: 5,
    title: 'Array Ledger',
    xp: 180,
    minutes: 6,
    concept: '[u64; 4]',
    summary: 'Store fixed-size data in an array and sum every element.',
    objective:
      'The ledger holds `[4, 6, 8, 7]`. The starter stops before the last element and prints `total=18`. Sum all four values with a loop so the program prints `first=4 last=7 total=25`.',
    starter: `use farm::*;

fn main() {
    let ledger: [u64; 4] = [4, 6, 8, 7];
    let mut total = 0;
    for i in 0..3 {
        total += ledger[i];
    }
    println!("first={} last={} total={}", ledger[0], ledger[3], total);
}
`,
    solution: `use farm::*;

fn main() {
    let ledger: [u64; 4] = [4, 6, 8, 7];
    let mut total = 0;
    for value in ledger {
        total += value;
    }
    println!("first={} last={} total={}", ledger[0], ledger[3], total);
}
`,
    hints: [
      'An array’s length is part of its type: [u64; 4] always holds 4 u64 values.',
      'The starter loop uses indices 0, 1, 2 and skips index 3, the value 7.',
      'Iterate over the whole array directly: for value in ledger { total += value; }. Arrays of Copy values stay usable afterwards.',
    ],
    goals: [
      'Prints `first=4 last=7 total=25`',
      'Declares the ledger as `[u64; 4]`',
      'Sums the array with a loop instead of hard-coding the total',
    ],
    spec: { size: 1 },
    evaluate: (e) => [
      sameLines(e.lines, ['first=4 last=7 total=25']),
      srcMatches(e.src, /\[\s*u64\s*;\s*4\s*\]/),
      srcMatches(e.src, /\bfor\b|\.iter\s*\(|\.sum\s*\(/),
    ],
  },
  {
    id: 'vec-log',
    chapter: 5,
    title: 'Grow a Vec Log',
    xp: 180,
    minutes: 7,
    concept: 'Vec<u64>',
    summary: 'Replace a fixed array with a Vec and record the running Hay total.',
    objective:
      'Harvest three ripe grass tiles on the top row and push the running Hay count after each harvest into a growing vector. Fix the starter — an array has no `.push()` — so it prints `[1, 2, 3] len=3 last=3`.',
    starter: `use farm::*;

fn main() {
    let mut log = [0u64; 3];
    for _ in 0..3 {
        harvest();
        log.push(num_items(Item::Hay));
        move_dir(Direction::East);
    }
    println!("{:?} len={} last={}", log, log.len(), log.last().unwrap());
}
`,
    solution: `use farm::*;

fn main() {
    let mut log: Vec<u64> = Vec::new();
    for _ in 0..3 {
        harvest();
        log.push(num_items(Item::Hay));
        move_dir(Direction::East);
    }
    println!("{:?} len={} last={}", log, log.len(), log.last().unwrap());
}
`,
    hints: [
      'The compiler says E0599: no method named `push` found for array [u64; 3]. Arrays have a fixed length.',
      'A Vec<T> is a growable list. Create an empty one with Vec::new() and annotate its element type: let mut log: Vec<u64> = Vec::new();',
      'Vec::push appends, len() counts elements, and last() returns Option<&u64> — .unwrap() gives the final count.',
    ],
    goals: [
      'Prints `[1, 2, 3] len=3 last=3`',
      'Harvests 3 grass tiles for 3 Hay',
      'Declares a growable `Vec<u64>`',
      'Appends running totals with `.push(...)`',
    ],
    spec: {
      size: 4,
      ground: 'soil',
      tiles: [
        [0, { ground: 'grassland', plant: 'grass', mature: true }],
        [1, { ground: 'grassland', plant: 'grass', mature: true }],
        [2, { ground: 'grassland', plant: 'grass', mature: true }],
      ],
    },
    evaluate: (e) => [
      sameLines(e.lines, ['[1, 2, 3] len=3 last=3']),
      hayOf(e.state) === 3 && statOf(e.state, 'total_harvests') === 3,
      srcMatches(e.src, /Vec\s*(::)?\s*<\s*u64\s*>/),
      srcMatches(e.src, /\.push\s*\(/),
    ],
  },
  {
    id: 'string-banner',
    chapter: 5,
    title: 'String Banner',
    xp: 180,
    minutes: 8,
    concept: 'String + format!',
    summary: 'Build and return an owned String by combining and extending text.',
    objective:
      'Write `banner(left, right)` so `banner("FARM", "RUST")` prints `== FARM | RUST ==` and `banner("CROP", "HAY")` prints `== CROP | HAY ==`. Build the owned `String` with `format!` and `.push_str(...)`.',
    starter: `use farm::*;

fn main() {
    let left = "FARM";
    let right = "RUST";
    println!("{} {}", left, right);
    println!("{} {}", "CROP", "HAY");
}
`,
    solution: `use farm::*;

fn banner(left: &str, right: &str) -> String {
    let mut out = String::from("== ");
    out.push_str(&format!("{} | {}", left, right));
    out.push_str(" ==");
    out
}

fn main() {
    println!("{}", banner("FARM", "RUST"));
    println!("{}", banner("CROP", "HAY"));
}
`,
    hints: [
      '&str is borrowed text; String is an owned, growable string. A function that creates text returns String.',
      'Start with let mut out = String::from("== "); and use out.push_str(...) to append pieces.',
      'format!("{} | {}", left, right) creates the middle piece; push_str(&format!(...)) appends it, then push_str(" ==") closes the banner. Return out without a semicolon.',
    ],
    goals: [
      'Prints `== FARM | RUST ==` then `== CROP | HAY ==`',
      'Defines `fn banner(left: &str, right: &str) -> String`',
      'Builds the banner with `format!` and `.push_str(...)`',
    ],
    spec: { size: 1 },
    evaluate: (e) => [
      sameLines(e.lines, ['== FARM | RUST ==', '== CROP | HAY ==']),
      srcMatches(e.src, /\bfn\s+banner\s*\([^)]*&\s*str[^)]*&\s*str[^)]*\)\s*->\s*String/),
      srcMatches(e.src, /\bformat\s*!/) && srcMatches(e.src, /\.push_str\s*\(/),
    ],
  },
  {
    id: 'iterator-chain',
    chapter: 5,
    title: 'Iterator Chain',
    xp: 200,
    minutes: 8,
    concept: 'iter / filter / map',
    summary: 'Transform a Vec with a lazy iterator pipeline instead of a manual loop.',
    objective:
      'The yields are `[3, 8, 5, 12, 7]`. Using iterator chains on `yields.iter()`, compute: `big` = sum of values ≥ 8 doubled, `total` = sum of all values, and `count` = how many values are ≥ 8. Print `big=40 total=35 count=2`.',
    starter: `use farm::*;

fn main() {
    let yields: Vec<u64> = vec![3, 8, 5, 12, 7];
    let mut big = 0;
    let mut count = 0;
    for y in &yields {
        if *y > 10 {
            big += *y;
            count += 1;
        }
    }
    let total: u64 = yields.iter().sum();
    println!("big={} total={} count={}", big, total, count);
}
`,
    solution: `use farm::*;

fn main() {
    let yields: Vec<u64> = vec![3, 8, 5, 12, 7];
    let big: u64 = yields.iter().filter(|y| **y >= 8).map(|y| *y * 2).sum();
    let total: u64 = yields.iter().sum();
    let count = yields.iter().filter(|y| **y >= 8).count();
    println!("big={} total={} count={}", big, total, count);
}
`,
    hints: [
      'yields.iter() yields shared references &u64, so inside a filter closure the item is &&u64 — dereference twice with **y.',
      'filter(|y| **y >= 8) keeps 8 and 12; map(|y| *y * 2) turns them into 16 and 24; sum() adds them to 40.',
      'count() consumes the filtered iterator to count matches (2). sum() on the full .iter() adds all five values (35).',
    ],
    goals: [
      'Prints `big=40 total=35 count=2`',
      'Uses `.iter()` with `.filter(...)` and `.map(...)`',
      'Reduces with `.sum()` and `.count()`',
    ],
    spec: { size: 1 },
    evaluate: (e) => [
      sameLines(e.lines, ['big=40 total=35 count=2']),
      srcMatches(e.src, /\.iter\s*\(\s*\)/) &&
        srcMatches(e.src, /\.filter\s*\(/) &&
        srcMatches(e.src, /\.map\s*\(/),
      srcMatches(e.src, /\.sum\s*\(\s*\)/) && srcMatches(e.src, /\.count\s*\(\s*\)/),
    ],
  },
  {
    id: 'hashmap-entry',
    chapter: 5,
    title: 'Tally with HashMap',
    xp: 200,
    minutes: 9,
    concept: 'HashMap::entry',
    summary: 'Count crops by kind without overwriting earlier tallies.',
    objective:
      'Walk the 2×2 plot — it holds two Grasses, one Carrot, and one empty Soil tile — and tally each crop kind in a `HashMap`. The starter overwrites with insert(), so it prints `grass=1 carrot=1 tree=0`. Use `.entry(...).or_insert(0)` so it prints `grass=2 carrot=1 tree=0`.',
    starter: `use farm::*;
use std::collections::HashMap;

fn main() {
    let mut counts: HashMap<&str, u32> = HashMap::new();
    for _ in 0..2 {
        for _ in 0..2 {
            match get_entity_type() {
                Some(Entity::Grass) => {
                    counts.insert("grass", 1);
                }
                Some(Entity::Carrot) => {
                    counts.insert("carrot", 1);
                }
                _ => {}
            }
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    println!(
        "grass={} carrot={} tree={}",
        counts.get("grass").copied().unwrap_or(0),
        counts.get("carrot").copied().unwrap_or(0),
        counts.get("tree").copied().unwrap_or(0)
    );
}
`,
    solution: `use farm::*;
use std::collections::HashMap;

fn main() {
    let mut counts: HashMap<&str, u32> = HashMap::new();
    for _ in 0..2 {
        for _ in 0..2 {
            match get_entity_type() {
                Some(Entity::Grass) => {
                    *counts.entry("grass").or_insert(0) += 1;
                }
                Some(Entity::Carrot) => {
                    *counts.entry("carrot").or_insert(0) += 1;
                }
                _ => {}
            }
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    println!(
        "grass={} carrot={} tree={}",
        counts.get("grass").copied().unwrap_or(0),
        counts.get("carrot").copied().unwrap_or(0),
        counts.get("tree").copied().unwrap_or(0)
    );
}
`,
    hints: [
      'HashMap::insert replaces whatever value was stored for that key, so every grass resets the count to 1.',
      'entry(key) looks up the slot once. or_insert(0) puts a 0 there if the key is new and returns &mut to the value.',
      'Dereference the returned reference to increment: *counts.entry("grass").or_insert(0) += 1;. Use get(...).copied().unwrap_or(0) for keys that might be missing, like "tree".',
    ],
    goals: [
      'Prints `grass=2 carrot=1 tree=0`',
      'Tracks crop counts in a `HashMap`',
      'Increments with `.entry(...)` and `.or_insert(0)`',
    ],
    spec: {
      size: 2,
      ground: 'soil',
      tiles: [
        [0, { ground: 'grassland', plant: 'grass', mature: true }],
        [1, { ground: 'soil', plant: 'carrot', mature: true }],
        [2, { ground: 'grassland', plant: 'grass', mature: true }],
        [3, { ground: 'soil' }],
      ],
    },
    evaluate: (e) => [
      sameLines(e.lines, ['grass=2 carrot=1 tree=0']),
      srcMatches(e.src, /\bHashMap\b/),
      srcMatches(e.src, /\.entry\s*\(/) && srcMatches(e.src, /\.or_insert\s*\(\s*0\s*\)/),
    ],
  },
  {
    id: 'hashset-unique',
    chapter: 5,
    title: 'Unique Seeds',
    xp: 210,
    minutes: 8,
    concept: 'HashSet',
    summary: 'Deduplicate a list with a HashSet, then sort the survivors.',
    objective:
      'The seed list `[7, 4, 7, 9, 4, 4]` has duplicate values. Deduplicate it with a `HashSet`, collect the unique values back into a `Vec`, sort ascending, and print `unique=3 sorted=[4, 7, 9]`.',
    starter: `use farm::*;

fn main() {
    let mut seeds = vec![7, 4, 7, 9, 4, 4];
    seeds.sort();
    println!("unique={} sorted={:?}", seeds.len(), seeds);
}
`,
    solution: `use farm::*;
use std::collections::HashSet;

fn main() {
    let seeds = vec![7, 4, 7, 9, 4, 4];
    let unique: HashSet<u64> = seeds.iter().copied().collect();
    let mut sorted: Vec<u64> = unique.iter().copied().collect();
    sorted.sort();
    println!("unique={} sorted={:?}", unique.len(), sorted);
}
`,
    hints: [
      'A HashSet<T> stores each value at most once — inserting duplicates has no effect.',
      'Iterators convert between collections with .collect(), as long as you annotate the target: let unique: HashSet<u64> = seeds.iter().copied().collect();',
      'Iterating a HashSet has arbitrary order, so collect it into a Vec<u64> and call sorted.sort(); to print [4, 7, 9].',
    ],
    goals: [
      'Prints `unique=3 sorted=[4, 7, 9]`',
      'Deduplicates with a `HashSet` and `.collect()`',
      'Sorts the unique values into a `Vec` with `.sort()`',
    ],
    spec: { size: 1 },
    evaluate: (e) => [
      sameLines(e.lines, ['unique=3 sorted=[4, 7, 9]']),
      srcMatches(e.src, /\bHashSet\b/) && srcMatches(e.src, /\.collect\s*\(/),
      srcMatches(e.src, /\.sort\s*\(\s*\)/),
    ],
  },

  // -------------------------------------------------------------------------
  // Chapter 6 — Advanced & Automation
  // -------------------------------------------------------------------------
  {
    id: 'if-let-option',
    chapter: 6,
    title: 'If Let Option',
    xp: 220,
    minutes: 7,
    concept: 'if let Some(..)',
    summary: 'Unwrap an Option only when a tile actually holds a crop.',
    objective:
      'Walk the 2×2 plot. It holds Grass, an empty Soil tile, a Carrot, and a Tree. Use `if let Some(crop) = get_entity_type()` so each occupied tile prints `crop: <Kind>` using `{:?}` and increments a counter; print `planted=3` at the end.',
    starter: `use farm::*;

fn main() {
    let mut planted = 0;
    for _ in 0..2 {
        for _ in 0..2 {
            if get_entity_type().is_some() {
                planted += 1;
            }
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    println!("planted={}", planted);
}
`,
    solution: `use farm::*;

fn main() {
    let mut planted = 0;
    for _ in 0..2 {
        for _ in 0..2 {
            if let Some(crop) = get_entity_type() {
                println!("crop: {:?}", crop);
                planted += 1;
            }
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    println!("planted={}", planted);
}
`,
    hints: [
      'get_entity_type() returns Option<Entity>: Some(kind) when a crop is present, None on an empty tile.',
      'if let Some(crop) = get_entity_type() { ... } runs the block only for Some and binds the inner Entity to crop.',
      'Debug formatting with {:?} prints the variant name: Grass, Carrot, Tree. Print each crop in visit order: (0,0), (1,0), (0,1), (1,1).',
    ],
    goals: [
      'Prints `crop: Grass`, `crop: Carrot`, `crop: Tree`, then `planted=3`',
      'Uses `if let Some(crop) = get_entity_type()`',
      'Formats the entity with `{:?}`',
    ],
    spec: {
      size: 2,
      ground: 'soil',
      tiles: [
        [0, { ground: 'grassland', plant: 'grass', mature: true }],
        [1, { ground: 'soil' }],
        [2, { ground: 'soil', plant: 'carrot', mature: true }],
        [3, { ground: 'grassland', plant: 'tree', mature: true }],
      ],
    },
    evaluate: (e) => [
      sameLines(e.lines, ['crop: Grass', 'crop: Carrot', 'crop: Tree', 'planted=3']),
      srcMatches(e.src, /\bif\s+let\s+Some\s*\(/),
      /\{:\?\}/.test(e.src),
    ],
  },
  {
    id: 'struct-plot',
    chapter: 6,
    title: 'Struct Plot',
    xp: 220,
    minutes: 9,
    concept: 'struct + impl',
    summary: 'Bundle plot data and methods into your own Rust type.',
    objective:
      'Model a plot with `struct Plot { width: u64, height: u64, price: u64 }`. Add methods `hay(&self) -> u64` returning width × height and `value(&self) -> u64` returning hay × price. For `Plot { width: 2, height: 3, price: 2 }`, print `Plot(2,3) hay=6 value=12`.',
    starter: `use farm::*;

fn main() {
    let (width, height, price) = (2u64, 3u64, 2u64);
    let hay = width + height;
    let value = hay * price;
    println!("Plot({},{}) hay={} value={}", width, height, hay, value);
}
`,
    solution: `use farm::*;

struct Plot {
    width: u64,
    height: u64,
    price: u64,
}

impl Plot {
    fn hay(&self) -> u64 {
        self.width * self.height
    }

    fn value(&self) -> u64 {
        self.hay() * self.price
    }
}

fn main() {
    let plot = Plot {
        width: 2,
        height: 3,
        price: 2,
    };
    println!(
        "Plot({},{}) hay={} value={}",
        plot.width,
        plot.height,
        plot.hay(),
        plot.value()
    );
}
`,
    hints: [
      'Declare the type with struct Plot { width: u64, height: u64, price: u64 } — no commas after the fields in a struct definition are needed, but keep them consistent.',
      'Methods live in an impl Plot { ... } block. Read fields through self, e.g. self.width * self.height.',
      'hay(&self) takes a shared reference so it does not consume the plot; value(&self) can call self.hay() * self.price. Create an instance with Plot { width: 2, height: 3, price: 2 }.',
    ],
    goals: [
      'Prints `Plot(2,3) hay=6 value=12`',
      'Defines `struct Plot` and `impl Plot`',
      'Implements methods `fn hay(&self)` and `fn value(&self)`',
    ],
    spec: { size: 1 },
    evaluate: (e) => [
      sameLines(e.lines, ['Plot(2,3) hay=6 value=12']),
      srcMatches(e.src, /\bstruct\s+Plot\b/) && srcMatches(e.src, /\bimpl\s+Plot\b/),
      srcMatches(e.src, /fn\s+hay\s*\(\s*&self\s*\)/) &&
        srcMatches(e.src, /fn\s+value\s*\(\s*&self\s*\)/),
    ],
  },
  {
    id: 'result-parse',
    chapter: 6,
    title: 'Parse with Result',
    xp: 230,
    minutes: 9,
    concept: 'Result<T, E>',
    summary: 'Return Result instead of panicking when text is not a number.',
    objective:
      'The starter calls `.unwrap()` on the input `"oops"` and crashes at runtime. Make `parse_seed(text)` return `Result<u64, &\'static str>` using `.parse::<u64>().map_err(|_| "bad")`, then handle both `Ok` and `Err` with `match` so the program prints `ok=42` and `err=bad`.',
    starter: `use farm::*;

fn parse_seed(text: &str) -> u64 {
    text.parse::<u64>().unwrap()
}

fn main() {
    for raw in ["42", "oops"] {
        println!("ok={}", parse_seed(raw));
    }
}
`,
    solution: `use farm::*;

fn parse_seed(text: &str) -> Result<u64, &'static str> {
    text.parse::<u64>().map_err(|_| "bad")
}

fn main() {
    for raw in ["42", "oops"] {
        match parse_seed(raw) {
            Ok(value) => println!("ok={}", value),
            Err(reason) => println!("err={}", reason),
        }
    }
}
`,
    hints: [
      'unwrap() panics on an Err. Instead, return the error to the caller: Result<u64, &\'static str> means either Ok(u64) or Err(&str).',
      'text.parse::<u64>() returns Result<u64, ParseIntError>. .map_err(|_| "bad") converts the error type into the message "bad".',
      'In main, match parse_seed(raw) { Ok(value) => ..., Err(reason) => ... }. The first input gives ok=42, the second gives err=bad.',
    ],
    goals: [
      'Prints `ok=42` then `err=bad`',
      'Declares `fn parse_seed(text: &str) -> Result<u64, &\'static str>`',
      'Handles both `Ok` and `Err` with `match` instead of panicking',
    ],
    spec: { size: 1 },
    evaluate: (e) => [
      sameLines(e.lines, ['ok=42', 'err=bad']),
      srcMatches(e.src, /Result\s*<\s*u64\s*,\s*&\s*'static\s+str\s*>/),
      srcMatches(e.src, /\bmatch\b/) && srcMatches(e.src, /\bErr\s*\(/),
    ],
  },
  {
    id: 'recursive-triangular',
    chapter: 6,
    title: 'Recursive Triangular',
    xp: 240,
    minutes: 9,
    concept: 'recursion',
    summary: 'Let a function call itself — and give the recursion a base case.',
    objective:
      'The starter’s `triangular` never stops calling itself, so it runs away until the shift guard stops it (or the stack overflows). Add the base case `n == 0` so `triangular(n)` returns `n + triangular(n - 1)`, printing `T(10) = 55` and `T(100) = 5050`.',
    starter: `use farm::*;

fn triangular(n: u64) -> u64 {
    n + triangular(n - 1)
}

fn main() {
    println!("T(10) = {}", triangular(10));
    println!("T(100) = {}", triangular(100));
}
`,
    solution: `use farm::*;

fn triangular(n: u64) -> u64 {
    if n == 0 {
        0
    } else {
        n + triangular(n - 1)
    }
}

fn main() {
    println!("T(10) = {}", triangular(10));
    println!("T(100) = {}", triangular(100));
}
`,
    hints: [
      'Every recursive function needs a base case that returns without calling itself again — otherwise it never stops (and the shift guard has to step in).',
      'For triangular numbers, T(0) = 0. Check if n == 0 { 0 } else { n + triangular(n - 1) }.',
      'The recursive step is already right: n + triangular(n - 1). In Rust, the if/else expression is the function’s return value.',
    ],
    goals: [
      'Prints `T(10) = 55` and `T(100) = 5050`',
      'Recurses with `triangular(n - 1)`',
      'Stops at the base case `n == 0`',
    ],
    spec: { size: 1 },
    evaluate: (e) => [
      sameLines(e.lines, ['T(10) = 55', 'T(100) = 5050']),
      srcMatches(e.src, /triangular\s*\(\s*n\s*-\s*1\s*\)/),
      srcMatches(e.src, /n\s*==\s*0/),
    ],
  },
  {
    id: 'closures-leaderboard',
    chapter: 6,
    title: 'Closure Leaderboard',
    xp: 250,
    minutes: 9,
    concept: 'sort_by(|a, b|)',
    summary: 'Sort a leaderboard with a closure, keeping ties in their original order.',
    objective:
      'The board is `[("Fern", 30), ("Reed", 30), ("Bracken", 21)]`. Fix the starter’s ascending sort so scores are ranked highest first and ties stay in original order, then print `1. Fern 30`, `2. Reed 30`, `3. Bracken 21` with `.enumerate()`.',
    starter: `use farm::*;

fn main() {
    let mut board = vec![("Fern", 30), ("Reed", 30), ("Bracken", 21)];
    board.sort_by(|a, b| a.1.cmp(&b.1));
    for (i, entry) in board.iter().enumerate() {
        println!("{}. {} {}", i + 1, entry.0, entry.1);
    }
}
`,
    solution: `use farm::*;

fn main() {
    let mut board = vec![("Fern", 30), ("Reed", 30), ("Bracken", 21)];
    board.sort_by(|a, b| b.1.cmp(&a.1));
    for (i, entry) in board.iter().enumerate() {
        println!("{}. {} {}", i + 1, entry.0, entry.1);
    }
}
`,
    hints: [
      'sort_by takes a closure |a, b| that returns an Ordering. The starter sorts smallest score first.',
      'Flip the comparison to sort descending: b.1.cmp(&a.1). Rust’s slice::sort_by is stable, so equal scores keep their original order.',
      '.enumerate() pairs each item with a 0-based index i, so i + 1 gives the rank. Each entry is a tuple: entry.0 is the name, entry.1 the score.',
    ],
    goals: [
      'Prints `1. Fern 30`, `2. Reed 30`, `3. Bracken 21`',
      'Sorts descending with `.sort_by(...)` and a closure',
      'Numbers rows with `.enumerate()` and preserves tie order',
    ],
    spec: { size: 1 },
    evaluate: (e) => [
      sameLines(e.lines, ['1. Fern 30', '2. Reed 30', '3. Bracken 21']),
      srcMatches(e.src, /\.sort_by\s*\(\s*\|/),
      srcMatches(e.src, /\.enumerate\s*\(\s*\)/),
    ],
  },
  {
    id: 'spawn-drones',
    chapter: 6,
    title: 'Spawn a Drone',
    xp: 300,
    minutes: 10,
    concept: 'spawn_drone + join',
    summary: 'Split a harvest between parent and child drones running at the same time.',
    objective:
      'All 4 tiles of the 2×2 plot are ripe grass. Fix the sequential starter (about 2.5 simulated seconds) so `spawn_drone(harvest_row)` sends a child drone to harvest the bottom row while the main drone moves North and harvests the top row. Call `join()`, print `hay=4`, and finish within 1.3 simulated seconds.',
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

fn harvest_row() {
    harvest();
    move_dir(Direction::East);
    harvest();
}

fn main() {
    spawn_drone(harvest_row);
    move_dir(Direction::North);
    harvest();
    move_dir(Direction::East);
    harvest();
    join();
    println!("hay={}", num_items(Item::Hay));
}
`,
    hints: [
      'spawn_drone(task) starts a second drone at the current tile, running the top-level function `task` as its own program. Both drones act at the same time.',
      'The child starts at (0,0) and gets its own position. Give it harvest_row: harvest at (0,0), move East, harvest at (1,0).',
      'Meanwhile the parent moves North to (0,1), harvests, moves East to (1,1), harvests. Call join() before printing so the parent waits for the child to finish.',
      'This training plot includes Megafarm Lv 1, which allows up to 2 simultaneous drones.',
    ],
    goals: [
      'Prints `hay=4`',
      'Harvests all 4 ripe tiles for 4 Hay',
      'Finishes within 1.3 simulated seconds of work',
      'Calls `spawn_drone(...)` and `join()`',
    ],
    spec: {
      size: 2,
      unlocks: { megafarm: 1 },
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
      e.meta.time_end <= 1.3,
      srcMatches(e.src, /\bspawn_drone\s*\(/) && srcMatches(e.src, /\bjoin\s*\(\s*\)/),
    ],
  },
  {
    id: 'capstone-tend-tile',
    chapter: 6,
    title: 'Capstone: Tend a Tile',
    xp: 350,
    minutes: 12,
    concept: 'capstone',
    summary: 'Combine functions, tuples, branching, and planting into a reusable tile routine.',
    objective:
      'The 2×2 plot is Soil: two tiles hold ripe Grass, two are empty, and Planting Lv 1 is unlocked. Write `fn tend_tile() -> (u64, u64)` that harvests a ripe crop, plants `Entity::Grass` on any empty tile, and returns `(harvested, planted)` counts. Loop over all 4 tiles, accumulate with `let (harvested, planted) = tend_tile();`, and print `harvested=2 planted=4`.',
    starter: `use farm::*;

fn main() {
    let mut harvested = 0;
    let mut planted = 0;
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
    println!("harvested={} planted={}", harvested, planted);
}
`,
    solution: `use farm::*;

fn tend_tile() -> (u64, u64) {
    let mut harvested = 0;
    let mut planted = 0;
    if can_harvest() {
        harvest();
        harvested += 1;
    }
    if get_entity_type().is_none() {
        plant(Entity::Grass);
        planted += 1;
    }
    (harvested, planted)
}

fn main() {
    let mut harvested = 0;
    let mut planted = 0;
    for _ in 0..2 {
        for _ in 0..2 {
            let (h, p) = tend_tile();
            harvested += h;
            planted += p;
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    println!("harvested={} planted={}", harvested, planted);
}
`,
    hints: [
      'Split the per-tile work into tend_tile(): count what it harvested and planted, then return the pair (harvested, planted).',
      'Inside tend_tile, harvest only if can_harvest() is true. After harvesting, the tile is empty — so check get_entity_type().is_none() afterwards and call plant(Entity::Grass).',
      'The two empty tiles also have no entity, so they get planted too: 4 plantings total (2 replacements + 2 fresh) and 2 harvests.',
      'In main, destructure each call: let (h, p) = tend_tile(); then add h and p to running totals. Print once after visiting all four tiles.',
    ],
    goals: [
      'Prints `harvested=2 planted=4`',
      'Ends with 2 Hay harvested and 4 grasses planted',
      'Returns `(u64, u64)` from `fn tend_tile()` and destructures it with `let (h, p) = tend_tile();`',
      'Calls `plant(Entity::Grass)` and ends with all 4 Soil tiles carrying Grass',
    ],
    spec: {
      size: 2,
      ground: 'soil',
      unlocks: { plant: 1 },
      tiles: [
        [0, { ground: 'soil', plant: 'grass', mature: true }],
        [3, { ground: 'soil', plant: 'grass', mature: true }],
      ],
    },
    evaluate: (e) => [
      sameLines(e.lines, ['harvested=2 planted=4']),
      hayOf(e.state) === 2 &&
        statOf(e.state, 'total_harvests') === 2 &&
        statOf(e.state, 'plants_planted') === 4,
      srcMatches(e.src, /\bfn\s+tend_tile\s*\(\s*\)\s*->\s*\(\s*u64\s*,\s*u64\s*\)/) &&
        srcMatches(e.src, /\blet\s*\(\s*\w+\s*,\s*\w+\s*\)\s*=\s*tend_tile\s*\(\s*\)/),
      e.state.tiles.every((t) => t.ground === 'soil' && t.plant?.kind === 'grass') &&
        srcMatches(e.src, /plant\s*\(\s*Entity::Grass\s*\)/),
    ],
  },
];
