import {
  ArrowRight,
  Check,
  CircleCheck,
  Code2,
  FlaskConical,
  Footprints,
  Play,
  Sprout,
  Target,
  X,
} from 'lucide-react';
import type { GameState } from '../types';
import { tutorialPhaseLabel, tutorialProgress, type TutorialStep } from '../data/tutorial';

interface Props {
  state: GameState;
  busy: boolean;
  onLoadStep: (code: string, run: boolean) => void;
  onOpenResearch: () => void;
  onOpenAcademy: () => void;
  onClose?: () => void;
}

function Pips({
  steps,
  completed,
  currentIndex,
}: {
  steps: TutorialStep[];
  completed: boolean[];
  currentIndex: number | null;
}) {
  return (
    <div className="coach-pips" aria-label={`Tutorial progress: ${completed.filter(Boolean).length} of ${steps.length} steps complete`}>
      {steps.map((step, i) => (
        <span
          key={step.id}
          className={`coach-pip ${completed[i] ? 'is-done' : ''} ${i === currentIndex ? 'is-current' : ''}`}
          title={`${i + 1}. ${step.title}`}
          aria-current={i === currentIndex ? 'step' : undefined}
        >
          {completed[i] ? <Check size={10} strokeWidth={3.2} /> : i + 1}
        </span>
      ))}
    </div>
  );
}

export function TutorialCoach({ state, busy, onLoadStep, onOpenResearch, onOpenAcademy, onClose }: Props) {
  const { steps, completed, done, total, currentIndex, complete } = tutorialProgress(state);

  if (complete) {
    return (
      <section className="tutorial-coach coach-complete is-complete" aria-label="Guided Rust tutorial">
        <div className="coach-complete-row">
          <span className="coach-complete-icon">
            <CircleCheck size={19} />
          </span>
          <div className="coach-complete-copy">
            <strong>Academy complete — you can move objects and create them.</strong>
            <p>
              Seven steps down: move_dir, harvest, till and plant are all yours. Keep building in the Field Guide below.
            </p>
          </div>
          <button
            type="button"
            className="coach-btn primary coach-complete-cta"
            onClick={onOpenAcademy}
            title="Open the Rust Trail Academy — 35 graded lessons from easy to hard"
          >
            Continue to Rust Trail <ArrowRight size={13} />
          </button>
          <Pips steps={steps} completed={completed} currentIndex={null} />
        </div>
      </section>
    );
  }

  const step = steps[currentIndex ?? 0];
  const Icon = step.phase === 'move' ? Footprints : Sprout;

  return (
    <section
      className={`tutorial-coach coach-${step.phase}`}
      aria-label="Guided Rust tutorial"
      aria-live="polite"
    >
      <div className="coach-top">
        <span className="coach-phase">
          <Icon size={13} /> {tutorialPhaseLabel(step)}
        </span>
        <span className="coach-step">
          Step {done + 1} of {total}
        </span>
        <Pips steps={steps} completed={completed} currentIndex={currentIndex} />
        {onClose && (
          <button type="button" className="coach-close-btn" onClick={onClose} aria-label="Close tutorial" title="Close tutorial">
            <X size={13} />
          </button>
        )}
      </div>

      <div className="coach-main">
        <div className="coach-copy">
          <div className="coach-title-row">
            <h3>{step.title}</h3>
            <span className="coach-goal-chip">
              <Target size={12} /> {step.goalLabel}
            </span>
          </div>
          <p>{step.description}</p>
          <div className="coach-meter">
            <span className="coach-meter-label">Your progress</span>
            <span className="coach-meter-value">{step.progress(state)}</span>
          </div>
        </div>

        <div className="coach-actions">
          {step.code ? (
            <>
              <button
                type="button"
                className="coach-btn"
                disabled={busy}
                onClick={() => onLoadStep(step.code!, false)}
                title="Replace the editor contents with this step's Rust code"
              >
                <Code2 size={14} /> Load code
              </button>
              <button
                type="button"
                className="coach-btn primary"
                disabled={busy}
                onClick={() => onLoadStep(step.code!, true)}
                title="Load this step's Rust code and run one shift"
              >
                <Play size={14} fill="currentColor" /> Load &amp; run shift
              </button>
            </>
          ) : (
            <button
              type="button"
              className="coach-btn primary"
              disabled={busy}
              onClick={onOpenResearch}
              title="Jump to the Research tab and buy Planting for 8 Hay"
            >
              <FlaskConical size={14} /> Open Research <ArrowRight size={14} />
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
