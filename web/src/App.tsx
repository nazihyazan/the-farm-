import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  Catalog,
  ConsoleLine,
  Diagnostic,
  GameState,
  RunFailure,
  RunMeta,
  RunSuccess,
  UnlockId,
} from './types';
import { fetchCatalog, purchaseUnlock, runProgram } from './api';
import { STARTER_CODE, templateById } from './data/templates';
import { clearSave, loadSave, makeNewGame, writeSave } from './game/state';
import { ReplayEngine, type FeedItem } from './game/replay';
import { Header } from './components/Header';
import { EditorPanel } from './components/EditorPanel';
import { FarmPanel } from './components/FarmPanel';
import { Sidebar, type SidebarTab } from './components/Sidebar';
import { GuideWindow } from './components/GuideWindow';
import { Academy } from './components/Academy';
import { Trials } from './components/Trials';
import { SettingsModal } from './components/SettingsModal';
import { AchievementsModal } from './components/Achievements';
import {
  academyProgress,
  loadAcademyProgress,
  saveAcademyProgress,
} from './data/academy';
import {
  loadTrialsProgress,
  recordTrialMedal,
  saveTrialsProgress,
  trialsProgress,
  type MedalTier,
  type TrialMedals,
} from './data/trials';
import { ACHIEVEMENT_TOTAL, achievementSummary, evaluateAchievements } from './data/achievements';
import {
  applySettings,
  loadSettings,
  saveSettings,
  type GameSettings,
} from './game/settings';
import { funnyFor, funnyOrFallback } from './game/messages';
import { loadSeason, saveSeason, type Season } from './game/seasons';
import {
  IntroModal,
  NewGameModal,
  Toasts,
  VictoryModal,
  type ToastItem,
  type ToastTone,
} from './components/Overlays';
import { BrandMark } from './icons';
import { tutorialProgress } from './data/tutorial';

type Phase = 'idle' | 'playing' | 'paused';

const INTRO_KEY = 'rewritten-intro-seen-v1';
const TROPHY_SEEN_KEY = 'rewritten-trophies-seen-v1';

function buildSuccessOutput(res: RunSuccess, meta: RunMeta): ConsoleLine[] {
  const lines: ConsoleLine[] = [];
  const elapsed = Math.max(0, meta.time_end - meta.time_start);
  lines.push({ tone: 'muted', text: `Compiled in ${res.compile_ms} ms · ran natively in ${res.run_ms} ms` });
  lines.push({
    tone: 'ok',
    text: `Shift finished · ${meta.actions.toLocaleString('en-US')} actions · ${meta.api_calls.toLocaleString(
      'en-US',
    )} API calls · ${elapsed.toFixed(1)}s / ${meta.shift_seconds}s simulated`,
  });
  if (meta.budget_hit) {
    lines.push({
      tone: 'warn',
      text: 'Shift guard hit before the bell: your program reached the action/event budget.',
    });
  }
  const stdout = res.stdout.replace(/\s+$/, '');
  if (stdout) {
    lines.push({ tone: 'muted', text: '── stdout ──' });
    for (const line of stdout.split('\n')) lines.push({ tone: 'info', text: line || ' ' });
  }
  const stderr = res.stderr.replace(/\s+$/, '');
  if (stderr) {
    lines.push({ tone: 'muted', text: '── stderr ──' });
    for (const line of stderr.split('\n')) lines.push({ tone: 'error', text: line || ' ' });
  }
  if (!stdout && !stderr) {
    lines.push({ tone: 'muted', text: 'Tip: println!(…) in your Rust shows up in this Output tab.' });
  }
  return lines;
}

