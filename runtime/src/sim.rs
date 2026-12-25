use crate::economy::*;
use crate::types::*;
use std::cell::RefCell;
use std::collections::{BTreeMap, BTreeSet, HashSet, VecDeque};
use std::io::Write;
use std::ops::{Deref, DerefMut};
use std::panic::Location;
use std::sync::{Condvar, Mutex, MutexGuard, OnceLock};

#[derive(Clone, Copy, Debug, Default)]
pub struct DroneCtx {
    pub id: u32,
    pub x: u32,
    pub y: u32,
}

struct PendingTrace {
    t0: f64,
    t1: f64,
    line: u32,
    col: u32,
    api: &'static str,
    sensor: bool,
    from_x: u32,
    from_y: u32,
    spawned: Option<u32>,
}

thread_local! {
    static CTX: RefCell<DroneCtx> = const { RefCell::new(DroneCtx { id: 0, x: 0, y: 0 }) };
    static CHILDREN: RefCell<Vec<u32>> = const { RefCell::new(Vec::new()) };
    static PENDING_TRACE: RefCell<Option<PendingTrace>> = const { RefCell::new(None) };
}

fn ctx_get() -> DroneCtx {
    CTX.with(|c| *c.borrow())
}

fn ctx_set(c: DroneCtx) {
    CTX.with(|cell| *cell.borrow_mut() = c);
}

struct DinoState {
    active: bool,
    wearer: u32,
    tail: VecDeque<(u32, u32)>,
    tail_len: u32,
    apple: Option<(u32, u32)>,
}

impl Default for DinoState {
    fn default() -> Self {
        Self {
            active: false,
            wearer: 0,
            tail: VecDeque::new(),
            tail_len: 0,
            apple: None,
        }
    }
}

struct Drone {
    at: f64,
    x: u32,
    y: u32,
    waiting_on: BTreeSet<u32>,
}

struct Shared {
    state: GameState,
    events: Vec<Event>,
    actions: u64,
    api_calls: u64,
    start_time: f64,
    shift_end: f64,
    result_path: String,
    next_drone_id: u32,
    /// Live drones by id; the lead drone is id 0.
    drones: BTreeMap<u32, Drone>,
    /// Finish time of drones whose thread has exited.
    done: BTreeMap<u32, f64>,
    dino: DinoState,
    budget_hit: bool,
    /// Per-API-call execution trace powering code/drone synchronisation.
    trace: Vec<TraceStep>,
}

impl Shared {
    fn push_trace(&mut self, step: TraceStep) {
        let limit = if step.kind == "leave" {
            MAX_TRACE + 512
        } else {
            MAX_TRACE
        };
        if self.trace.len() < limit {
            self.trace.push(step);
        }
    }
}

/// Guard returned by `begin`. Derefs to the shared farm state for the caller;
/// the trace entry itself is recorded in `commit` once the action is known.
struct CallGuard {
    sh: MutexGuard<'static, Shared>,
}

impl Deref for CallGuard {
    type Target = Shared;

    fn deref(&self) -> &Shared {
        &self.sh
    }
}

impl DerefMut for CallGuard {
    fn deref_mut(&mut self) -> &mut Shared {
        &mut self.sh
    }
}

struct Global {
    shared: Mutex<Shared>,
    cv: Condvar,
}

static GLOBAL: OnceLock<Global> = OnceLock::new();

fn global() -> &'static Global {
    GLOBAL.get().expect("farm runtime was not started through run_program")
}

fn lock_global() -> MutexGuard<'static, Shared> {
    global().shared.lock().unwrap_or_else(|e| e.into_inner())
}

fn round4(v: f64) -> f64 {
    (v * 10_000.0).round() / 10_000.0
}

#[derive(Default)]
struct Out {
    events: Vec<Event>,
    patches: BTreeMap<usize, Tile>,
    res: BTreeMap<Item, i64>,
}

impl Out {
    fn new() -> Self {
        Self::default()
    }

    fn add_res(&mut self, item: Item, delta: i64) {
        if delta != 0 {
            *self.res.entry(item).or_insert(0) += delta;
        }
    }
}

#[derive(Clone, Copy)]
enum CostKind {
    Sensor,
    Action,
    UseItem,
}

fn action_cost(sh: &Shared, kind: CostKind) -> f64 {
    let factor = speed_factor(sh.state.level(Unlock::Speed));
    let base = match kind {
        CostKind::Sensor => BASE_SENSOR_COST,
        CostKind::Action => BASE_ACTION_COST,
        CostKind::UseItem => BASE_ACTION_COST * 0.72,
    };
    base * factor
}

fn base_event(t: f64, kind: &str, ctx: DroneCtx) -> Event {
    Event {
        t: round4(t),
        kind: kind.to_string(),
        drone: ctx.id,
        x: ctx.x,
        y: ctx.y,
        text: None,
        res: BTreeMap::new(),
        patches: Vec::new(),
        unlock: None,
        new_drone: None,
        snapshot: None,
    }
}

fn attach(out: &mut Out, mut ev: Event) {
    let patches = std::mem::take(&mut out.patches)
        .into_iter()
        .map(|(i, tile)| TilePatch { i, tile })
        .collect();
    ev.patches = patches;
    if ev.snapshot.is_none() {
        ev.res = std::mem::take(&mut out.res);
    } else {
        out.res.clear();
    }
    out.events.push(ev);
}

pub(crate) fn needed_for(kind: PlantKind) -> f64 {
    match kind {
        PlantKind::Grass => 1.0,
        PlantKind::Bush => 4.0,
        PlantKind::Tree => 7.0,
        PlantKind::Carrot => 6.0,
        PlantKind::Pumpkin => 5.0,
        PlantKind::Sunflower => 5.0,
        PlantKind::Cactus => 2.0,
        _ => 0.0,
    }
}

fn growth_rate(state: &GameState, idx: usize, plant: &PlantState) -> f64 {
    if plant.kind.is_special() || plant.is_mature() {
        return 0.0;
    }
    let s = state.size as usize;
    let tile = &state.tiles[idx];
    let mut mult = water_growth_multiplier(tile.water);
    if plant.kind == PlantKind::Tree {
        let x = idx % s;
        let y = idx / s;
        let mut crowded = false;
        for &(dx, dy) in &[(0i64, 1i64), (1, 0), (0, -1), (-1, 0)] {
            let (nx, ny) = state.wrap(x as i64 + dx, y as i64 + dy);
            let ni = state.idx(nx, ny);
            if let Some(p) = &state.tiles[ni].plant {
                if p.kind == PlantKind::Tree {
                    crowded = true;
                    break;
                }
            }
        }
        if crowded {
            mult *= 0.7;
        }
    }
    mult
}

fn view_tile(state: &GameState, idx: usize) -> Tile {
    let mut tile = state.tiles[idx].clone();
    if let Some(p) = tile.plant.as_mut() {
        p.rate = if p.is_mature() {
            0.0
        } else {
            growth_rate(state, idx, p)
        };
    }
    tile
}

fn mark(sh: &Shared, out: &mut Out, idx: usize) {
    let view = view_tile(&sh.state, idx);
    out.patches.insert(idx, view);
}

fn clear_plant_raw(state: &mut GameState, idx: usize) {
    let tile = &mut state.tiles[idx];
    tile.plant = None;
    tile.bare = 0.0;
}

fn entity_kind(e: Entity) -> PlantKind {
    match e {
        Entity::Grass => PlantKind::Grass,
        Entity::Bush => PlantKind::Bush,
        Entity::Tree => PlantKind::Tree,
        Entity::Carrot => PlantKind::Carrot,
        Entity::Pumpkin => PlantKind::Pumpkin,
        Entity::DeadPumpkin => PlantKind::DeadPumpkin,
        Entity::Sunflower => PlantKind::Sunflower,
        Entity::Cactus => PlantKind::Cactus,
        Entity::Hedge => PlantKind::Hedge,
        Entity::Treasure => PlantKind::Treasure,
        Entity::Apple => PlantKind::Apple,
        Entity::Dinosaur => PlantKind::Dinosaur,
    }
}

fn entity_name(e: Entity) -> &'static str {
    match e {
        Entity::Grass => "Grass",
        Entity::Bush => "Bush",
        Entity::Tree => "Tree",
        Entity::Carrot => "Carrot",
        Entity::Pumpkin => "Pumpkin",
        Entity::DeadPumpkin => "Dead Pumpkin",
        Entity::Sunflower => "Sunflower",
        Entity::Cactus => "Cactus",
        Entity::Hedge => "Hedge",
        Entity::Treasure => "Treasure",
        Entity::Apple => "Apple",
        Entity::Dinosaur => "Dinosaur",
    }
}

