export interface ApiEntry {
  signature: string;
  desc: string;
  cost?: 'action' | 'sensor' | 'free';
  note?: string;
}

export interface ApiGroup {
  id: string;
  title: string;
  blurb: string;
  entries: ApiEntry[];
}

export const API_GROUPS: ApiGroup[] = [
  {
    id: 'sensing',
    title: 'Movement & sensing',
    blurb: 'Look around, move, and read the state of a tile.',
    entries: [
      {
        signature: 'get_pos_x() -> u32',
        desc: 'Current X coordinate of this drone. Free; it does not advance the clock.',
        cost: 'free',
      },
      {
        signature: 'get_pos_y() -> u32',
        desc: 'Current Y coordinate of this drone. North increases Y; the map wraps at the edges.',
        cost: 'free',
      },
      {
        signature: 'get_world_size() -> u32',
        desc: 'Width and height of the square field: 1, 2, 4, 8, 16 or 32.',
        cost: 'free',
      },
      {
        signature: 'get_time() -> f64',
        desc: 'Current simulation time in seconds. A shift rings the bell 60 seconds after it starts.',
        cost: 'free',
      },
      {
        signature: 'move_dir(dir: Direction) -> bool',
        desc: 'Move one tile in a cardinal direction. Edges wrap around. Returns false if a hedge blocks the way.',
        cost: 'action',
      },
      {
        signature: 'can_move(dir: Direction) -> bool',
        desc: 'True when this drone could step in that direction. Hedges block movement; while wearing the dinosaur hat, field edges and your own tail also block.',
        cost: 'sensor',
      },
      {
        signature: 'get_entity_type() -> Option<Entity>',
        desc: 'What is growing on the current tile, or None if the tile is empty.',
        cost: 'sensor',
      },
      {
        signature: 'get_ground_type() -> Ground',
        desc: 'Ground::Grassland or Ground::Soil for the current tile.',
        cost: 'sensor',
      },
      {
        signature: 'get_water() -> f64',
        desc: 'Soil moisture from 0.0 to 1.0. Growth multiplier is (0.6 + 1.35 × water), capped at 1.95×.',
        cost: 'sensor',
      },
      {
        signature: 'measure() -> i64',
        desc: 'Sunflower: petals (7–15). Cactus: size (1–10). Ripe Pumpkin: tile count k² of the largest all-ripe k×k square containing it. Immature crop: growth percent (0–100). Treasure: gold value. Otherwise 0.',
        cost: 'sensor',
      },
      {
        signature: 'measure_dir(dir: Direction) -> i64',
        desc: 'Same reading as measure(), taken on the neighbouring tile without stepping onto it.',
        cost: 'sensor',
      },
      {
        signature: 'get_companion() -> Option<(Entity, u32, u32)>',
        desc: 'With Polyculture unlocked, returns the crop type and coordinates of the companion the current plant wants beside it.',
        cost: 'sensor',
      },
      {
        signature: 'locate_treasure() -> Option<(u32, u32)>',
        desc: 'Coordinates of the Treasure while a hedge maze is active.',
        cost: 'sensor',
      },
      {
        signature: 'locate_apple() -> Option<(u32, u32)>',
        desc: 'Coordinates of the next apple while wearing the dinosaur hat.',
        cost: 'sensor',
      },
    ],
  },
  {
    id: 'farming',
    title: 'Farming',
    blurb: 'Harvest, plant, till and use the tools of the trade.',
    entries: [
      {
        signature: 'can_harvest() -> bool',
        desc: 'True when the current plant is ripe and ready to harvest, or when the tile holds a Treasure chest.',
        cost: 'sensor',
      },
      {
        signature: 'harvest() -> bool',
        desc: 'Harvests the current crop. Grass → Hay; Bush and Tree → Wood; Carrot → Carrot; Sunflower → Power; Cactus → Cactus; Pumpkin square → Pumpkin; Treasure → Gold.',
        cost: 'action',
        note: 'Fertilised crops also yield half their harvest (minimum 1) as Weird Substance. A sunflower with the most petals among 10+ ripe sunflowers pays ×5.',
      },
      {
        signature: 'plant(entity: Entity) -> bool',
        desc: 'Sow a seed on the current tile. Needs the matching research. Carrot, Pumpkin, Sunflower and Cactus require Soil; Grass, Bush and Tree grow on either ground.',
        cost: 'action',
        note: 'Grass may replace Grass, and any seed may replace DeadPumpkin. Only Grass may replace a living Grass plant.',
      },
      {
        signature: 'till() -> bool',
        desc: 'Flip Grassland ↔ Soil and clear a DeadPumpkin. Fails while a living plant occupies the tile.',
        cost: 'action',
      },
      {
        signature: 'swap(dir: Direction) -> bool',
        desc: 'Swap the plants on this tile and the neighbouring tile without moving. Requires Cactus research; never moves hedges, treasure, apples or dinosaur tail segments.',
        cost: 'action',
      },
      {
        signature: 'use_item(item: Item) -> bool',
        desc: 'Use one tool item: Item::Water, Item::Fertilizer, or a single dose of Item::WeirdSubstance.',
        cost: 'action',
        note: 'Water adds 0.25 + 0.12 × Watering level moisture. Fertilizer adds 1.5 + 0.75 × Fertilizer level seconds of growth once per crop.',
      },
      {
        signature: 'use_item_n(item: Item, amount: u32) -> bool',
        desc: 'Use a precise amount of Item::WeirdSubstance. Grows a hedge maze when standing on a Bush (or re-rolls the maze on a Treasure).',
        cost: 'action',
        note: 'Dose = field size × 2^(Mazes level − 1). Requires at least dose in stock. Afterwards the drone is moved to (0, 0).',
      },
    ],
  },
  {
    id: 'drones',
    title: 'Drones & hats',
    blurb: 'Parallel workers and prehistoric accessories.',
    entries: [
      {
        signature: 'spawn_drone(task: fn()) -> bool',
        desc: 'Deploy a helper drone that runs the named function on its own thread. Requires Megafarm; the fleet cap is 2 drones at level 1, 4 at level 2, 8 at level 3 and 16 at level 4.',
        cost: 'action',
        note: 'The helper starts on the parent’s tile. It runs until the shift ends; there is no way to stop it early.',
      },
      {
        signature: 'join() -> bool',
        desc: 'Wait until all helper drones spawned by this drone have finished. Free.',
        cost: 'free',
      },
      {
        signature: 'max_drones() -> u32',
        desc: 'Total drones allowed at the current Megafarm level: 1 (the root drone) at level 0, then 2, 4, 8 and 16. Only the root counts as a worker until Megafarm is researched, so spawn_drone() needs at least Megafarm 1.',
        cost: 'free',
      },
      {
        signature: 'change_hat(hat: Hat) -> bool',
        desc: 'Hat::Dinosaur puts on the dinosaur hat (needs Dinosaurs research and no active maze). Hat::Straw takes it off and cashes the tail out as length² × level Bone.',
        cost: 'action',
        note: 'Wearing the hat turns your drone into a growing tail. Apples cost 4 × level Cactus; eating one adds a tail segment and places a new apple on a free tile. The tail also cashes out automatically when the shift ends.',
      },
    ],
  },
  {
    id: 'economy',
    title: 'Research & economy',
    blurb: 'The same upgrades you can buy in the Research tab are available from Rust.',
    entries: [
      {
        signature: 'unlock(tech: Unlock) -> bool',
        desc: 'Buy the next level of a research topic using the farm’s stored resources. Free; equivalent to clicking Buy in the Research tab.',
        cost: 'free',
        note: 'Expand resets the field and clears every plant. Calling unlock() from code mid-shift takes effect immediately.',
      },
      {
        signature: 'get_cost(tech: Unlock) -> Vec<(Item, u64)>',
        desc: 'Cost of the next level as (item, amount) pairs, or an empty vector when already at max level.',
        cost: 'free',
      },
      {
        signature: 'num_unlocked(tech: Unlock) -> u32',
        desc: 'Current level of a research topic (0 when not yet researched).',
        cost: 'free',
      },
      {
        signature: 'num_items(item: Item) -> u64',
        desc: 'How many of a resource are stored in the silo right now. Sensor-only tools such as Water and Fertilizer return 0.',
        cost: 'free',
        note: 'Use it to decide mid-shift whether you can afford an unlock() or whether a crop harvest will pay for the next upgrade.',
      },
    ],
  },
];

