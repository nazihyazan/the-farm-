import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import {
  BookMarked,
  ChevronDown,
  CircleAlert,
  ListTree,
  Pause,
  Play,
  RotateCcw,
  Square,
  Terminal,
  TriangleAlert,
  X,
} from 'lucide-react';
import type { ConsoleLine, Diagnostic } from '../types';
import type { FeedItem, ReplayEngine } from '../game/replay';
import { formatEventTime } from '../game/format';
import { TEMPLATES } from '../data/templates';
import { CodeEditor, type CodeEditorHandle } from './CodeEditor';

interface Props {
  code: string;
  onCodeChange: (next: string) => void;
  onRun: () => void;
  onStep: () => void;
  onPauseToggle: () => void;
  onSkip: () => void;
  engineRef: RefObject<ReplayEngine | null>;
  onResetCode: () => void;
  onLoadTemplate: (templateId: string) => void;
  busy: boolean;
  phase: 'idle' | 'playing' | 'paused';
  diagnostics: Diagnostic[];
  onDismissDiagnostics: () => void;
  outputLines: ConsoleLine[];
  feed: FeedItem[];
  feedStartTime: number;
  consoleTab: 'log' | 'output';
  onConsoleTab: (tab: 'log' | 'output') => void;
  hasStdout: boolean;
  onClose?: () => void;
}

/** Filled play triangle with a step bar, matching the reference Step control. */
function StepIcon({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M5 5.5v13l10-6.5-10-6.5z" />
      <rect x="16.4" y="5" width="2.6" height="14" rx="0.6" />
    </svg>
  );
}

const KIND_LABEL: Record<string, string> = {
  shift: 'shift',
  harvest: 'harvest',
  plant: 'plant',
  till: 'till',
  water: 'water',
  fertilize: 'fertilize',
  swap: 'swap',
  unlock: 'research',
  spawn: 'drone',
  maze: 'maze',
  grow: 'rot',
  move: 'move',
};

