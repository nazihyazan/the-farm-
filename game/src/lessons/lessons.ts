// The Rust trail: each lesson gives a brief, starter code, goals that are
// checked against the real run, a hint, and a reference solution.
import type { RunResult } from "../interpreter";
import type { GroundKind, Scenario, Season } from "../farm/world";

export interface Goal {
  text: string;
  check: (r: RunResult, source: string) => boolean;
}

export interface Lesson {
  id: string;
  chapter: string;
  title: string;
  concept: string; // the Rust idea this lesson teaches
  brief: string;
  starter: string;
  hint: string;
  solution: string;
  scenario: Scenario;
  goals: Goal[];
  /** Start from the farm the previous finished lesson left behind, not from `scenario`. */
  carry?: boolean;
}

const ok = (r: RunResult) => r.ok && !r.error;
// Mazes are text grids: # is a hedge, S is the drone's start, E is the exit
// (a ripe pumpkin marks it), anything else is open grass.
const MAZE_SPRING = ["#######", "#S.#..#", "#.##.##", "#....E#", "#######"];
const MAZE_SUMMER = ["#########", "#S..#...#", "#.###.###", "#.....#.#", "#.#####.#", "#......E#", "#########"];
const MAZE_WINTER = ["#######", "#S....#", "#####.#", "#.....#", "#.#####", "#....E#", "#######"];

// Side pockets: open tiles the shortest route does not need. Each holds a carrot, and the lesson checks the drone visited it.
const SPRING_POCKETS: [number, number][] = [[2, 1], [4, 1], [5, 1], [4, 2]];
const SUMMER_POCKETS: [number, number][] = [[2, 1], [3, 1], [5, 1], [6, 1], [7, 1], [5, 2], [2, 3], [3, 3], [4, 3], [5, 3], [7, 3], [7, 4]];
// True when the drone stood on every pocket tile during the run.
const visited = (r: RunResult, pockets: [number, number][]) =>
  pockets.every(([x, y]) => r.frames.some((f) => f.x === x && f.y === y));

function mazeScenario(rows: string[], season: Season, pockets: [number, number][] = []): Scenario {
  const ground: GroundKind[][] = rows.map((row) => [...row].map((c) => (c === "#" ? "Hedge" : "Grassland")));
  const [sx, sy] = mazeCell(rows, "S");
  const [ex, ey] = mazeCell(rows, "E");
  return {
    width: rows[0].length,
    height: rows.length,
    start: [sx, sy],
    season,
    ground,
    crops: [
      { x: ex, y: ey, kind: "Pumpkin" as const, plantedAt: -10 },
      ...pockets.map(([x, y]) => ({ x, y, kind: "Carrot" as const, plantedAt: -10 })),
    ],
  };
}

function mazeCell(rows: string[], mark: string): [number, number] {
  for (let y = 0; y < rows.length; y++) {
    const x = rows[y].indexOf(mark);
    if (x !== -1) return [x, y];
  }
  throw new Error(`maze has no ${mark}`);
}

const reachedExit = (r: RunResult, rows: string[]) => {
  const [ex, ey] = mazeCell(rows, "E");
  const last = r.frames[r.frames.length - 1];
  return !!last && last.x === ex && last.y === ey;
};

/** The text of a named value in the last frame, or undefined when it is not in scope. */
const varText = (r: RunResult, name: string) => r.frames.at(-1)?.vars.find((v) => v.name === name)?.text;

/** True when some step planted a crop while the name held the given Entity variant. */
const plantedWith = (r: RunResult, name: string, variant: string) =>
  r.frames.some((f) => f.action.startsWith("plant") && f.vars.some((v) => v.name === name && v.entity === variant));