function buildFailureOutput(res: RunFailure): ConsoleLine[] {
  const lines: ConsoleLine[] = [];
  if (res.phase === 'compile') {
    lines.push({ tone: 'error', text: res.message || 'Compilation failed' });
    if (res.raw && res.raw.trim()) {
      for (const line of res.raw.split('\n').slice(0, 80)) lines.push({ tone: 'error', text: line || ' ' });
    } else if (res.diagnostics?.length) {
      for (const d of res.diagnostics) lines.push({ tone: 'error', text: d.rendered || d.message });
    }
    if (res.compile_ms != null) lines.push({ tone: 'muted', text: `rustc finished in ${res.compile_ms} ms` });
  } else {
    for (const line of (res.message || 'Your program stopped with a runtime error.').split('\n')) {
      lines.push({ tone: 'error', text: line || ' ' });
    }
    const stdout = (res.stdout ?? '').replace(/\s+$/, '');
    if (stdout) {
      lines.push({ tone: 'muted', text: '── stdout ──' });
      for (const line of stdout.split('\n')) lines.push({ tone: 'info', text: line || ' ' });
    }
    const stderr = (res.stderr ?? '').replace(/\s+$/, '');
    if (stderr) {
      lines.push({ tone: 'muted', text: '── stderr ──' });
      for (const line of stderr.split('\n')) lines.push({ tone: 'error', text: line || ' ' });
    }
    if (res.exit_code != null) lines.push({ tone: 'muted', text: `Exit code ${res.exit_code}` });
    if (res.run_ms != null) lines.push({ tone: 'muted', text: `Program exited after ${res.run_ms} ms` });
  }
  return lines;
}

function AppSplash({ error, onRetry }: { error: string | null; onRetry: () => void }) {
  return (
    <div className="app-splash">
      <div className="splash-card">
        <BrandMark size={64} />
        <span className="eyebrow">Rust Edition</span>
        <h1>
          The Farmer Was <em>Rewritten</em>
        </h1>
        {error ? (
          <>
            <p className="splash-error">{error}</p>
            <button type="button" className="primary-btn" onClick={onRetry}>
              Try again
            </button>
            <p className="splash-hint">
              Start the local Rust server from the project root with <code>cargo run --release -p farm_server</code>.
            </p>
          </>
        ) : (
          <>
            <div className="splash-loader">
              <span className="spinner" /> Warming up the compiler…
            </div>
            <p className="splash-hint">Loading the research catalog from the local Rust server.</p>
          </>
        )}
      </div>
    </div>
  );
}

