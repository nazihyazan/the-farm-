import { useEffect, useMemo, useState } from "react";
import { run, type RunResult, type Diagnostic } from "../interpreter";
import { LESSONS, type Lesson } from "../lessons/lessons";
import { Editor } from "./Editor";
import { FarmBoard } from "./FarmBoard";

const CODE_KEY = "rustfarm-code-v1";
const DONE_KEY = "rustfarm-done-v1";
const SPEEDS = [0.5, 1, 2, 4];

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function App() {
  const [index, setIndex] = useState(() => {
    const done = load<string[]>(DONE_KEY, []);
    const firstOpen = LESSONS.findIndex((l) => !done.includes(l.id));
    return firstOpen === -1 ? 0 : firstOpen;
  });
  const lesson = LESSONS[index];
  const [codes, setCodes] = useState<Record<string, string>>(() => load(CODE_KEY, {}));
  const [done, setDone] = useState<string[]>(() => load(DONE_KEY, []));
  const [showHint, setShowHint] = useState(false);
  const [showSolution, setShowSolution] = useState(false);
  const [result, setResult] = useState<RunResult | null>(null);
  const [diags, setDiags] = useState<Diagnostic[]>([]);
  const [frameIndex, setFrameIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);

  const code = codes[lesson.id] ?? lesson.starter;

  const setCode = (value: string) => setCodes((c) => ({ ...c, [lesson.id]: value }));

  // Compile automatically a moment after the player stops typing.
  useEffect(() => {
    const t = setTimeout(() => {
      const r = run(code, lesson.scenario);
      setResult(r);
      setDiags(r.diagnostics);
      setFrameIndex(0);
      setPlaying(r.ok && r.frames.length > 1);
    }, 350);
    return () => clearTimeout(t);
  }, [code, lesson]);

  useEffect(() => {
    localStorage.setItem(CODE_KEY, JSON.stringify(codes));
  }, [codes]);

  // Play the farm timeline frame by frame.
  const frames = result?.frames ?? [];
  useEffect(() => {
    if (!playing) return;
    const ms = 320 / speed;
    const id = setInterval(() => {
      setFrameIndex((i) => {
        if (i >= frames.length - 1) {
          setPlaying(false);
          return i;
        }
        return i + 1;
      });
    }, ms);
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

  const frame = frames[frameIndex];
  const errorDiags = diags.filter((d) => d.level === "error");
  const stats = result?.farm.stats;

  const goTo = (i: number) => {
    setIndex(i);
    setShowHint(false);
    setShowSolution(false);
  };

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <span className="logo">🚁</span>
          <div>
            <strong>Rust Farm</strong>
            <small>Learn Rust by growing crops</small>
          </div>
        </div>
        <div className="progress">
          {done.length}/{LESSONS.length} lessons complete
          <div className="bar"><span style={{ width: `${(done.length / LESSONS.length) * 100}%` }} /></div>
        </div>
        <nav>
          {groupByChapter(LESSONS).map(([chapter, items]) => (
            <div key={chapter}>
              <div className="chapter">{chapter}</div>
              {items.map((l) => {
                const i = LESSONS.indexOf(l);
                return (
                  <button
                    key={l.id}
                    className={`lesson-link ${i === index ? "active" : ""}`}
                    onClick={() => goTo(i)}
                  >
                    <span className={`dot ${done.includes(l.id) ? "on" : ""}`} />
                    {i + 1}. {l.title}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
      </aside>

      <main className="main">
        <section className="lesson-head">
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
            <div className="panel-title">
              <span>main.rs</span>
              <span className={`status ${errorDiags.length ? "bad" : "good"}`}>
                {errorDiags.length ? `${errorDiags.length} error${errorDiags.length > 1 ? "s" : ""}` : "compiles ✓"}
              </span>
            </div>
            <Editor value={code} onChange={setCode} />
            <div className="code-actions">
              <button onClick={() => setShowHint((s) => !s)}>{showHint ? "Hide hint" : "Hint"}</button>
              <button onClick={() => setShowSolution((s) => !s)}>{showSolution ? "Hide solution" : "Show solution"}</button>
              {showSolution && (
                <button onClick={() => setCode(lesson.solution)}>Use solution</button>
              )}
              <button onClick={() => setCode(lesson.starter)}>Reset code</button>
            </div>
            {showHint && <div className="hint">{lesson.hint}</div>}
            {showSolution && <pre className="solution">{lesson.solution}</pre>}
            <div className="diagnostics">
              {diags.map((d, i) => (
                <div key={i} className={`diag ${d.level}`}>
                  <div>
                    <b>{d.level === "error" ? "error" : "warning"}{d.code ? `[${d.code}]` : ""}:</b> {d.message}
                    <span className="loc"> line {d.line}, col {d.col}</span>
                  </div>
                  {d.help && <div className="help">help: {d.help}</div>}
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
            <FarmBoard width={lesson.scenario.width} height={lesson.scenario.height} frame={frame} />
            <div className="playback">
              <button onClick={() => setPlaying((p) => !p)} disabled={frames.length < 2}>
                {playing ? "Pause" : "Play"}
              </button>
              <button onClick={() => { setPlaying(false); setFrameIndex(0); }}>Restart</button>
              <button onClick={() => { setPlaying(false); setFrameIndex(frames.length - 1); }}>Skip</button>
              <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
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
              {frame?.note && frame.action !== frame.note ? ` (${frame.note})` : ""}
            </div>
            {stats && (
              <div className="stats">
                <span>moves {stats.moves}</span>
                <span>tilled {stats.tills}</span>
                <span>planted {stats.plants}</span>
                <span>harvested {result?.farm.harvested ?? 0}</span>
              </div>
            )}
          </section>

          <section className="panel side-panel">
            <div className="panel-title"><span>Goals</span><span className={`status ${complete ? "good" : ""}`}>{complete ? "Lesson complete!" : ""}</span></div>
            <ul className="goals">
              {goals.map((g) => (
                <li key={g.text} className={g.ok ? "ok" : ""}>{g.ok ? "✓" : "○"} {g.text}</li>
              ))}
            </ul>
            <div className="panel-title"><span>Output</span></div>
            <pre className="output">
              {result && result.output.length ? result.output.join("\n") : "(nothing printed yet)"}
            </pre>
          </section>
        </div>
      </main>
    </div>
  );
}

function groupByChapter(lessons: Lesson[]): [string, Lesson[]][] {
  const map = new Map<string, Lesson[]>();
  for (const l of lessons) {
    map.set(l.chapter, [...(map.get(l.chapter) ?? []), l]);
  }
  return [...map.entries()];
}
