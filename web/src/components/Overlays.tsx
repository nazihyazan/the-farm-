import { useEffect, useRef, type ReactNode } from 'react';
import {
  ArrowRight,
  BookOpen,
  CircleCheck,
  Code2,
  FlaskConical,
  Footprints,
  Info,
  Route,
  RotateCcw,
  Sparkles,
  Sprout,
  Star,
  TriangleAlert,
  Trophy,
  X,
} from 'lucide-react';
import { BrandMark } from '../icons';

export type ToastTone = 'ok' | 'info' | 'warn' | 'error';

export interface ToastItem {
  id: number;
  tone: ToastTone;
  text: string;
}

// ---------------------------------------------------------------------------
// Shell
// ---------------------------------------------------------------------------

interface ModalShellProps {
  labelledBy: string;
  onClose?: () => void;
  className?: string;
  children: ReactNode;
}

export function ModalShell({ labelledBy, onClose, className = '', children }: ModalShellProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeRef.current?.();
      }
    };
    window.addEventListener('keydown', onKey);
    const previous = document.activeElement as HTMLElement | null;
    const primary = cardRef.current?.querySelector<HTMLElement>('[data-autofocus]');
    (primary ?? cardRef.current)?.focus({ preventScroll: true });
    return () => {
      window.removeEventListener('keydown', onKey);
      previous?.focus?.();
    };
  }, []);

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        ref={cardRef}
        className={`modal-card ${className}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        tabIndex={-1}
      >
        {children}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Intro / How to play
// ---------------------------------------------------------------------------

const STEPS = [
  {
    icon: Code2,
    tone: 'amber',
    title: 'Write real Rust',
    body: (
      <>
        Your editor holds a real <code>.rs</code> file. Start with <code>use farm::*;</code> and call API functions like{' '}
        <code>move_dir(Direction::East)</code> to move your drone across a field of faceted low-poly objects.
      </>
    ),
  },
  {
    icon: Sprout,
    tone: 'teal',
    title: 'Learn to move, then create',
    body: (
      <>
        The guided academy above the field walks you through 7 steps: move, harvest, till and unlock Planting, then create
        grass with <code>plant(Entity::Grass)</code>. Every <strong>Run shift</strong> compiles real Rust and plays out 60
        simulated seconds.
      </>
    ),
  },
  {
    icon: FlaskConical,
    tone: 'amber',
    title: 'Research, then automate more',
    body: (
      <>
        Spend your harvest on research. Unlock crops, watering, multi-drone fleets, hedge mazes and a dinosaur hat. Buy{' '}
        <strong>The Leaderboard</strong> to earn a Legacy star and Rewrite the farm as a New Game+.
      </>
    ),
  },
];

export function IntroModal({ onClose }: { onClose: () => void }) {
  return (
    <ModalShell labelledBy="intro-title" onClose={onClose} className="intro-card">
      <button type="button" className="modal-x" onClick={onClose} aria-label="Close how to play">
        <X size={16} />
      </button>
      <div className="intro-hero">
        <div className="intro-brand-row">
          <BrandMark size={52} />
          <div>
            <span className="eyebrow">Rust Edition · A programming farm</span>
            <h2 id="intro-title">
              The Farmer Was <em>Rewritten</em>
            </h2>
          </div>
        </div>
        <p className="intro-lead">
          Nobody clicks to plant here. You write Rust, and a small low-poly farm drone does exactly what your code says —
          for sixty simulated seconds at a time. First learn to move the world, then learn to create it.
        </p>
      </div>

      <ol className="intro-steps">
        {STEPS.map((step, i) => {
          const Icon = step.icon;
          return (
            <li key={step.title} className={`intro-step tone-${step.tone}`}>
              <div className="intro-step-top">
                <span className="intro-step-icon">
                  <Icon size={17} />
                </span>
                <span className="intro-step-num">0{i + 1}</span>
              </div>
              <h3>{step.title}</h3>
              <p>{step.body}</p>
            </li>
          );
        })}
      </ol>

      <div className="intro-extras">
        <span>
          <Footprints size={13} /> 7-step guided academy: move → create
        </span>
        <span>
          <Route size={13} /> 35-lesson Rust Trail: easy → hard
        </span>
        <span>
          <Trophy size={13} /> 32-trial Harvest Trials: 4 leagues, bronze → gold
        </span>
        <span>
          <BookOpen size={13} /> 14 Field Guide chapters with loadable snippets
        </span>
        <span>
          <Sparkles size={13} /> Autosaves in this browser
        </span>
        <span>
          <Code2 size={13} /> Hover any tile to inspect it
        </span>
      </div>

      <div className="modal-actions">
        <button type="button" className="primary-btn" onClick={onClose} data-autofocus>
          Start farming <ArrowRight size={15} />
        </button>
      </div>
    </ModalShell>
  );
}

// ---------------------------------------------------------------------------
// Victory / Rewrite
// ---------------------------------------------------------------------------

interface VictoryProps {
  legacy: number;
  onRewrite: () => void;
  onStay: () => void;
}

export function VictoryModal({ legacy, onRewrite, onStay }: VictoryProps) {
  const nextLegacy = legacy + 1;
  return (
    <ModalShell labelledBy="victory-title" onClose={onStay} className="victory-card">
      <div className="victory-glow" aria-hidden="true" />
      <div className="victory-stars" aria-hidden="true">
        {Array.from({ length: Math.min(nextLegacy, 7) }, (_, i) => (
          <Star key={i} size={i === Math.min(nextLegacy, 7) - 1 ? 26 : 16} fill="currentColor" />
        ))}
      </div>
      <span className="eyebrow">The Leaderboard · claimed</span>
      <h2 id="victory-title">
        Your farm is <em>legendary.</em>
      </h2>
      <p className="victory-lead">
        You bought the final research. Now you can <strong>Rewrite</strong> the farm: a fresh New Game+ that clears your
        research, resources and field — while keeping your Rust program in the editor and rewarding you with a permanent
        Legacy star.
      </p>
      <div className="victory-grid">
        <div className="victory-col">
          <h4>Rewrite clears</h4>
          <ul>
            <li>Research &amp; unlocks</li>
            <li>Resources and silo</li>
            <li>The whole farm field</li>
          </ul>
        </div>
        <div className="victory-col is-kept">
          <h4>Rewrite keeps</h4>
          <ul>
            <li>Your Rust code in the editor</li>
            <li>All Legacy stars earned</li>
            <li>+1 new Legacy star now</li>
          </ul>
        </div>
      </div>
      <div className="modal-actions">
        <button type="button" className="ghost-btn large" onClick={onStay}>
          Stay on this farm
        </button>
        <button type="button" className="primary-btn large" onClick={onRewrite} data-autofocus>
          <RotateCcw size={15} /> Rewrite — earn Legacy ×{nextLegacy}
        </button>
      </div>
    </ModalShell>
  );
}

// ---------------------------------------------------------------------------
// New game confirmation
// ---------------------------------------------------------------------------

interface NewGameProps {
  onConfirm: () => void;
  onCancel: () => void;
}

export function NewGameModal({ onConfirm, onCancel }: NewGameProps) {
  return (
    <ModalShell labelledBy="newgame-title" onClose={onCancel} className="confirm-card">
      <div className="confirm-icon">
        <TriangleAlert size={20} />
      </div>
      <h2 id="newgame-title">Start a brand-new farm?</h2>
      <p>
        This wipes the field, research, resources, your code and every Legacy star. Use <strong>Rewrite</strong> instead if
        you want to keep your Legacy progress and code.
      </p>
      <div className="modal-actions">
        <button type="button" className="ghost-btn large" onClick={onCancel} data-autofocus>
          Cancel
        </button>
        <button type="button" className="danger-btn large" onClick={onConfirm}>
          Reset everything
        </button>
      </div>
    </ModalShell>
  );
}

// ---------------------------------------------------------------------------
// Toasts
// ---------------------------------------------------------------------------

export function Toasts({ items, onDismiss }: { items: ToastItem[]; onDismiss: (id: number) => void }) {
  return (
    <div className="toast-viewport" aria-live="polite" aria-atomic="false">
      {items.map((t) => {
        const Icon = t.tone === 'ok' ? CircleCheck : t.tone === 'info' ? Info : TriangleAlert;
        return (
          <div key={t.id} className={`toast toast-${t.tone}`} role="status">
            <Icon size={15} />
            <span>{t.text}</span>
            <button type="button" className="toast-x" onClick={() => onDismiss(t.id)} aria-label="Dismiss notification">
              <X size={13} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
