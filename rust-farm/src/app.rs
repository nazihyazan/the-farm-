//! The desktop window: lesson list, code editor, farm canvas, goals and output.

use std::collections::{HashMap, HashSet};
use std::time::Duration;

use eframe::egui::{self, Color32, Pos2, Rect, Sense, Stroke};

use crate::farm::{Crop, CropKind, Frame, Ground};
use crate::features::Locks;
use crate::lessons::{lessons, Lesson, FEATURE_UNLOCK};
use crate::messages::{funny_for, HATS};
use crate::runner::{run, RunResult};
use crate::save;

/// Time one frame of the replay stays on screen at 1x speed.
const FRAME_MS: f64 = 320.0;
const SPEEDS: [f32; 4] = [0.5, 1.0, 2.0, 4.0];
/// Seconds to wait after the last keystroke before the live preview runs.
const LIVE_DELAY: f64 = 0.35;

const ACCENT: Color32 = Color32::from_rgb(255, 194, 71);
const MUTED: Color32 = Color32::from_rgb(143, 157, 177);
const GOOD: Color32 = Color32::from_rgb(125, 220, 143);
const BAD: Color32 = Color32::from_rgb(255, 138, 122);
const LOCK: Color32 = Color32::from_rgb(181, 156, 255);

pub struct RustFarmApp {
    lessons: Vec<Lesson>,
    index: usize,
    /// Code per lesson id, for lessons the player has edited.
    codes: HashMap<String, String>,
    /// The code in the editor right now.
    code_buf: String,
    done: HashSet<String>,
    hats: HashSet<String>,
    live: bool,
    /// When the code last changed and has not been run yet.
    dirty_since: Option<f64>,
    /// The code that produced `result`.
    last_run_src: String,
    result: Option<RunResult>,
    frame_index: usize,
    /// The frame index the canvas last drew, to restart the glide on change.
    shown_index: usize,
    frame_changed_at: f64,
    playing: bool,
    play_acc: f64,
    speed: f32,
    show_hint: bool,
    show_solution: bool,
}

impl RustFarmApp {
    pub fn new(_cc: &eframe::CreationContext<'_>) -> Self {
        let lessons = lessons();
        let done = save::load_set("done.txt");
        let hats = save::load_set("hats.txt");
        let index = lessons
            .iter()
            .position(|l| !done.contains(l.id))
            .unwrap_or(0);
        let mut codes: HashMap<String, String> = HashMap::new();
        for l in &lessons {
            if let Some(c) = save::load_code(l.id) {
                codes.insert(l.id.to_string(), c);
            }
        }
        let code_buf = match codes.get(lessons[index].id) {
            Some(c) => c.clone(),
            None => lessons[index].starter.to_string(),
        };
        let mut app = RustFarmApp {
            lessons,
            index,
            codes,
            code_buf,
            done,
            hats,
            live: true,
            dirty_since: None,
            last_run_src: String::new(),
            result: None,
            frame_index: 0,
            shown_index: 0,
            frame_changed_at: 0.0,
            playing: false,
            play_acc: 0.0,
            speed: 1.0,
            show_hint: false,
            show_solution: false,
        };
        app.execute(0.0);
        app
    }

    /// Features still locked, with the text that says which lesson unlocks them.
    fn locks(&self) -> Locks {
        let mut out = Locks::new();
        for (feature, unlock_id) in FEATURE_UNLOCK.iter() {
            if !self.done.contains(*unlock_id) {
                let title = self
                    .lessons
                    .iter()
                    .find(|l| l.id == *unlock_id)
                    .map(|l| l.title)
                    .unwrap_or("");
                let label = match *feature {
                    "conditions" => "if",
                    other => other,
                };
                out.insert(
                    feature.to_string(),
                    format!("Finish \"{}\" to unlock {}.", title, label),
                );
            }
        }
        out
    }