export function EditorPanel({
  code,
  onCodeChange,
  onRun,
  onStep,
  onPauseToggle,
  onSkip,
  engineRef,
  onResetCode,
  onLoadTemplate,
  busy,
  phase,
  diagnostics,
  onDismissDiagnostics,
  outputLines,
  feed,
  feedStartTime,
  consoleTab,
  onConsoleTab,
  hasStdout,
  onClose,
}: Props) {
  const editorRef = useRef<CodeEditorHandle | null>(null);
  const consoleBodyRef = useRef<HTMLDivElement | null>(null);
  const stickRef = useRef(true);
  const detailsRef = useRef<HTMLDetailsElement | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(() => {
    try {
      const raw = localStorage.getItem('rewritten-compiler-pos-v1');
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { x?: unknown; y?: unknown };
      if (typeof parsed.x === 'number' && typeof parsed.y === 'number') return { x: parsed.x, y: parsed.y };
    } catch {
      // Storage unavailable: the compiler uses its default corner.
    }
    return null;
  });
  const [dragging, setDragging] = useState(false);
  const [showConsole, setShowConsole] = useState(false);

  // Keep the floating compiler inside the viewport when the window changes.
  useEffect(() => {
    if (!pos) return;
    const clamp = () => {
      const panel = panelRef.current;
      const parent = panel?.offsetParent as HTMLElement | null;
      if (!panel || !parent) return;
      const pr = parent.getBoundingClientRect();
      const nextX = Math.min(Math.max(0, pos.x), Math.max(0, pr.width - panel.offsetWidth));
      const nextY = Math.min(Math.max(0, pos.y), Math.max(0, pr.height - panel.offsetHeight));
      if (nextX !== pos.x || nextY !== pos.y) setPos({ x: nextX, y: nextY });
    };
    clamp();
    window.addEventListener('resize', clamp);
    return () => window.removeEventListener('resize', clamp);
  }, [pos]);

  const handleHeadPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const panel = panelRef.current;
    if (!panel) return;
    if (window.matchMedia('(max-width: 760px)').matches) return;
    const target = e.target as HTMLElement;
    if (target.closest('button, summary, a, input, textarea, select, [role="button"]')) return;
    const parent = panel.offsetParent as HTMLElement | null;
    if (!parent) return;
    const rect = panel.getBoundingClientRect();
    const pr = parent.getBoundingClientRect();
    const grabX = e.clientX - rect.left;
    const grabY = e.clientY - rect.top;
    const width = panel.offsetWidth;
    const height = panel.offsetHeight;
    e.preventDefault();
    setDragging(true);
    document.body.classList.add('is-dragging-compiler');
    const onMove = (ev: PointerEvent) => {
      const x = Math.min(Math.max(0, ev.clientX - pr.left - grabX), Math.max(0, pr.width - width));
      const y = Math.min(Math.max(0, ev.clientY - pr.top - grabY), Math.max(0, pr.height - height));
      setPos({ x: Math.round(x), y: Math.round(y) });
    };
    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      document.body.classList.remove('is-dragging-compiler');
      setDragging(false);
      const x = Math.min(Math.max(0, ev.clientX - pr.left - grabX), Math.max(0, pr.width - width));
      const y = Math.min(Math.max(0, ev.clientY - pr.top - grabY), Math.max(0, pr.height - height));
      const next = { x: Math.round(x), y: Math.round(y) };
      setPos(next);
      try {
        localStorage.setItem('rewritten-compiler-pos-v1', JSON.stringify(next));
      } catch {
        // Storage unavailable: position lasts for this session.
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const errorDiags = diagnostics.filter(
    (d) => d.level === 'error' && !/^aborting due to/.test(d.message) && !/^For more information/.test(d.message),
  );
  const warningDiags = diagnostics.filter((d) => d.level === 'warning');
  const active = phase !== 'idle';
  const running = phase === 'playing';
  const paused = phase === 'paused';

  useEffect(() => {
    const el = consoleBodyRef.current;
    if (!el) return;
    if (stickRef.current) el.scrollTop = el.scrollHeight;
  }, [feed.length, outputLines.length, consoleTab, diagnostics.length]);

  useEffect(() => {
    stickRef.current = true;
  }, [consoleTab]);

  // Close the snippet menu when clicking anywhere else.
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const details = detailsRef.current;
      if (details?.open && !details.contains(e.target as Node)) details.open = false;
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, []);

  const onScroll = () => {
    const el = consoleBodyRef.current;
    if (!el) return;
    stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 36;
  };

  return (
    <section
      ref={panelRef}
      className={`panel studio-panel ${dragging ? 'is-dragging' : ''}`}
      aria-label="Code studio"
      style={pos ? { left: pos.x, top: pos.y } : undefined}
    >
      <div className="studio-head" onPointerDown={handleHeadPointerDown}>
        <div className="file-tab">
          <span className="file-dot" />
          <span className="file-name">program.rs</span>
          <span className="lang-badge">Rust 2021</span>
        </div>
        <div className="studio-tools">
          <details className="snippet-menu" ref={detailsRef}>
            <summary className="tool-btn" title="Load a starter snippet into the editor">
              <BookMarked size={14} />
              <span>Snippets</span>
              <ChevronDown size={13} />
            </summary>
            <div className="snippet-pop" role="menu">
              <div className="snippet-pop-title">Starter programs</div>
              {TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  role="menuitem"
                  className="snippet-item"
                  onClick={() => {
                    if (detailsRef.current) detailsRef.current.open = false;
                    onLoadTemplate(tpl.id);
                  }}
                >
                  <span className="snippet-item-name">{tpl.name}</span>
                  <span className="snippet-item-desc">{tpl.description}</span>
                </button>
              ))}
            </div>
          </details>
          <button
            type="button"
            className="icon-btn"
            onClick={onResetCode}
            title="Restore the starter code"
            aria-label="Restore starter code"
          >
            <RotateCcw size={14} />
          </button>
          <div className={`run-cluster ${active ? 'is-live' : ''}`}>
            <button
              type="button"
              className={`run-btn ${running ? 'is-running' : ''} ${paused ? 'is-paused' : ''}`}
              onClick={onRun}
              disabled={busy || active}
              title="Compile and run your Rust program for one 60-second shift (Ctrl+Enter)"
              tabIndex={active ? -1 : undefined}
            >
              {busy ? (
                <>
                  <span className="spinner" /> Compiling…
                </>
              ) : active ? (
                <>
                  <span className="run-pulse" /> {paused ? 'Shift paused' : 'Shift running'}
                </>
              ) : (
                <>
                  <Play size={15} fill="currentColor" /> Run shift
                  <kbd>⌘↵</kbd>
                </>
              )}
            </button>
            {!active && (
              <button
                type="button"
                className="win-btn step-start-btn"
                onClick={onStep}
                disabled={busy}
                title="Step through the shift one API call at a time"
                aria-label="Step through the shift"
              >
                <StepIcon size={15} />
              </button>
            )}
            {active && (
              <div className="live-controls" role="group" aria-label="Shift replay controls">
                <button
                  type="button"
                  className="win-btn stop-ctl"
                  onClick={onSkip}
                  title="Stop replay and jump to the end of the shift"
                  aria-label="Stop replay"
                >
                  <Square size={13} fill="currentColor" />
                </button>
                {paused ? (
                  <button
                    type="button"
                    className="win-btn step-ctl"
                    onClick={onStep}
                    title="Step one API call"
                    aria-label="Step one API call"
                  >
                    <StepIcon size={15} />
                  </button>
                ) : (
                  <button
                    type="button"
                    className="win-btn pause-ctl"
                    onClick={onPauseToggle}
                    title="Pause replay"
                    aria-label="Pause replay"
                  >
                    <Pause size={15} fill="currentColor" />
                  </button>
                )}
              </div>
            )}
          </div>
          <button
            type="button"
            className={`icon-btn console-toggle-btn ${showConsole ? 'is-active' : ''}`}
            onClick={() => setShowConsole((v) => !v)}
            title="Toggle output console"
            aria-label="Toggle output console"
            aria-pressed={showConsole}
          >
            <Terminal size={14} />
          </button>
          {onClose && (
            <button
              type="button"
              className="icon-btn window-close-btn"
              onClick={onClose}
              title="Close compiler window"
              aria-label="Close compiler window"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      <div className="editor-wrap">
        <CodeEditor
          ref={editorRef}
          value={code}
          onChange={onCodeChange}
          onRun={onRun}
          locked={active}
          getExec={() => {
            const eng = engineRef.current;
            return eng && eng.active ? eng.execSnapshot() : null;
          }}
        />
      </div>

      {diagnostics.length > 0 && (
        <div className="diagnostics" role="alert">
          <div className="diagnostics-head">
            <div className="diagnostics-title">
              {errorDiags.length > 0 ? <CircleAlert size={15} /> : <TriangleAlert size={15} />}
              <span>
                {errorDiags.length > 0
                  ? `${errorDiags.length} compiler error${errorDiags.length === 1 ? '' : 's'}`
                  : `${warningDiags.length} compiler warning${warningDiags.length === 1 ? '' : 's'}`}
              </span>
            </div>
            <button type="button" className="icon-btn subtle" onClick={onDismissDiagnostics} aria-label="Dismiss diagnostics">
              <X size={14} />
            </button>
          </div>
          <div className="diagnostics-list">
            {errorDiags.map((d, i) => (
              <button
                key={`${d.message}-${i}`}
                type="button"
                className="diag-row error"
                onClick={() => {
                  if (d.line) editorRef.current?.goToLine(d.line, d.column ?? 1);
                }}
                disabled={!d.line}
              >
                <span className="diag-loc">{d.line ? `Ln ${d.line}, Col ${d.column ?? 1}` : 'Compiler'}</span>
                <span className="diag-msg">
                  {d.code && <span className="diag-code">{d.code}</span>}
                  {d.message}
                </span>
              </button>
            ))}
            {warningDiags.length > 0 && (
              <details className="diag-warnings">
                <summary>
                  {warningDiags.length} warning{warningDiags.length === 1 ? '' : 's'}
                </summary>
                {warningDiags.map((d, i) => (
                  <button
                    key={`${d.message}-w-${i}`}
                    type="button"
                    className="diag-row warning"
                    onClick={() => {
                      if (d.line) editorRef.current?.goToLine(d.line, d.column ?? 1);
                    }}
                    disabled={!d.line}
                  >
                    <span className="diag-loc">{d.line ? `Ln ${d.line}` : 'Note'}</span>
                    <span className="diag-msg">
                      {d.code && <span className="diag-code">{d.code}</span>}
                      {d.message}
                    </span>
                  </button>
                ))}
              </details>
            )}
          </div>
        </div>
      )}

      {showConsole && (
      <div className="console-panel">
        <div className="console-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={consoleTab === 'log'}
            className={`console-tab ${consoleTab === 'log' ? 'is-active' : ''}`}
            onClick={() => onConsoleTab('log')}
          >
            <ListTree size={14} /> Shift log
            {feed.length > 0 && <span className="tab-count">{feed.length}</span>}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={consoleTab === 'output'}
            className={`console-tab ${consoleTab === 'output' ? 'is-active' : ''}`}
            onClick={() => onConsoleTab('output')}
          >
            <Terminal size={14} /> Output
            {errorDiags.length > 0 && <span className="tab-error-dot" />}
            {hasStdout && <span className="tab-stdout-dot" title="Program printed to stdout" />}
          </button>
          <span className="console-spacer" />
          <span className="console-hint">sim clock · mm:ss</span>
        </div>
        <div className="console-body" ref={consoleBodyRef} onScroll={onScroll}>
          {consoleTab === 'log' ? (
            feed.length === 0 ? (
              <div className="console-empty">
                <ListTree size={16} />
                <span>
                  Farm events appear here as your shift plays out. Hit <strong>Run shift</strong> to start the clock.
                </span>
              </div>
            ) : (
              <ol className="feed-list">
                {feed.map((item, i) => (
                  <li key={i} className={`feed-row tone-${item.tone}`}>
                    <span className="feed-time">{formatEventTime(item.t, feedStartTime)}</span>
                    <span className={`feed-kind kind-${item.kind}`}>{KIND_LABEL[item.kind] ?? item.kind}</span>
                    {item.drone != null && item.kind !== 'grow' && item.kind !== 'unlock' && item.kind !== 'maze' && (
                      <span className="feed-drone" title={`Drone #${item.drone}`}>
                        D{item.drone}
                      </span>
                    )}
                    <span className="feed-text">{item.text}</span>
                  </li>
                ))}
              </ol>
            )
          ) : outputLines.length === 0 ? (
            <div className="console-empty">
              <Terminal size={16} />
              <span>Compiler messages, <code>println!</code> output and runtime panics show up here.</span>
            </div>
          ) : (
            <div className="output-lines">
              {outputLines.map((line, i) => (
                <div key={i} className={`output-line tone-${line.tone}`}>
                  {line.text}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      )}

    </section>
  );
}
