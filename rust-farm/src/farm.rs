//! The farm the drone works on. Every action the program calls changes this
//! world and records a frame, so the screen can replay what the code did.

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Ground {
    Grassland,
    Soil,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CropKind {
    Grass,
    Carrot,
}

impl CropKind {
    pub fn name(self) -> &'static str {
        match self {
            CropKind::Grass => "Grass",
            CropKind::Carrot => "Carrot",
        }
    }

    /// Ticks after planting until the crop can be harvested.
    pub fn ripen_ticks(self) -> i64 {
        match self {
            CropKind::Grass => 2,
            CropKind::Carrot => 3,
        }
    }

    pub fn from_name(s: &str) -> Option<CropKind> {
        match s {
            "Grass" => Some(CropKind::Grass),
            "Carrot" => Some(CropKind::Carrot),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Crop {
    pub kind: CropKind,
    pub planted_at: i64,
}

/// One snapshot of the farm, recorded after every action.
#[derive(Debug, Clone)]
pub struct Frame {
    pub action: String,
    pub line: usize,
    pub tick: i64,
    pub x: usize,
    pub y: usize,
    /// Row-major: index = y * width + x.
    pub ground: Vec<Ground>,
    pub crops: Vec<Option<Crop>>,
    pub harvested: i64,
}

#[derive(Debug, Clone)]
pub struct CropSpec {
    pub x: usize,
    pub y: usize,
    pub kind: CropKind,
    pub planted_at: i64,
}

/// The farm at the start of a lesson.
#[derive(Debug, Clone)]
pub struct Scenario {
    pub width: usize,
    pub height: usize,
    pub start: (usize, usize),
    /// Rows of ground; missing entries are grassland.
    pub ground: Vec<Vec<Ground>>,
    pub crops: Vec<CropSpec>,
}

impl Scenario {
    pub fn field(width: usize, height: usize) -> Scenario {
        Scenario {
            width,
            height,
            start: (0, 0),
            ground: Vec::new(),
            crops: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, Default)]
pub struct Stats {
    pub moves: i64,
    pub tills: i64,
    pub plants: i64,
    pub harvests: i64,
    pub waits: i64,
}

/// A shift ends after this many farm actions.
pub const MAX_ACTIONS: usize = 1500;

#[derive(Debug, Clone)]
pub struct Farm {
    pub width: usize,
    pub height: usize,
    pub x: usize,
    pub y: usize,
    pub tick: i64,
    pub harvested: i64,
    pub stats: Stats,
    pub ground: Vec<Ground>,
    pub crops: Vec<Option<Crop>>,
    pub frames: Vec<Frame>,
    /// The source line the interpreter is running; used when recording frames.
    pub current_line: usize,
    actions: usize,
}

impl Farm {
    pub fn new(s: &Scenario) -> Farm {
        let n = s.width * s.height;
        let mut ground = vec![Ground::Grassland; n];
        for y in 0..s.height {
            for x in 0..s.width {
                if let Some(g) = s.ground.get(y).and_then(|row| row.get(x)) {
                    ground[y * s.width + x] = *g;
                }
            }
        }
        let mut crops: Vec<Option<Crop>> = vec![None; n];
        for c in &s.crops {
            if c.x < s.width && c.y < s.height {
                crops[c.y * s.width + c.x] = Some(Crop {
                    kind: c.kind,
                    planted_at: c.planted_at,
                });
            }
        }
        let mut farm = Farm {
            width: s.width,
            height: s.height,
            x: s.start.0,
            y: s.start.1,
            tick: 0,
            harvested: 0,
            stats: Stats::default(),
            ground,
            crops,
            frames: Vec::new(),
            current_line: 0,
            actions: 0,
        };
        farm.record("start".to_string());
        farm
    }

    fn idx(&self) -> usize {
        self.y * self.width + self.x
    }

    fn ripe(&self, c: Crop) -> bool {
        self.tick - c.planted_at >= c.kind.ripen_ticks()
    }

    fn record(&mut self, action: String) {
        self.frames.push(Frame {
            action,
            line: self.current_line,
            tick: self.tick,
            x: self.x,
            y: self.y,
            ground: self.ground.clone(),
            crops: self.crops.clone(),
            harvested: self.harvested,
        });
    }

    /// Every action costs one tick and one entry in the action budget.
    fn spend(&mut self, action: String) -> Result<(), String> {
        self.actions += 1;
        if self.actions > MAX_ACTIONS {
            return Err(format!(
                "the shift is over: the drone used more than {} actions",
                MAX_ACTIONS
            ));
        }
        self.tick += 1;
        self.record(action);
        Ok(())
    }

    // ---- actions: these advance time ----

    pub fn move_dir(&mut self, dir: &str) -> Result<(), String> {
        let (w, h) = (self.width, self.height);
        match dir {
            "North" => self.y = (self.y + h - 1) % h,
            "South" => self.y = (self.y + 1) % h,
            "East" => self.x = (self.x + 1) % w,
            "West" => self.x = (self.x + w - 1) % w,
            _ => return Err("move_dir expects a Direction such as Direction::East".to_string()),
        }
        self.stats.moves += 1;
        self.spend(format!("move {}", dir))
    }

    pub fn till(&mut self) -> Result<(), String> {
        let i = self.idx();
        if self.crops[i].is_some() {
            return Err("cannot till a tile that has a crop on it".to_string());
        }
        self.ground[i] = Ground::Soil;
        self.stats.tills += 1;
        self.spend("till".to_string())
    }

    pub fn plant(&mut self, kind: &str) -> Result<(), String> {
        let i = self.idx();
        let k = match CropKind::from_name(kind) {
            Some(k) => k,
            None => {
                return Err("plant needs a crop: Entity::Grass or Entity::Carrot".to_string())
            }
        };
        if self.ground[i] != Ground::Soil {
            return Err("plant needs Soil: call till() on this tile first".to_string());
        }
        if self.crops[i].is_some() {
            return Err("this tile already has a crop".to_string());
        }
        self.crops[i] = Some(Crop {
            kind: k,
            planted_at: self.tick,
        });
        self.stats.plants += 1;
        self.spend(format!("plant {}", k.name()))
    }

    pub fn harvest(&mut self) -> Result<(), String> {
        let i = self.idx();
        let c = match self.crops[i] {
            Some(c) => c,
            None => return Err("nothing to harvest on this tile".to_string()),
        };
        if !self.ripe(c) {
            return Err("the crop is not ripe yet: check can_harvest() first".to_string());
        }
        self.crops[i] = None;
        self.harvested += 1;
        self.stats.harvests += 1;
        self.spend(format!("harvest {}", c.kind.name()))
    }

    pub fn wait(&mut self) -> Result<(), String> {
        self.stats.waits += 1;
        self.spend("wait".to_string())
    }

    // ---- sensors: these are free ----

    pub fn can_harvest(&self) -> bool {
        match self.crops[self.idx()] {
            Some(c) => self.ripe(c),
            None => false,
        }
    }

    pub fn ground_name(&self) -> String {
        let name = match self.ground[self.idx()] {
            Ground::Soil => "Soil",
            Ground::Grassland => "Grassland",
        };
        name.to_string()
    }

    pub fn entity_name(&self) -> String {
        let name = match self.crops[self.idx()] {
            Some(c) => c.kind.name(),
            None => "None",
        };
        name.to_string()
    }

    // ---- read-only helpers for goals and tests ----

    pub fn ground_at(&self, x: usize, y: usize) -> Ground {
        self.ground[y * self.width + x]
    }

    pub fn crop_at(&self, x: usize, y: usize) -> Option<Crop> {
        self.crops[y * self.width + x]
    }
}