    /// Compiles and runs the current code on the current lesson's farm.
    fn execute(&mut self, now: f64) {
        let locks = self.locks();
        let scenario = self.lessons[self.index].scenario.clone();
        let result = run(&self.code_buf, &scenario, &locks);
        self.last_run_src = self.code_buf.clone();
        self.dirty_since = None;
        save::save_code(self.lessons[self.index].id, &self.code_buf);
        self.frame_index = 0;
        self.shown_index = 0;
        self.frame_changed_at = now;
        self.playing = result.succeeded() && result.farm.frames.len() > 1;
        self.play_acc = 0.0;
        self.result = Some(result);
        self.award();
    }

    /// Marks the lesson done when all goals pass, and awards hats.
    fn award(&mut self) {
        let idx = self.index;
        let (complete, carrot, first_harvest) = match &self.result {
            Some(r) => {
                let goals_ok = self.lessons[idx]
                    .goals
                    .iter()
                    .all(|g| (g.check)(r, &self.last_run_src));
                let carrot = r.farm.frames.iter().any(|f| f.action == "harvest Carrot");
                (
                    r.succeeded() && goals_ok,
                    carrot,
                    r.succeeded() && r.farm.harvested >= 1,
                )
            }
            None => (false, false, false),
        };
        let lesson_id = self.lessons[idx].id.to_string();
        if complete && !self.done.contains(&lesson_id) {
            self.done.insert(lesson_id);
            save::save_set("done.txt", &self.done);
        }
        if first_harvest {
            self.hats.insert("top".to_string());
        }
        if carrot {
            self.hats.insert("chef".to_string());
        }
        if self.done.len() >= 6 {
            self.hats.insert("straw".to_string());
        }
        save::save_set("hats.txt", &self.hats);
    }

    fn switch_lesson(&mut self, i: usize, now: f64) {
        if i == self.index || i >= self.lessons.len() {
            return;
        }
        let old_id = self.lessons[self.index].id.to_string();
        self.codes.insert(old_id, self.code_buf.clone());
        self.index = i;
        self.code_buf = match self.codes.get(self.lessons[i].id) {
            Some(c) => c.clone(),
            None => self.lessons[i].starter.to_string(),
        };
        self.show_hint = false;
        self.show_solution = false;
        self.execute(now);
    }

    fn frame_count(&self) -> usize {
        self.result.as_ref().map(|r| r.farm.frames.len()).unwrap_or(0)
    }

    fn current_frame(&self) -> Option<&Frame> {
        self.result
            .as_ref()
            .and_then(|r| r.farm.frames.get(self.frame_index))
    }

    /// Runs the code shortly after the player stops typing (live preview).
    fn live_run(&mut self, now: f64) {
        if !self.live || self.code_buf == self.last_run_src {
            self.dirty_since = None;
            return;
        }
        let dirty = self.dirty_since;
        match dirty {
            None => self.dirty_since = Some(now),
            Some(t) => {
                if now - t >= LIVE_DELAY {
                    self.execute(now);
                }
            }
        }
    }

    fn advance_playback(&mut self, now: f64, dt: f64) {
        if !self.playing {
            return;
        }
        let interval = FRAME_MS / self.speed as f64 / 1000.0;
        self.play_acc += dt;
        let last = self.frame_count().saturating_sub(1);
        while self.play_acc >= interval && self.playing {
            self.play_acc -= interval;
            if self.frame_index < last {
                self.frame_index += 1;
                self.frame_changed_at = now;
            } else {
                self.playing = false;
            }
        }
    }

    fn bubble(&self) -> Option<String> {
        let r = self.result.as_ref()?;
        if let Some(e) = &r.error {
            return Some(match funny_for(&e.msg) {
                Some(s) => s.to_string(),
                None => e.msg.clone(),
            });
        }
        r.diagnostics
            .iter()
            .find(|d| d.code.as_deref() == Some("LOCK"))
            .map(|d| d.message.clone())
    }

