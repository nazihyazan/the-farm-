//! The Rust trail: each lesson has a brief, starter code, goals checked against
//! the real run, a hint and a reference solution.

use crate::farm::{CropKind, CropSpec, Ground, Scenario};
use crate::runner::RunResult;

pub struct Goal {
    pub text: &'static str,
    pub check: Box<dyn Fn(&RunResult, &str) -> bool>,
}

pub struct Lesson {
    pub id: &'static str,
    pub chapter: &'static str,
    pub title: &'static str,
    pub concept: &'static str,
    pub brief: &'static str,
    pub starter: &'static str,
    pub hint: &'static str,
    pub solution: &'static str,
    pub scenario: Scenario,
    pub goals: Vec<Goal>,
}

/// Which lesson unlocks each feature: (feature, lesson id).
pub const FEATURE_UNLOCK: [(&str, &str); 3] = [
    ("loops", "variables"),
    ("conditions", "for-walk"),
    ("functions", "if-ground"),
];

fn goal(text: &'static str, f: impl Fn(&RunResult, &str) -> bool + 'static) -> Goal {
    Goal {
        text,
        check: Box::new(f),
    }
}

/// True when some line defines a function other than main.
fn has_user_fn(src: &str) -> bool {
    src.lines().any(|l| {
        let t = l.trim_start();
        t.starts_with("fn ") && !t.starts_with("fn main")
    })
}

fn has_printed(r: &RunResult, text: &str) -> bool {
    r.output.iter().any(|o| o.as_str() == text)
}