/// Advances the world clock, grows plants, evaporates water, sprouts wild
/// grass on bare grassland and records pumpkin rot events.
fn advance(sh: &mut Shared, dt: f64, out: &mut Out) {
    if dt <= 0.0 {
        return;
    }
    let start = sh.state.time;
    let end = (start + dt).min(sh.shift_end);
    let actual = (end - start).max(0.0);
    if actual <= 0.0 {
        return;
    }
    let n = sh.state.tiles.len();
    let mut deaths: Vec<(f64, usize)> = Vec::new();
    for i in 0..n {
        let rate = match &sh.state.tiles[i].plant {
            Some(p) if !p.kind.is_special() && !p.is_mature() => growth_rate(&sh.state, i, p),
            _ => 0.0,
        };
        if rate <= 0.0 {
            continue;
        }
        if let Some(p) = sh.state.tiles[i].plant.as_mut() {
            let before = p.growth;
            let inc = rate * actual;
            let newg = (before + inc).min(p.needed);
            let frac = if inc > 0.0 {
                ((p.needed - before) / inc).clamp(0.0, 1.0)
            } else {
                1.0
            };
            let was_mature = before + 1e-9 >= p.needed;
            p.growth = newg;
            if p.kind == PlantKind::Pumpkin && p.doomed && !was_mature && newg + 1e-9 >= p.needed {
                deaths.push((start + actual * frac, i));
            }
        }
    }
    deaths.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap_or(std::cmp::Ordering::Equal));
    for (t, i) in deaths {
        let mutate = match &sh.state.tiles[i].plant {
            Some(p) => p.kind == PlantKind::Pumpkin && p.doomed && p.is_mature(),
            None => false,
        };
        if mutate {
            if let Some(p) = sh.state.tiles[i].plant.as_mut() {
                *p = PlantState::special(PlantKind::DeadPumpkin);
            }
            let tile = view_tile(&sh.state, i);
            let s = sh.state.size as usize;
            let x = (i % s) as u32;
            let y = (i / s) as u32;
            let mut ev = base_event(t, "grow", DroneCtx { id: 0, x: 0, y: 0 });
            ev.x = x;
            ev.y = y;
            ev.text = Some("A pumpkin rotted away".to_string());
            ev.patches = vec![TilePatch { i, tile }];
            out.events.push(ev);
        }
    }
    for tile in sh.state.tiles.iter_mut() {
        tile.water = (tile.water - 0.012 * actual as f32).max(0.0);
    }
    let in_maze = sh.state.has_maze();
    let dino_active = sh.dino.active;
    if !in_maze && !dino_active {
        let mut sprouted: Vec<usize> = Vec::new();
        for (i, tile) in sh.state.tiles.iter_mut().enumerate() {
            if tile.plant.is_none() && tile.ground == Ground::Grassland {
                // Sprouting is resolved at the start of an action; the time the
                // tile was left bare accrues during the action instead. This
                // lets a single till action that begins within 0.5s of bare
                // ground finish without being interrupted mid-action.
                if tile.bare + 1e-9 >= 0.5 {
                    tile.bare = 0.0;
                    let mut grass = PlantState::simple(PlantKind::Grass, 1.0, 0);
                    grass.rate = water_growth_multiplier(tile.water);
                    tile.plant = Some(grass);
                    sprouted.push(i);
                } else {
                    tile.bare += actual as f32;
                }
            } else {
                tile.bare = 0.0;
            }
        }
        sprout_event(&sh.state, sprouted, end, out);
    }
    sh.state.time = end;
}

/// Emits a world-clock `"grow"` event carrying patches for grass that
/// regrew on bare grassland, so the replay shows it appear.
fn sprout_event(state: &GameState, sprouted: Vec<usize>, t: f64, out: &mut Out) {
    if sprouted.is_empty() {
        return;
    }
    let mut ev = base_event(t, "grow", DroneCtx::default());
    ev.patches = sprouted
        .into_iter()
        .map(|i| TilePatch {
            i,
            tile: view_tile(state, i),
        })
        .collect();
    out.events.push(ev);
}