    fn top_bar(&mut self, ui: &mut egui::Ui) {
        ui.horizontal(|ui| {
            ui.heading("Rust Farm");
            ui.separator();
            let total = self.lessons.len().max(1);
            ui.label(format!("{} / {} lessons", self.done.len(), total));
            ui.add(
                egui::ProgressBar::new(self.done.len() as f32 / total as f32).desired_width(180.0),
            );
            ui.separator();
            ui.label("Hats:");
            for (id, name, how) in HATS.iter() {
                let on = self.hats.contains(*id);
                let color = if on { ACCENT } else { Color32::from_gray(90) };
                let hover = if on {
                    format!("{} earned", name)
                } else {
                    format!("Locked: {}", how)
                };
                ui.label(egui::RichText::new(*name).color(color))
                    .on_hover_text(hover);
            }
        });
    }

    fn sidebar(&mut self, ui: &mut egui::Ui) -> Option<usize> {
        let mut goto = None;
        ui.heading("Lessons");
        ui.separator();
        let mut chapter: &str = "";
        for (i, l) in self.lessons.iter().enumerate() {
            if l.chapter != chapter {
                ui.add_space(8.0);
                ui.colored_label(ACCENT, l.chapter);
                chapter = l.chapter;
            }
            let done = self.done.contains(l.id);
            let mark = if done { "[done]" } else { "[    ]" };
            let label = format!("{} {}. {}", mark, i + 1, l.title);
            if ui.selectable_label(i == self.index, label).clicked() {
                goto = Some(i);
            }
        }
        goto
    }