export interface ApiTypeDef {
  name: string;
  desc: string;
  variants: string[];
}

export const API_TYPES: ApiTypeDef[] = [
  {
    name: 'Direction',
    desc: 'Cardinal movement. North is +Y, East is +X.',
    variants: ['North', 'East', 'South', 'West'],
  },
  {
    name: 'Ground',
    desc: 'Ground under a tile. Crop plants need Soil; grassland sprouts wild grass after 0.5s bare.',
    variants: ['Grassland', 'Soil'],
  },
  {
    name: 'Entity',
    desc: 'What get_entity_type() can report and what plant() accepts as seed.',
    variants: [
      'Grass',
      'Bush',
      'Tree',
      'Carrot',
      'Pumpkin',
      'DeadPumpkin',
      'Sunflower',
      'Cactus',
      'Hedge',
      'Treasure',
      'Apple',
      'Dinosaur',
    ],
  },
  {
    name: 'Item',
    desc: 'Resources stored in the silo and tool items passed to use_item().',
    variants: [
      'Hay',
      'Wood',
      'Carrot',
      'Pumpkin',
      'Power',
      'Cactus',
      'Gold',
      'Bone',
      'WeirdSubstance',
      'Water',
      'Fertilizer',
    ],
  },
  {
    name: 'Hat',
    desc: 'Headgear for change_hat().',
    variants: ['Straw', 'Dinosaur'],
  },
  {
    name: 'Unlock',
    desc: 'Research topics accepted by unlock(), get_cost() and num_unlocked().',
    variants: [
      'Plant',
      'Expand',
      'Grass',
      'Speed',
      'Trees',
      'Carrots',
      'Watering',
      'Fertilizer',
      'Pumpkins',
      'Sunflowers',
      'Megafarm',
      'Cactus',
      'Polyculture',
      'Mazes',
      'Dinosaurs',
      'Leaderboard',
    ],
  },
];

