import { useEffect, useMemo, useState } from "react";
import { run, type RunResult, type Diagnostic } from "../interpreter";
import type { Feature, Locks } from "../interpreter/features";
import { LESSONS, FEATURE_UNLOCK_LESSON, type Lesson } from "../lessons/lessons";
import { HATS, funnyFor, type HatId } from "../farm/messages";
import { Editor } from "./Editor";
import { FarmCanvas } from "./FarmCanvas";

const CODE_KEY = "rustfarm-code-v1";
const DONE_KEY = "rustfarm-done-v1";
const HATS_KEY = "rustfarm-hats-v1";
const SPEEDS = [0.5, 1, 2, 4];
const FEATURE_NAMES: Record<Feature, string> = { loops: "loops", conditions: "if", functions: "functions" };

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function App() {
  const [done, setDone] = useState<string[]>(() => load(DONE_KEY, []));
  const [index, setIndex] = useState(() => {
    const open = LESSONS.findIndex((l) => !done.includes(l.id));
    return open === -1 ? 0 : open;
  });
  const lesson = LESSONS[index];
  const [codes, setCodes] = useState<Record<string, string>>(() => load(CODE_KEY, {}));
  const [earned, setEarned] = useState<HatId[]>(() => load(HATS_KEY, []));
  const [showHint, setShowHint] = useState(false);
  const [showSolution, setShowSolution] = useState(false);
  const [live, setLive] = useState(true);
  const [result, setResult] = useState<RunResult | null>(null);
  const [frameIndex, setFrameIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);

  const code = codes[lesson.id] ?? lesson.starter;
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

  const execute = () => {
    const r = run(code, lesson.scenario, locks);
    setResult(r);
    setFrameIndex(0);
    setPlaying(r.ok && r.frames.length > 1);
  };

  // Run immediately when the lesson changes, so the farm always matches the code.
  useEffect(() => {
    execute();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  // Live preview: re-run a moment after the player stops typing.
  useEffect(() => {
    if (!live) return;
    const t = setTimeout(execute, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, live]);

  useEffect(() => {
    localStorage.setItem(CODE_KEY, JSON.stringify(codes));
  }, [codes]);

  const frames = result?.frames ?? [];
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      setFrameIndex((i) => {
        if (i >= frames.length - 1) {
          setPlaying(false);
          return i;
        }
        return i + 1;
      });
    }, 320 / speed);
    return () => clearInterval(id);
  }, [playing, speed, frames.length]);

  const goals = useMemo(
    () => (result ? lesson.goals.map((g) => ({ text: g.text, ok: g.check(result, code) })) : []),
    [result, lesson, code],
  );
  const complete = !!result && result.ok && !result.error && goals.length > 0 && goals.every((g) => g.ok);

  useEffect(() => {
    if (complete && !done.includes(lesson.id)) {
      const next = [...done, lesson.id];
      setDone(next);
      localStorage.setItem(DONE_KEY, JSON.stringify(next));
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

  const frame = frames[frameIndex];
  const errorDiags: Diagnostic[] = (result?.diagnostics ?? []).filter((d) => d.level === "error");
  const lockDiag = errorDiags.find((d) => d.code === "LOCK");
  const bubble = result?.error
    ? funnyFor(result.error.message) ?? result.error.message
    : lockDiag?.message;

  const goTo = (i: number) => {
    setIndex(i);
    setShowHint(false);
    setShowSolution(false);
  };

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="logo">🚁</span>
          <strong>Rust Farm</strong>
        </div>
        <div className="progress">
          {done.length}/{LESSONS.length} lessons
          <div className="bar"><span style={{ width: `${(done.length / LESSONS.length) * 100}%` }} /></div>
        </div>
        <div className="hats" aria-label="hats">
          {(Object.keys(HATS) as HatId[]).map((h) => (
            <span key={h} className={`hat ${earned.includes(h) ? "on" : ""}`} title={earned.includes(h) ? HATS[h].name : `Locked: ${HATS[h].how}`}>
              {h === "top" ? "🎩" : h === "chef" ? "👨‍🍳" : "👒"}
            </span>
          ))}
        </div>
      </header>

      <div className="body">
        <aside className="sidebar">
          {groupByChapter(LESSONS).map(([chapter, items]) => (
            <div key={chapter}>
              <div className="chapter">{chapter}</div>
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
        </aside>

        <main className="main">
          <section className="briefing">
            <div>
              <div className="concept">Rust idea: {lesson.concept}</div>
              <h1>{lesson.title}</h1>
              <p className="brief">{lesson.brief}</p>
            </div>
            <div className="head-actions">
              <button onClick={() => goTo(Math.max(0, index - 1))} disabled={index === 0}>← Prev</button>
              <button onClick={() => goTo(Math.min(LESSONS.length - 1, index + 1))} disabled={index === LESSONS.length - 1}>Next →</button>
            </div>
          </section>

          <div className="workspace">
            <section className="panel code-panel">
              <div className="toolbar">
                <button className="run" onClick={execute}>▶ Run</button>
                <label className="live">
                  <input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} />
                  Live preview
                </label>
                <span className={`status ${errorDiags.length ? "bad" : "good"}`}>
                  {errorDiags.length ? `${errorDiags.length} problem${errorDiags.length > 1 ? "s" : ""}` : "compiles ✓"}
                </span>
              </div>
              <Editor value={code} onChange={setCode} activeLine={frame?.line ?? 0} />
              <div className="code-actions">
                <button onClick={() => setShowHint((s) => !s)}>{showHint ? "Hide hint" : "Hint"}</button>
                <button onClick={() => setShowSolution((s) => !s)}>{showSolution ? "Hide solution" : "Show solution"}</button>
                {showSolution && <button onClick={() => setCode(lesson.solution)}>Use solution</button>}
                <button onClick={() => setCode(lesson.starter)}>Reset code</button>
              </div>
              {showHint && <div className="hint">{lesson.hint}</div>}
              {showSolution && <pre className="solution">{lesson.solution}</pre>}
              <div className="diagnostics">
                {errorDiags.map((d, i) => (
                  <div key={i} className={`diag ${d.code === "LOCK" ? "lock" : "error"}`}>
                    <div>
                      <b>{d.code === "LOCK" ? "locked" : "error"}{d.code && d.code !== "LOCK" ? `[${d.code}]` : ""}:</b> {d.message}
                      <span className="loc"> line {d.line}</span>
                    </div>
                    {d.help && <div className="help">{d.help}</div>}
                  </div>
                ))}
                {result?.error && (
                  <div className="diag runtime">
                    <div><b>panic:</b> {result.error.message} <span className="loc">line {result.error.line}</span></div>
                  </div>
                )}
              </div>
            </section>

            <section className="panel farm-panel">
              <div className="panel-title">
                <span>Farm</span>
                <span className="tick">tick {frame?.tick ?? 0}</span>
              </div>
              <div className="farm-wrap">
                <FarmCanvas
                  width={lesson.scenario.width}
                  height={lesson.scenario.height}
                  frames={frames.length ? frames : []}
                  frameIndex={frameIndex}
                  frameMs={320 / speed}
                  bubble={bubble}
                  hats={earned}
                />
              </div>
              <div className="playback">
                <button onClick={() => setPlaying((p) => !p)} disabled={frames.length < 2}>{playing ? "Pause" : "Play"}</button>
                <button onClick={() => { setPlaying(false); setFrameIndex(0); }}>Restart</button>
                <button onClick={() => { setPlaying(false); setFrameIndex(Math.max(0, frames.length - 1)); }}>Skip</button>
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
              <div className="action-line">
                {frame && frame.action !== "start" ? `line ${frame.line}: ${frame.action}` : "Ready"}
              </div>
              {result && (
                <div className="stats">
                  <span>moves {result.farm.stats.moves}</span>
                  <span>tilled {result.farm.stats.tills}</span>
                  <span>planted {result.farm.stats.plants}</span>
                  <span>harvested {result.farm.harvested}</span>
                </div>
              )}
            </section>

            <section className="panel bottom-panel">
              <div className="panel-title">
                <span>Goals</span>
                <span className="status good">{complete ? "Lesson complete!" : ""}</span>
              </div>
              <ul className="goals">
                {goals.map((g) => (
                  <li key={g.text} className={g.ok ? "ok" : ""}>{g.ok ? "✓" : "○"} {g.text}</li>
                ))}
              </ul>
              <div className="panel-title"><span>Output</span></div>
              <pre className="output">{result && result.output.length ? result.output.join("\n") : "(nothing printed yet)"}</pre>
            </section>
          </div>
        </main>
      </div>
    </div>
  );
}

function groupByChapter(lessons: Lesson[]): [string, Lesson[]][] {
  const map = new Map<string, Lesson[]>();
  for (const l of lessons) map.set(l.chapter, [...(map.get(l.chapter) ?? []), l]);
  return [...map.entries()];
}