pub fn lessons() -> Vec<Lesson> {
    let field = || Scenario::field(4, 4);
    vec![
        Lesson {
            id: "hello",
            chapter: "1 - First steps",
            title: "Hello, Farm!",
            concept: "println! prints text from your program",
            brief: "Make the drone introduce itself. Print exactly: Hello, farm!",
            starter: "fn main() {\n    // Write your println! here\n}\n",
            hint: "println!(\"...\") prints a line. The text goes inside the quotes.",
            solution: "fn main() {\n    println!(\"Hello, farm!\");\n}\n",
            scenario: field(),
            goals: vec![goal("Print \"Hello, farm!\"", |r, _| {
                r.succeeded() && has_printed(r, "Hello, farm!")
            })],
        },
        Lesson {
            id: "first-move",
            chapter: "1 - First steps",
            title: "First Move",
            concept: "Calling a function with an enum argument",
            brief: "Fly the drone one tile east. Direction::East is an enum value; move_dir takes it.",
            starter: "fn main() {\n    // move the drone one tile East\n}\n",
            hint: "move_dir(Direction::East); moves the drone. Check the drone's x position on the farm.",
            solution: "fn main() {\n    move_dir(Direction::East);\n}\n",
            scenario: field(),
            goals: vec![
                goal("Drone ends at x = 1", |r, _| r.succeeded() && r.farm.x == 1),
                goal("Drone stays on row 0", |r, _| r.farm.y == 0),
            ],
        },
        Lesson {
            id: "variables",
            chapter: "1 - First steps",
            title: "Counting Steps",
            concept: "let, let mut and reassignment",
            brief: "Keep a counter in a variable. Create `let mut steps = 0;`, add 1 for each of 3 moves East, then print the count.",
            starter: "fn main() {\n    let mut steps = 0;\n    // move East three times, adding 1 to steps each time\n    println!(\"Steps: {}\", steps);\n}\n",
            hint: "A variable needs `mut` to change. steps += 1; adds one. Put the move and the add together.",
            solution: "fn main() {\n    let mut steps = 0;\n    move_dir(Direction::East);\n    steps += 1;\n    move_dir(Direction::East);\n    steps += 1;\n    move_dir(Direction::East);\n    steps += 1;\n    println!(\"Steps: {}\", steps);\n}\n",
            scenario: field(),
            goals: vec![
                goal("Drone ends at x = 3", |r, _| r.succeeded() && r.farm.x == 3),
                goal("Print \"Steps: 3\"", |r, _| has_printed(r, "Steps: 3")),
            ],
        },
        Lesson {
            id: "for-walk",
            chapter: "2 - Loops and decisions",
            title: "Walk the Row",
            concept: "for loops over a range",
            brief: "Use a for loop to walk the drone three tiles East instead of writing three move_dir lines. Use 0..3.",
            starter: "fn main() {\n    // loop 3 times, moving East each time\n}\n",
            hint: "for _ in 0..3 { ... } runs the body 3 times. The underscore means: I don't need the number.",
            solution: "fn main() {\n    for _ in 0..3 {\n        move_dir(Direction::East);\n    }\n}\n",
            scenario: field(),
            goals: vec![
                goal("Drone ends at x = 3", |r, _| r.succeeded() && r.farm.x == 3),
                goal("Uses a for loop", |_, s| s.contains("for ") && s.contains(" in ")),
            ],
        },
        Lesson {
            id: "if-ground",
            chapter: "2 - Loops and decisions",
            title: "Till Only Grass",
            concept: "if with a comparison and an enum",
            brief: "The first row has alternating ground: Soil and Grassland. Walk the row East and call till() only on Grassland tiles. Leave Soil alone.",
            starter: "fn main() {\n    for _ in 0..4 {\n        // if this tile is Grassland, till it\n        move_dir(Direction::East);\n    }\n}\n",
            hint: "Use get_ground_type() == GroundType::Grassland as the if condition. Decide before you move.",
            solution: "fn main() {\n    for _ in 0..4 {\n        if get_ground_type() == GroundType::Grassland {\n            till();\n        }\n        move_dir(Direction::East);\n    }\n}\n",
            scenario: Scenario {
                ground: vec![vec![
                    Ground::Soil,
                    Ground::Grassland,
                    Ground::Soil,
                    Ground::Grassland,
                ]],
                ..field()
            },
            goals: vec![
                goal("Tills exactly the two grass tiles", |r, _| {
                    r.succeeded() && r.farm.stats.tills == 2
                }),
                goal("Row 0 is all Soil at the end", |r, _| {
                    r.succeeded() && (0..4).all(|x| r.farm.ground_at(x, 0) == Ground::Soil)
                }),
            ],
        },
        Lesson {
            id: "functions",
            chapter: "3 - Functions",
            title: "Your Own Function",
            concept: "fn defines a reusable block of code",
            brief: "Write a function `step_east()` that moves the drone one tile East. Call it twice from main.",
            starter: "fn step_east() {\n    // move one tile East\n}\n\nfn main() {\n    // call step_east twice\n}\n",
            hint: "fn name() { ... } defines a function. Call it with name(); inside main.",
            solution: "fn step_east() {\n    move_dir(Direction::East);\n}\n\nfn main() {\n    step_east();\n    step_east();\n}\n",
            scenario: field(),
            goals: vec![
                goal("Drone ends at x = 2", |r, _| r.succeeded() && r.farm.x == 2),
                goal("Defines a function other than main", |_, s| has_user_fn(s)),
            ],
        },
        Lesson {
            id: "return-values",
            chapter: "3 - Functions",
            title: "Functions Give Back",
            concept: "Parameters, types (i32) and return values",
            brief: "Write `fn double(n: i32) -> i32` that returns n times 2. The last expression without a semicolon is returned. Print double(21).",
            starter: "fn double(n: i32) -> i32 {\n    // return n * 2\n}\n\nfn main() {\n    println!(\"{}\", double(21));\n}\n",
            hint: "A function body's last expression (no semicolon) is its return value. Try: n * 2",
            solution: "fn double(n: i32) -> i32 {\n    n * 2\n}\n\nfn main() {\n    println!(\"{}\", double(21));\n}\n",
            scenario: field(),
            goals: vec![
                goal("Prints 42", |r, _| r.succeeded() && has_printed(r, "42")),
                goal("Defines double with an i32 parameter and return type", |_, s| {
                    s.contains("fn double(") && s.contains("n: i32") && s.contains("-> i32")
                }),
            ],
        },
        Lesson {
            id: "plant-one",
            chapter: "4 - Growing crops",
            title: "First Crop",
            concept: "Enum variants as arguments: plant(Entity::Carrot)",
            brief: "The drone stands on a Soil tile. Plant a Carrot on it. Planting needs Soil, so this tile is ready.",
            starter: "fn main() {\n    // plant a carrot on this tile\n}\n",
            hint: "plant(Entity::Carrot); plants on the tile the drone is standing on.",
            solution: "fn main() {\n    plant(Entity::Carrot);\n}\n",
            scenario: Scenario {
                ground: vec![vec![Ground::Soil]],
                ..field()
            },
            goals: vec![goal("A carrot is planted at (0, 0)", |r, _| {
                r.succeeded() && r.farm.crop_at(0, 0).map(|c| c.kind) == Some(CropKind::Carrot)
            })],
        },
        Lesson {
            id: "patience",
            chapter: "4 - Growing crops",
            title: "Be Patient",
            concept: "while loops and bool conditions",
            brief: "Carrots need time to ripen. After planting, wait() until can_harvest() is true, then harvest() the carrot.",
            starter: "fn main() {\n    plant(Entity::Carrot);\n    // wait until can_harvest() is true, then harvest\n}\n",
            hint: "while !can_harvest() { wait(); } keeps waiting. Then call harvest();",
            solution: "fn main() {\n    plant(Entity::Carrot);\n    while !can_harvest() {\n        wait();\n    }\n    harvest();\n}\n",
            scenario: Scenario {
                ground: vec![vec![Ground::Soil]],
                ..field()
            },
            goals: vec![goal("Harvest one carrot", |r, _| {
                r.succeeded() && r.farm.harvested >= 1
            })],
        },
        Lesson {
            id: "plant-row",
            chapter: "4 - Growing crops",
            title: "A Row of Carrots",
            concept: "Combining loops, function calls and state",
            brief: "The first row is all Soil. Plant a Carrot on each of its four tiles, moving East between them.",
            starter: "fn main() {\n    for _ in 0..4 {\n        // plant a carrot, then move East\n    }\n}\n",
            hint: "Inside the loop: plant(Entity::Carrot); then move_dir(Direction::East);",
            solution: "fn main() {\n    for _ in 0..4 {\n        plant(Entity::Carrot);\n        move_dir(Direction::East);\n    }\n}\n",
            scenario: Scenario {
                ground: vec![vec![Ground::Soil, Ground::Soil, Ground::Soil, Ground::Soil]],
                ..field()
            },
            goals: vec![goal("Four carrots in row 0", |r, _| {
                r.succeeded()
                    && (0..4).all(|x| r.farm.crop_at(x, 0).map(|c| c.kind) == Some(CropKind::Carrot))
            })],
        },
        Lesson {
            id: "harvest-field",
            chapter: "4 - Growing crops",
            title: "Harvest the Field",
            concept: "Using sensors inside a loop",
            brief: "Four carrots are already planted in row 0 and need time to ripen. Walk the row and harvest each carrot once it is ready.",
            starter: "fn main() {\n    for _ in 0..4 {\n        // wait until ready, harvest, then move East\n    }\n}\n",
            hint: "Inside the loop: while !can_harvest() { wait(); } then harvest(); then move_dir(Direction::East);",
            solution: "fn main() {\n    for _ in 0..4 {\n        while !can_harvest() {\n            wait();\n        }\n        harvest();\n        move_dir(Direction::East);\n    }\n}\n",
            scenario: Scenario {
                ground: vec![vec![Ground::Soil, Ground::Soil, Ground::Soil, Ground::Soil]],
                crops: (0..4)
                    .map(|x| CropSpec {
                        x,
                        y: 0,
                        kind: CropKind::Carrot,
                        planted_at: 0,
                    })
                    .collect(),
                ..field()
            },
            goals: vec![goal("Harvest all four carrots", |r, _| {
                r.succeeded() && r.farm.harvested == 4
            })],
        },
        Lesson {
            id: "capstone",
            chapter: "4 - Growing crops",
            title: "Capstone: Full Field",
            concept: "Functions, loops and sensors working together",
            brief: "Plant and harvest the whole 4x4 field. Write a helper `fn grow_tile()` that tills, plants a carrot, waits until it is ready and harvests it. Then loop over the rows and columns with move_dir.",
            starter: "fn grow_tile() {\n    // till, plant, wait, harvest\n}\n\nfn main() {\n    // visit all 16 tiles with a nested loop\n}\n",
            hint: "Use a nested for loop: the outer one goes over rows, the inner one over columns. Move South at the end of each row.",
            solution: "fn grow_tile() {\n    till();\n    plant(Entity::Carrot);\n    while !can_harvest() {\n        wait();\n    }\n    harvest();\n}\n\nfn main() {\n    for _row in 0..4 {\n        for _col in 0..4 {\n            grow_tile();\n            move_dir(Direction::East);\n        }\n        move_dir(Direction::South);\n    }\n}\n",
            scenario: field(),
            goals: vec![
                goal("Harvest all 16 tiles", |r, _| r.succeeded() && r.farm.harvested == 16),
                goal("Uses a nested loop and a helper function", |_, s| {
                    has_user_fn(s) && s.matches("for ").count() >= 2
                }),
            ],
        },
    ]
}