export const FIELD_RULES: { title: string; body: string }[] = [
  {
    title: 'The 60-second shift',
    body: 'Every click of Run compiles your Rust, runs it natively, and lets it work for 60 simulated seconds. Base action cost is 0.25s; sensor calls cost 0.05s. Both are multiplied by 0.88^Overclock.',
  },
  {
    title: 'Wet soil grows faster',
    body: 'Growth rate = 0.6 + 1.35 × water (0.6×–1.95×). Water evaporates at 0.012 per second, so watering is a constant chore. A crowded tree (another Tree orthogonally adjacent) grows at 0.7×.',
  },
  {
    title: 'Yield table',
    body: 'Grass: 1 + Hay Cultivar level per 1s. Bush: max(1, Trees level) Wood per 4s. Tree: 1 + Trees level Wood per 7s. Carrot: 1 + Carrots level per 6s. Sunflower: 2 + 2 × Sunflowers level Power per 5s. Pumpkin square (side k): k² × min(k, 6) × Pumpkins level per 5s. Cactus: size² × Cactus level per 2s.',
  },
  {
    title: 'Companions',
    body: 'Polyculture wants Grass→Carrot, Carrot→Bush, Bush→Grass, Tree→Bush, Sunflower→Carrot. The target neighbour is (x×3 + y×5) mod 4 (0=N, 1=E, 2=S, 3=W). Harvesting beside a matching living companion adds 30% / 60% / 90% bonus yield.',
  },
  {
    title: 'Mazes',
    body: 'Dose = size × 2^(Mazes level − 1). Treasure pays size × 20 × 2^(Mazes level − 1) Gold. Use Weird Substance on the Treasure to abandon and re-roll the maze. Hedges block movement, and harvesting the chest clears the whole maze.',
  },
  {
    title: 'Dinosaurs',
    body: 'Apples cost 4 × level Cactus. Moving onto or off the apple tile eats it, grows the tail by one segment and spawns a new apple on a random free tile. You cannot move into your own tail; edges are walls. change_hat(Hat::Straw) or the shift bell pays tail_len² × level Bone.',
  },
];