    fn main_area(&mut self, ui: &mut egui::Ui, now: f64) -> Option<usize> {
        let idx = self.index;
        let total = self.lessons.len();
        let title = self.lessons[idx].title;
        let concept = self.lessons[idx].concept;
        let brief = self.lessons[idx].brief;
        let (w, h) = (
            self.lessons[idx].scenario.width,
            self.lessons[idx].scenario.height,
        );

        // Precompute what the widgets show, so no borrow of `self` is held while drawing.
        let frame: Option<Frame> = self.current_frame().cloned();
        let prev: Option<Frame> = if self.frame_index > 0 {
            self.result
                .as_ref()
                .and_then(|r| r.farm.frames.get(self.frame_index - 1))
                .cloned()
        } else {
            None
        };
        let last = self.frame_count().saturating_sub(1);
        let interval_ms = FRAME_MS / self.speed as f64;
        let tween = (((now - self.frame_changed_at) * 1000.0) / interval_ms).min(1.0) as f32;
        let bubble = self.bubble();
        let hat: Option<&'static str> = ["straw", "chef", "top"]
            .iter()
            .copied()
            .find(|h| self.hats.contains(*h));

        let goals_view: Vec<(&'static str, bool)> = match &self.result {
            Some(r) => self.lessons[idx]
                .goals
                .iter()
                .map(|g| (g.text, (g.check)(r, &self.last_run_src)))
                .collect(),
            None => Vec::new(),
        };
        let complete = self.result.as_ref().map(|r| r.succeeded()).unwrap_or(false)
            && !goals_view.is_empty()
            && goals_view.iter().all(|(_, ok)| *ok);

        // (is_lock, text, help)
        let mut diag_view: Vec<(bool, String, Option<String>)> = Vec::new();
        if let Some(r) = &self.result {
            for d in &r.diagnostics {
                let is_lock = d.code.as_deref() == Some("LOCK");
                let head = match &d.code {
                    Some(_) if is_lock => "locked".to_string(),
                    Some(c) => format!("error[{}]", c),
                    None => "error".to_string(),
                };
                diag_view.push((
                    is_lock,
                    format!("{}: {} (line {}, col {})", head, d.message, d.line, d.col),
                    d.help.clone(),
                ));
            }
            if let Some(e) = &r.error {
                diag_view.push((false, format!("panic: {} (line {})", e.msg, e.line), None));
            }
        }
        let output_text = self
            .result
            .as_ref()
            .map(|r| r.output.join("\n"))
            .unwrap_or_default();
        let stats = self
            .result
            .as_ref()
            .map(|r| (r.farm.stats.clone(), r.farm.harvested));

        let mut nav: Option<usize> = None;
        let mut run_clicked = false;

        egui::ScrollArea::vertical()
            .auto_shrink([false, false])
            .show(ui, |ui| {
                ui.horizontal(|ui| {
                    if ui
                        .add_enabled(idx > 0, egui::Button::new("< Prev"))
                        .clicked()
                    {
                        nav = Some(idx - 1);
                    }
                    if ui
                        .add_enabled(idx + 1 < total, egui::Button::new("Next >"))
                        .clicked()
                    {
                        nav = Some(idx + 1);
                    }
                    ui.colored_label(MUTED, format!("Lesson {} of {}", idx + 1, total));
                });
                ui.heading(title);
                ui.colored_label(ACCENT, format!("Rust idea: {}", concept));
                ui.label(brief);
                ui.add_space(6.0);

                ui.columns(2, |cols| {
                    // ---- left: the code ----
                    cols[0].horizontal(|ui| {
                        if ui.button("Run").clicked() {
                            run_clicked = true;
                        }
                        ui.checkbox(&mut self.live, "Live preview");
                        let problems = diag_view.len();
                        if problems == 0 {
                            ui.colored_label(GOOD, "compiles");
                        } else {
                            ui.colored_label(BAD, format!("{} problem(s)", problems));
                        }
                    });

                    let row_h = cols[0].fonts(|f| f.row_height(&egui::FontId::monospace(14.0)));
                    let out = egui::TextEdit::multiline(&mut self.code_buf)
                        .font(egui::TextStyle::Monospace)
                        .code_editor()
                        .desired_rows(18)
                        .desired_width(f32::INFINITY)
                        .show(&mut cols[0]);
                    // Highlight the line the drone is running right now.
                    if let Some(f) = &frame {
                        if f.line >= 1 {
                            let y = out.galley_pos.y + (f.line as f32 - 1.0) * row_h;
                            let rect = Rect::from_min_size(
                                Pos2::new(out.response.rect.left(), y),
                                egui::vec2(out.response.rect.width(), row_h),
                            );
                            cols[0]
                                .painter_at(out.response.rect)
                                .rect_filled(rect, 0.0, Color32::from_rgba_unmultiplied(255, 194, 71, 45));
                        }
                    }

                    cols[0].horizontal_wrapped(|ui| {
                        if ui.button("Hint").clicked() {
                            self.show_hint = !self.show_hint;
                        }
                        if ui.button("Show solution").clicked() {
                            self.show_solution = !self.show_solution;
                        }
                        if self.show_solution && ui.button("Use solution").clicked() {
                            self.code_buf = self.lessons[idx].solution.to_string();
                        }
                        if ui.button("Reset code").clicked() {
                            self.code_buf = self.lessons[idx].starter.to_string();
                        }
                    });
                    if self.show_hint {
                        cols[0].colored_label(ACCENT, self.lessons[idx].hint);
                    }
                    if self.show_solution {
                        cols[0].monospace(self.lessons[idx].solution);
                    }
                    for (is_lock, text, help) in &diag_view {
                        let color = if *is_lock { LOCK } else { BAD };
                        cols[0].colored_label(color, text.as_str());
                        if let Some(help) = help {
                            cols[0].colored_label(MUTED, format!("help: {}", help));
                        }
                    }

                    // ---- right: the farm ----
                    draw_farm(
                        &mut cols[1],
                        w,
                        h,
                        frame.as_ref(),
                        prev.as_ref(),
                        tween,
                        now,
                        bubble.as_deref(),
                        hat,
                    );

                    cols[1].horizontal(|ui| {
                        let label = if self.playing { "Pause" } else { "Play" };
                        if ui
                            .add_enabled(last > 0, egui::Button::new(label))
                            .clicked()
                        {
                            if self.playing {
                                self.playing = false;
                            } else {
                                if self.frame_index >= last {
                                    self.frame_index = 0;
                                }
                                self.playing = true;
                                self.play_acc = 0.0;
                            }
                        }
                        if ui.button("Restart").clicked() {
                            self.frame_index = 0;
                            self.playing = false;
                        }
                        if ui.button("Skip").clicked() {
                            self.frame_index = last;
                            self.playing = false;
                        }
                        egui::ComboBox::from_label("Speed")
                            .selected_text(format!("{}x", self.speed))
                            .show_ui(ui, |ui| {
                                for s in SPEEDS {
                                    ui.selectable_value(&mut self.speed, s, format!("{}x", s));
                                }
                            });
                    });
                    let mut fi = self.frame_index;
                    if cols[1]
                        .add(egui::Slider::new(&mut fi, 0..=last).show_value(false))
                        .changed()
                    {
                        self.frame_index = fi;
                        self.playing = false;
                    }
                    let action_text = match &frame {
                        Some(f) if f.action != "start" => format!("line {}: {}", f.line, f.action),
                        _ => "ready".to_string(),
                    };
                    cols[1].monospace(action_text);
                    if let Some((s, harvested)) = &stats {
                        cols[1].colored_label(
                            MUTED,
                            format!(
                                "moves {}   tilled {}   planted {}   harvested {}",
                                s.moves, s.tills, s.plants, harvested
                            ),
                        );
                    }
                });

                ui.add_space(10.0);
                ui.columns(2, |cols| {
                    cols[0].heading("Goals");
                    if complete {
                        cols[0].colored_label(GOOD, "Lesson complete!");
                    }
                    for (text, ok) in &goals_view {
                        let mark = if *ok { "[x]" } else { "[ ]" };
                        let color = if *ok { GOOD } else { MUTED };
                        cols[0].colored_label(color, format!("{} {}", mark, text));
                    }
                    cols[1].heading("Output");
                    if output_text.is_empty() {
                        cols[1].colored_label(MUTED, "(nothing printed yet)");
                    } else {
                        cols[1].monospace(output_text.as_str());
                    }
                });
            });

        if run_clicked {
            self.execute(now);
        }
        nav
    }
}