/// Blocks until `id` is the live, runnable drone furthest behind in simulated
/// time. Drones blocked inside `join()` are skipped so their children can
/// finish and lift their clock.
fn wait_turn(mut sh: MutexGuard<'static, Shared>, id: u32) -> MutexGuard<'static, Shared> {
    loop {
        let me = (sh.drones[&id].at, id);
        if !sh
            .drones
            .iter()
            .any(|(&o, d)| d.waiting_on.is_empty() && (d.at, o) < me)
        {
            return sh;
        }
        sh = global().cv.wait(sh).unwrap_or_else(|e| e.into_inner());
    }
}

/// Starts one action or sensor for drone `id`. Only this drone's clock moves;
/// the shared world clock catches up to it when its turn in the simulated
/// schedule arrives. `#[track_caller]` lets the runtime record the player's
/// own source position for the executing call.
#[track_caller]
fn begin(id: u32, kind: CostKind, api: &'static str, out: &mut Out) -> CallGuard {
    let caller = Location::caller();
    let here = ctx_get();
    let mut sh = lock_global();
    sh.api_calls += 1;
    let cost = action_cost(&sh, kind);
    let t0 = sh.drones.get_mut(&id).expect("drone is live").at;
    sh.drones.get_mut(&id).expect("drone is live").at += cost;
    global().cv.notify_all();
    let mut sh = wait_turn(sh, id);
    let at = sh.drones[&id].at;
    if at > sh.shift_end + 1e-9 {
        finalize_and_exit(&mut sh);
    }
    let dt = at - sh.state.time; // zero when drones act at the same moment
    advance(&mut sh, dt, out);
    PENDING_TRACE.with(|cell| {
        *cell.borrow_mut() = Some(PendingTrace {
            t0,
            t1: at,
            line: caller.line(),
            col: caller.column(),
            api,
            sensor: matches!(kind, CostKind::Sensor),
            from_x: here.x,
            from_y: here.y,
            spawned: None,
        });
    });
    CallGuard { sh }
}

fn commit(sh: &mut Shared, ctx: DroneCtx, mut out: Out) {
    ctx_set(ctx);
    if let Some(me) = sh.drones.get_mut(&ctx.id) {
        me.x = ctx.x;
        me.y = ctx.y;
    }
    let ev_kind = out.events.last().map(|e| e.kind.clone());
    if let Some(p) = PENDING_TRACE.with(|cell| cell.borrow_mut().take()) {
        let moved = ctx.x != p.from_x || ctx.y != p.from_y;
        let kind = if p.spawned.is_some() {
            "spawn".to_string()
        } else if moved && p.api == "move_dir" {
            "move".to_string()
        } else if p.sensor {
            "sense".to_string()
        } else if let Some(k) = ev_kind {
            k
        } else {
            "act".to_string()
        };
        sh.push_trace(TraceStep {
            t0: round4(p.t0),
            t1: round4(p.t1),
            drone: ctx.id,
            line: p.line,
            col: p.col,
            api: p.api.to_string(),
            kind,
            from_x: p.from_x,
            from_y: p.from_y,
            to_x: ctx.x,
            to_y: ctx.y,
            spawned: p.spawned,
        });
    }
    sh.events.append(&mut out.events);
    sh.actions += 1;
    if sh.events.len() >= MAX_EVENTS || sh.api_calls >= MAX_API_CALLS {
        sh.budget_hit = true;
        finalize_and_exit(sh);
    }
    if sh.state.time + 1e-9 >= sh.shift_end {
        finalize_and_exit(sh);
    }
    global().cv.notify_all();
}

/// Registers a new drone under `parent`. Live drones are capped by the
/// Megafarm level, so a finished drone frees its slot.
fn register_drone(sh: &mut Shared, parent: u32, level: u32) -> Option<u32> {
    if level == 0 || sh.drones.len() >= max_drones_for(level) as usize {
        return None;
    }
    let id = sh.next_drone_id;
    sh.next_drone_id += 1;
    let (at, px, py) = {
        let p = &sh.drones[&parent];
        (p.at, p.x, p.y)
    };
    sh.drones.insert(
        id,
        Drone {
            at,
            x: px,
            y: py,
            waiting_on: BTreeSet::new(),
        },
    );
    Some(id)
}

struct FinishGuard(u32);

impl Drop for FinishGuard {
    fn drop(&mut self) {
        let mut sh = lock_global();
        if let Some(me) = sh.drones.remove(&self.0) {
            sh.done.insert(self.0, me.at);
            if self.0 != 0 {
                let t = round4(me.at);
                sh.push_trace(TraceStep {
                    t0: t,
                    t1: t,
                    drone: self.0,
                    line: 0,
                    col: 0,
                    api: "done".to_string(),
                    kind: "leave".to_string(),
                    from_x: me.x,
                    from_y: me.y,
                    to_x: me.x,
                    to_y: me.y,
                    spawned: None,
                });
            }
            for d in sh.drones.values_mut() {
                if d.waiting_on.remove(&self.0) {
                    d.at = d.at.max(me.at);
                }
            }
        }
        drop(sh);
        global().cv.notify_all();
    }
}

/// Largest all-ripe k×k square containing `(x, y)`, returned as
/// `(left, bottom, k)`. The square never wraps around the field edge.
fn pumpkin_square(state: &GameState, x: u32, y: u32) -> (u32, u32, u32) {
    let s = state.size as usize;
    let w = s + 1;
    let mut sum = vec![0u32; w * w]; // 2D prefix sums of ripe pumpkins
    for j in 0..s {
        for i in 0..s {
            let ripe = state.tiles[j * s + i]
                .plant
                .as_ref()
                .is_some_and(|p| p.kind == PlantKind::Pumpkin && p.is_mature());
            sum[(j + 1) * w + i + 1] =
                ripe as u32 + sum[j * w + i + 1] + sum[(j + 1) * w + i] - sum[j * w + i];
        }
    }
    let (x, y) = (x as usize, y as usize);
    let at = |i: usize, j: usize| sum[j * w + i];
    for k in (1..=s).rev() {
        for l in x.saturating_sub(k - 1)..=x.min(s - k) {
            for b in y.saturating_sub(k - 1)..=y.min(s - k) {
                if at(l + k, b + k) + at(l, b) - at(l, b + k) - at(l + k, b) == (k * k) as u32 {
                    return (l as u32, b as u32, k as u32);
                }
            }
        }
    }
    (x as u32, y as u32, 1)
}

fn companion_request(state: &GameState, x: u32, y: u32, kind: PlantKind) -> Option<(Entity, u32, u32)> {
    let wanted = match kind {
        PlantKind::Grass => Entity::Carrot,
        PlantKind::Carrot => Entity::Bush,
        PlantKind::Bush => Entity::Grass,
        PlantKind::Tree => Entity::Bush,
        PlantKind::Sunflower => Entity::Carrot,
        _ => return None,
    };
    let dir_idx = ((x as i64 * 3 + y as i64 * 5).rem_euclid(4)) as u8;
    let (dx, dy) = match dir_idx {
        0 => (0i64, 1i64),
        1 => (1, 0),
        2 => (0, -1),
        _ => (-1, 0),
    };
    let (tx, ty) = state.wrap(x as i64 + dx, y as i64 + dy);
    Some((wanted, tx, ty))
}

fn companion_bonus(state: &GameState, x: u32, y: u32, plant: &PlantState, base: u64) -> u64 {
    let lvl = state.level(Unlock::Polyculture);
    if lvl == 0 || base == 0 {
        return 0;
    }
    let Some((wanted, tx, ty)) = companion_request(state, x, y, plant.kind) else {
        return 0;
    };
    let ti = state.idx(tx, ty);
    let present = state.tiles[ti]
        .plant
        .as_ref()
        .map(|p| p.kind == entity_kind(wanted) && !p.kind.is_special())
        .unwrap_or(false);
    if present {
        (base as f64 * polyculture_bonus(lvl)).ceil() as u64
    } else {
        0
    }
}

fn sunflower_max_bonus(state: &GameState, petals: u32) -> bool {
    let mut mature = 0u32;
    let mut max_petals = 0u32;
    for tile in &state.tiles {
        if let Some(p) = &tile.plant {
            if p.kind == PlantKind::Sunflower && p.is_mature() {
                mature += 1;
                if p.variant > max_petals {
                    max_petals = p.variant;
                }
            }
        }
    }
    mature >= 10 && petals == max_petals
}

fn find_apple_spot(
    state: &mut GameState,
    cx: u32,
    cy: u32,
    tail: &VecDeque<(u32, u32)>,
) -> Option<(u32, u32)> {
    let s = state.size as usize;
    let mut candidates = Vec::new();
    for (i, tile) in state.tiles.iter().enumerate() {
        let x = (i % s) as u32;
        let y = (i / s) as u32;
        if tile.plant.is_some() {
            continue;
        }
        if x == cx && y == cy {
            continue;
        }
        if tail.contains(&(x, y)) {
            continue;
        }
        if matches!(tile.ground, Ground::Grassland | Ground::Soil) {
            candidates.push((x, y));
        }
    }
    if candidates.is_empty() {
        return None;
    }
    let k = (state.next_random() as usize) % candidates.len();
    Some(candidates[k])
}

fn abort_dino(sh: &mut Shared) {
    if sh.dino.active {
        let tail: Vec<(u32, u32)> = sh.dino.tail.iter().copied().collect();
        for (x, y) in tail {
            let i = sh.state.idx(x, y);
            if sh.state.tiles[i]
                .plant
                .as_ref()
                .map(|p| p.kind == PlantKind::Dinosaur)
                .unwrap_or(false)
            {
                clear_plant_raw(&mut sh.state, i);
            }
        }
        if let Some((ax, ay)) = sh.dino.apple {
            let i = sh.state.idx(ax, ay);
            if sh.state.tiles[i]
                .plant
                .as_ref()
                .map(|p| p.kind == PlantKind::Apple)
                .unwrap_or(false)
            {
                clear_plant_raw(&mut sh.state, i);
            }
        }
        let tail_len = sh.dino.tail_len as u64;
        let bones = bone_yield(&sh.state, tail_len);
        if bones > 0 {
            sh.state.add_item(Item::Bone, bones);
            sh.state.stats.bones_earned += bones;
            sh.state.stats.longest_tail = sh.state.stats.longest_tail.max(tail_len);
        }
        sh.dino = DinoState::default();
    }
    for i in 0..sh.state.tiles.len() {
        let stray = sh.state.tiles[i]
            .plant
            .as_ref()
            .map(|p| matches!(p.kind, PlantKind::Apple | PlantKind::Dinosaur))
            .unwrap_or(false);
        if stray {
            clear_plant_raw(&mut sh.state, i);
        }
    }
}

fn generate_maze(state: &mut GameState) -> bool {
    let n = state.size as usize;
    if n < 4 || n % 2 != 0 || n > 32 {
        return false;
    }
    let m = n / 2;
    let mut tiles = vec![
        Tile {
            ground: Ground::Grassland,
            plant: Some(PlantState::special(PlantKind::Hedge)),
            water: 0.25,
            bare: 0.0,
        };
        n * n
    ];
    let mut visited = vec![vec![false; m]; m];
    let mut stack = vec![(0usize, 0usize)];
    visited[0][0] = true;
    tiles[0].plant = None;
    while let Some(&(ci, cj)) = stack.last() {
        let mut nbrs: Vec<(usize, usize)> = Vec::new();
        for &(di, dj) in &[(0i32, 1i32), (1, 0), (0, -1), (-1, 0)] {
            let ni = ci as i32 + di;
            let nj = cj as i32 + dj;
            if ni >= 0 && nj >= 0 && (ni as usize) < m && (nj as usize) < m && !visited[nj as usize][ni as usize] {
                nbrs.push((ni as usize, nj as usize));
            }
        }
        if nbrs.is_empty() {
            stack.pop();
            continue;
        }
        let k = (state.next_random() as usize) % nbrs.len();
        let (ni, nj) = nbrs[k];
        visited[nj][ni] = true;
        // Carve the wall between the two cells and the new cell itself.
        // Cells live at even coordinates, walls at odd coordinates.
        let wall_x = ci + ni;
        let wall_y = cj + nj;
        tiles[wall_y * n + wall_x].plant = None;
        tiles[(2 * nj) * n + 2 * ni].plant = None;
        stack.push((ni, nj));
    }
    // Find the farthest reachable tile from the entrance for the treasure.
    let mut dist = vec![usize::MAX; n * n];
    let mut queue: VecDeque<(usize, usize)> = VecDeque::new();
    dist[0] = 0;
    queue.push_back((0, 0));
    let mut far = (0usize, 0usize);
    let mut far_d = 0usize;
    while let Some((x, y)) = queue.pop_front() {
        let d = dist[y * n + x];
        if d > far_d {
            far_d = d;
            far = (x, y);
        }
        for &(dx, dy) in &[(0i32, 1i32), (1, 0), (0, -1), (-1, 0)] {
            let nx = x as i32 + dx;
            let ny = y as i32 + dy;
            if nx < 0 || ny < 0 || nx >= n as i32 || ny >= n as i32 {
                continue;
            }
            let ni = ny as usize * n + nx as usize;
            if dist[ni] == usize::MAX && tiles[ni].plant.is_none() {
                dist[ni] = d + 1;
                queue.push_back((nx as usize, ny as usize));
            }
        }
    }
    tiles[far.1 * n + far.0].plant = Some(PlantState::special(PlantKind::Treasure));
    state.tiles = tiles;
    true
}

fn finalize_and_exit(sh: &mut Shared) -> ! {
    abort_dino(sh);
    let n = sh.state.tiles.len();
    for i in 0..n {
        let view = view_tile(&sh.state, i);
        if let Some(p) = view.plant {
            if let Some(slot) = sh.state.tiles[i].plant.as_mut() {
                slot.rate = p.rate;
            }
        }
    }
    sh.state.time = round4(sh.state.time.clamp(sh.start_time, sh.shift_end));
    sh.state.stats.shifts += 1;
    sh.state.stats.total_actions += sh.actions;
    // Helper drones still alive when the shift ends (bell, budget or panic
    // guard) leave the field at the final clock time.
    let end_t = sh.state.time;
    let live_helpers: Vec<(u32, u32, u32, f64)> = sh
        .drones
        .iter()
        .filter(|(&id, _)| id != 0)
        .map(|(&id, d)| (id, d.x, d.y, round4(d.at.max(end_t).min(sh.shift_end))))
        .collect();
    for (id, x, y, t) in live_helpers {
        sh.push_trace(TraceStep {
            t0: t,
            t1: t,
            drone: id,
            line: 0,
            col: 0,
            api: "done".to_string(),
            kind: "leave".to_string(),
            from_x: x,
            from_y: y,
            to_x: x,
            to_y: y,
            spawned: None,
        });
    }
    let mut trace = std::mem::take(&mut sh.trace);
    trace.sort_by(|a, b| {
        a.t0
            .partial_cmp(&b.t0)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then(a.drone.cmp(&b.drone))
            .then(a.t1.partial_cmp(&b.t1).unwrap_or(std::cmp::Ordering::Equal))
    });
    let events = std::mem::take(&mut sh.events);
    let output = RunOutput {
        state: sh.state.clone(),
        events,
        meta: RunMeta {
            actions: sh.actions,
            api_calls: sh.api_calls,
            time_start: sh.start_time,
            time_end: sh.state.time,
            shift_seconds: SHIFT_SECONDS,
            budget_hit: sh.budget_hit,
            unlock_count: sh.state.unlocks.values().map(|v| *v as usize).sum(),
        },
        trace,
    };
    let json = serde_json::to_string(&output).unwrap_or_else(|_| "{}".to_string());
    let _ = std::fs::write(&sh.result_path, json);
    let _ = std::io::stdout().flush();
    let _ = std::io::stderr().flush();
    std::process::exit(0);
}

// ---------------------------------------------------------------------------
// Public entry point used by the generated main wrapper.
// ---------------------------------------------------------------------------

/// Starts the runtime and invokes the player's `main`. Used by the compiler
/// wrapper; player code should not call this directly.
pub fn run_program(user_main: fn()) {
    let state_path = std::env::var("FARM_STATE_PATH").ok();
    let result_path =
        std::env::var("FARM_RESULT_PATH").unwrap_or_else(|_| "farm_result.json".to_string());
    let mut state: GameState = state_path
        .and_then(|p| std::fs::read_to_string(p).ok())
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_else(|| new_game(0));
    if !matches!(state.size, 1 | 2 | 4 | 8 | 16 | 32) {
        state.size = 1;
    }
    if state.tiles.len() != (state.size * state.size) as usize {
        let lvl = state.size.trailing_zeros();
        reset_field(&mut state, lvl);
    }
    let start_time = state.time;
    let shift_end = start_time + SHIFT_SECONDS;
    let g = Global {
        shared: Mutex::new(Shared {
            state,
            events: Vec::new(),
            actions: 0,
            api_calls: 0,
            start_time,
            shift_end,
            result_path,
            next_drone_id: 1,
            drones: BTreeMap::from([(
                0,
                Drone {
                    at: start_time,
                    x: 0,
                    y: 0,
                    waiting_on: BTreeSet::new(),
                },
            )]),
            done: BTreeMap::new(),
            dino: DinoState::default(),
            budget_hit: false,
            trace: Vec::new(),
        }),
        cv: Condvar::new(),
    };
    let _ = GLOBAL.set(g);
    start_watchdog();
    ctx_set(DroneCtx { id: 0, x: 0, y: 0 });
    user_main();
    join();
    let mut guard = lock_global();
    finalize_and_exit(&mut guard);
}

/// Ends a program that stops calling the farm API (for example `loop {}`):
/// after 3 wall-clock seconds its progress is finalized as a budget-hit shift.
fn start_watchdog() {
    std::thread::spawn(|| {
        std::thread::sleep(std::time::Duration::from_secs(3));
        let mut sh = lock_global();
        sh.budget_hit = true;
        finalize_and_exit(&mut sh);
    });
}

// ---------------------------------------------------------------------------
// Movement and sensing API
// ---------------------------------------------------------------------------

pub fn get_pos_x() -> u32 {
    ctx_get().x
}

pub fn get_pos_y() -> u32 {
    ctx_get().y
}

pub fn get_world_size() -> u32 {
    let id = ctx_get().id;
    wait_turn(lock_global(), id).state.size
}

pub fn get_time() -> f64 {
    let id = ctx_get().id;
    let sh = wait_turn(lock_global(), id);
    sh.drones[&id].at
}

fn normal_target(sh: &Shared, x: u32, y: u32, dir: Direction) -> (u32, u32) {
    sh.state.step(x, y, dir)
}

fn tile_is_hedge(sh: &Shared, x: u32, y: u32) -> bool {
    let i = sh.state.idx(x, y);
    sh.state.tiles[i]
        .plant
        .as_ref()
        .map(|p| p.kind == PlantKind::Hedge)
        .unwrap_or(false)
}

fn can_enter_dino(sh: &Shared, nx: u32, ny: u32) -> bool {
    let i = sh.state.idx(nx, ny);
    let Some(p) = &sh.state.tiles[i].plant else {
        return true;
    };
    match p.kind {
        PlantKind::Hedge | PlantKind::Treasure => false,
        PlantKind::Apple => true,
        PlantKind::Dinosaur => sh.dino.tail.front().copied() == Some((nx, ny)),
        _ => p.is_mature() || p.kind == PlantKind::DeadPumpkin,
    }
}

#[track_caller]
pub fn can_move(dir: Direction) -> bool {
    let ctx = ctx_get();
    let mut out = Out::new();
    let mut guard = begin(ctx.id, CostKind::Sensor, "can_move", &mut out);
    let sh = &mut *guard;
    let result = if sh.dino.active && sh.dino.wearer == ctx.id {
        match sh.state.step_checked(ctx.x, ctx.y, dir) {
            Some((nx, ny)) => can_enter_dino(sh, nx, ny),
            None => false,
        }
    } else {
        let (nx, ny) = normal_target(sh, ctx.x, ctx.y, dir);
        !tile_is_hedge(sh, nx, ny)
    };
    commit(sh, ctx, out);
    result
}

fn dino_move(
    sh: &mut Shared,
    ctx: &mut DroneCtx,
    dir: Direction,
    out: &mut Out,
) -> (bool, Option<String>) {
    let Some((nx, ny)) = sh.state.step_checked(ctx.x, ctx.y, dir) else {
        return (false, None);
    };
    if !can_enter_dino(sh, nx, ny) {
        return (false, None);
    }
    let old = (ctx.x, ctx.y);
    let target = (nx, ny);
    let old_i = sh.state.idx(old.0, old.1);
    let tgt_i = sh.state.idx(nx, ny);
    let mut touched: Vec<usize> = vec![old_i, tgt_i];
    let ate_old = sh.dino.apple == Some(old);
    let ate_target = sh.dino.apple == Some(target);

    // Moving onto the very tip of the tail is allowed: it vacates in time.
    if sh.dino.tail.front().copied() == Some(target) {
        sh.dino.tail.pop_front();
        clear_plant_raw(&mut sh.state, tgt_i);
    }
    clear_plant_raw(&mut sh.state, tgt_i);
    sh.dino.tail.push_back(old);
    sh.state.tiles[old_i].plant = Some(PlantState::special(PlantKind::Dinosaur));
    sh.state.tiles[old_i].bare = 0.0;

    let eating = ate_old || ate_target;
    if eating {
        sh.dino.tail_len += 1;
        sh.dino.apple = None;
        let tl = sh.dino.tail_len as u64;
        sh.state.stats.longest_tail = sh.state.stats.longest_tail.max(tl);
    }
    while sh.dino.tail.len() > sh.dino.tail_len as usize {
        if let Some((tx, ty)) = sh.dino.tail.pop_front() {
            let ti = sh.state.idx(tx, ty);
            let is_tail = sh.state.tiles[ti]
                .plant
                .as_ref()
                .map(|p| p.kind == PlantKind::Dinosaur)
                .unwrap_or(false);
            if is_tail {
                clear_plant_raw(&mut sh.state, ti);
            }
            touched.push(ti);
        }
    }
    ctx.x = nx;
    ctx.y = ny;

    let mut text = None;
    if eating {
        let mut placed = false;
        let cost = apple_cost(&sh.state);
        if cost > 0 && sh.state.amount(Item::Cactus) >= cost {
            let spot = find_apple_spot(&mut sh.state, ctx.x, ctx.y, &sh.dino.tail);
            if let Some((ax, ay)) = spot {
                let slot = sh.state.resources.entry(Item::Cactus).or_insert(0);
                *slot = slot.saturating_sub(cost);
                out.add_res(Item::Cactus, -(cost as i64));
                let ai = sh.state.idx(ax, ay);
                sh.state.tiles[ai].plant = Some(PlantState::special(PlantKind::Apple));
                sh.state.tiles[ai].bare = 0.0;
                sh.dino.apple = Some((ax, ay));
                touched.push(ai);
                placed = true;
            }
        }
        text = Some(format!(
            "Apple eaten! Tail length {} — {}",
            sh.dino.tail_len,
            if placed { "fresh apple placed" } else { "no new apple" }
        ));
    }
    touched.sort_unstable();
    touched.dedup();
    for i in touched {
        mark(sh, out, i);
    }
    (true, text)
}

#[track_caller]
pub fn move_dir(dir: Direction) -> bool {
    let mut ctx = ctx_get();
    let mut out = Out::new();
    let mut guard = begin(ctx.id, CostKind::Action, "move_dir", &mut out);
    let sh = &mut *guard;
    if sh.dino.active && sh.dino.wearer == ctx.id {
        let (ok, text) = dino_move(sh, &mut ctx, dir, &mut out);
        if ok {
            sh.state.stats.moves += 1;
            let mut ev = base_event(sh.state.time, "move", ctx);
            ev.text = text;
            attach(&mut out, ev);
        }
        commit(sh, ctx, out);
        return ok;
    }
    let (nx, ny) = normal_target(sh, ctx.x, ctx.y, dir);
    if tile_is_hedge(sh, nx, ny) {
        commit(sh, ctx, out);
        return false;
    }
    ctx.x = nx;
    ctx.y = ny;
    sh.state.stats.moves += 1;
    let ev = base_event(sh.state.time, "move", ctx);
    attach(&mut out, ev);
    commit(sh, ctx, out);
    true
}

#[track_caller]
pub fn get_entity_type() -> Option<Entity> {
    let ctx = ctx_get();
    let mut out = Out::new();
    let mut guard = begin(ctx.id, CostKind::Sensor, "get_entity_type", &mut out);
    let sh = &mut *guard;
    let i = sh.state.idx(ctx.x, ctx.y);
    let result = sh.state.tiles[i].plant.as_ref().map(|p| p.kind.as_entity());
    commit(sh, ctx, out);
    result
}

#[track_caller]
pub fn get_ground_type() -> Ground {
    let ctx = ctx_get();
    let mut out = Out::new();
    let mut guard = begin(ctx.id, CostKind::Sensor, "get_ground_type", &mut out);
    let sh = &mut *guard;
    let i = sh.state.idx(ctx.x, ctx.y);
    let result = sh.state.tiles[i].ground;
    commit(sh, ctx, out);
    result
}

#[track_caller]
pub fn get_water() -> f64 {
    let ctx = ctx_get();
    let mut out = Out::new();
    let mut guard = begin(ctx.id, CostKind::Sensor, "get_water", &mut out);
    let sh = &mut *guard;
    let i = sh.state.idx(ctx.x, ctx.y);
    let result = sh.state.tiles[i].water as f64;
    commit(sh, ctx, out);
    result
}

#[track_caller]
pub fn can_harvest() -> bool {
    let ctx = ctx_get();
    let mut out = Out::new();
    let mut guard = begin(ctx.id, CostKind::Sensor, "can_harvest", &mut out);
    let sh = &mut *guard;
    let i = sh.state.idx(ctx.x, ctx.y);
    let result = match &sh.state.tiles[i].plant {
        Some(p) => {
            p.kind == PlantKind::Treasure
                || (p.is_mature()
                    && !matches!(
                        p.kind,
                        PlantKind::Hedge | PlantKind::Apple | PlantKind::Dinosaur | PlantKind::DeadPumpkin
                    ))
        }
        None => false,
    };
    commit(sh, ctx, out);
    result
}

fn measure_at(sh: &Shared, x: u32, y: u32) -> i64 {
    let i = sh.state.idx(x, y);
    match &sh.state.tiles[i].plant {
        Some(p) => match p.kind {
            PlantKind::Sunflower => p.variant as i64,
            PlantKind::Cactus => p.variant as i64,
            PlantKind::Pumpkin => {
                if p.is_mature() {
                    let (_, _, k) = pumpkin_square(&sh.state, x, y);
                    (k * k) as i64
                } else {
                    1
                }
            }
            PlantKind::DeadPumpkin => 0,
            PlantKind::Treasure => maze_gold(&sh.state) as i64,
            PlantKind::Hedge | PlantKind::Apple | PlantKind::Dinosaur => 0,
            _ => (p.progress() * 100.0).round() as i64,
        },
        None => 0,
    }
}

#[track_caller]
pub fn measure() -> i64 {
    let ctx = ctx_get();
    let mut out = Out::new();
    let mut guard = begin(ctx.id, CostKind::Sensor, "measure", &mut out);
    let sh = &mut *guard;
    let result = measure_at(sh, ctx.x, ctx.y);
    commit(sh, ctx, out);
    result
}

/// Reads `measure()` on the neighbouring tile without moving onto it.
#[track_caller]
pub fn measure_dir(dir: Direction) -> i64 {
    let ctx = ctx_get();
    let mut out = Out::new();
    let mut guard = begin(ctx.id, CostKind::Sensor, "measure_dir", &mut out);
    let sh = &mut *guard;
    let (nx, ny) = sh.state.step(ctx.x, ctx.y, dir);
    let result = measure_at(sh, nx, ny);
    commit(sh, ctx, out);
    result
}

#[track_caller]
pub fn get_companion() -> Option<(Entity, u32, u32)> {
    let ctx = ctx_get();
    let mut out = Out::new();
    let mut guard = begin(ctx.id, CostKind::Sensor, "get_companion", &mut out);
    let sh = &mut *guard;
    let result = if sh.state.level(Unlock::Polyculture) == 0 {
        None
    } else {
        let i = sh.state.idx(ctx.x, ctx.y);
        sh.state.tiles[i].plant.as_ref().and_then(|p| {
            companion_request(&sh.state, ctx.x, ctx.y, p.kind)
        })
    };
    commit(sh, ctx, out);
    result
}

#[track_caller]
pub fn locate_treasure() -> Option<(u32, u32)> {
    let ctx = ctx_get();
    let mut out = Out::new();
    let mut guard = begin(ctx.id, CostKind::Sensor, "locate_treasure", &mut out);
    let sh = &mut *guard;
    let result = sh.state.treasure_pos();
    commit(sh, ctx, out);
    result
}

#[track_caller]
pub fn locate_apple() -> Option<(u32, u32)> {
    let ctx = ctx_get();
    let mut out = Out::new();
    let mut guard = begin(ctx.id, CostKind::Sensor, "locate_apple", &mut out);
    let sh = &mut *guard;
    let result = if sh.dino.active {
        sh.dino.apple
    } else {
        None
    };
    commit(sh, ctx, out);
    result
}

// ---------------------------------------------------------------------------
// Farming API
// ---------------------------------------------------------------------------

#[track_caller]
pub fn till() -> bool {
    let ctx = ctx_get();
    let mut out = Out::new();
    let mut guard = begin(ctx.id, CostKind::Action, "till", &mut out);
    let sh = &mut *guard;
    let idx = sh.state.idx(ctx.x, ctx.y);
    let blocked = sh.state.tiles[idx]
        .plant
        .as_ref()
        .map(|p| p.kind != PlantKind::DeadPumpkin)
        .unwrap_or(false);
    if blocked {
        commit(sh, ctx, out);
        return false;
    }
    let grounded = {
        let tile = &mut sh.state.tiles[idx];
        tile.plant = None;
        tile.bare = 0.0;
        tile.ground = match tile.ground {
            Ground::Grassland => Ground::Soil,
            Ground::Soil => Ground::Grassland,
        };
        tile.ground
    };
    sh.state.stats.tills += 1;
    mark(sh, &mut out, idx);
    let text = match grounded {
        Ground::Soil => "Tilled the soil",
        Ground::Grassland => "Let the grass return",
    };
    let mut ev = base_event(sh.state.time, "till", ctx);
    ev.text = Some(text.to_string());
    attach(&mut out, ev);
    commit(sh, ctx, out);
    true
}

#[track_caller]
pub fn plant(entity: Entity) -> bool {
    let ctx = ctx_get();
    let mut out = Out::new();
    let mut guard = begin(ctx.id, CostKind::Action, "plant", &mut out);
    let sh = &mut *guard;

    let kind = entity_kind(entity);
    let ok_unlock = match entity {
        Entity::Grass => sh.state.level(Unlock::Plant) >= 1,
        Entity::Bush | Entity::Tree => sh.state.level(Unlock::Trees) >= 1,
        Entity::Carrot => sh.state.level(Unlock::Carrots) >= 1,
        Entity::Pumpkin => sh.state.level(Unlock::Pumpkins) >= 1,
        Entity::Sunflower => sh.state.level(Unlock::Sunflowers) >= 1,
        Entity::Cactus => sh.state.level(Unlock::Cactus) >= 1,
        _ => false,
    };
    if !ok_unlock || sh.state.level(Unlock::Plant) == 0 {
        commit(sh, ctx, out);
        return false;
    }
    let idx = sh.state.idx(ctx.x, ctx.y);
    let needs_soil = matches!(
        kind,
        PlantKind::Carrot | PlantKind::Pumpkin | PlantKind::Sunflower | PlantKind::Cactus
    );
    if needs_soil && sh.state.tiles[idx].ground != Ground::Soil {
        commit(sh, ctx, out);
        return false;
    }
    if let Some(existing) = &sh.state.tiles[idx].plant {
        let replaceable = existing.kind == PlantKind::DeadPumpkin
            || (existing.kind == PlantKind::Grass && kind != PlantKind::Grass);
        if !replaceable {
            commit(sh, ctx, out);
            return false;
        }
    }

    let needed = needed_for(kind);
    let mut variant = 0u32;
    let mut doomed = false;
    match kind {
        PlantKind::Sunflower => variant = sh.state.rand_range(7, 15) as u32,
        PlantKind::Cactus => variant = sh.state.rand_range(1, 10) as u32,
        PlantKind::Pumpkin => doomed = sh.state.next_random() % 5 == 0,
        _ => {}
    }
    let mut ps = PlantState::simple(kind, needed, variant);
    ps.doomed = doomed;
    sh.state.tiles[idx].plant = Some(ps);
    sh.state.tiles[idx].bare = 0.0;
    sh.state.stats.plants_planted += 1;
    mark(sh, &mut out, idx);
    let mut ev = base_event(sh.state.time, "plant", ctx);
    ev.text = Some(format!("Planted {}", entity_name(entity)));
    attach(&mut out, ev);
    commit(sh, ctx, out);
    true
}

fn harvest_simple(
    sh: &mut Shared,
    out: &mut Out,
    ctx: DroneCtx,
    idx: usize,
    plant: &PlantState,
) -> Option<String> {
    let kind = plant.kind;
    let item = match kind {
        PlantKind::Grass => Item::Hay,
        PlantKind::Bush | PlantKind::Tree => Item::Wood,
        PlantKind::Carrot => Item::Carrot,
        PlantKind::Sunflower => Item::Power,
        _ => return None,
    };
    let base = match kind {
        PlantKind::Grass => grass_yield(sh.state.level(Unlock::Grass)),
        PlantKind::Bush => bush_yield(sh.state.level(Unlock::Trees)),
        PlantKind::Tree => tree_yield(sh.state.level(Unlock::Trees)),
        PlantKind::Carrot => carrot_yield(sh.state.level(Unlock::Carrots)),
        PlantKind::Sunflower => sunflower_yield(sh.state.level(Unlock::Sunflowers)),
        _ => 0,
    };
    let extra = companion_bonus(&sh.state, ctx.x, ctx.y, plant, base);
    let mut total = base + extra;
    let mut five_x = false;
    if kind == PlantKind::Sunflower && sunflower_max_bonus(&sh.state, plant.variant) {
        total *= 5;
        five_x = true;
    }
    clear_plant_raw(&mut sh.state, idx);
    sh.state.add_item(item, total);
    out.add_res(item, total as i64);
    let mut weird = 0u64;
    if plant.fertilized {
        weird = (total / 2).max(1);
        sh.state.add_item(Item::WeirdSubstance, weird);
        out.add_res(Item::WeirdSubstance, weird as i64);
    }
    let hs = sh.state.stats.harvested.entry(item).or_insert(0);
    *hs = hs.saturating_add(total);
    sh.state.stats.total_harvests += 1;
    mark(sh, out, idx);
    let mut text = format!("Harvested {} → +{} {}", entity_name(kind.as_entity()), total, item.display_name());
    if extra > 0 {
        text.push_str(&format!(" (+{} companion)", extra));
    }
    if five_x {
        text.push_str(" ×5 max petals!");
    }
    if weird > 0 {
        text.push_str(&format!(" +{} Weird Substance", weird));
    }
    Some(text)
}

fn harvest_cactus(sh: &mut Shared, out: &mut Out, ctx: DroneCtx, start: (u32, u32)) -> bool {
    let lvl = cactus_multiplier(sh.state.level(Unlock::Cactus));
    let mut visited: HashSet<usize> = HashSet::new();
    let mut stack = vec![start];
    let mut removed: Vec<(u32, u32, PlantState)> = Vec::new();
    while let Some((cx, cy)) = stack.pop() {
        let i = sh.state.idx(cx, cy);
        let Some(cp) = sh.state.tiles[i].plant.clone() else {
            continue;
        };
        if cp.kind != PlantKind::Cactus || !cp.is_mature() {
            continue;
        }
        if !visited.insert(i) {
            continue;
        }
        removed.push((cx, cy, cp.clone()));
        let size = cp.variant as u64;
        for d in [Direction::North, Direction::East] {
            let (nx, ny) = sh.state.step(cx, cy, d);
            let ni = sh.state.idx(nx, ny);
            if !visited.contains(&ni) {
                if let Some(np) = &sh.state.tiles[ni].plant {
                    if np.kind == PlantKind::Cactus && np.is_mature() && np.variant as u64 >= size {
                        stack.push((nx, ny));
                    }
                }
            }
        }
        for d in [Direction::South, Direction::West] {
            let (nx, ny) = sh.state.step(cx, cy, d);
            let ni = sh.state.idx(nx, ny);
            if !visited.contains(&ni) {
                if let Some(np) = &sh.state.tiles[ni].plant {
                    if np.kind == PlantKind::Cactus && np.is_mature() && np.variant as u64 <= size {
                        stack.push((nx, ny));
                    }
                }
            }
        }
    }
    if removed.is_empty() {
        return false;
    }
    let mut total = 0u64;
    let mut weird = 0u64;
    for (_, _, cp) in &removed {
        let size = cp.variant as u64;
        let y = size * size * lvl;
        total += y;
        if cp.fertilized {
            weird += (y / 2).max(1);
        }
    }
    let count = removed.len() as u64;
    for (cx, cy, _) in &removed {
        let i = sh.state.idx(*cx, *cy);
        clear_plant_raw(&mut sh.state, i);
        mark(sh, out, i);
    }
    sh.state.add_item(Item::Cactus, total);
    out.add_res(Item::Cactus, total as i64);
    if weird > 0 {
        sh.state.add_item(Item::WeirdSubstance, weird);
        out.add_res(Item::WeirdSubstance, weird as i64);
    }
    let hs = sh.state.stats.harvested.entry(Item::Cactus).or_insert(0);
    *hs = hs.saturating_add(total);
    sh.state.stats.total_harvests += 1;
    sh.state.stats.best_chain = sh.state.stats.best_chain.max(count);
    let mut text = if count > 1 {
        format!("Chain harvested {} cacti → +{} Cactus", count, total)
    } else {
        format!("Harvested Cactus → +{} Cactus", total)
    };
    if weird > 0 {
        text.push_str(&format!(" +{} Weird Substance", weird));
    }
    let mut ev = base_event(sh.state.time, "harvest", ctx);
    ev.text = Some(text);
    attach(out, ev);
    true
}

#[track_caller]
pub fn harvest() -> bool {
    let ctx = ctx_get();
    let mut out = Out::new();
    let mut guard = begin(ctx.id, CostKind::Action, "harvest", &mut out);
    let sh = &mut *guard;
    let idx = sh.state.idx(ctx.x, ctx.y);
    let Some(plant) = sh.state.tiles[idx].plant.clone() else {
        commit(sh, ctx, out);
        return false;
    };

    match plant.kind {
        PlantKind::Grass | PlantKind::Bush | PlantKind::Tree | PlantKind::Carrot | PlantKind::Sunflower => {
            if !plant.is_mature() {
                commit(sh, ctx, out);
                return false;
            }
            if let Some(text) = harvest_simple(sh, &mut out, ctx, idx, &plant) {
                let mut ev = base_event(sh.state.time, "harvest", ctx);
                ev.text = Some(text);
                attach(&mut out, ev);
                commit(sh, ctx, out);
                return true;
            }
            commit(sh, ctx, out);
            false
        }
        PlantKind::Pumpkin => {
            if !plant.is_mature() {
                commit(sh, ctx, out);
                return false;
            }
            let (left, bottom, k) = pumpkin_square(&sh.state, ctx.x, ctx.y);
            let cluster: Vec<(u32, u32)> = (0..k * k)
                .map(|i| (left + i % k, bottom + i / k))
                .collect();
            let n = cluster.len() as u64;
            let lvl = sh.state.level(Unlock::Pumpkins).max(1) as u64;
            let total = k as u64 * k as u64 * k.min(6) as u64 * lvl;
            let mut any_fert = false;
            for &(cx, cy) in &cluster {
                let ci = sh.state.idx(cx, cy);
                if let Some(p) = &sh.state.tiles[ci].plant {
                    if p.fertilized {
                        any_fert = true;
                    }
                }
            }
            for &(cx, cy) in &cluster {
                let ci = sh.state.idx(cx, cy);
                clear_plant_raw(&mut sh.state, ci);
                mark(sh, &mut out, ci);
            }
            sh.state.add_item(Item::Pumpkin, total);
            out.add_res(Item::Pumpkin, total as i64);
            let mut weird = 0u64;
            if any_fert {
                weird = (total / 2).max(1);
                sh.state.add_item(Item::WeirdSubstance, weird);
                out.add_res(Item::WeirdSubstance, weird as i64);
            }
            let hs = sh.state.stats.harvested.entry(Item::Pumpkin).or_insert(0);
            *hs = hs.saturating_add(total);
            sh.state.stats.total_harvests += 1;
            sh.state.stats.max_fusion = sh.state.stats.max_fusion.max(n);
            let mut text = if n > 1 {
                format!("Harvested a fused cluster of {} pumpkins → +{} Pumpkin", n, total)
            } else {
                format!("Harvested Pumpkin → +{} Pumpkin", total)
            };
            if weird > 0 {
                text.push_str(&format!(" +{} Weird Substance", weird));
            }
            let mut ev = base_event(sh.state.time, "harvest", ctx);
            ev.text = Some(text);
            attach(&mut out, ev);
            commit(sh, ctx, out);
            true
        }
        PlantKind::Cactus => {
            if !plant.is_mature() {
                commit(sh, ctx, out);
                return false;
            }
            let ok = harvest_cactus(sh, &mut out, ctx, (ctx.x, ctx.y));
            commit(sh, ctx, out);
            ok
        }
        PlantKind::Treasure => {
            let gold = maze_gold(&sh.state);
            sh.state.add_item(Item::Gold, gold);
            let hs = sh.state.stats.harvested.entry(Item::Gold).or_insert(0);
            *hs = hs.saturating_add(gold);
            sh.state.stats.total_harvests += 1;
            sh.state.stats.mazes_solved += 1;
            for tile in sh.state.tiles.iter_mut() {
                let special = tile
                    .plant
                    .as_ref()
                    .map(|p| matches!(p.kind, PlantKind::Hedge | PlantKind::Treasure))
                    .unwrap_or(false);
                if special {
                    tile.plant = None;
                    tile.ground = Ground::Grassland;
                    tile.water = 0.25;
                    tile.bare = 0.0;
                }
            }
            let snapshot = sh.state.clone();
            let mut ev = base_event(sh.state.time, "harvest", ctx);
            ev.text = Some(format!("Opened the treasure chest → +{} Gold", gold));
            ev.snapshot = Some(snapshot);
            attach(&mut out, ev);
            commit(sh, ctx, out);
            true
        }
        _ => {
            commit(sh, ctx, out);
            false
        }
    }
}

#[track_caller]
pub fn swap(dir: Direction) -> bool {
    let ctx = ctx_get();
    let mut out = Out::new();
    let mut guard = begin(ctx.id, CostKind::Action, "swap", &mut out);
    let sh = &mut *guard;
    if sh.state.level(Unlock::Cactus) == 0 {
        commit(sh, ctx, out);
        return false;
    }
    let a = sh.state.idx(ctx.x, ctx.y);
    let (nx, ny) = sh.state.step(ctx.x, ctx.y, dir);
    let b = sh.state.idx(nx, ny);
    let immovable = |i: usize| -> bool {
        sh.state.tiles[i]
            .plant
            .as_ref()
            .map(|p| matches!(p.kind, PlantKind::Hedge | PlantKind::Treasure | PlantKind::Apple | PlantKind::Dinosaur))
            .unwrap_or(false)
    };
    if immovable(a) || immovable(b) {
        commit(sh, ctx, out);
        return false;
    }
    if a != b {
        let pa = sh.state.tiles[a].plant.take();
        let pb = sh.state.tiles[b].plant.take();
        sh.state.tiles[a].plant = pb;
        sh.state.tiles[b].plant = pa;
        sh.state.tiles[a].bare = 0.0;
        sh.state.tiles[b].bare = 0.0;
    }
    mark(sh, &mut out, a);
    mark(sh, &mut out, b);
    let mut ev = base_event(sh.state.time, "swap", ctx);
    ev.text = Some("Swapped plants with the neighbouring tile".to_string());
    attach(&mut out, ev);
    commit(sh, ctx, out);
    true
}

#[track_caller]
pub fn use_item(item: Item) -> bool {
    match item {
        // A single trigger uses the full dose required by the current field
        // size and Maze level; use_item_n can request a larger amount.
        Item::WeirdSubstance => use_weird(u32::MAX),
        Item::Water => water_action(),
        Item::Fertilizer => fertilizer_action(),
        _ => false,
    }
}

#[track_caller]
pub fn use_item_n(item: Item, amount: u32) -> bool {
    match item {
        Item::WeirdSubstance => use_weird(amount),
        _ => use_item(item),
    }
}

#[track_caller]
fn water_action() -> bool {
    let ctx = ctx_get();
    let mut out = Out::new();
    let mut guard = begin(ctx.id, CostKind::UseItem, "use_item", &mut out);
    let sh = &mut *guard;
    let lvl = sh.state.level(Unlock::Watering);
    if lvl == 0 {
        commit(sh, ctx, out);
        return false;
    }
    let idx = sh.state.idx(ctx.x, ctx.y);
    let add = water_per_use(lvl);
    let tile = &mut sh.state.tiles[idx];
    tile.water = (tile.water + add).min(1.0);
    mark(sh, &mut out, idx);
    let mut ev = base_event(sh.state.time, "water", ctx);
    ev.text = Some(format!("Watered the tile (+{:.2})", add));
    attach(&mut out, ev);
    commit(sh, ctx, out);
    true
}

#[track_caller]
fn fertilizer_action() -> bool {
    let ctx = ctx_get();
    let mut out = Out::new();
    let mut guard = begin(ctx.id, CostKind::UseItem, "use_item", &mut out);
    let sh = &mut *guard;
    let lvl = sh.state.level(Unlock::Fertilizer);
    if lvl == 0 {
        commit(sh, ctx, out);
        return false;
    }
    let idx = sh.state.idx(ctx.x, ctx.y);
    let Some(p) = sh.state.tiles[idx].plant.clone() else {
        commit(sh, ctx, out);
        return false;
    };
    if p.kind.is_special() || p.is_mature() || p.fertilized {
        commit(sh, ctx, out);
        return false;
    }
    let boost = fertilizer_boost(lvl);
    let text;
    if let Some(slot) = sh.state.tiles[idx].plant.as_mut() {
        slot.growth = (slot.growth + boost).min(slot.needed);
        slot.fertilized = true;
        if slot.kind == PlantKind::Pumpkin && slot.doomed && slot.is_mature() {
            *slot = PlantState::special(PlantKind::DeadPumpkin);
            text = "Fertilized … but the pumpkin rotted instantly".to_string();
        } else {
            text = format!("Fertilized the crop (+{:.2}s of growth)", boost);
        }
    } else {
        text = "Fertilized the crop".to_string();
    }
    mark(sh, &mut out, idx);
    let mut ev = base_event(sh.state.time, "fertilize", ctx);
    ev.text = Some(text);
    attach(&mut out, ev);
    commit(sh, ctx, out);
    true
}

#[track_caller]
fn use_weird(amount: u32) -> bool {
    let mut ctx = ctx_get();
    let mut out = Out::new();
    let mut guard = begin(ctx.id, CostKind::UseItem, "use_item", &mut out);
    let sh = &mut *guard;
    let lvl = sh.state.level(Unlock::Mazes);
    if lvl == 0 || sh.dino.active || sh.state.size < 4 {
        commit(sh, ctx, out);
        return false;
    }
    let dose = maze_dose(&sh.state);
    if (amount as u64) < dose || sh.state.amount(Item::WeirdSubstance) < dose {
        commit(sh, ctx, out);
        return false;
    }
    let idx = sh.state.idx(ctx.x, ctx.y);
    let trigger = match &sh.state.tiles[idx].plant {
        Some(p) => p.kind == PlantKind::Bush || (p.kind == PlantKind::Treasure && sh.state.has_maze()),
        None => false,
    };
    if !trigger {
        commit(sh, ctx, out);
        return false;
    }
    if let Some(slot) = sh.state.resources.get_mut(&Item::WeirdSubstance) {
        *slot = slot.saturating_sub(dose);
    }
    abort_dino(sh);
    let ok = generate_maze(&mut sh.state);
    if !ok {
        // Refund defensively if generation could not happen.
        sh.state.add_item(Item::WeirdSubstance, dose);
        commit(sh, ctx, out);
        return false;
    }
    ctx.x = 0;
    ctx.y = 0;
    let snapshot = sh.state.clone();
    let reward = maze_gold(&sh.state);
    let mut ev = base_event(sh.state.time, "maze", ctx);
    ev.text = Some(format!(
        "A hedge maze erupts! Spent {} Weird Substance — treasure holds {} Gold",
        dose, reward
    ));
    ev.snapshot = Some(snapshot);
    out.patches.clear();
    out.res.clear();
    attach(&mut out, ev);
    commit(sh, ctx, out);
    true
}

// ---------------------------------------------------------------------------
// Hats and the dinosaur minigame
// ---------------------------------------------------------------------------

#[track_caller]
pub fn change_hat(hat: Hat) -> bool {
    let ctx = ctx_get();
    let mut out = Out::new();
    let mut guard = begin(ctx.id, CostKind::Action, "change_hat", &mut out);
    let sh = &mut *guard;
    match hat {
        Hat::Dinosaur => {
            if sh.state.level(Unlock::Dinosaurs) == 0 || sh.dino.active || sh.state.has_maze() {
                commit(sh, ctx, out);
                return false;
            }
            let idx = sh.state.idx(ctx.x, ctx.y);
            clear_plant_raw(&mut sh.state, idx);
            sh.dino = DinoState {
                active: true,
                wearer: ctx.id,
                tail: VecDeque::new(),
                tail_len: 0,
                apple: None,
            };
            let cost = apple_cost(&sh.state);
            let mut text = "Dinosaur hat on — not enough Cactus for an apple".to_string();
            if cost > 0 && sh.state.amount(Item::Cactus) >= cost {
                let slot = sh.state.resources.entry(Item::Cactus).or_insert(0);
                *slot = slot.saturating_sub(cost);
                out.add_res(Item::Cactus, -(cost as i64));
                sh.state.tiles[idx].plant = Some(PlantState::special(PlantKind::Apple));
                sh.state.tiles[idx].bare = 0.0;
                sh.dino.apple = Some((ctx.x, ctx.y));
                text = format!("Dinosaur hat on — apple placed (-{} Cactus)", cost);
            }
            mark(sh, &mut out, idx);
            let mut ev = base_event(sh.state.time, "hat", ctx);
            ev.text = Some(text);
            attach(&mut out, ev);
            commit(sh, ctx, out);
            true
        }
        Hat::Straw => {
            if !sh.dino.active {
                commit(sh, ctx, out);
                return true;
            }
            if sh.dino.wearer != ctx.id {
                commit(sh, ctx, out);
                return false;
            }
            let tail: Vec<(u32, u32)> = sh.dino.tail.iter().copied().collect();
            let apple = sh.dino.apple;
            let tail_len = sh.dino.tail_len;
            let mut touched: Vec<usize> = Vec::new();
            for (x, y) in tail {
                let i = sh.state.idx(x, y);
                let is_tail = sh.state.tiles[i]
                    .plant
                    .as_ref()
                    .map(|p| p.kind == PlantKind::Dinosaur)
                    .unwrap_or(false);
                if is_tail {
                    clear_plant_raw(&mut sh.state, i);
                    touched.push(i);
                }
            }
            if let Some((ax, ay)) = apple {
                let i = sh.state.idx(ax, ay);
                let is_apple = sh.state.tiles[i]
                    .plant
                    .as_ref()
                    .map(|p| p.kind == PlantKind::Apple)
                    .unwrap_or(false);
                if is_apple {
                    clear_plant_raw(&mut sh.state, i);
                    touched.push(i);
                }
            }
            let bones = bone_yield(&sh.state, tail_len as u64);
            if bones > 0 {
                sh.state.add_item(Item::Bone, bones);
                out.add_res(Item::Bone, bones as i64);
                sh.state.stats.bones_earned += bones;
                sh.state.stats.longest_tail = sh.state.stats.longest_tail.max(tail_len as u64);
            }
            sh.dino = DinoState::default();
            touched.sort_unstable();
            touched.dedup();
            for i in touched {
                mark(sh, &mut out, i);
            }
            let text = if bones > 0 {
                format!("Tail cashed out: {} segments → +{} Bone", tail_len, bones)
            } else {
                "Dinosaur hat removed — no tail to cash out".to_string()
            };
            let mut ev = base_event(sh.state.time, "hat", ctx);
            ev.text = Some(text);
            attach(&mut out, ev);
            commit(sh, ctx, out);
            true
        }
    }
}

// ---------------------------------------------------------------------------
// Economy API
// ---------------------------------------------------------------------------

pub fn unlock(tech: Unlock) -> bool {
    let ctx = ctx_get();
    let mut sh = wait_turn(lock_global(), ctx.id);
    sh.api_calls += 1;
    let mut out = Out::new();
    match purchase(&mut sh.state, tech) {
        Ok(cost) => {
            let new_level = sh.state.level(tech);
            let mut ev = base_event(sh.state.time, "unlock", ctx);
            ev.unlock = Some(UnlockEvent { tech, level: new_level });
            if tech == Unlock::Expand {
                abort_dino(&mut sh);
                ev.text = Some(format!(
                    "Field expanded to {}×{} — previous crops cleared",
                    sh.state.size, sh.state.size
                ));
                ev.snapshot = Some(sh.state.clone());
                out.patches.clear();
                out.res.clear();
            } else {
                for c in &cost {
                    out.add_res(c.item, -(c.amount as i64));
                }
                ev.text = Some(format!("Unlocked {} (level {})", tech_def(tech).name, new_level));
            }
            attach(&mut out, ev);
            commit(&mut sh, ctx, out);
            true
        }
        Err(_) => false,
    }
}

pub fn get_cost(tech: Unlock) -> Vec<(Item, u64)> {
    let id = ctx_get().id;
    let guard = wait_turn(lock_global(), id);
    let level = guard.state.level(tech);
    match tech_cost(tech, level) {
        Some(cost) => cost.into_iter().map(|c| (c.item, c.amount)).collect(),
        None => Vec::new(),
    }
}

pub fn num_unlocked(tech: Unlock) -> u32 {
    let id = ctx_get().id;
    wait_turn(lock_global(), id).state.level(tech)
}

/// Number of `item` currently stored in the silo.
pub fn num_items(item: Item) -> u64 {
    let id = ctx_get().id;
    wait_turn(lock_global(), id).state.amount(item)
}

// ---------------------------------------------------------------------------
// Drones
// ---------------------------------------------------------------------------

pub fn max_drones() -> u32 {
    let id = ctx_get().id;
    let guard = wait_turn(lock_global(), id);
    max_drones_for(guard.state.level(Unlock::Megafarm))
}

#[track_caller]
pub fn spawn_drone(task: fn()) -> bool {
    let ctx = ctx_get();
    let mut out = Out::new();
    let mut guard = begin(ctx.id, CostKind::Action, "spawn_drone", &mut out);
    let sh = &mut *guard;
    let level = sh.state.level(Unlock::Megafarm);
    let Some(new_id) = register_drone(sh, ctx.id, level) else {
        commit(sh, ctx, out);
        return false;
    };
    CHILDREN.with(|c| c.borrow_mut().push(new_id));
    PENDING_TRACE.with(|cell| {
        if let Some(p) = cell.borrow_mut().as_mut() {
            p.spawned = Some(new_id);
        }
    });
    let mut ev = base_event(sh.state.time, "spawn", ctx);
    ev.new_drone = Some(NewDrone {
        id: new_id,
        x: ctx.x,
        y: ctx.y,
    });
    ev.text = Some(format!("Drone #{} deployed", new_id));
    attach(&mut out, ev);
    let start = DroneCtx {
        id: new_id,
        x: ctx.x,
        y: ctx.y,
    };
    // Spawn before releasing the lock. The child blocks on its first API call
    // until commit() unlocks the shared world.
    std::thread::spawn(move || {
        ctx_set(start);
        let _guard = FinishGuard(new_id);
        task();
        join();
    });
    commit(sh, ctx, out);
    true
}

pub fn join() -> bool {
    let me = ctx_get().id;
    let ids = CHILDREN.with(|c| c.borrow().clone());
    let mut sh = lock_global();
    for id in ids {
        match sh.done.get(&id).copied() {
            Some(t) => {
                let d = sh.drones.get_mut(&me).expect("joining drone is live");
                d.at = d.at.max(t);
            }
            None => {
                let d = sh.drones.get_mut(&me).expect("joining drone is live");
                d.waiting_on.insert(id);
            }
        }
    }
    global().cv.notify_all();
    while !sh
        .drones
        .get(&me)
        .map(|d| d.waiting_on.is_empty())
        .unwrap_or(true)
    {
        sh = global().cv.wait(sh).unwrap_or_else(|e| e.into_inner());
    }
    true
}