export default function App() {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadNonce, setLoadNonce] = useState(0);
  const [state, setState] = useState<GameState | null>(null);
  const committedRef = useRef<GameState | null>(null);
  const engineRef = useRef<ReplayEngine | null>(null);

  const [code, setCode] = useState(STARTER_CODE);
  const codeRef = useRef(code);
  codeRef.current = code;

  const [phase, setPhase] = useState<Phase>('idle');
  const phaseRef = useRef<Phase>('idle');
  phaseRef.current = phase;
  const [compiling, setCompiling] = useState(false);
  const compilingRef = useRef(false);

  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [speed, setSpeed] = useState<number>(() => loadSettings().defaultSpeed);
  const speedRef = useRef(speed);
  speedRef.current = speed;

  // Cosmetic season (ported from the Electron edition) + error speech bubble.
  const [season, setSeasonState] = useState<Season>(() => loadSeason());
  const [farmQuip, setFarmQuip] = useState<string | null>(null);

  const [, setTick] = useState(0);
  const [diagnostics, setDiagnostics] = useState<Diagnostic[]>([]);
  const [consoleTab, setConsoleTab] = useState<'log' | 'output'>('log');
  const [outputLines, setOutputLines] = useState<ConsoleLine[]>([]);
  const [hasStdout, setHasStdout] = useState(false);
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [feedStartTime, setFeedStartTime] = useState(0);
  const [ticker, setTicker] = useState('Write some Rust, then press Run shift. The bell rings after 60 simulated seconds.');
  const [lastShiftDone, setLastShiftDone] = useState(false);

  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('research');
  const [editorOpen, setEditorOpen] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [tutorialOpen, setTutorialOpen] = useState(() => {
    try {
      return localStorage.getItem(INTRO_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [buying, setBuying] = useState<UnlockId | null>(null);
  const buyingRef = useRef<UnlockId | null>(null);
  buyingRef.current = buying;

  const [savedAt, setSavedAt] = useState<number | null>(null);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastSeqRef = useRef(0);

  const [introOpen, setIntroOpen] = useState(false);
  const [victoryOpen, setVictoryOpen] = useState(false);
  const [newGameOpen, setNewGameOpen] = useState(false);

  // Rust Trail Academy: completely separate progress store from the farm save.
  const [completedIds, setCompletedIds] = useState<string[]>(() => loadAcademyProgress());
  const [academyOpen, setAcademyOpen] = useState(false);
  const academy = useMemo(() => academyProgress(completedIds), [completedIds]);

  // Harvest Trials: its own medal store, also isolated from the farm save.
  const [medals, setMedals] = useState<TrialMedals>(() => loadTrialsProgress());
  const [trialsOpen, setTrialsOpen] = useState(false);
  const trials = useMemo(() => trialsProgress(medals), [medals]);

  // Settings, trophies and other app-level modals.
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [trophiesOpen, setTrophiesOpen] = useState(false);

  // True while any modal or full-screen overlay is open; blocks the global
  // Ctrl/Cmd+Enter shortcut so only the focused overlay's editor runs.
  const overlayOpenRef = useRef(false);
  overlayOpenRef.current =
    introOpen || victoryOpen || newGameOpen || academyOpen || trialsOpen || settingsOpen || trophiesOpen;

  const achievements = useMemo(
    () => (catalog && state ? evaluateAchievements({ state, catalog, academy, trials }) : []),
    [state, catalog, academy, trials],
  );
  const trophyUnlocked = useMemo(() => achievementSummary(achievements).unlocked, [achievements]);
  const trophyTotal = achievements.length || ACHIEVEMENT_TOTAL;

  const feedCountRef = useRef(0);
  const feedTailRef = useRef<FeedItem | null>(null);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback((tone: ToastTone, text: string) => {
    const id = ++toastSeqRef.current;
    setToasts((prev) => [...prev.slice(-3), { id, tone, text }]);
    window.setTimeout(
      () => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      },
      tone === 'error' || tone === 'warn' ? 5200 : 3600,
    );
  }, []);

  // Announce each newly earned trophy once (ported from the Electron
  // edition's trophy "seen" list). On the first visit after this feature
  // ships, seed the seen set from already-unlocked trophies so existing saves
  // do not flood the toast stack.
  const trophySeenRef = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!catalog || !state) return;
    if (!trophySeenRef.current) {
      let stored: string[] | null = null;
      try {
        const raw = localStorage.getItem(TROPHY_SEEN_KEY);
        if (raw) {
          const parsed: unknown = JSON.parse(raw);
          if (Array.isArray(parsed)) stored = parsed.filter((x): x is string => typeof x === 'string');
        }
      } catch {
        stored = null;
      }
      if (stored) {
        trophySeenRef.current = new Set(stored);
      } else {
        const seed = achievements.filter((a) => a.unlocked).map((a) => a.id);
        trophySeenRef.current = new Set(seed);
        try {
          localStorage.setItem(TROPHY_SEEN_KEY, JSON.stringify(seed));
        } catch {
          // Storage unavailable: announcements still work for this session.
        }
        return;
      }
    }
    const seen = trophySeenRef.current;
    const fresh = achievements.filter((a) => a.unlocked && !seen.has(a.id));
    if (!fresh.length) return;
    for (const item of fresh) seen.add(item.id);
    try {
      localStorage.setItem(TROPHY_SEEN_KEY, JSON.stringify([...seen]));
    } catch {
      // Storage unavailable: keep the in-memory seen set.
    }
    for (const item of fresh) pushToast('ok', `Trophy unlocked — ${item.title}`);
  }, [achievements, catalog, state, pushToast]);

  // -------------------------------------------------------------------------
  // Load catalog + restore save
  // -------------------------------------------------------------------------
  useEffect(() => {
    let cancelled = false;
    setLoadError(null);
    fetchCatalog()
      .then((cat) => {
        if (cancelled) return;
        setCatalog(cat);
        const saved = loadSave(cat.initial_state);
        if (saved) {
          committedRef.current = saved.state;
          setState(saved.state);
          if (saved.code) setCode(saved.code);
          setTicker('Farm restored from your browser save. Ready when you are.');
        } else {
          const fresh = makeNewGame(cat.initial_state, 0);
          committedRef.current = fresh;
          setState(fresh);
          setCode(STARTER_CODE);
        }
        let seen = false;
        try {
          seen = localStorage.getItem(INTRO_KEY) === '1';
        } catch {
          seen = false;
        }
        if (!seen) setIntroOpen(true);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'Could not load the farm catalog.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [loadNonce]);

  // Dispose a running replay if the app unmounts.
  useEffect(
    () => () => {
      engineRef.current?.dispose();
    },
    [],
  );

  // Apply preferences (CSS variables + reduced motion) to the document root.
  useEffect(() => {
    applySettings(settings);
  }, [settings]);

  const closeIntro = useCallback(() => {
    setIntroOpen(false);
    setTutorialOpen(true);
    try {
      localStorage.setItem(INTRO_KEY, '1');
    } catch {
      // Storage unavailable: the tour simply shows again next visit.
    }
  }, []);

  // Debounced autosave whenever the farm or code changes.
  useEffect(() => {
    if (!state) return;
    const timer = window.setTimeout(() => {
      if (writeSave(state, code)) setSavedAt(Date.now());
    }, 600);
    return () => window.clearTimeout(timer);
  }, [state, code]);

  // -------------------------------------------------------------------------
  // Replay helpers
  // -------------------------------------------------------------------------
  const runShiftRef = useRef<(pausedAtStart?: boolean) => void>(() => {});

  const runShift = (pausedAtStart = false) => {
    if (compilingRef.current || phaseRef.current !== 'idle') return;
    const baseState = committedRef.current;
    if (!baseState) return;
    const source = codeRef.current;
    compilingRef.current = true;
    setCompiling(true);
    setDiagnostics([]);
    setLastShiftDone(false);
    setFarmQuip(null);

    runProgram(source, baseState)
      .then((res) => {
        compilingRef.current = false;
        setCompiling(false);
        if (!res.ok) {
          setDiagnostics(res.diagnostics ?? []);
          setOutputLines(buildFailureOutput(res));
          setConsoleTab('output');
          setHasStdout(Boolean((res.stdout ?? res.raw ?? '').trim()));
          const detail =
            res.phase === 'compile'
              ? [
                  res.message,
                  ...(res.diagnostics ?? []).map((d) => `${d.code ?? ''} ${d.message}`),
                  res.raw ?? '',
                ].join('\n')
              : [res.message, res.stderr ?? ''].join('\n');
          setFarmQuip(funnyOrFallback(detail));
          pushToast(
            'error',
            res.phase === 'compile' ? 'Compilation failed — see the diagnostics.' : 'Runtime error — check the Output tab.',
          );
          return;
        }

        const output = res.result;
        if (output.meta.budget_hit) setFarmQuip(funnyFor('budget') ?? null);
        const engine = new ReplayEngine(output, baseState, speedRef.current, {
          onTick: () => {
            const eng = engineRef.current;
            if (!eng) return;
            setTick((v) => (v + 1) % 1_000_000);
            const liveFeed = eng.feed;
            const tail = liveFeed.length ? liveFeed[liveFeed.length - 1] : null;
            if (liveFeed.length !== feedCountRef.current || tail !== feedTailRef.current) {
              feedCountRef.current = liveFeed.length;
              feedTailRef.current = tail;
              setFeed(liveFeed.slice());
            }
            if (eng.lastEventText) {
              setTicker((prev) => (prev === eng.lastEventText ? prev : eng.lastEventText));
            }
          },
          onFinish: (finalState, meta) => {
            const eng = engineRef.current;
            committedRef.current = finalState;
            phaseRef.current = 'idle';
            setPhase('idle');
            setState(finalState);
            setLastShiftDone(true);
            setTick((v) => (v + 1) % 1_000_000);
            if (eng) {
              const liveFeed = eng.feed;
              feedCountRef.current = liveFeed.length;
              feedTailRef.current = liveFeed.length ? liveFeed[liveFeed.length - 1] : null;
              setFeed(liveFeed.slice());
              setTicker(
                eng.lastEventText ||
                  `Shift complete — ${meta.actions.toLocaleString('en-US')} actions in ${(
                    meta.time_end - meta.time_start
                  ).toFixed(1)}s.`,
              );
            }
            if (writeSave(finalState, codeRef.current)) setSavedAt(Date.now());
            if ((baseState.unlocks.leaderboard ?? 0) === 0 && (finalState.unlocks.leaderboard ?? 0) >= 1) {
              setVictoryOpen(true);
            }
          },
        });

        engineRef.current = engine;
        feedCountRef.current = engine.feed.length;
        feedTailRef.current = engine.feed.length ? engine.feed[engine.feed.length - 1] : null;
        setFeed(engine.feed.slice());
        setFeedStartTime(engine.startTime);
        setOutputLines(buildSuccessOutput(res, output.meta));
        setHasStdout(res.stdout.trim().length > 0);
        setTicker(
          pausedAtStart
            ? 'Shift armed — step through each API call, or resume to play.'
            : 'Shift started — watch the drones work.',
        );
        phaseRef.current = pausedAtStart ? 'paused' : 'playing';
        setPhase(pausedAtStart ? 'paused' : 'playing');
        engine.start(pausedAtStart);
      })
      .catch((err: unknown) => {
        compilingRef.current = false;
        setCompiling(false);
        const message = err instanceof Error ? err.message : 'The farm server request failed unexpectedly.';
        setConsoleTab('output');
        setHasStdout(false);
        setOutputLines([{ tone: 'error', text: message }]);
        setFarmQuip(funnyOrFallback(message));
        pushToast('error', 'Could not run the shift.');
      });
  };
  runShiftRef.current = runShift;

  // Global Ctrl/Cmd+Enter fallback for when focus is outside the editor.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (overlayOpenRef.current) return;
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        if (e.defaultPrevented) return;
        e.preventDefault();
        runShiftRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const togglePause = () => {
    const eng = engineRef.current;
    if (!eng || !eng.active) return;
    eng.togglePause();
    const next: Phase = eng.paused ? 'paused' : 'playing';
    phaseRef.current = next;
    setPhase(next);
    setTick((v) => (v + 1) % 1_000_000);
  };

  const skipShift = () => {
    const eng = engineRef.current;
    if (!eng || !eng.active) return;
    eng.skip();
  };

  const stepShift = () => {
    const eng = engineRef.current;
    if (!eng || !eng.active) return;
    eng.stepOnce();
    if (!eng.active) return;
    phaseRef.current = 'paused';
    setPhase('paused');
    setTick((v) => (v + 1) % 1_000_000);
  };

  const handleSpeedChange = (next: number) => {
    setSpeed(next);
    speedRef.current = next;
    engineRef.current?.setSpeed(next);
  };

  const handleCodeChange = useCallback((next: string) => {
    codeRef.current = next;
    setCode(next);
  }, []);

  const handleLoadTemplate = useCallback(
    (templateId: string) => {
      const tpl = templateById(templateId);
      if (!tpl) return;
      codeRef.current = tpl.code;
      setCode(tpl.code);
      setDiagnostics([]);
      const running = phaseRef.current !== 'idle';
      pushToast('info', `Loaded “${tpl.name}”${running ? ' — it will run next shift.' : ' into the editor.'}`);
    },
    [pushToast],
  );

  const handleResetCode = useCallback(() => {
    codeRef.current = STARTER_CODE;
    setCode(STARTER_CODE);
    setDiagnostics([]);
    pushToast('info', 'Restored the starter program.');
  }, [pushToast]);

  const handleTutorialLoad = useCallback(
    (nextCode: string, run: boolean) => {
      if (phaseRef.current !== 'idle' || compilingRef.current) return;
      codeRef.current = nextCode;
      setCode(nextCode);
      setDiagnostics([]);
      if (run) {
        runShiftRef.current();
      } else {
        pushToast('info', 'Step code loaded — press Run shift, or tweak it first.');
      }
    },
    [pushToast],
  );

  const handleTutorialResearch = useCallback(() => {
    setSidebarOpen(true);
    setSidebarTab('research');
    pushToast('info', 'Buy Planting for 8 Hay in the research tree to unlock plant().');
  }, [pushToast]);

  const togglePanel = useCallback(
    (tab: SidebarTab) => {
      if (sidebarOpen && sidebarTab === tab) {
        setSidebarOpen(false);
      } else {
        setSidebarTab(tab);
        setSidebarOpen(true);
      }
    },
    [sidebarOpen, sidebarTab],
  );

  // -------------------------------------------------------------------------
  // Rust Trail Academy (isolated from the farm save)
  // -------------------------------------------------------------------------
  const openAcademy = useCallback(() => {
    setIntroOpen(false);
    try {
      localStorage.setItem(INTRO_KEY, '1');
    } catch {
      // Storage unavailable: the tour simply shows again next visit.
    }
    setAcademyOpen(true);
  }, []);

  const handleAcademyComplete = useCallback((lessonId: string) => {
    setCompletedIds((prev) => {
      if (prev.includes(lessonId)) return prev;
      const next = [...prev, lessonId];
      saveAcademyProgress(next);
      return next;
    });
  }, []);

  const handleAcademyReset = useCallback(() => {
    saveAcademyProgress([]);
    setCompletedIds([]);
  }, []);

  const closeAcademy = useCallback(() => setAcademyOpen(false), []);

  // -------------------------------------------------------------------------
  // Harvest Trials (isolated from the farm save and Academy progress)
  // -------------------------------------------------------------------------
  const dismissIntroOnce = useCallback(() => {
    setIntroOpen(false);
    try {
      localStorage.setItem(INTRO_KEY, '1');
    } catch {
      // Storage unavailable: the tour simply shows again next visit.
    }
  }, []);

  const openTrials = useCallback(() => {
    dismissIntroOnce();
    setTrialsOpen(true);
  }, [dismissIntroOnce]);

  const handleTrialMedal = useCallback((trialId: string, tier: MedalTier) => {
    setMedals((prev) => {
      const next = recordTrialMedal(prev, trialId, tier);
      if (next === prev) return prev;
      saveTrialsProgress(next);
      return next;
    });
  }, []);

  const handleTrialsReset = useCallback(() => {
    saveTrialsProgress({});
    setMedals({});
  }, []);

  const closeTrials = useCallback(() => setTrialsOpen(false), []);

  // -------------------------------------------------------------------------
  // Settings & trophies
  // -------------------------------------------------------------------------
  const handleSettingsChange = useCallback(
    (next: GameSettings) => {
      const speedChanged = next.defaultSpeed !== settings.defaultSpeed;
      setSettings(next);
      saveSettings(next);
      applySettings(next);
      // Only touch the live replay speed when the default-speed preference itself changed.
      if (speedChanged) {
        speedRef.current = next.defaultSpeed;
        setSpeed(next.defaultSpeed);
        engineRef.current?.setSpeed(next.defaultSpeed);
      }
    },
    [settings.defaultSpeed],
  );

  const openSettings = useCallback(() => {
    dismissIntroOnce();
    setSettingsOpen(true);
  }, [dismissIntroOnce]);

  const openTrophies = useCallback(() => {
    dismissIntroOnce();
    setTrophiesOpen(true);
  }, [dismissIntroOnce]);

  const handleSeasonChange = useCallback((next: Season) => {
    setSeasonState(next);
    saveSeason(next);
  }, []);

  // -------------------------------------------------------------------------
  // Research, rewrite, new game
  // -------------------------------------------------------------------------
  const handleBuy = async (tech: UnlockId) => {
    const current = committedRef.current;
    if (!current || phaseRef.current !== 'idle' || compilingRef.current || buyingRef.current) return;
    buyingRef.current = tech;
    setBuying(tech);
    try {
      const res = await purchaseUnlock(tech, current);
      if (res.ok && res.state) {
        const next = res.state;
        committedRef.current = next;
        setState(next);
        if (writeSave(next, codeRef.current)) setSavedAt(Date.now());
        const def = catalog?.techs.find((t) => t.id === tech);
        const level = next.unlocks[tech] ?? 0;
        const extra = tech === 'expand' ? ` · field ${next.size}×${next.size}` : '';
        pushToast('ok', `${def?.name ?? tech} → level ${level}${extra}`);
        setTicker(
          tech === 'expand'
            ? `Land Expansion: the field is now ${next.size}×${next.size}. Fresh grass everywhere.`
            : `${def?.name ?? tech} researched to level ${level}.`,
        );
        if (tech === 'leaderboard' && (current.unlocks.leaderboard ?? 0) === 0 && level >= 1) {
          setVictoryOpen(true);
        }
      } else {
        pushToast('warn', res.error ?? 'Could not buy that research.');
      }
    } catch (err: unknown) {
      pushToast('warn', err instanceof Error ? err.message : 'Could not reach the farm server.');
    } finally {
      buyingRef.current = null;
      setBuying(null);
    }
  };

  const doRewrite = () => {
    if (!catalog || phaseRef.current !== 'idle' || compilingRef.current) return;
    const current = committedRef.current;
    const nextLegacy = (current?.legacy ?? 0) + 1;
    const next = makeNewGame(catalog.initial_state, nextLegacy);
    committedRef.current = next;
    setState(next);
    setVictoryOpen(false);
    setDiagnostics([]);
    setFeed([]);
    setLastShiftDone(false);
    setTicker(`New Game+ · Legacy ×${nextLegacy}. Write your next legendary farm.`);
    setOutputLines([
      { tone: 'ok', text: `Rewrite complete — New Game+ begun with Legacy ×${nextLegacy}.` },
      { tone: 'muted', text: 'Research, resources and the field were reset. Your Rust code stayed in the editor.' },
    ]);
    setConsoleTab('log');
    engineRef.current = null;
    setSidebarTab('research');
    if (writeSave(next, codeRef.current)) setSavedAt(Date.now());
    pushToast('ok', `Rewrite complete — Legacy ×${nextLegacy} earned!`);
  };

  const doNewGame = () => {
    if (!catalog || phaseRef.current !== 'idle' || compilingRef.current) return;
    const fresh = makeNewGame(catalog.initial_state, 0);
    committedRef.current = fresh;
    setState(fresh);
    codeRef.current = STARTER_CODE;
    setCode(STARTER_CODE);
    setNewGameOpen(false);
    setVictoryOpen(false);
    setDiagnostics([]);
    setFeed([]);
    setOutputLines([]);
    setHasStdout(false);
    setLastShiftDone(false);
    setConsoleTab('log');
    setTicker('Fresh farm, fresh code. Press Run shift when you are ready.');
    engineRef.current = null;
    setSidebarTab('research');
    clearSave();
    if (writeSave(fresh, STARTER_CODE)) setSavedAt(Date.now());
    pushToast('info', 'Started a brand-new farm.');
  };

  if (!catalog || !state) {
    return (
      <AppSplash
        error={loadError}
        onRetry={() => {
          setLoadError(null);
          setLoadNonce((n) => n + 1);
        }}
      />
    );
  }

  const eng = engineRef.current;
  const active = phase !== 'idle' && !!eng && eng.active;
  const shownState = active ? eng!.state : state;
  const clockFromEngine = !!eng && (active || lastShiftDone);
  const elapsed = clockFromEngine ? eng!.shiftElapsed : 0;
  const duration = clockFromEngine ? Math.max(0.001, eng!.shiftDuration) : catalog.shift_seconds ?? 60;
  const shiftsDone = state.stats.shifts ?? 0;
  const shiftNumber = active ? shiftsDone + 1 : Math.max(1, shiftsDone);
  const locked = phase !== 'idle' || compiling;
  const tutorialComplete = tutorialProgress(state).complete;
  const tutorialShown = tutorialOpen || tutorialComplete;

  return (
    <div className="app-shell" data-season={season}>
      <Header
        catalog={catalog}
        state={state}
        active={locked}
        savedAt={savedAt}
        onHelp={() => setIntroOpen(true)}
        onNewGame={() => {
          if (!locked) setNewGameOpen(true);
        }}
        onRewrite={() => {
          if (!locked) setVictoryOpen(true);
        }}
        onOpenAcademy={openAcademy}
        academyDone={academy.completedCount}
        academyXp={academy.xp}
        academyRank={academy.rank.rank.title}
        academyComplete={academy.allComplete}
        onOpenTrials={openTrials}
        trialsDone={trials.passedCount}
        trialsPoints={trials.points}
        trialsRank={trials.rank.rank.title}
        trialsComplete={trials.allComplete}
        onOpenTrophies={openTrophies}
        trophyUnlocked={trophyUnlocked}
        trophyTotal={trophyTotal}
        onOpenSettings={openSettings}
        editorOpen={editorOpen}
        onToggleEditor={() => setEditorOpen((v) => !v)}
        researchOpen={sidebarOpen && sidebarTab === 'research'}
        guideOpen={guideOpen}
        apiOpen={sidebarOpen && sidebarTab === 'api'}
        onOpenResearch={() => togglePanel('research')}
        onOpenGuide={() => setGuideOpen((v) => !v)}
        onOpenApi={() => togglePanel('api')}
        hintsOpen={tutorialShown}
        onToggleHints={() => setTutorialOpen((v) => !v)}
      />

      <main className={`workspace ${editorOpen ? 'has-editor' : 'no-editor'} ${sidebarOpen ? 'has-sidebar' : 'no-sidebar'}`}>
        {editorOpen && (
        <EditorPanel
          code={code}
          onCodeChange={handleCodeChange}
          onRun={() => runShiftRef.current()}
          onStep={() => (phase === 'paused' ? stepShift() : runShiftRef.current(true))}
          onPauseToggle={togglePause}
          onSkip={skipShift}
          engineRef={engineRef}
          onResetCode={handleResetCode}
          onLoadTemplate={handleLoadTemplate}
          busy={compiling}
          phase={phase}
          diagnostics={diagnostics}
          onDismissDiagnostics={() => setDiagnostics([])}
          outputLines={outputLines}
          feed={feed}
          feedStartTime={feedStartTime}
          consoleTab={consoleTab}
          onConsoleTab={setConsoleTab}
          hasStdout={hasStdout}
          onClose={() => setEditorOpen(false)}
        />
        )}

        <FarmPanel
          fieldSize={shownState.size}
          phase={phase}
          elapsed={elapsed}
          duration={duration}
          shiftNumber={shiftNumber}
          speed={speed}
          onSpeedChange={handleSpeedChange}
          onPauseToggle={togglePause}
          onSkip={skipShift}
          ticker={ticker}
          lastShiftDone={lastShiftDone && phase === 'idle'}
          season={season}
          onSeasonChange={handleSeasonChange}
          bubble={farmQuip}
          engineRef={engineRef}
          committedRef={committedRef}
          tutorialState={state}
          tutorialBusy={locked}
          onTutorialLoad={handleTutorialLoad}
          onTutorialResearch={handleTutorialResearch}
          onTutorialAcademy={openAcademy}
          tutorialOpen={tutorialShown}
          onCloseTutorial={() => setTutorialOpen(false)}
        />

        {sidebarOpen && (
        <Sidebar
          catalog={catalog}
          shownState={shownState}
          committedState={state}
          active={locked}
          buying={buying}
          tab={sidebarTab}
          onTabChange={setSidebarTab}
          onBuy={handleBuy}
          onLoadTemplate={handleLoadTemplate}
          onClose={() => setSidebarOpen(false)}
        />
        )}

        {guideOpen && (
          <GuideWindow
            shownState={shownState}
            committedState={state}
            onLoadTemplate={handleLoadTemplate}
            onClose={() => setGuideOpen(false)}
          />
        )}
      </main>

      {introOpen && <IntroModal onClose={closeIntro} />}
      {victoryOpen && phase === 'idle' && (
        <VictoryModal
          legacy={state.legacy ?? 0}
          onRewrite={doRewrite}
          onStay={() => setVictoryOpen(false)}
        />
      )}
      {newGameOpen && <NewGameModal onConfirm={doNewGame} onCancel={() => setNewGameOpen(false)} />}

      <Toasts items={toasts} onDismiss={dismissToast} />

      {academyOpen && (
        <Academy
          catalog={catalog}
          completedIds={completedIds}
          onComplete={handleAcademyComplete}
          onResetProgress={handleAcademyReset}
          onClose={closeAcademy}
          season={season}
        />
      )}

      {trialsOpen && (
        <Trials
          catalog={catalog}
          medals={medals}
          onMedal={handleTrialMedal}
          onResetProgress={handleTrialsReset}
          onClose={closeTrials}
          season={season}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          onChange={handleSettingsChange}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {trophiesOpen && (
        <AchievementsModal items={achievements} onClose={() => setTrophiesOpen(false)} />
      )}
    </div>
  );
}