impl eframe::App for RustFarmApp {
    fn update(&mut self, ctx: &egui::Context, _frame: &mut eframe::Frame) {
        let now = ctx.input(|i| i.time);
        let dt = ctx.input(|i| i.stable_dt) as f64;

        if self.frame_index != self.shown_index {
            self.shown_index = self.frame_index;
            self.frame_changed_at = now;
        }
        self.live_run(now);
        self.advance_playback(now, dt);

        egui::TopBottomPanel::top("top").show(ctx, |ui| self.top_bar(ui));
        let goto = egui::SidePanel::left("lessons")
            .exact_width(230.0)
            .resizable(false)
            .show(ctx, |ui| self.sidebar(ui))
            .inner;
        let nav = egui::CentralPanel::default()
            .show(ctx, |ui| self.main_area(ui, now))
            .inner;

        if let Some(i) = goto.or(nav) {
            self.switch_lesson(i, now);
        }
        // Keep the animation smooth while the window is open.
        ctx.request_repaint_after(Duration::from_millis(16));
    }
}

// ---------------------------------------------------------------------------
// Drawing the farm
// ---------------------------------------------------------------------------

fn hash(x: usize, y: usize) -> f32 {
    let v = ((x as f32) * 127.1 + (y as f32) * 311.7).sin() * 43_758.547;
    v - v.floor()
}

fn ease(t: f32) -> f32 {
    if t < 0.5 {
        2.0 * t * t
    } else {
        1.0 - (-2.0 * t + 2.0).powi(2) / 2.0
    }
}

