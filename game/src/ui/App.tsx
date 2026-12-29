import { useEffect, useMemo, useState } from "react";
import { run, type RunResult, type Diagnostic } from "../interpreter";
import type { Feature, Locks } from "../interpreter/features";
import { LESSONS, FEATURE_UNLOCK_LESSON, type Lesson } from "../lessons/lessons";
import { HATS, funnyFor, type HatId } from "../farm/messages";
import { EMPTY_STATS, achievements, type PlayStats } from "../farm/achievements";
import { wordsIn } from "../farm/glossary";
import type { Frame, ScopeVar, Season } from "../farm/world";
import { Editor } from "./Editor";
import { FarmCanvas } from "./FarmCanvas";
import { DEFAULT_FLIGHT, clampFlight, type FlightSettings } from "../render/choreo";
import { sfx, isMuted, setMuted } from "./sound";
import { CARRY_KEY, carryFrom, scenarioWithCarry, type CarryState } from "../farm/carry";

const CODE_KEY = "rustfarm-code-v1";
const DONE_KEY = "rustfarm-done-v1";
const HATS_KEY = "rustfarm-hats-v1";
const STATS_KEY = "rustfarm-stats-v1";
const FAST_KEY = "rustfarm-fast-v1";
const FLIGHT_KEY = "rustfarm-flight-v1";
const TOAST_MS = 3200;

interface Toast {
  id: number;
  icon: string;
  text: string;
}
const SPEEDS = [0.5, 1, 2, 4];
const FEATURE_NAMES: Record<Feature, string> = { loops: "loops", conditions: "if", functions: "functions" };

type PanelId = "lessons" | "hint" | "solution" | "goals" | "replay" | "hats" | "trophies" | "settings";

const DOCK: { id: PanelId; label: string }[] = [
  { id: "lessons", label: "Lessons" },
  { id: "hint", label: "Hint" },
  { id: "solution", label: "Solution" },
  { id: "goals", label: "Goals" },
  { id: "replay", label: "Replay" },
  { id: "hats", label: "Hats" },
  { id: "trophies", label: "Trophies" },
  { id: "settings", label: "Settings" },
];

/** Simple line icons for the dock, drawn in the button's text colour. */
const DOCK_ICON: Record<PanelId, string> = {
  lessons: "M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4z M5 17a3 3 0 0 1 3-3h11",
  hint: "M9 18h6 M10 21h4 M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z",
  solution: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M8 12.5l2.5 2.5L16 9.5",
  goals: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z M12 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2z",
  replay: "M8 5v14l11-7z",
  hats: "M3 16h18 M6 16c0-4 2.6-7 6-7s6 3 6 7 M9 9V6h6v3",
  trophies: "M8 4h8v5a4 4 0 0 1-8 0V4z M8 6H5a3 3 0 0 0 3 4 M16 6h3a3 3 0 0 1-3 4 M12 13v4 M8 20h8 M9 17h6",
  settings: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z M12 2v3 M12 19v3 M2 12h3 M19 12h3 M4.9 4.9l2.1 2.1 M17 17l2.1 2.1 M4.9 19.1L7 17 M17 7l2.1-2.1",
};

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

// Screenshot mode, used by the CI render job: ?shot=<lesson id>&season=<season>
// shows that lesson's solution, finished, with no panels or code.
const SHOT_PARAMS = typeof window === "undefined" ? null : new URLSearchParams(window.location.search);
const SHOT_LESSON = SHOT_PARAMS?.get("shot") ?? null;
const SHOT_SEASON = (SHOT_PARAMS?.get("season") ?? null) as Season | null;