const usesUserFn = (src: string) => /fn\s+(?!main\b)[a-z_]\w*\s*\(/.test(src);

// Small field: 4 wide, 4 tall, all grassland, drone at the top-left corner.
const FIELD = { width: 4, height: 4 };
const soilRow = (n: number): GroundKind[] => Array.from({ length: n }, () => "Soil" as const);
const planted = (cells: [number, number][]) =>
  cells.map(([x, y]) => ({ x, y, kind: "Carrot" as const, plantedAt: 0 }));

export const LESSONS: Lesson[] = [
  {
    id: "hello",
    chapter: "Level 1 · First steps",
    title: "Hello, Farm!",
    concept: "println! prints text from your program",
    brief: "Make the drone introduce itself. Print exactly: Hello, farm!",
    starter: `fn main() {\n    // Write your println! here\n}\n`,
    hint: 'println!("...") prints a line. The text goes inside the quotes.',
    solution: `fn main() {\n    println!("Hello, farm!");\n}\n`,
    scenario: FIELD,
    goals: [
      { text: 'Print "Hello, farm!"', check: (r) => ok(r) && r.output.includes("Hello, farm!") },
    ],
  },
  {
    id: "first-move",
    chapter: "Level 1 · First steps",
    title: "First Move",
    concept: "Calling a function with an enum argument",
    brief: "Fly the drone one tile east. Direction::East is an enum value; move_dir takes it.",
    starter: `fn main() {\n    // move the drone one tile East\n}\n`,
    hint: "move_dir(Direction::East); moves the drone. Check the drone's x position in the farm view.",
    solution: `fn main() {\n    move_dir(Direction::East);\n}\n`,
    scenario: FIELD,
    goals: [
      { text: "Drone ends at x = 1", check: (r) => ok(r) && r.farm.x === 1 },
      { text: "Drone stays on row 0", check: (r) => r.farm.y === 0 },
    ],
  },
  {
    id: "variables",
    chapter: "Level 1 · First steps",
    title: "Counting Steps",
    concept: "let, let mut and reassignment",
    brief: "Keep a counter in a variable. Create `let mut steps = 0;`, add 1 for each of 3 moves East, then print the count.",
    starter: `fn main() {\n    let mut steps = 0;\n    // move East three times, adding 1 to steps each time\n    println!("Steps: {}", steps);\n}\n`,
    hint: "A variable needs `mut` to change. steps += 1; adds one. Put the move and the add in the same spot.",
    solution: `fn main() {\n    let mut steps = 0;\n    move_dir(Direction::East);\n    steps += 1;\n    move_dir(Direction::East);\n    steps += 1;\n    move_dir(Direction::East);\n    steps += 1;\n    println!("Steps: {}", steps);\n}\n`,
    scenario: FIELD,
    goals: [
      { text: "Drone ends at x = 3", check: (r) => ok(r) && r.farm.x === 3 },
      { text: 'Print "Steps: 3"', check: (r) => r.output.includes("Steps: 3") },
    ],
  },
  {
    id: "name-the-seed",
    chapter: "Level 1 · First steps",
    title: "Name Your Seed",
    concept: "let gives a value a name you can use later",
    brief:
      "Before you plant, put the seed in a named box: let seed = Entity::Carrot; Then plant(seed); on the Soil tile under the drone.",
    starter: `fn main() {\n    // 1. let seed = Entity::Carrot;\n    // 2. plant(seed);\n}\n`,
    hint: "let seed = Entity::Carrot; names the value. Then plant(seed); uses the name instead of repeating the value.",
    solution: `fn main() {\n    let seed = Entity::Carrot;\n    plant(seed);\n}\n`,
    scenario: { ...FIELD, ground: [["Soil"]] },
    goals: [
      { text: "A carrot is planted at (0, 0)", check: (r) => ok(r) && r.farm.cropAt(0, 0)?.kind === "Carrot" },
      { text: "Uses let to name the seed", check: (_r, s) => /\blet\s+seed\b/.test(s) },
    ],
  },
  {
    id: "name-the-row",
    chapter: "Level 1 · First steps",
    title: "Name Your Row",
    concept: "A named number can be used as a loop's length",
    brief:
      "Name the row length first: let row_length = 4; Then plant a carrot and move East, row_length times, using a for loop.",
    starter: `fn main() {\n    let row_length = 4;\n    // loop row_length times: plant a carrot, then move East\n}\n`,
    hint: "for _ in 0..row_length { ... } runs the body row_length times.",
    solution: `fn main() {\n    let row_length = 4;\n    for _ in 0..row_length {\n        plant(Entity::Carrot);\n        move_dir(Direction::East);\n    }\n}\n`,
    scenario: { ...FIELD, ground: [soilRow(4)] },
    goals: [
      { text: "Four carrots in row 0", check: (r) => ok(r) && [0, 1, 2, 3].every((x) => r.farm.cropAt(x, 0)?.kind === "Carrot") },
      { text: "Uses a named row_length", check: (_r, s) => /\blet\s+row_length\s*=\s*4\s*;/.test(s) },
    ],
  },
  {
    id: "meet-the-tag",
    chapter: "Level 1 · First steps",
    title: "Meet the Tag",
    concept: "Every let you write shows up in the tag beside the drone",
    brief:
      "Step 1: let x = 1; Step 2: let y = x + 2; Step 3: wait(); Look at the tag beside the drone. It should list x = 1 and y = 3. wait() spends one tick so the tag can show the names.",
    starter: `fn main() {\n    // 1. let x = 1;\n    // 2. let y = x + 2;\n    // 3. wait();\n}\n`,
    hint: "The tag shows a name after the drone acts. The last act is wait(); so the tag shows y = 3 at the end.",
    solution: `fn main() {\n    let x = 1;\n    let y = x + 2;\n    wait();\n}\n`,
    scenario: FIELD,
    goals: [
      { text: "The tag ends with x = 1", check: (r) => ok(r) && varText(r, "x") === "1" },
      { text: "The tag ends with y = 3", check: (r) => ok(r) && varText(r, "y") === "3" },
      { text: "y is made from x + 2", check: (_r, s) => /\blet\s+y\s*=\s*x\s*\+\s*2\s*;/.test(s) },
    ],
  },
  {
    id: "watch-the-tag",
    chapter: "Level 1 · First steps",
    title: "Watch the Tag",
    concept: "let mut makes a value you can change, and the tag shows the change",
    brief:
      "A counter must be mut to change. Step 1: let mut steps = 0; Step 2: move East, then steps += 1; Step 3: do this three times. Step 4: finish with wait(); The tag should end on steps = 3.",
    starter: `fn main() {\n    let mut steps = 0;\n    // move East, then steps += 1; three times\n    // finish with wait(); so the tag shows the last change\n}\n`,
    hint: "The tag shows the value when the drone acts. The last steps += 1 happens after the last move, so wait(); gives it a turn to show.",
    solution: `fn main() {\n    let mut steps = 0;\n    move_dir(Direction::East);\n    steps += 1;\n    move_dir(Direction::East);\n    steps += 1;\n    move_dir(Direction::East);\n    steps += 1;\n    wait();\n}\n`,
    scenario: { ...FIELD, ground: [soilRow(4)] },
    goals: [
      { text: "The drone moved three tiles East", check: (r) => ok(r) && r.farm.posX() === 3 },
      { text: "The tag ends on steps = 3", check: (r) => varText(r, "steps") === "3" },
      { text: "Uses let mut for the counter", check: (_r, s) => /\blet\s+mut\s+steps\s*=\s*0\s*;/.test(s) },
    ],
  },
  {
    id: "fix-the-sealed-box",
    chapter: "Level 1 · First steps",
    title: "Fix the Sealed Box",
    concept: "Reading a compiler message, and why a value needs mut before it changes",
    brief:
      "This code breaks: the box is sealed. Read the red message, then add mut to the let so steps += 1; is allowed. Move East once, add 1, and finish with wait(); The tag should show steps = 1.",
    starter: `fn main() {\n    let steps = 0;\n    move_dir(Direction::East);\n    steps += 1;\n    wait();\n}\n`,
    hint: "The message says: cannot assign twice to immutable variable. Put mut after let: let mut steps = 0;",
    solution: `fn main() {\n    let mut steps = 0;\n    move_dir(Direction::East);\n    steps += 1;\n    wait();\n}\n`,
    scenario: { ...FIELD, ground: [soilRow(4)] },
    goals: [
      { text: "The program compiles and runs", check: (r) => ok(r) },
      { text: "The tag ends on steps = 1", check: (r) => varText(r, "steps") === "1" },
      { text: "let mut steps is used", check: (_r, s) => /\blet\s+mut\s+steps\s*=\s*0\s*;/.test(s) },
    ],
  },
  {
    id: "colour-your-seed",
    chapter: "Level 1 · First steps",
    title: "Colour Your Seed",
    concept: "An Entity value is a named crop, and the map shows the one you hold",
    brief:
      "Step 1: let seed = Entity::Tomato; Step 2: plant(seed); on the Soil under the drone. Watch the tag and the ring turn tomato-red.",
    starter: `fn main() {\n    // 1. let seed = Entity::Tomato;\n    // 2. plant(seed);\n}\n`,
    hint: "The tag shows seed with Tomato in red. The ring under the drone takes the same colour.",
    solution: `fn main() {\n    let seed = Entity::Tomato;\n    plant(seed);\n}\n`,
    scenario: { ...FIELD, ground: [["Soil"]] },
    goals: [
      { text: "A tomato is planted at (0, 0)", check: (r) => ok(r) && r.farm.cropAt(0, 0)?.kind === "Tomato" },
      { text: "The tag showed seed = Tomato when planting", check: (r) => plantedWith(r, "seed", "Tomato") },
    ],
  },
  {
    id: "swap-the-seed",
    chapter: "Level 1 · First steps",
    title: "Swap the Seed",
    concept: "let mut lets you give a name a new value later on",
    brief:
      "Step 1: let mut seed = Entity::Carrot; Step 2: plant(seed); Step 3: move_dir(Direction::East); Step 4: seed = Entity::Tomato; Step 5: plant(seed); Two crops, two colours.",
    starter: `fn main() {\n    let mut seed = Entity::Carrot;\n    // plant, move East, change seed to Tomato, plant again\n}\n`,
    hint: "A name made with let mut can be changed with =. Watch the tag: the seed row changes between the two plants.",
    solution: `fn main() {\n    let mut seed = Entity::Carrot;\n    plant(seed);\n    move_dir(Direction::East);\n    seed = Entity::Tomato;\n    plant(seed);\n}\n`,
    scenario: { ...FIELD, ground: [soilRow(4)] },
    goals: [
      { text: "A carrot at (0, 0) and a tomato at (1, 0)", check: (r) => ok(r) && r.farm.cropAt(0, 0)?.kind === "Carrot" && r.farm.cropAt(1, 0)?.kind === "Tomato" },
      { text: "The tag showed seed = Carrot, then Tomato", check: (r) => plantedWith(r, "seed", "Carrot") && plantedWith(r, "seed", "Tomato") },
      { text: "Uses let mut for the seed", check: (_r, s) => /\blet\s+mut\s+seed\b/.test(s) },
    ],
  },
  {
    id: "read-the-ready",
    chapter: "Level 1 · First steps",
    title: "Read the Ready",
    concept: "A bool name holds yes or no, and the tag shows which",
    brief:
      "Step 1: let ready = can_harvest(); (yes or no: is the crop ripe?) Step 2: harvest(); Look at the tag at the harvest: ready should say true.",
    starter: `fn main() {\n    // 1. let ready = can_harvest();\n    // 2. harvest();\n}\n`,
    hint: "can_harvest() gives true or false. Naming it with let means the tag shows the answer at the moment you pick.",
    solution: `fn main() {\n    let ready = can_harvest();\n    harvest();\n}\n`,
    scenario: { ...FIELD, ground: [["Soil"]], crops: [{ x: 0, y: 0, kind: "Carrot" as const, plantedAt: -10 }] },
    goals: [
      { text: "The carrot was harvested", check: (r) => ok(r) && r.frames.at(-1)?.harvested === 1 },
      { text: "The tag showed ready = true at the harvest", check: (r) => r.frames.some((f) => f.action.startsWith("harvest") && f.vars.some((v) => v.name === "ready" && v.text === "true")) },
    ],
  },
  {
    id: "plant-the-trip",
    chapter: "Level 1 · First steps",
    title: "Plant on the Way",
    concept: "Actions happen in order, and the drone's place changes with each move",
    brief:
      "Plant a carrot, move East, plant another, move East, plant a third. Leave the drone on the last tile. The next lesson picks up from here.",
    starter: `fn main() {\n    // plant, move East, plant, move East, plant\n}\n`,
    hint: "Each plant(Entity::Carrot); plants on the tile under the drone. move_dir(Direction::East); moves one tile.",
    solution: `fn main() {\n    plant(Entity::Carrot);\n    move_dir(Direction::East);\n    plant(Entity::Carrot);\n    move_dir(Direction::East);\n    plant(Entity::Carrot);\n}\n`,
    scenario: { ...FIELD, ground: [soilRow(4)] },
    goals: [
      { text: "Carrots at x = 0, 1 and 2 in row 0", check: (r) => ok(r) && [0, 1, 2].every((x) => r.farm.cropAt(x, 0)?.kind === "Carrot") },
      { text: "The drone ends on x = 2", check: (r) => ok(r) && r.farm.posX() === 2 },
    ],
  },
  {
    id: "carry-the-trip",
    chapter: "Level 1 · First steps",
    title: "Carry the Trip",
    concept: "A saved farm carries on: the crops keep growing while you wait",
    brief:
      "You start where the last lesson stopped, with three carrots still growing. wait() until they are ripe, then harvest, walk West, and harvest again. Finish back on the first tile, with all three picked.",
    carry: true,
    starter: `fn main() {\n    // wait until ripe, then harvest, move West, harvest, move West, harvest\n}\n`,
    hint: "A carrot is ripe after a few ticks. Each wait(); is one tick. Check the tag: the crops only grow while time passes.",
    solution: `fn main() {\n    wait();\n    wait();\n    harvest();\n    move_dir(Direction::West);\n    harvest();\n    move_dir(Direction::West);\n    harvest();\n}\n`,
    scenario: { ...FIELD, ground: [soilRow(4)] },
    goals: [
      { text: "All three carrots are picked", check: (r) => ok(r) && r.farm.harvested === 3 },
      { text: "The drone is back on x = 0", check: (r) => ok(r) && r.farm.posX() === 0 },
    ],
  },
  {
    id: "for-walk",
    chapter: "Level 2 · Loops & decisions",
    title: "Walk the Row",
    concept: "for loops over a range",
    brief: "Use a for loop to walk the drone three tiles East instead of writing three move_dir lines. Use 0..3.",
    starter: `fn main() {\n    // loop 3 times, moving East each time\n}\n`,
    hint: "for _ in 0..3 { ... } runs the body 3 times. The underscore means: I don't need the number.",
    solution: `fn main() {\n    for _ in 0..3 {\n        move_dir(Direction::East);\n    }\n}\n`,
    scenario: FIELD,
    goals: [
      { text: "Drone ends at x = 3", check: (r) => ok(r) && r.farm.x === 3 },
      { text: "Uses a for loop", check: (_r, s) => /\bfor\s+\w+\s+in\b/.test(s) },
    ],
  },
  {
    id: "if-ground",
    chapter: "Level 2 · Loops & decisions",
    title: "Till Only Grass",
    concept: "if with a comparison and an enum",
    brief:
      "The first row has alternating ground: Soil and Grassland. Walk the row East and call till() only on Grassland tiles. Leave Soil alone.",
    starter: `fn main() {\n    for _ in 0..4 {\n        // if this tile is Grassland, till it\n        move_dir(Direction::East);\n    }\n}\n`,
    hint: "Use get_ground_type() == GroundType::Grassland as the if condition. Decide before you move.",
    solution: `fn main() {\n    for _ in 0..4 {\n        if get_ground_type() == GroundType::Grassland {\n            till();\n        }\n        move_dir(Direction::East);\n    }\n}\n`,
    scenario: {
      ...FIELD,
      ground: [["Soil", "Grassland", "Soil", "Grassland"]],
    },
    goals: [
      { text: "Tills exactly the two grass tiles", check: (r) => ok(r) && r.farm.stats.tills === 2 },
      { text: "Row 0 is all Soil at the end", check: (r) => ok(r) && [0, 1, 2, 3].every((x) => r.farm.groundAt(x, 0) === "Soil") },
    ],
  },
  {
    id: "else-branch",
    chapter: "Level 2 · Loops & decisions",
    title: "Till or Plant",
    concept: "if / else picks one of two paths",
    brief: "The four tiles alternate between Soil and Grassland. Walk East over all four. On Soil, plant a Carrot. On Grassland, till it first.",
    starter: `fn main() {\n    for _ in 0..4 {\n        // if the tile is Soil: plant a carrot, else: till it\n        move_dir(Direction::East);\n    }\n}\n`,
    hint: "Put an if / else before the move: if get_ground_type() == GroundType::Soil { ... } else { ... }",
    solution: `fn main() {\n    for _ in 0..4 {\n        if get_ground_type() == GroundType::Soil {\n            plant(Entity::Carrot);\n        } else {\n            till();\n        }\n        move_dir(Direction::East);\n    }\n}\n`,
    scenario: { ...FIELD, ground: [["Soil", "Grassland", "Soil", "Grassland"]] },
    goals: [
      { text: "Plants 2 carrots on Soil", check: (r) => ok(r) && r.farm.stats.plants === 2 },
      { text: "Tills 2 Grassland tiles", check: (r) => ok(r) && r.farm.stats.tills === 2 },
      { text: "Uses else", check: (_r, s) => /\belse\b/.test(s) },
    ],
  },
  {
    id: "shadow-trap",
    chapter: "Level 2 · Loops and choices",
    title: "The Shadow Trap",
    concept: "A let inside { } makes a new name that hides the old one until the brace closes",
    brief:
      "The counter ends at 0, not 2. Run it, then open Replay and press Step. Inside the if, let steps makes a second steps that disappears at the closing brace. Change it to steps += 1; so both moves count. The tag should end on steps = 2.",
    starter: `fn main() {\n    let mut steps = 0;\n    move_dir(Direction::East);\n    if true {\n        let steps = steps + 1;\n    }\n    move_dir(Direction::East);\n    wait();\n}\n`,
    hint: "Inside the braces, the let makes a new steps. Use steps += 1; instead, with no let. Then the change stays after the }.",
    solution: `fn main() {\n    let mut steps = 0;\n    move_dir(Direction::East);\n    if true {\n        steps += 1;\n    }\n    move_dir(Direction::East);\n    steps += 1;\n    wait();\n}\n`,
    scenario: { ...FIELD, ground: [soilRow(4)] },
    goals: [
      { text: "The drone moved two tiles East", check: (r) => ok(r) && r.farm.posX() === 2 },
      { text: "The tag ends on steps = 2", check: (r) => varText(r, "steps") === "2" },
      { text: "No second let steps inside the braces", check: (_r, s) => !/let\s+steps\s*=\s*steps/.test(s) },
    ],
  },
  {
    id: "while-walk",
    chapter: "Level 2 · Loops & decisions",
    title: "Walk to the Fence",
    concept: "while repeats as long as a condition is true",
    brief: "Keep moving East until the drone reaches x = 3. Use a while loop that checks get_pos_x() instead of counting moves.",
    starter: `fn main() {\n    // while the drone is left of x = 3, move East\n}\n`,
    hint: "while get_pos_x() < 3 { move_dir(Direction::East); }",
    solution: `fn main() {\n    while get_pos_x() < 3 {\n        move_dir(Direction::East);\n    }\n}\n`,
    scenario: FIELD,
    goals: [
      { text: "Drone ends at x = 3", check: (r) => ok(r) && r.farm.x === 3 },
      { text: "Uses a while loop", check: (_r, s) => /\bwhile\b/.test(s) },
    ],
  },
  {
    id: "break-out",
    chapter: "Level 2 · Loops & decisions",
    title: "Stop When Ripe",
    concept: "loop runs until break leaves it",
    brief: "A carrot is already planted on this tile and needs time to ripen. Start a loop that waits, and break out as soon as can_harvest() is true. Then harvest.",
    starter: `fn main() {\n    // loop: wait, but break when the carrot is ready\n    // then harvest it\n}\n`,
    hint: "Inside loop: if can_harvest() { break; } followed by wait();. Call harvest(); after the loop.",
    solution: `fn main() {\n    loop {\n        if can_harvest() {\n            break;\n        }\n        wait();\n    }\n    harvest();\n}\n`,
    scenario: { ...FIELD, ground: [soilRow(1)], crops: planted([[0, 0]]) },
    goals: [
      { text: "Harvest the carrot", check: (r) => ok(r) && r.farm.harvested === 1 },
      { text: "Uses loop and break", check: (_r, s) => /\bloop\b/.test(s) && /\bbreak\b/.test(s) },
    ],
  },
  {
    id: "where-am-i",
    chapter: "Level 2 · Loops & decisions",
    title: "Where Am I",
    concept: "get_pos_x() and get_pos_y() give the drone's position as numbers you can name",
    brief:
      "Step 1: move East, then East again, then South. Step 2: let col = get_pos_x(); Step 3: let row = get_pos_y(); Step 4: wait(); The tag should show col = 2 and row = 1. A position is a pair: column across, row down.",
    starter: `fn main() {\n    // 1. move East twice and South once\n    // 2. let col = get_pos_x();\n    // 3. let row = get_pos_y();\n    // 4. wait();\n}\n`,
    hint: "East adds to the column and South adds to the row. Name the numbers with let, then wait(); so the tag shows them.",
    solution: `fn main() {\n    move_dir(Direction::East);\n    move_dir(Direction::East);\n    move_dir(Direction::South);\n    let col = get_pos_x();\n    let row = get_pos_y();\n    wait();\n}\n`,
    scenario: FIELD,
    goals: [
      { text: "The tag ends with col = 2", check: (r) => ok(r) && varText(r, "col") === "2" },
      { text: "The tag ends with row = 1", check: (r) => ok(r) && varText(r, "row") === "1" },
    ],
  },
  {
    id: "functions",
    chapter: "Level 3 · Functions",
    title: "Your Own Function",
    concept: "fn defines a reusable block of code",
    brief:
      "Write a function `step_east()` that moves the drone one tile East. Call it twice from main.",
    starter: `fn step_east() {\n    // move one tile East\n}\n\nfn main() {\n    // call step_east twice\n}\n`,
    hint: "fn name() { ... } defines a function. Call it with name(); inside main.",
    solution: `fn step_east() {\n    move_dir(Direction::East);\n}\n\nfn main() {\n    step_east();\n    step_east();\n}\n`,
    scenario: FIELD,
    goals: [
      { text: "Drone ends at x = 2", check: (r) => ok(r) && r.farm.x === 2 },
      { text: "Defines a function other than main", check: (_r, s) => usesUserFn(s) },
    ],
  },
  {
    id: "return-values",
    chapter: "Level 3 · Functions",
    title: "Functions Give Back",
    concept: "Parameters, types (i32) and return values",
    brief:
      "Write `fn double(n: i32) -> i32` that returns n times 2. The last expression without a semicolon is returned. Print double(21).",
    starter: `fn double(n: i32) -> i32 {\n    // return n * 2\n}\n\nfn main() {\n    println!("{}", double(21));\n}\n`,
    hint: "A function body's last expression (no semicolon) is its return value. Try: n * 2",
    solution: `fn double(n: i32) -> i32 {\n    n * 2\n}\n\nfn main() {\n    println!("{}", double(21));\n}\n`,
    scenario: FIELD,
    goals: [
      { text: "Prints 42", check: (r) => ok(r) && r.output.includes("42") },
      { text: "Defines double with a parameter", check: (_r, s) => /fn\s+double\s*\(\s*\w+\s*:\s*i32\s*\)\s*->\s*i32/.test(s) },
    ],
  },
  {
    id: "is-ripe",
    chapter: "Level 3 · Functions",
    title: "Is It Ripe?",
    concept: "A function can return a bool",
    brief: "Write fn ripe() -> bool that returns whether the carrot can be harvested. Then wait while !ripe() and harvest.",
    starter: `fn ripe() -> bool {\n    // return true when the crop can be harvested\n}\n\nfn main() {\n    // wait until ripe() is true, then harvest\n}\n`,
    hint: "The last expression of a function is its return value: fn ripe() -> bool { can_harvest() }",
    solution: `fn ripe() -> bool {\n    can_harvest()\n}\n\nfn main() {\n    while !ripe() {\n        wait();\n    }\n    harvest();\n}\n`,
    scenario: { ...FIELD, ground: [soilRow(1)], crops: planted([[0, 0]]) },
    goals: [
      { text: "Harvest the carrot", check: (r) => ok(r) && r.farm.harvested === 1 },
      { text: "Defines fn ripe() -> bool", check: (_r, s) => /fn\s+ripe\s*\(\s*\)\s*->\s*bool/.test(s) },
    ],
  },
  {
    id: "helper-steps",
    chapter: "Level 3 · Functions",
    title: "Helper Steps",
    concept: "A small fn can hold a job you repeat, and the tag shows the counter outside it",
    brief:
      "Step 1: write fn step_east() that moves East once. Step 2: in main, call step_east(); then steps += 1; twice, with let mut steps = 0; at the top. Step 3: wait(); The tag should show steps = 2 and the drone should be 2 tiles East.",
    starter: `fn step_east() {\n    // move the drone East once\n}\n\nfn main() {\n    let mut steps = 0;\n    // call step_east() and add 1 to steps, twice\n    wait();\n}\n`,
    hint: "Put move_dir(Direction::East); inside step_east. Then call it from main, the same way you call plant or harvest.",
    solution: `fn step_east() {\n    move_dir(Direction::East);\n}\n\nfn main() {\n    let mut steps = 0;\n    step_east();\n    steps += 1;\n    step_east();\n    steps += 1;\n    wait();\n}\n`,
    scenario: FIELD,
    goals: [
      { text: "The drone moved two tiles East", check: (r) => ok(r) && r.farm.posX() === 2 },
      { text: "The tag ends with steps = 2", check: (r) => varText(r, "steps") === "2" },
      { text: "step_east() is a function", check: (_r, s) => /fn\s+step_east\s*\(\s*\)/.test(s) },
    ],
  },
  {
    id: "plant-one",
    chapter: "Level 4 · Growing crops",
    title: "First Crop",
    concept: "Enum variants as arguments: plant(Entity::Carrot)",
    brief:
      "The drone stands on a Soil tile. Plant a Carrot on it. Plant needs Soil, so this tile is already ready.",
    starter: `fn main() {\n    // plant a carrot on this tile\n}\n`,
    hint: "plant(Entity::Carrot); plants on the tile the drone is standing on.",
    solution: `fn main() {\n    plant(Entity::Carrot);\n}\n`,
    scenario: { ...FIELD, ground: [["Soil"]] },
    goals: [
      { text: "A carrot is planted at (0, 0)", check: (r) => ok(r) && r.farm.cropAt(0, 0)?.kind === "Carrot" },
    ],
  },
  {
    id: "patience",
    chapter: "Level 4 · Growing crops",
    title: "Be Patient",
    concept: "while loops and bool conditions",
    brief:
      "Carrots need time to ripen. After planting, wait() until can_harvest() is true, then harvest() the carrot.",
    starter: `fn main() {\n    plant(Entity::Carrot);\n    // wait until can_harvest() is true, then harvest\n}\n`,
    hint: "while !can_harvest() { wait(); } keeps waiting. Then call harvest();",
    solution: `fn main() {\n    plant(Entity::Carrot);\n    while !can_harvest() {\n        wait();\n    }\n    harvest();\n}\n`,
    scenario: { ...FIELD, ground: [["Soil"]] },
    goals: [
      { text: "Harvest one carrot", check: (r) => ok(r) && r.farm.harvested >= 1 },
    ],
  },
  {
    id: "plant-row",
    chapter: "Level 4 · Growing crops",
    title: "A Row of Carrots",
    concept: "Combining loops, function calls and state",
    brief:
      "The first row is all Soil. Plant a Carrot on each of its four tiles, moving East between them.",
    starter: `fn main() {\n    for _ in 0..4 {\n        // plant a carrot, then move East\n    }\n}\n`,
    hint: "Inside the loop: plant(Entity::Carrot); then move_dir(Direction::East);",
    solution: `fn main() {\n    for _ in 0..4 {\n        plant(Entity::Carrot);\n        move_dir(Direction::East);\n    }\n}\n`,
    scenario: { ...FIELD, ground: [["Soil", "Soil", "Soil", "Soil"]] },
    goals: [
      { text: "Four carrots in row 0", check: (r) => ok(r) && [0, 1, 2, 3].every((x) => r.farm.cropAt(x, 0)?.kind === "Carrot") },
    ],
  },
  {
    id: "harvest-field",
    chapter: "Level 4 · Growing crops",
    title: "Harvest the Field",
    concept: "Using sensors inside a loop",
    brief:
      "Four carrots are already planted in row 0 and need time to ripen. Walk the row and harvest each carrot once it is ready.",
    starter: `fn main() {\n    for _ in 0..4 {\n        // wait until ready, harvest, then move East\n    }\n}\n`,
    hint: "Inside the loop: while !can_harvest() { wait(); } then harvest(); then move_dir(Direction::East);",
    solution: `fn main() {\n    for _ in 0..4 {\n        while !can_harvest() {\n            wait();\n        }\n        harvest();\n        move_dir(Direction::East);\n    }\n}\n`,
    scenario: {
      ...FIELD,
      ground: [["Soil", "Soil", "Soil", "Soil"]],
      crops: [0, 1, 2, 3].map((x) => ({ x, y: 0, kind: "Carrot" as const, plantedAt: 0 })),
    },
    goals: [
      { text: "Harvest all four carrots", check: (r) => ok(r) && r.farm.harvested === 4 },
    ],
  },
  {
    id: "two-rows",
    chapter: "Level 4 · Growing crops",
    title: "Two Rows",
    concept: "Nested loops visit every tile of a field",
    brief: "Two rows of carrots are already planted. Harvest all eight. Work along each row moving East, then move South to the next row.",
    starter: `fn main() {\n    // two rows of four: harvest each carrot, move East, then South\n}\n`,
    hint: "A for loop inside a for loop: the outer one runs 2 times (rows), the inner one 4 times (columns).",
    solution: `fn main() {\n    for _row in 0..2 {\n        for _col in 0..4 {\n            while !can_harvest() {\n                wait();\n            }\n            harvest();\n            move_dir(Direction::East);\n        }\n        move_dir(Direction::South);\n    }\n}\n`,
    scenario: {
      width: 4,
      height: 2,
      ground: [soilRow(4), soilRow(4)],
      crops: planted([[0, 0], [1, 0], [2, 0], [3, 0], [0, 1], [1, 1], [2, 1], [3, 1]]),
    },
    goals: [
      { text: "Harvest all eight carrots", check: (r) => ok(r) && r.farm.harvested === 8 },
      { text: "Uses nested loops", check: (_r, s) => (s.match(/\bfor\b/g) ?? []).length >= 2 },
    ],
  },
  {
    id: "report-back",
    chapter: "Level 4 · Growing crops",
    title: "Report Back",
    concept: "println! can print values from sensors",
    brief: "Harvest the four ripe carrots in this row, moving East after each one. Then print the total with get_harvested(), like: Harvested: 4",
    starter: `fn main() {\n    // harvest the four carrots, then print the total\n}\n`,
    hint: 'println!("Harvested: {}", get_harvested()); prints the number where {} is.',
    solution: `fn main() {\n    for _ in 0..4 {\n        while !can_harvest() {\n            wait();\n        }\n        harvest();\n        move_dir(Direction::East);\n    }\n    println!("Harvested: {}", get_harvested());\n}\n`,
    scenario: { ...FIELD, ground: [soilRow(4)], crops: planted([[0, 0], [1, 0], [2, 0], [3, 0]]) },
    goals: [
      { text: "Harvest all four carrots", check: (r) => ok(r) && r.farm.harvested === 4 },
      { text: 'Print "Harvested: 4"', check: (r) => r.output.includes("Harvested: 4") },
    ],
  },
  {
    id: "checkerboard",
    chapter: "Level 5 · Patterns",
    title: "Checkerboard",
    concept: "The % operator with nested loops",
    brief: "Plant a carrot on every tile where x + y is even, like a checkerboard. The whole field is Soil. Use (x + y) % 2 == 0 as the condition.",
    starter: `fn main() {\n    for y in 0..4 {\n        for x in 0..4 {\n            // plant a carrot when (x + y) % 2 == 0\n            move_dir(Direction::East);\n        }\n        move_dir(Direction::South);\n    }\n}\n`,
    hint: "Wrap plant(Entity::Carrot); in if (x + y) % 2 == 0 { ... }. Keep move_dir outside the if.",
    solution: `fn main() {\n    for y in 0..4 {\n        for x in 0..4 {\n            if (x + y) % 2 == 0 {\n                plant(Entity::Carrot);\n            }\n            move_dir(Direction::East);\n        }\n        move_dir(Direction::South);\n    }\n}\n`,
    scenario: { ...FIELD, ground: [soilRow(4), soilRow(4), soilRow(4), soilRow(4)] },
    goals: [
      { text: "Eight carrots planted", check: (r) => ok(r) && r.farm.stats.plants === 8 },
      {
        text: "Carrots only where x + y is even",
        check: (r) => ok(r) && r.farm.crops.every((row, y) => row.every((c, x) => (c !== null) === ((x + y) % 2 === 0))),
      },
    ],
  },
  {
    id: "garden-mix",
    chapter: "Level 5 · Patterns",
    title: "Garden Mix",
    concept: "Enum variants name the many kinds of things in a world",
    brief:
      "Four crops grow in different ways: Tomato, Sunflower, Pumpkin and Carrot. Plant them in that order along row 0, moving East between tiles. Each tile is Soil.",
    starter: `fn main() {\n    // plant the four crops in order, moving East after each\n}\n`,
    hint: "plant(Entity::Tomato); move_dir(Direction::East); then the same for Sunflower, Pumpkin and Carrot.",
    solution: `fn main() {\n    plant(Entity::Tomato);\n    move_dir(Direction::East);\n    plant(Entity::Sunflower);\n    move_dir(Direction::East);\n    plant(Entity::Pumpkin);\n    move_dir(Direction::East);\n    plant(Entity::Carrot);\n}\n`,
    scenario: { ...FIELD, ground: [soilRow(4)] },
    goals: [
      {
        text: "Tomato, Sunflower, Pumpkin, Carrot in that order",
        check: (r) =>
          ok(r) &&
          ["Tomato", "Sunflower", "Pumpkin", "Carrot"].every((k, x) => r.farm.cropAt(x, 0)?.kind === k),
      },
    ],
  },
  {
    id: "read-the-field",
    chapter: "Level 5 · Patterns",
    title: "Read the Field",
    concept: "if with a sensor: act only on what you see",
    brief:
      "Two tomatoes and two carrots are ready to pick. Walk row 0. Harvest only the tomatoes, and leave the carrots in the ground for later.",
    starter: `fn main() {\n    for _ in 0..4 {\n        // if this tile holds a Tomato, harvest it\n        move_dir(Direction::East);\n    }\n}\n`,
    hint: "if get_entity_type() == Entity::Tomato { harvest(); } goes inside the loop, before move_dir.",
    solution: `fn main() {\n    for _ in 0..4 {\n        if get_entity_type() == Entity::Tomato {\n            harvest();\n        }\n        move_dir(Direction::East);\n    }\n}\n`,
    scenario: {
      ...FIELD,
      ground: [soilRow(4)],
      crops: [
        { x: 0, y: 0, kind: "Tomato", plantedAt: -10 },
        { x: 1, y: 0, kind: "Carrot", plantedAt: -10 },
        { x: 2, y: 0, kind: "Tomato", plantedAt: -10 },
        { x: 3, y: 0, kind: "Carrot", plantedAt: -10 },
      ],
    },
    goals: [
      { text: "Harvest exactly two tomatoes", check: (r) => ok(r) && r.farm.harvested === 2 },
      {
        text: "Both carrots are still growing in the field",
        check: (r) => r.farm.cropAt(1, 0)?.kind === "Carrot" && r.farm.cropAt(3, 0)?.kind === "Carrot",
      },
    ],
  },
  {
    id: "spring-maze",
    chapter: "Level 5 · Patterns",
    title: "Spring Hedge Maze",
    concept: "A maze is a list of steps, planned before you type them",
    brief:
      "Dark green hedges block the way. Four side pockets are marked with carrots. Visit all four, then walk the drone to the pumpkin at E. Plan the whole route on paper first.",
    starter: `fn main() {\n    // visit the four carrot pockets, then reach the pumpkin\n    // one move_dir per step\n}\n`,
    hint: "The carrots mark the side pockets. Each pocket is a dead end: go in, come back out, then try the next one. The route is 14 steps.",
    solution: `fn main() {\n    move_dir(Direction::East);\n    move_dir(Direction::West);\n    move_dir(Direction::South);\n    move_dir(Direction::South);\n    move_dir(Direction::East);\n    move_dir(Direction::East);\n    move_dir(Direction::East);\n    move_dir(Direction::North);\n    move_dir(Direction::North);\n    move_dir(Direction::East);\n    move_dir(Direction::West);\n    move_dir(Direction::South);\n    move_dir(Direction::South);\n    move_dir(Direction::East);\n}\n`,
    scenario: mazeScenario(MAZE_SPRING, "spring", SPRING_POCKETS),
    goals: [
      { text: "Visit all four carrot pockets", check: (r, _s) => ok(r) && visited(r, SPRING_POCKETS) },
      { text: "Reach the pumpkin without bumping a hedge", check: (r, _s) => ok(r) && reachedExit(r, MAZE_SPRING) },
    ],
  },
  {
    id: "summer-maze",
    chapter: "Level 5 · Patterns",
    title: "Summer Hedge Maze",
    concept: "if checks before you act: never walk into a wall",
    brief:
      "The maze is bigger now, with twelve carrot pockets to visit. Before every step, ask can_move(Direction::...) inside an if. Only move when the tile ahead is open. Visit every carrot, then reach the pumpkin at E.",
    starter: `fn main() {\n    // visit all twelve carrots, then reach the pumpkin\n    // for each step: if can_move(...) { move_dir(...); }\n}\n`,
    hint: "if can_move(Direction::South) { move_dir(Direction::South); } is one safe step. The carrots sit in dead ends and side loops, so plan the route first.",
    solution: `fn main() {\n    if can_move(Direction::East) {\n        move_dir(Direction::East);\n    }\n    if can_move(Direction::East) {\n        move_dir(Direction::East);\n    }\n    if can_move(Direction::West) {\n        move_dir(Direction::West);\n    }\n    if can_move(Direction::West) {\n        move_dir(Direction::West);\n    }\n    if can_move(Direction::South) {\n        move_dir(Direction::South);\n    }\n    if can_move(Direction::South) {\n        move_dir(Direction::South);\n    }\n    if can_move(Direction::East) {\n        move_dir(Direction::East);\n    }\n    if can_move(Direction::East) {\n        move_dir(Direction::East);\n    }\n    if can_move(Direction::East) {\n        move_dir(Direction::East);\n    }\n    if can_move(Direction::East) {\n        move_dir(Direction::East);\n    }\n    if can_move(Direction::North) {\n        move_dir(Direction::North);\n    }\n    if can_move(Direction::North) {\n        move_dir(Direction::North);\n    }\n    if can_move(Direction::East) {\n        move_dir(Direction::East);\n    }\n    if can_move(Direction::East) {\n        move_dir(Direction::East);\n    }\n    if can_move(Direction::West) {\n        move_dir(Direction::West);\n    }\n    if can_move(Direction::West) {\n        move_dir(Direction::West);\n    }\n    if can_move(Direction::South) {\n        move_dir(Direction::South);\n    }\n    if can_move(Direction::South) {\n        move_dir(Direction::South);\n    }\n    if can_move(Direction::West) {\n        move_dir(Direction::West);\n    }\n    if can_move(Direction::West) {\n        move_dir(Direction::West);\n    }\n    if can_move(Direction::West) {\n        move_dir(Direction::West);\n    }\n    if can_move(Direction::West) {\n        move_dir(Direction::West);\n    }\n    if can_move(Direction::South) {\n        move_dir(Direction::South);\n    }\n    if can_move(Direction::South) {\n        move_dir(Direction::South);\n    }\n    if can_move(Direction::East) {\n        move_dir(Direction::East);\n    }\n    if can_move(Direction::East) {\n        move_dir(Direction::East);\n    }\n    if can_move(Direction::East) {\n        move_dir(Direction::East);\n    }\n    if can_move(Direction::East) {\n        move_dir(Direction::East);\n    }\n    if can_move(Direction::East) {\n        move_dir(Direction::East);\n    }\n    if can_move(Direction::East) {\n        move_dir(Direction::East);\n    }\n    if can_move(Direction::North) {\n        move_dir(Direction::North);\n    }\n    if can_move(Direction::North) {\n        move_dir(Direction::North);\n    }\n    if can_move(Direction::South) {\n        move_dir(Direction::South);\n    }\n    if can_move(Direction::South) {\n        move_dir(Direction::South);\n    }\n}\n`,
    scenario: mazeScenario(MAZE_SUMMER, "summer", SUMMER_POCKETS),
    goals: [
      { text: "Visit all twelve carrot pockets", check: (r) => ok(r) && visited(r, SUMMER_POCKETS) },
      { text: "Reach the pumpkin", check: (r) => ok(r) && reachedExit(r, MAZE_SUMMER) },
      { text: "Checks each step with can_move()", check: (_r, s) => /can_move\(/.test(s) },
    ],
  },
  {
    id: "winter-maze",
    chapter: "Level 5 · Patterns",
    title: "Winter Hedge Maze",
    concept: "while keeps running a corridor until a hedge stops it",
    brief:
      "Snow covers the paths. Each corridor ends at a hedge. Run each one with while can_move(Direction::...) { move_dir(...); }, turn, and keep going until you reach the pumpkin.",
    starter: `fn main() {\n    // one while loop per corridor, five corridors in total\n}\n`,
    hint: "The corridors are East, South, West, South, East. Each while stops at the hedge at its end.",
    solution: `fn main() {\n    while can_move(Direction::East) {\n        move_dir(Direction::East);\n    }\n    while can_move(Direction::South) {\n        move_dir(Direction::South);\n    }\n    while can_move(Direction::West) {\n        move_dir(Direction::West);\n    }\n    while can_move(Direction::South) {\n        move_dir(Direction::South);\n    }\n    while can_move(Direction::East) {\n        move_dir(Direction::East);\n    }\n}\n`,
    scenario: mazeScenario(MAZE_WINTER, "winter"),
    goals: [
      { text: "Reach the pumpkin", check: (r) => ok(r) && reachedExit(r, MAZE_WINTER) },
      { text: "Uses while with can_move()", check: (_r, s) => /while\s+can_move\(/.test(s) },
    ],
  },
  {
    id: "pumpkin-patch",
    chapter: "Level 5 · Patterns",
    title: "Pumpkin Patch",
    concept: "Waiting is part of the program: slow crops need more ticks",
    brief:
      "Pumpkins take longer to ripen than carrots. Plant a pumpkin on each of the four tiles in row 0, then wait for each one and harvest it before moving East.",
    starter: `fn main() {\n    // plant, wait until ready, harvest, move East\n}\n`,
    hint: "Use a for loop of 4. Inside: plant(Entity::Pumpkin); then while !can_harvest() { wait(); } harvest(); then move_dir(Direction::East);",
    solution: `fn main() {\n    for _ in 0..4 {\n        plant(Entity::Pumpkin);\n        while !can_harvest() {\n            wait();\n        }\n        harvest();\n        move_dir(Direction::East);\n    }\n}\n`,
    scenario: { ...FIELD, ground: [soilRow(4)], season: "autumn" },
    goals: [
      { text: "Harvest four pumpkins", check: (r) => ok(r) && r.farm.harvested === 4 },
      { text: "Waited for the pumpkins to ripen", check: (r) => ok(r) && r.farm.stats.waits >= 4 * 6 - 4 },
    ],
  },
  {
    id: "capstone",
    chapter: "Level 5 · Patterns",
    title: "Capstone: Full Field",
    concept: "Functions, loops and sensors working together",
    brief:
      "Plant and harvest the whole 4×4 field. Write a helper `fn grow_tile()` that plants a carrot, waits until it is ready and harvests it. Then loop over rows and columns with move_dir.",
    starter: `fn grow_tile() {\n    // plant, wait, harvest\n}\n\nfn main() {\n    // visit all 16 tiles with a nested loop\n}\n`,
    hint: "Use a nested for loop: the outer one goes over rows, the inner one over columns. Move South at the end of each row.",
    solution: `fn grow_tile() {\n    till();\n    plant(Entity::Carrot);\n    while !can_harvest() {\n        wait();\n    }\n    harvest();\n}\n\nfn main() {\n    for _row in 0..4 {\n        for _col in 0..4 {\n            grow_tile();\n            move_dir(Direction::East);\n        }\n        move_dir(Direction::South);\n    }\n}\n`,
    scenario: FIELD,
    goals: [
      { text: "Harvest all 16 tiles", check: (r) => ok(r) && r.farm.harvested === 16 },
      { text: "Uses a nested loop and a helper function", check: (_r, s) => usesUserFn(s) && (s.match(/\bfor\b/g) ?? []).length >= 2 },
    ],
  },
  {
    id: "walk-until-blocked",
    chapter: "Level 6 · Advanced",
    title: "Walk Until Blocked",
    concept: "A while loop checks a sensor before each step, and a counter remembers the steps",
    brief:
      "The hedge at the end of the row stops you. Step 1: let mut count = 0; Step 2: while can_move(Direction::East) { move_dir(...); count += 1; } Step 3: wait(); The tag should show count = 3, and the drone stops before the hedge.",
    starter: `fn main() {\n    let mut count = 0;\n    // while the drone can move East, move and add 1 to count\n    wait();\n}\n`,
    hint: "can_move(Direction::East) is true while the next tile East is open. A while loop repeats as long as its check is true.",
    solution: `fn main() {\n    let mut count = 0;\n    while can_move(Direction::East) {\n        move_dir(Direction::East);\n        count += 1;\n    }\n    wait();\n}\n`,
    scenario: { ...FIELD, ground: [["Grassland", "Grassland", "Grassland", "Hedge"]] },
    goals: [
      { text: "The drone stopped at the hedge (x = 2)", check: (r) => ok(r) && r.farm.posX() === 2 },
      { text: "The tag ends with count = 2", check: (r) => varText(r, "count") === "2" },
      { text: "Uses while with can_move", check: (_r, s) => /while\s+can_move\s*\(\s*Direction::East\s*\)/.test(s) },
    ],
  },
  {
    id: "grid-check",
    chapter: "Level 6 · Advanced",
    title: "Only on Soil",
    concept: "An if reads a sensor and chooses what to do on each tile",
    brief:
      "Some tiles are grass, not soil. Plant a Carrot only on Soil tiles, and move East on every step. Step 1: for _ in 0..4 { ... } Step 2: if get_ground_type() == GroundType::Soil { plant(...) } Step 3: move_dir(Direction::East); The tag should show the last tile's type.",
    starter: `fn main() {\n    // for each of the 4 tiles: plant a Carrot only if the ground is Soil, then move East\n}\n`,
    hint: "get_ground_type() gives the type under the drone. Compare it with == and put the plant inside the if.",
    solution: `fn main() {\n    for _ in 0..4 {\n        if get_ground_type() == GroundType::Soil {\n            plant(Entity::Carrot);\n        }\n        move_dir(Direction::East);\n    }\n}\n`,
    scenario: { ...FIELD, ground: [["Soil", "Grassland", "Soil", "Grassland"]] },
    goals: [
      { text: "Carrots on the two Soil tiles", check: (r) => ok(r) && r.farm.cropAt(0, 0)?.kind === "Carrot" && r.farm.cropAt(2, 0)?.kind === "Carrot" },
      { text: "No carrot on the grass tiles", check: (r) => !r.farm.cropAt(1, 0) && !r.farm.cropAt(3, 0) },
      { text: "Uses an if with GroundType::Soil", check: (_r, s) => /if\s+get_ground_type\(\)\s*==\s*GroundType::Soil/.test(s) },
    ],
  },
  {
    id: "shadow-play",
    chapter: "Level 6 · Advanced",
    title: "Shadow Play",
    concept: "A new let with the same name hides the old one, only inside its block",
    brief:
      "Step 1: let x = 1; Step 2: inside an if x == 1 { ... } block, let x = 5; and call wait(); Step 3: after the block, call wait(); again. Watch the tag: x shows 5 inside the block and goes back to 1 after it.",
    starter: `fn main() {\n    let x = 1;\n    if x == 1 {\n        // let x = 5; then wait();\n    }\n    // wait();\n}\n`,
    hint: "A name made inside { } lives only until the closing brace. Outside, the first x is back.",
    solution: `fn main() {\n    let x = 1;\n    if x == 1 {\n        let x = 5;\n        wait();\n    }\n    wait();\n}\n`,
    scenario: FIELD,
    goals: [
      { text: "The tag showed x = 5 inside the block", check: (r) => r.frames.some((f) => f.vars.some((v) => v.name === "x" && v.text === "5")) },
      { text: "After the block, x = 1 again", check: (r) => varText(r, "x") === "1" },
    ],
  },
  {
    id: "shift-clock",
    chapter: "Level 6 · Advanced",
    title: "Shift Clock",
    concept: "get_tick() tells you the time, and a while loop can wait for a moment",
    brief:
      "Every action takes a tick. Step 1: while get_tick() < 6 { wait(); } Step 2: let time = get_tick(); Step 3: wait(); The tag should show time = 6, so you finish exactly on the sixth tick.",
    starter: `fn main() {\n    // 1. while get_tick() < 6, wait()\n    // 2. let time = get_tick();\n}\n`,
    hint: "wait(); spends one tick. The loop checks get_tick() before each wait, so it stops when the clock reaches 6.",
    solution: `fn main() {\n    while get_tick() < 6 {\n        wait();\n    }\n    let time = get_tick();\n    wait();\n}\n`,
    scenario: FIELD,
    goals: [
      { text: "The tag ends with time = 6", check: (r) => ok(r) && varText(r, "time") === "6" },
      { text: "Uses a while loop on get_tick()", check: (_r, s) => /while\s+get_tick\(\)\s*<\s*6/.test(s) },
    ],
  },
  {
    id: "plant-pair",
    chapter: "Level 6 · Advanced",
    title: "Plant a Pair",
    concept: "A function can take a parameter with a type, so one helper plants any crop",
    brief:
      "Step 1: write fn plant_pair(seed: Entity) that plants seed, moves East, and plants seed again. Step 2: in main: plant_pair(Entity::Carrot); then move East once (the helper ends one tile along), then plant_pair(Entity::Tomato); Four crops in row 0: carrot, carrot, tomato, tomato.",
    starter: `fn plant_pair(seed: Entity) {\n    // plant, move East, plant\n}\n\nfn main() {\n    // plant_pair with a Carrot, move East once, plant_pair with a Tomato\n}\n`,
    hint: "seed is a name you can use inside the function. Each call hands it a different crop.",
    solution: `fn plant_pair(seed: Entity) {\n    plant(seed);\n    move_dir(Direction::East);\n    plant(seed);\n}\n\nfn main() {\n    plant_pair(Entity::Carrot);\n    move_dir(Direction::East);\n    plant_pair(Entity::Tomato);\n}\n`,
    scenario: { ...FIELD, ground: [soilRow(4)] },
    goals: [
      { text: "Carrots at x = 0 and 1", check: (r) => ok(r) && r.farm.cropAt(0, 0)?.kind === "Carrot" && r.farm.cropAt(1, 0)?.kind === "Carrot" },
      { text: "Tomatoes at x = 2 and 3", check: (r) => ok(r) && r.farm.cropAt(2, 0)?.kind === "Tomato" && r.farm.cropAt(3, 0)?.kind === "Tomato" },
      { text: "plant_pair takes an Entity parameter", check: (_r, s) => /fn\s+plant_pair\s*\(\s*seed\s*:\s*Entity\s*\)/.test(s) },
    ],
  },
  {
    id: "wait-for-ripe",
    chapter: "Level 7 · Challenges",
    title: "Wait for Ripe",
    concept: "A while loop with ! keeps going until a crop is ready, so you never guess the time",
    brief:
      "Plant a Carrot on the Soil under the drone. A carrot is not ready at once. Step 1: plant(Entity::Carrot); Step 2: while !can_harvest() { wait(); } (! means not) Step 3: harvest(); Read the tag while it waits: ready turns true when the loop ends.",
    starter: `fn main() {\n    // 1. plant a Carrot\n    // 2. wait while the crop is not ready\n    // 3. harvest it\n}\n`,
    hint: "! flips a true-or-false answer. !can_harvest() is true while the crop is still growing, so the loop waits.",
    solution: `fn main() {\n    plant(Entity::Carrot);\n    while !can_harvest() {\n        wait();\n    }\n    harvest();\n}\n`,
    scenario: { ...FIELD, ground: [["Soil"]] },
    goals: [
      { text: "The carrot was harvested", check: (r) => ok(r) && r.frames.at(-1)?.harvested === 1 },
      { text: "Uses while !can_harvest()", check: (_r, s) => /while\s+!\s*can_harvest\(\)/.test(s) },
    ],
  },
  {
    id: "harvest-the-ripe-row",
    chapter: "Level 7 · Challenges",
    title: "Harvest the Ripe Rows",
    concept: "A loop with an if checks each tile and acts only where the answer is yes, and a second row is swept back",
    brief:
      "Two rows of seven tiles. Row 0: carrots on 0, 2 and 4 are ripe, pumpkins on 1, 3 and 5 are still growing. Row 1: carrots on 2, 4 and 6 are ripe, pumpkins on 1, 3 and 5 are growing. Walk row 0 East, checking each tile. Then step South and walk row 1 West, checking each tile. Harvest only where can_harvest() is true. Finish on row 1, tile 0, with six carrots picked.",
    starter: `fn main() {\n    // row 0: loop six times, harvest if ready, move East\n    // then move South and sweep row 1 back West\n}\n`,
    hint: "Two loops. The first one moves East six times. The second starts after move_dir(Direction::South); and moves West six times. Each loop puts harvest() inside an if can_harvest() check.",
    solution: `fn main() {\n    for _ in 0..6 {\n        if can_harvest() {\n            harvest();\n        }\n        move_dir(Direction::East);\n    }\n    move_dir(Direction::South);\n    for _ in 0..6 {\n        if can_harvest() {\n            harvest();\n        }\n        move_dir(Direction::West);\n    }\n}\n`,
    scenario: {
      width: 7,
      height: 2,
      ground: [soilRow(7), soilRow(7)],
      crops: [
        { x: 0, y: 0, kind: "Carrot" as const, plantedAt: -10 },
        { x: 1, y: 0, kind: "Pumpkin" as const, plantedAt: 1000 },
        { x: 2, y: 0, kind: "Carrot" as const, plantedAt: -10 },
        { x: 3, y: 0, kind: "Pumpkin" as const, plantedAt: 1000 },
        { x: 4, y: 0, kind: "Carrot" as const, plantedAt: -10 },
        { x: 5, y: 0, kind: "Pumpkin" as const, plantedAt: 1000 },
        { x: 2, y: 1, kind: "Carrot" as const, plantedAt: -10 },
        { x: 1, y: 1, kind: "Pumpkin" as const, plantedAt: 1000 },
        { x: 4, y: 1, kind: "Carrot" as const, plantedAt: -10 },
        { x: 3, y: 1, kind: "Pumpkin" as const, plantedAt: 1000 },
        { x: 6, y: 1, kind: "Carrot" as const, plantedAt: -10 },
        { x: 5, y: 1, kind: "Pumpkin" as const, plantedAt: 1000 },
      ],
    },
    goals: [
      { text: "Exactly six carrots were harvested", check: (r) => ok(r) && r.frames.at(-1)?.harvested === 6 },
      { text: "The pumpkins in both rows are still growing", check: (r) => [1, 3, 5].every((x) => r.farm.cropAt(x, 0)?.kind === "Pumpkin" && r.farm.cropAt(x, 1)?.kind === "Pumpkin") },
      { text: "The drone finished on row 1, tile 0", check: (r) => ok(r) && r.farm.posX() === 0 && r.farm.posY() === 1 },
      { text: "Uses an if with can_harvest()", check: (_r, s) => /if\s+can_harvest\(\)/.test(s) },
    ],
  },
  {
    id: "river-crossing",
    chapter: "Level 7 · Challenges",
    title: "Fly the River",
    concept: "A river can be flown over but not planted: a loop crosses it, then the far plot is planted in a snake",
    brief:
      "Two plots of soil with a river between them. The drone can fly over water, but nothing can be tilled or planted on it. Step North once, then fly East five times with a for loop to the far plot. Plant a carrot on all nine tiles of the far plot, sweeping it in a snake. Finish on its south-east corner.",
    starter: `fn main() {\n    // 1. move North once\n    // 2. for loop: five moves East, over the river\n    // 3. plant, then sweep the far plot in a snake\n}\n`,
    hint: "The river is the three middle columns. A for loop with five move_dir(Direction::East) calls crosses it. For the snake: plant, step, plant, step, and turn at each edge of the plot.",
    solution: `fn main() {\n    move_dir(Direction::North);\n    for _ in 0..5 {\n        move_dir(Direction::East);\n    }\n    plant(Entity::Carrot);\n    move_dir(Direction::South);\n    plant(Entity::Carrot);\n    move_dir(Direction::South);\n    plant(Entity::Carrot);\n    move_dir(Direction::East);\n    plant(Entity::Carrot);\n    move_dir(Direction::North);\n    plant(Entity::Carrot);\n    move_dir(Direction::North);\n    plant(Entity::Carrot);\n    move_dir(Direction::East);\n    plant(Entity::Carrot);\n    move_dir(Direction::South);\n    plant(Entity::Carrot);\n    move_dir(Direction::South);\n    plant(Entity::Carrot);\n}\n`,
    scenario: {
      width: 10,
      height: 3,
      start: [2, 1],
      ground: [
        ["Soil", "Soil", "Soil", "Water", "Water", "Water", "Water", "Soil", "Soil", "Soil"],
        ["Soil", "Soil", "Soil", "Water", "Water", "Water", "Water", "Soil", "Soil", "Soil"],
        ["Soil", "Soil", "Soil", "Water", "Water", "Water", "Water", "Soil", "Soil", "Soil"],
      ],
    },
    goals: [
      { text: "A carrot on each of the nine far-plot tiles", check: (r) => ok(r) && [7, 8, 9].every((x) => [0, 1, 2].every((y) => r.farm.cropAt(x, y)?.kind === "Carrot")) },
      { text: "The drone flew over the river", check: (r) => r.frames.some((f) => f.x >= 3 && f.x <= 6) },
      { text: "The drone finished on the south-east corner", check: (r) => ok(r) && r.farm.posX() === 9 && r.farm.posY() === 2 },
      { text: "Uses a for loop to cross", check: (_r, s) => /for\s+_\s+in\s+0\.\.5/.test(s) },
    ],
  },
  {
    id: "two-gardens",
    chapter: "Level 7 · Challenges",
    title: "Two Gardens",
    concept: "Helper functions for each row, a snake over a 4 by 5 plot, waiting for crops to ripen, and a river crossed twice",
    brief:
      "Two plots with a river between them. Fly East over the river to the far plot. Plant its 20 tiles in a snake: rows 0 to 2 are tomatoes, rows 3 and 4 are carrots. Wait for the crops to ripen, then harvest all 20 in a snake back up the plot. Finish by flying back over the river to the start tile. Use helper functions for each row walk.",
    starter: `fn tomato_east() {\n    // plant a tomato, move East, and repeat: four tomatoes in a row\n}\n\nfn tomato_west() {\n    // four tomatoes, moving West\n}\n\nfn carrot_east() {\n    // four carrots, moving East\n}\n\nfn carrot_west() {\n    // four carrots, moving West\n}\n\nfn pick_east() {\n    // harvest, move East, and repeat: four picks in a row\n}\n\nfn pick_west() {\n    // four picks, moving West\n}\n\nfn main() {\n    // cross the river, plant the far plot in a snake, wait for it to ripen\n    // then pick it back in a snake and cross the river to the start\n}\n`,
    hint: "Crops need a few ticks before they are ripe: wait(); four times after the planting. Then the pick helpers walk the rows in reverse. After the last pick, go South twice and fly West five times.",
    solution: `fn tomato_east() {\n    plant(Entity::Tomato);\n    move_dir(Direction::East);\n    plant(Entity::Tomato);\n    move_dir(Direction::East);\n    plant(Entity::Tomato);\n    move_dir(Direction::East);\n    plant(Entity::Tomato);\n}\n\nfn tomato_west() {\n    plant(Entity::Tomato);\n    move_dir(Direction::West);\n    plant(Entity::Tomato);\n    move_dir(Direction::West);\n    plant(Entity::Tomato);\n    move_dir(Direction::West);\n    plant(Entity::Tomato);\n}\n\nfn carrot_east() {\n    plant(Entity::Carrot);\n    move_dir(Direction::East);\n    plant(Entity::Carrot);\n    move_dir(Direction::East);\n    plant(Entity::Carrot);\n    move_dir(Direction::East);\n    plant(Entity::Carrot);\n}\n\nfn carrot_west() {\n    plant(Entity::Carrot);\n    move_dir(Direction::West);\n    plant(Entity::Carrot);\n    move_dir(Direction::West);\n    plant(Entity::Carrot);\n    move_dir(Direction::West);\n    plant(Entity::Carrot);\n}\n\nfn pick_east() {\n    harvest();\n    move_dir(Direction::East);\n    harvest();\n    move_dir(Direction::East);\n    harvest();\n    move_dir(Direction::East);\n    harvest();\n}\n\nfn pick_west() {\n    harvest();\n    move_dir(Direction::West);\n    harvest();\n    move_dir(Direction::West);\n    harvest();\n    move_dir(Direction::West);\n    harvest();\n}\n\nfn main() {\n    for _ in 0..5 {\n        move_dir(Direction::East);\n    }\n    move_dir(Direction::North);\n    move_dir(Direction::North);\n    tomato_east();\n    move_dir(Direction::South);\n    tomato_west();\n    move_dir(Direction::South);\n    tomato_east();\n    move_dir(Direction::South);\n    carrot_west();\n    move_dir(Direction::South);\n    carrot_east();\n    wait();\n    wait();\n    wait();\n    wait();\n    pick_west();\n    move_dir(Direction::North);\n    pick_east();\n    move_dir(Direction::North);\n    pick_west();\n    move_dir(Direction::North);\n    pick_east();\n    move_dir(Direction::North);\n    pick_west();\n    move_dir(Direction::South);\n    move_dir(Direction::South);\n    for _ in 0..5 {\n        move_dir(Direction::West);\n    }\n}\n`,
    scenario: {
      width: 12,
      height: 5,
      start: [3, 2],
      ground: [
        ["Soil", "Soil", "Soil", "Soil", "Water", "Water", "Water", "Water", "Soil", "Soil", "Soil", "Soil"],
        ["Soil", "Soil", "Soil", "Soil", "Water", "Water", "Water", "Water", "Soil", "Soil", "Soil", "Soil"],
        ["Soil", "Soil", "Soil", "Soil", "Water", "Water", "Water", "Water", "Soil", "Soil", "Soil", "Soil"],
        ["Soil", "Soil", "Soil", "Soil", "Water", "Water", "Water", "Water", "Soil", "Soil", "Soil", "Soil"],
        ["Soil", "Soil", "Soil", "Soil", "Water", "Water", "Water", "Water", "Soil", "Soil", "Soil", "Soil"],
      ],
    },
    goals: [
      { text: "All 20 crops were harvested", check: (r) => ok(r) && r.frames.at(-1)?.harvested === 20 },
      { text: "Waited at least four ticks for the crops to ripen", check: (r) => r.frames.filter((f) => f.action.startsWith("wait")).length >= 4 },
      { text: "The drone is back on the start tile", check: (r) => ok(r) && r.farm.posX() === 3 && r.farm.posY() === 2 },
      { text: "Uses helper functions for the row walks", check: (_r, s) => /fn\s+tomato_east\s*\(/.test(s) && /fn\s+pick_west\s*\(/.test(s) },
    ],
  },
  {
    id: "zigzag-checker",
    chapter: "Level 7 · Challenges",
    title: "Zigzag Checker",
    concept: "Nested loops cover a whole field, and a rule on x and y picks the tiles",
    brief:
      "Make a 3 by 3 checkerboard. Every tile becomes Soil with till(). Plant a Carrot only where (x + y) is even: the corners and the centre. Walk row by row: East across each row, then South and back West for the next row.",
    starter: `fn main() {\n    // for each row y: for each column x: till, plant if (x + y) % 2 == 0, move East\n    // then go South and back West\n}\n`,
    hint: "A for loop inside another for loop visits every tile. The check is if (x + y) % 2 == 0 { ... }. The % gives the remainder after dividing by 2.",
    solution: `fn main() {\n    for y in 0..3 {\n        for x in 0..3 {\n            till();\n            if (x + y) % 2 == 0 {\n                plant(Entity::Carrot);\n            }\n            if x < 2 {\n                move_dir(Direction::East);\n            }\n        }\n        if y < 2 {\n            move_dir(Direction::South);\n            move_dir(Direction::West);\n            move_dir(Direction::West);\n        }\n    }\n}\n`,
    scenario: { width: 3, height: 3 },
    goals: [
      { text: "All nine tiles are Soil", check: (r) => ok(r) && (r.frames.at(-1)?.ground.every((g) => g === "Soil") ?? false) },
      { text: "Five carrots on the even tiles", check: (r) => ok(r) && r.frames.at(-1)?.crops.filter(Boolean).length === 5 },
      { text: "Carrots at the corners and the centre", check: (r) => [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]].every(([x, y]) => r.farm.cropAt(x, y)?.kind === "Carrot") },
      { text: "Uses nested for loops", check: (_r, s) => /for\s+y\s+in\s+0\.\.3[\s\S]*for\s+x\s+in\s+0\.\.3/.test(s) },
    ],
  },
];

// Which lesson unlocks each feature. Finish the lesson to use the feature.
export const FEATURE_UNLOCK_LESSON: Record<"loops" | "conditions" | "functions", string> = {
  loops: "variables",
  conditions: "for-walk",
  functions: "if-ground",
};
