export interface CodeTemplate {
  id: string;
  name: string;
  description: string;
  code: string;
}

export const STARTER_CODE = `use farm::*;

fn main() {
    // Wild grass sprouts on empty grassland. Cut it down for Hay,
    // then spend your first harvest in the Research tab.
    loop {
        if can_harvest() {
            harvest();
        }
    }
}
`;

const GRID_LOOP_HEAD = `use farm::*;

fn main() {
    loop {
        let size = get_world_size();
        for _ in 0..size {
            for _ in 0..size {
`;

const GRID_LOOP_TAIL = `                move_dir(Direction::East);
            }
            move_dir(Direction::North);
        }
    }
}
`;

function cropLoop(plant: string, extra = ''): string {
  return `${GRID_LOOP_HEAD}                ${extra}if can_harvest() {
                    harvest();
                }
                if get_entity_type() == Some(Entity::DeadPumpkin) {
                    till();
                }
                if get_entity_type().is_none() {
                    if get_ground_type() == Ground::Grassland {
                        till();
                    }
                    plant(Entity::${plant});
                }
${GRID_LOOP_TAIL}`;
}

export const TEMPLATES: CodeTemplate[] = [
  {
    id: 'starter',
    name: 'Wild harvest',
    description: 'Cut the wild grass that sprouts on its own.',
    code: STARTER_CODE,
  },
  {
    id: 'grass',
    name: 'Grass cycle',
    description: 'Replant every empty tile with Grass.',
    code: `use farm::*;

fn main() {
    loop {
        if can_harvest() {
            harvest();
        }
        if get_entity_type().is_none() {
            plant(Entity::Grass);
        }
    }
}
`,
  },
  {
    id: 'grid',
    name: 'Full-field sweep',
    description: 'Walk a snake-like loop over every tile.',
    code: `${GRID_LOOP_HEAD}                if can_harvest() {
                    harvest();
                }
                if get_entity_type().is_none() {
                    plant(Entity::Grass);
                }
${GRID_LOOP_TAIL}`,
  },
  {
    id: 'carrot',
    name: 'Carrot patch',
    description: 'Till grassland into soil and sow carrots everywhere.',
    code: cropLoop('Carrot'),
  },
  {
    id: 'carrot_water',
    name: 'Irrigated carrots',
    description: 'Water thirsty tiles while the carrots grow.',
    code: `${GRID_LOOP_HEAD}                if can_harvest() {
                    harvest();
                }
                if get_entity_type().is_none() {
                    if get_ground_type() == Ground::Grassland {
                        till();
                    }
                    plant(Entity::Carrot);
                } else if get_water() < 0.8 {
                    use_item(Item::Water);
                }
${GRID_LOOP_TAIL}`,
  },
  {
    id: 'pumpkin',
    name: 'Pumpkin patch',
    description: 'Sow pumpkins and clear out any that rot.',
    code: cropLoop('Pumpkin'),
  },
  {
    id: 'sunflower',
    name: 'Sunflower field',
    description: 'Cover the farm in sunflowers for Power.',
    code: cropLoop('Sunflower'),
  },
  {
    id: 'cactus',
    name: 'Cactus garden',
    description: 'Sow cacti; chain-harvesting rewards sorted rows and columns.',
    code: cropLoop('Cactus'),
  },
  {
    id: 'drones',
    name: 'Twin drones',
    description: 'Send a helper drone east while the leader walks north.',
    code: `use farm::*;

fn helper() {
    loop {
        if can_harvest() {
            harvest();
        }
        if get_entity_type().is_none() {
            plant(Entity::Grass);
        }
        move_dir(Direction::East);
    }
}

fn main() {
    spawn_drone(helper);
    loop {
        if can_harvest() {
            harvest();
        }
        if get_entity_type().is_none() {
            plant(Entity::Grass);
        }
        move_dir(Direction::North);
    }
}
`,
  },
  {
    id: 'guild',
    name: 'Sunflower guild',
    description: 'Checkerboard Sunflowers and Carrots: cut blooms first, then roots, then re-sow.',
    code: `use farm::*;

fn main() {
    loop {
        let size = get_world_size();
        // Pass 1: Sunflowers only (even parity) while every Carrot companion lives.
        for _ in 0..size {
            for _ in 0..size {
                if (get_pos_x() + get_pos_y()) % 2 == 0 && can_harvest() {
                    harvest();
                }
                move_dir(Direction::East);
            }
            move_dir(Direction::North);
        }
        // Pass 2: Carrots only (odd parity).
        for _ in 0..size {
            for _ in 0..size {
                if (get_pos_x() + get_pos_y()) % 2 != 0 && can_harvest() {
                    harvest();
                }
                move_dir(Direction::East);
            }
            move_dir(Direction::North);
        }
        // Re-sow the checkerboard on Soil.
        for _ in 0..size {
            for _ in 0..size {
                if get_entity_type().is_none() {
                    if get_ground_type() == Ground::Grassland {
                        till();
                    }
                    if (get_pos_x() + get_pos_y()) % 2 == 0 {
                        plant(Entity::Sunflower);
                    } else {
                        plant(Entity::Carrot);
                    }
                }
                move_dir(Direction::East);
            }
            move_dir(Direction::North);
        }
    }
}
`,
  },
  {
    id: 'maze',
    name: 'Hedge maze solver',
    description: 'Grow a maze on a Bush, then search it with a recursive DFS and a u64 visited set (up to 8×8).',
    code: `use farm::*;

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

fn find_bush() -> bool {
    let size = get_world_size();
    for _ in 0..size {
        for _ in 0..size {
            if get_entity_type() == Some(Entity::Bush) {
                return true;
            }
            move_dir(Direction::East);
        }
        move_dir(Direction::North);
    }
    false
}

fn main() {
    if get_world_size() > 8 || num_unlocked(Unlock::Mazes) == 0 {
        return;
    }
    if !find_bush() {
        return;
    }
    // Needs enough Weird Substance for the field's maze dose.
    if use_item(Item::WeirdSubstance) {
        let start = idx(get_pos_x(), get_pos_y());
        let mut seen = 1u64 << start;
        if explore(&mut seen) {
            harvest();
        }
    }
}
`,
  },
  {
    id: 'dino',
    name: 'Dinosaur apples',
    description: 'Wear the Dinosaur hat, chase apples reported by locate_apple(), then cash out the tail.',
    code: `use farm::*;

fn crawl(tx: u32, ty: u32) -> bool {
    let mut guard = 0;
    while (get_pos_x() != tx || get_pos_y() != ty) && guard < 64 {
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
        } else if can_move(Direction::East) {
            move_dir(Direction::East);
        } else if can_move(Direction::West) {
            move_dir(Direction::West);
        } else if can_move(Direction::North) {
            move_dir(Direction::North);
        } else if can_move(Direction::South) {
            move_dir(Direction::South);
        } else {
            break;
        }
    }
    get_pos_x() == tx && get_pos_y() == ty
}

fn main() {
    if num_unlocked(Unlock::Dinosaurs) == 0 {
        return;
    }
    change_hat(Hat::Dinosaur);
    // Step off the starting tile to eat the first apple.
    move_dir(Direction::East);
    let mut apples = 0;
    while apples < 64 {
        let Some((ax, ay)) = locate_apple() else {
            break;
        };
        if !crawl(ax, ay) {
            break;
        }
        apples += 1;
    }
    change_hat(Hat::Straw);
}
`,
  },
];

export const templateById = (id: string): CodeTemplate | undefined =>
  TEMPLATES.find((t) => t.id === id);