export function App() {
  const [done, setDone] = useState<string[]>(() => load(DONE_KEY, []));
  const [index, setIndex] = useState(() => {
    if (SHOT_LESSON) {
      const i = LESSONS.findIndex((l) => l.id === SHOT_LESSON);
      if (i !== -1) return i;
    }
    const open = LESSONS.findIndex((l) => !done.includes(l.id));
    return open === -1 ? 0 : open;
  });
  const lesson = LESSONS[index];
  const [codes, setCodes] = useState<Record<string, string>>(() =>
    SHOT_LESSON ? {} : load(CODE_KEY, {}),
  );
  const [earned, setEarned] = useState<HatId[]>(() => load(HATS_KEY, []));
  const [live, setLive] = useState(true);
  // The last run, tagged with the lesson and code it belongs to. The farm shows it
  // while you type, but only a run for this lesson and this code can complete it.
  const [ran, setRan] = useState<{ lessonId: string; code: string; run: RunResult } | null>(null);
  const result = ran?.run ?? null;
  const [frameIndex, setFrameIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  // Several windows can be open at once; each dock icon toggles its own window.
  const [panels, setPanels] = useState<PanelId[]>([]);
  const openPanel = (id: PanelId) => setPanels((list) => (list.includes(id) ? list : [...list, id]));
  const togglePanel = (id: PanelId) => setPanels((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
  const closePanel = (id: PanelId) => setPanels((list) => list.filter((x) => x !== id));
  const [muted, setMutedState] = useState(isMuted());
  const [stats, setStats] = useState<PlayStats>(() => ({ ...EMPTY_STATS, ...load<Partial<PlayStats>>(STATS_KEY, {}) }));
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [fast, setFast] = useState<boolean>(() => localStorage.getItem(FAST_KEY) === "on");
  const [flight, setFlightState] = useState<FlightSettings>(() => clampFlight(load<Partial<FlightSettings>>(FLIGHT_KEY, {})));
  const setFlight = (patch: Partial<FlightSettings>) => {
    setFlightState((prev) => {
      const next = clampFlight({ ...prev, ...patch });
      localStorage.setItem(FLIGHT_KEY, JSON.stringify(next));
      return next;
    });
  };

  const code = codes[lesson.id] ?? (SHOT_LESSON ? lesson.solution : lesson.starter);
  const season: Season = (SHOT_SEASON ?? lesson.scenario.season ?? "summer") as Season;
  const setCode = (value: string) => setCodes((c) => ({ ...c, [lesson.id]: value }));

  // Features that are still locked, with the lesson that unlocks each one.
  const locks: Locks = useMemo(() => {
    const out: Locks = {};
    for (const f of Object.keys(FEATURE_UNLOCK_LESSON) as Feature[]) {
      const unlockId = FEATURE_UNLOCK_LESSON[f];
      if (!done.includes(unlockId)) {
        const l = LESSONS.find((x) => x.id === unlockId)!;
        out[f] = `Finish "${l.title}" to unlock ${FEATURE_NAMES[f]}.`;
      }
    }
    return out;
  }, [done]);

  // `withSound` is true for a deliberate Run, so a mistake beeps once.
  const runCode = (withSound: boolean) => {
    // Screenshot mode shows the finished solution, so no feature is locked.
    const base = lesson.carry ? scenarioWithCarry(lesson.scenario, load<CarryState | null>(CARRY_KEY, null)) : lesson.scenario;
    const r = run(code, base, SHOT_LESSON ? {} : locks);
    setRan({ lessonId: lesson.id, code, run: r });
    if (withSound) {
      setStats((prev) => {
        const next = {
          ...prev,
          runs: prev.runs + 1,
          harvests: prev.harvests + (r.ok ? r.farm.harvested : 0),
          errors: prev.errors + (!r.ok || r.error ? 1 : 0),
        };
        localStorage.setItem(STATS_KEY, JSON.stringify(next));
        return next;
      });
    }
    // Screenshot mode jumps straight to the final frame.
    setFrameIndex(SHOT_LESSON ? Math.max(0, r.frames.length - 1) : 0);
    setPlaying(!SHOT_LESSON && r.ok && r.frames.length > 1);
    if (withSound && (!r.ok || r.error)) sfx.error();
  };

  // Run immediately when the lesson changes, so the farm always matches the code.
  useEffect(() => {
    runCode(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  // Live preview: re-run a moment after the player stops typing.
  useEffect(() => {
    if (!live) return;
    const t = setTimeout(() => runCode(false), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, live]);

  useEffect(() => {
    localStorage.setItem(CODE_KEY, JSON.stringify(codes));
  }, [codes]);

  const frames: Frame[] = result?.frames ?? [];
  // Playback steps forward on a timer. Stopping at the end is its own effect, so
  // the state update never runs inside another state updater.
  useEffect(() => {
    if (!playing) return;
    const last = Math.max(0, frames.length - 1);
    const id = setInterval(() => setFrameIndex((i) => Math.min(i + 1, last)), 320 / speed);
    return () => clearInterval(id);
  }, [playing, speed, frames.length]);

  // Reaching the last frame ends playback.
  useEffect(() => {
    if (playing && frameIndex >= frames.length - 1) setPlaying(false);
  }, [playing, frameIndex, frames.length]);

  const frame = frames[frameIndex];

  // Each drone step makes its own sound.
  useEffect(() => {
    if (!frame || frameIndex === 0) return;
    if (frame.action.startsWith("move")) sfx.step();
    else if (frame.action.startsWith("till")) sfx.till();
    else if (frame.action.startsWith("plant")) sfx.plant();
    else if (frame.action.startsWith("harvest")) sfx.harvest();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frameIndex, result]);

  // Every button press makes a click.
  useEffect(() => {
    const onClick = (e: Event) => {
      const t = e.target as HTMLElement | null;
      if (t && t.closest && t.closest("button, select, input[type=checkbox]")) sfx.click();
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  // Escape closes any open panel.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPanels([]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const notify = (icon: string, text: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, icon, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), TOAST_MS);
  };

  // Alt+←/→ moves between lessons, so the arrow keys still work in the editor.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey) return;
      if (e.key === "ArrowLeft" && index > 0) setIndex(index - 1);
      if (e.key === "ArrowRight" && index < LESSONS.length - 1) setIndex(index + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index]);

  const verified = ran && ran.lessonId === lesson.id && ran.code === code ? ran.run : null;
  const goals = useMemo(
    () => (verified ? lesson.goals.map((g) => ({ text: g.text, ok: g.check(verified, code) })) : []),
    [verified, lesson, code],
  );
  const complete = !!verified && verified.ok && !verified.error && goals.length > 0 && goals.every((g) => g.ok);

  useEffect(() => {
    if (complete && !done.includes(lesson.id)) {
      const next = [...done, lesson.id];
      setDone(next);
      localStorage.setItem(DONE_KEY, JSON.stringify(next));
      // The next carry lesson starts from the farm this one finished with.
      if (verified) localStorage.setItem(CARRY_KEY, JSON.stringify(carryFrom(verified.farm)));
      setStats((prev) => {
        const updated = { ...prev, lessonsDone: next.length, lessonsTotal: LESSONS.length };
        localStorage.setItem(STATS_KEY, JSON.stringify(updated));
        return updated;
      });
      sfx.win();
      notify("⭐", `Lesson complete: ${lesson.title}`);
    }
  }, [complete, done, lesson.id]);

  // Hats are earned from play and stay earned.
  useEffect(() => {
    if (!result) return;
    const now = new Set<HatId>(earned);
    if (result.ok && result.farm.harvested >= 1) now.add("top");
    if (result.frames.some((f) => f.action === "harvest Carrot")) now.add("chef");
    if (done.length >= 6) now.add("straw");
    if (now.size !== earned.length) {
      const list = [...now];
      setEarned(list);
      localStorage.setItem(HATS_KEY, JSON.stringify(list));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result, done]);

  // Keep the lesson counts in step with progress, even after a reload.
  useEffect(() => {
    setStats((prev) =>
      prev.lessonsDone === done.length && prev.lessonsTotal === LESSONS.length
        ? prev
        : { ...prev, lessonsDone: done.length, lessonsTotal: LESSONS.length },
    );
  }, [done]);

  // Announce each trophy once, the first time it is earned.
  const seenKey = "rustfarm-trophies-seen-v1";
  useEffect(() => {
    const seen = new Set<string>(load<string[]>(seenKey, []));
    const fresh = achievements(stats).filter((a) => a.unlocked && !seen.has(a.id));
    if (!fresh.length) return;
    fresh.forEach((a) => {
      seen.add(a.id);
      notify(a.icon, `Trophy: ${a.name}`);
    });
    localStorage.setItem(seenKey, JSON.stringify([...seen]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stats]);

  const diagnostics: Diagnostic[] = result?.diagnostics ?? [];
  const errorDiags = diagnostics.filter((d) => d.level === "error");
  const errorLines = useMemo(() => [...new Set(errorDiags.map((d) => d.line))], [result]); // eslint-disable-line react-hooks/exhaustive-deps
  const lockDiag = errorDiags.find((d) => d.code === "LOCK");
  const bubble = result?.error ? funnyFor(result.error.message) ?? result.error.message : lockDiag?.message;
  const firstProblem = errorDiags[0];

  const goTo = (i: number) => {
    setIndex(i);
    setPanels([]);
  };

  const codeState = complete ? "won" : errorDiags.length ? "bad" : result?.ok ? "good" : "";
  const level = lesson.chapter.split(" · ")[0];

  return (
    <div className={`app ${SHOT_LESSON ? "shot" : ""}`}>
      <div className="chip">
        {level} · {lesson.title} <span className="count">{index + 1}/{LESSONS.length}</span>
      </div>

      <div className="stage">
        <section className={`code-card ${codeState}`}>
          <div className="code-head">
            <span className="file">main.rs</span>
            <span className={`verdict ${errorDiags.length ? "bad" : result?.ok ? "good" : ""}`}>
              {errorDiags.length ? `${errorDiags.length} problem${errorDiags.length > 1 ? "s" : ""}` : result?.ok ? "compiles ✓" : ""}
            </span>
            <label className="switch" title="Run while you type">
              <input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} />
              <span>Live</span>
            </label>
            <button className="run" onClick={() => runCode(true)}>▶ Run</button>
          </div>
          <Editor value={code} onChange={setCode} activeLine={frame?.line ?? 0} errorLines={errorLines} onRun={() => runCode(true)} />
          <div className="code-foot">
            {result?.error
              ? `panic: ${result.error.message} (line ${result.error.line})`
              : firstProblem
                ? `${firstProblem.code === "LOCK" ? "locked" : "error"}: ${firstProblem.message} (line ${firstProblem.line})`
                : complete
                  ? "Lesson complete! Pick the next one from Lessons."
                  : "Ctrl+Enter to run"}
          </div>
        </section>

        <div className="board-stage">
          <div className="board-float">
            <div className="board">
              <FarmCanvas
                width={lesson.scenario.width}
                height={lesson.scenario.height}
                frames={frames}
                frameIndex={frameIndex}
                frameMs={320 / speed}
                bubble={bubble}
                hats={earned}
                season={season}
                fast={fast}
                vars={frames[frameIndex]?.vars ?? []}
                flight={flight}
              />
            </div>
          </div>
          {complete && (
            <div className="complete-badge">
              <span>⭐ Lesson complete!</span>
              {index < LESSONS.length - 1 && <button onClick={() => goTo(index + 1)}>Next lesson →</button>}
            </div>
          )}
        </div>
      </div>

      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="toast">
            <span className="toast-icon">{t.icon}</span>
            <span>{t.text}</span>
          </div>
        ))}
      </div>

      <nav className="dock" aria-label="Menu">
        {DOCK.map((d) => (
          <button
            key={d.id}
            className={`dock-btn ${panels.includes(d.id) ? "active" : ""}`}
            onClick={() => togglePanel(d.id)}
            disabled={d.id === "replay" && frames.length < 2}
            title={d.label}
          >
            <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={DOCK_ICON[d.id]} /></svg>
            <span className="label">{d.label}</span>
          </button>
        ))}
      </nav>

      <div className="panel-stack">
      {panels.map((panel) => (
        <div className={`panel spread ${panel === "hint" ? "float" : ""}`} key={panel} role="dialog">
          <header>
            <b>{DOCK.find((d) => d.id === panel)?.label}</b>
            <button className="x" onClick={() => closePanel(panel)} aria-label="Close">✕</button>
          </header>

          {panel === "lessons" && (
            <div className="lesson-list">
              {groupByLevel(LESSONS).map(([levelName, items]) => (
                <div key={levelName} className="level">
                  <div className="level-title">
                    {levelName}
                    <span>{items.filter((l) => done.includes(l.id)).length}/{items.length}</span>
                  </div>
                  {items.map((l) => {
                    const i = LESSONS.indexOf(l);
                    return (
                      <button key={l.id} className={`lesson-link ${i === index ? "active" : ""}`} onClick={() => goTo(i)}>
                        <span className={`dot ${done.includes(l.id) ? "on" : ""}`} />
                        {i + 1}. {l.title}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          )}

          {panel === "hint" && (
            <div className="stack">
              <h3>{lesson.title}</h3>
              <p>{lesson.hint}</p>
              {(() => {
                const words = wordsIn(`${lesson.brief} ${lesson.hint} ${lesson.starter}`);
                return words.length ? (
                  <>
                    <div className="section-title">Words in this lesson</div>
                    <dl className="glossary">
                      {words.map((w) => (
                        <div key={w.word}>
                          <dt>
                            <code>{w.word}</code>
                          </dt>
                          <dd>{w.meaning}</dd>
                        </div>
                      ))}
                    </dl>
                  </>
                ) : null;
              })()}
              <button onClick={() => openPanel("solution")}>Show the solution →</button>
            </div>
          )}

          {panel === "solution" && (
            <div className="stack">
              <pre className="solution">{lesson.solution}</pre>
              <div className="row">
                <button onClick={() => setCode(lesson.solution)}>Use this solution</button>
                <button onClick={() => setCode(lesson.starter)}>Reset my code</button>
              </div>
            </div>
          )}

          {panel === "goals" && (
            <div className="stack">
              <p className="brief">{lesson.brief}</p>
              <div className="concept">Rust idea: {lesson.concept}</div>
              <ul className="goals">
                {goals.map((g) => (
                  <li key={g.text} className={g.ok ? "ok" : ""}>{g.ok ? "✓" : "○"} {g.text}</li>
                ))}
              </ul>
              <div className="section-title">Output</div>
              <pre className="output">{result && result.output.length ? result.output.join("\n") : "(nothing printed yet)"}</pre>
              {result && (
                <div className="stats">
                  <span>moves {result.farm.stats.moves}</span>
                  <span>tilled {result.farm.stats.tills}</span>
                  <span>planted {result.farm.stats.plants}</span>
                  <span>harvested {result.farm.harvested}</span>
                </div>
              )}
            </div>
          )}

          {panel === "replay" && (
            <div className="stack">
              <div className="row">
                <button onClick={() => setPlaying((p) => !p)} disabled={frames.length < 2}>{playing ? "⏸ Pause" : "▶ Play"}</button>
                <button onClick={() => { setPlaying(false); setFrameIndex(0); }}>⏮ Restart</button>
                <button onClick={() => { setPlaying(false); setFrameIndex((i) => Math.max(0, i - 1)); }} disabled={frameIndex === 0}>◀ Back</button>
                <button onClick={() => { setPlaying(false); setFrameIndex((i) => Math.min(frames.length - 1, i + 1)); }} disabled={frameIndex >= frames.length - 1}>Step ▶</button>
                <button onClick={() => { setPlaying(false); setFrameIndex(Math.max(0, frames.length - 1)); }}>⏭ Skip</button>
                <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} aria-label="speed">
                  {SPEEDS.map((s) => <option key={s} value={s}>{s}×</option>)}
                </select>
              </div>
              <input
                type="range"
                className="scrub"
                min={0}
                max={Math.max(0, frames.length - 1)}
                value={frameIndex}
                onChange={(e) => { setPlaying(false); setFrameIndex(Number(e.target.value)); }}
              />
              <div className="action-line">{frame && frame.action !== "start" ? `line ${frame.line}: ${frame.action}` : "Ready"}</div>
              <VarStrip vars={frame?.vars ?? []} />
            </div>
          )}

          {panel === "hats" && (
            <div className="hat-list">
              {(Object.keys(HATS) as HatId[]).map((h) => {
                const on = earned.includes(h);
                return (
                  <div key={h} className={`hat-row ${on ? "on" : ""}`}>
                    <span className="hat-icon">{h === "top" ? "🎩" : h === "chef" ? "👨‍🍳" : "👒"}</span>
                    <div>
                      <b>{on ? HATS[h].name : "Locked"}</b>
                      <div className="muted">{HATS[h].how}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {panel === "trophies" && (
            <div className="hat-list">
              {achievements(stats).map((a) => (
                <div key={a.id} className={`hat-row ${a.unlocked ? "on" : ""}`}>
                  <span className="hat-icon">{a.unlocked ? a.icon : "🔒"}</span>
                  <div>
                    <b>{a.unlocked ? a.name : "Locked"}</b>
                    <div className="muted">{a.description}</div>
                    <div className="bar"><span style={{ width: `${Math.round(a.progress * 100)}%` }} /></div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {panel === "settings" && (
            <div className="stack">
              <label className="setting">
                <input
                  type="checkbox"
                  checked={!muted}
                  onChange={(e) => {
                    setMuted(!e.target.checked);
                    setMutedState(!e.target.checked);
                  }}
                />
                Sound effects
              </label>
              <label className="setting">
                <input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} />
                Live preview (run while typing)
              </label>
              <label className="setting">
                <input
                  type="checkbox"
                  checked={fast}
                  onChange={(e) => {
                    setFast(e.target.checked);
                    localStorage.setItem(FAST_KEY, e.target.checked ? "on" : "off");
                  }}
                />
                Fast graphics (for slower computers)
              </label>
              <div className="flight-panel">
                <div className="flight-title">Drone flight</div>
                <label className="setting flight-row">
                  <span>Height · {flight.height.toFixed(2)}</span>
                  <input type="range" min={0.7} max={2} step={0.05} value={flight.height}
                    onChange={(e) => setFlight({ height: Number(e.target.value) })} />
                </label>
                <label className="setting flight-row">
                  <span>Tilt · {flight.tilt.toFixed(2)}</span>
                  <input type="range" min={0} max={2} step={0.05} value={flight.tilt}
                    onChange={(e) => setFlight({ tilt: Number(e.target.value) })} />
                </label>
                <label className="setting flight-row">
                  <span>Smoothness · {flight.smooth.toFixed(2)}</span>
                  <input type="range" min={0.5} max={2} step={0.05} value={flight.smooth}
                    onChange={(e) => setFlight({ smooth: Number(e.target.value) })} />
                </label>
                <label className="setting">
                  <input type="checkbox" checked={flight.follow}
                    onChange={(e) => setFlight({ follow: e.target.checked })} />
                  Camera follows the drone
                </label>
                <button type="button" className="ghost" onClick={() => setFlight({ ...DEFAULT_FLIGHT })}>Reset flight</button>
              </div>
              <div className="muted">Shortcuts: Ctrl+Enter run · Alt+← / Alt+→ previous or next lesson · Esc close panel</div>
            </div>
          )}
        </div>
      ))}
      </div>
    </div>
  );
}

/** The names the code holds at this step: name, type, and value, one row each. */
function VarStrip({ vars }: { vars: ScopeVar[] }) {
  if (vars.length === 0) return <div className="var-strip-empty">No names yet. A `let` line adds one here.</div>;
  return (
    <table className="var-strip" aria-label="Variables at this step">
      <thead>
        <tr><th>name</th><th>type</th><th>value</th></tr>
      </thead>
      <tbody>
        {vars.map((v) => (
          <tr key={v.name} className={`var-${v.tone}`}>
            <td>{v.mut ? "mut " : ""}{v.name}</td>
            <td>{v.type}</td>
            <td>{v.text}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function groupByLevel(lessons: Lesson[]): [string, Lesson[]][] {
  const map = new Map<string, Lesson[]>();
  for (const l of lessons) map.set(l.chapter, [...(map.get(l.chapter) ?? []), l]);
  return [...map.entries()];
}