#[allow(clippy::too_many_arguments)]
fn draw_farm(
    ui: &mut egui::Ui,
    w: usize,
    h: usize,
    frame: Option<&Frame>,
    prev: Option<&Frame>,
    tween: f32,
    now: f64,
    bubble: Option<&str>,
    hat: Option<&str>,
) {
    let size = egui::vec2(ui.available_width(), 360.0);
    let (resp, painter) = ui.allocate_painter(size, Sense::hover());
    let rect = resp.rect;
    painter.rect_filled(rect, 8.0, Color32::from_rgb(22, 28, 38));

    let frame = match frame {
        Some(f) => f,
        None => return,
    };
    if w == 0 || h == 0 {
        return;
    }
    let prev = prev.unwrap_or(frame);

    let pad = 22.0_f32;
    let cell = ((rect.width() - 2.0 * pad) / w as f32)
        .min((rect.height() - 2.0 * pad) / h as f32)
        .max(4.0);
    let ox = rect.left() + (rect.width() - cell * w as f32) / 2.0;
    let oy = rect.top() + (rect.height() - cell * h as f32) / 2.0;
    let gap = (cell * 0.04).max(2.0);
    let inner = cell - gap;
    let tile = |x: usize, y: usize| -> Rect {
        Rect::from_min_size(
            Pos2::new(
                ox + x as f32 * cell + gap / 2.0,
                oy + y as f32 * cell + gap / 2.0,
            ),
            egui::vec2(inner, inner),
        )
    };

    // Ground.
    for y in 0..h {
        for x in 0..w {
            let i = y * w + x;
            let r = tile(x, y);
            let soil = frame.ground.get(i) == Some(&Ground::Soil);
            let base = if soil {
                Color32::from_rgb(107, 69, 38)
            } else {
                Color32::from_rgb(79, 143, 63)
            };
            painter.rect_filled(r, 6.0, base);
            if soil {
                for k in 1..=3 {
                    let fy = r.top() + r.height() * k as f32 / 4.0;
                    painter.line_segment(
                        [
                            Pos2::new(r.left() + r.width() * 0.12, fy),
                            Pos2::new(r.left() + r.width() * 0.88, fy),
                        ],
                        Stroke::new(1.5, Color32::from_rgba_unmultiplied(40, 20, 8, 110)),
                    );
                }
            } else {
                let col = Color32::from_rgba_unmultiplied(170, 230, 120, 180);
                for k in 0..3usize {
                    let tx = r.left() + r.width() * (0.2 + 0.3 * k as f32 + 0.1 * hash(x + k, y));
                    let ty = r.top() + r.height() * (0.75 + 0.1 * hash(y, x + k));
                    let s = cell * 0.03;
                    let t = cell * 0.12;
                    painter.line_segment(
                        [Pos2::new(tx, ty), Pos2::new(tx - s, ty - t)],
                        Stroke::new(1.5, col),
                    );
                    painter.line_segment(
                        [Pos2::new(tx, ty), Pos2::new(tx + s, ty - t * 0.85)],
                        Stroke::new(1.5, col),
                    );
                }
            }
            painter.text(
                r.left_bottom() + egui::vec2(4.0, -3.0),
                egui::Align2::LEFT_BOTTOM,
                format!("{},{}", x, y),
                egui::FontId::proportional((cell * 0.14).max(9.0)),
                Color32::from_white_alpha(90),
            );
        }
    }

    // Crops. A crop harvested in this step flips away during the tween.
    let harvesting = frame.action.starts_with("harvest") && frame.harvested > prev.harvested;
    for y in 0..h {
        for x in 0..w {
            let i = y * w + x;
            let r = tile(x, y);
            let is_drone = frame.x == x && frame.y == y;
            let (crop, flip): (Option<Crop>, f32) = if harvesting && is_drone {
                if tween >= 1.0 {
                    (None, 1.0)
                } else {
                    let c = prev.crops.get(i).copied().flatten();
                    (c, (tween * std::f32::consts::PI).cos().abs().max(0.05))
                }
            } else {
                (frame.crops.get(i).copied().flatten(), 1.0)
            };
            if let Some(c) = crop {
                draw_crop(&painter, r.center(), inner, c, frame.tick, flip, now);
            }
        }
    }

    // Drone: glides from the previous step's tile to this one.
    let jumped = (frame.x as i64 - prev.x as i64).abs() > 1
        || (frame.y as i64 - prev.y as i64).abs() > 1;
    let k = if jumped { 1.0 } else { ease(tween) };
    let dx = prev.x as f32 + (frame.x as f32 - prev.x as f32) * k;
    let dy = prev.y as f32 + (frame.y as f32 - prev.y as f32) * k;
    let center = Pos2::new(
        ox + dx * cell + cell / 2.0,
        oy + dy * cell + cell / 2.0 - cell * 0.18 + (now as f32 * 4.0).sin() * cell * 0.03,
    );
    draw_drone(&painter, center, inner, now, hat);

    if let Some(text) = bubble {
        draw_bubble(&painter, rect, center, cell, text);
    }
}

fn draw_crop(
    p: &egui::Painter,
    c: Pos2,
    inner: f32,
    crop: Crop,
    tick: i64,
    flip: f32,
    now: f64,
) {
    let growth = ((tick - crop.planted_at) as f32 / crop.kind.ripen_ticks() as f32).min(1.0);
    let ripe = growth >= 1.0;
    let u = inner * 0.2 * (0.35 + 0.65 * growth);
    let fy = |v: f32| c.y + v * flip;
    match crop.kind {
        CropKind::Carrot => {
            let leaf = Color32::from_rgb(75, 181, 67);
            p.circle_filled(Pos2::new(c.x - u * 0.4, fy(-u * 1.1)), u * 0.35, leaf);
            p.circle_filled(Pos2::new(c.x + u * 0.4, fy(-u * 1.1)), u * 0.35, leaf);
            let root = if ripe {
                Color32::from_rgb(255, 140, 43)
            } else {
                Color32::from_rgb(185, 217, 138)
            };
            p.add(egui::Shape::convex_polygon(
                vec![
                    Pos2::new(c.x - u * 0.5, fy(-u * 0.4)),
                    Pos2::new(c.x + u * 0.5, fy(-u * 0.4)),
                    Pos2::new(c.x, fy(u * 1.2)),
                ],
                root,
                Stroke::NONE,
            ));
        }
        CropKind::Grass => {
            let col = Color32::from_rgb(127, 212, 106);
            for k in -1..=1i32 {
                let px = c.x + k as f32 * u * 0.5;
                p.circle_filled(Pos2::new(px, fy(-u * 0.6)), u * 0.22, col);
            }
        }
    }
    if ripe {
        // A pulsing ring means "ready to harvest".
        let pulse = 0.5 + 0.5 * ((now as f32) * 5.0).sin();
        let alpha = (120.0 + 100.0 * pulse) as u8;
        p.circle_stroke(
            c,
            inner * (0.42 + 0.04 * pulse),
            Stroke::new(2.0, Color32::from_rgba_unmultiplied(255, 200, 90, alpha)),
        );
    }
}

fn draw_drone(p: &egui::Painter, c: Pos2, inner: f32, now: f64, hat: Option<&str>) {
    let r = inner * 0.26;
    p.circle_filled(
        Pos2::new(c.x, c.y + inner * 0.42),
        r * 0.8,
        Color32::from_black_alpha(70),
    );
    let arm = Color32::from_rgb(43, 52, 64);
    for (ax, ay) in [(-1.0f32, -1.0f32), (1.0, -1.0), (-1.0, 1.0), (1.0, 1.0)] {
        let rotor = Pos2::new(c.x + ax * r, c.y + ay * r * 0.6);
        p.line_segment([c, rotor], Stroke::new((inner * 0.04).max(2.0), arm));
        let spin = (now as f32 * 25.0 + ax * ay).cos().abs();
        p.circle_filled(
            rotor,
            r * (0.12 + 0.35 * spin),
            Color32::from_rgba_unmultiplied(220, 235, 255, 140),
        );
    }
    p.rect_filled(
        Rect::from_center_size(c, egui::vec2(r, r * 0.8)),
        r * 0.4,
        Color32::from_rgb(224, 176, 79),
    );
    if let Some(h) = hat {
        draw_hat(p, Pos2::new(c.x, c.y - r * 0.4), r, h);
    }
}

fn draw_hat(p: &egui::Painter, base: Pos2, r: f32, hat: &str) {
    match hat {
        "top" => {
            let dark = Color32::from_rgb(21, 21, 26);
            p.rect_filled(
                Rect::from_min_size(
                    Pos2::new(base.x - r * 0.35, base.y - r * 0.9),
                    egui::vec2(r * 0.7, r * 0.8),
                ),
                2.0,
                dark,
            );
            p.rect_filled(
                Rect::from_min_size(
                    Pos2::new(base.x - r * 0.6, base.y - r * 0.14),
                    egui::vec2(r * 1.2, r * 0.16),
                ),
                2.0,
                dark,
            );
        }
        "chef" => {
            let white = Color32::from_rgb(255, 255, 255);
            for (dx, dy) in [(-0.3f32, -0.5f32), (0.0, -0.7), (0.3, -0.5)] {
                p.circle_filled(Pos2::new(base.x + dx * r, base.y + dy * r), r * 0.35, white);
            }
            p.rect_filled(
                Rect::from_min_size(
                    Pos2::new(base.x - r * 0.45, base.y - r * 0.3),
                    egui::vec2(r * 0.9, r * 0.25),
                ),
                2.0,
                white,
            );
        }
        _ => {
            p.rect_filled(
                Rect::from_min_size(
                    Pos2::new(base.x - r * 0.8, base.y - r * 0.1),
                    egui::vec2(r * 1.6, r * 0.22),
                ),
                4.0,
                Color32::from_rgb(232, 195, 90),
            );
            p.rect_filled(
                Rect::from_min_size(
                    Pos2::new(base.x - r * 0.4, base.y - r * 0.5),
                    egui::vec2(r * 0.8, r * 0.45),
                ),
                4.0,
                Color32::from_rgb(199, 154, 44),
            );
        }
    }
}

/// Greedy word wrap into lines of at most `max_chars` characters.
fn wrap(text: &str, max_chars: usize) -> Vec<String> {
    let mut lines: Vec<String> = Vec::new();
    let mut line = String::new();
    for word in text.split_whitespace() {
        let candidate_len = if line.is_empty() {
            word.chars().count()
        } else {
            line.chars().count() + 1 + word.chars().count()
        };
        if candidate_len > max_chars && !line.is_empty() {
            lines.push(std::mem::take(&mut line));
        }
        if !line.is_empty() {
            line.push(' ');
        }
        line.push_str(word);
    }
    if !line.is_empty() {
        lines.push(line);
    }
    if lines.is_empty() {
        lines.push(String::new());
    }
    lines
}

fn draw_bubble(p: &egui::Painter, canvas: Rect, center: Pos2, cell: f32, text: &str) {
    let lines = wrap(text, 34);
    let widest = lines.iter().map(|l| l.chars().count()).max().unwrap_or(1) as f32;
    let w = widest * 7.4 + 16.0;
    let h = lines.len() as f32 * 17.0 + 10.0;
    let min_x = canvas.left() + 10.0;
    let max_x = (canvas.right() - w - 10.0).max(min_x);
    let x = (center.x - w / 2.0).clamp(min_x, max_x);
    let y = (center.y - cell * 0.7 - h).max(canvas.top() + 6.0);
    let bg = Rect::from_min_size(Pos2::new(x, y), egui::vec2(w, h));
    p.rect(
        bg,
        8.0,
        Color32::from_rgb(244, 241, 232),
        Stroke::new(2.0, Color32::from_rgb(224, 176, 79)),
    );
    for (i, line) in lines.iter().enumerate() {
        p.text(
            Pos2::new(x + 8.0, y + 5.0 + i as f32 * 17.0),
            egui::Align2::LEFT_TOP,
            line,
            egui::FontId::proportional(13.0),
            Color32::from_rgb(29, 35, 43),
        );
    }
}
