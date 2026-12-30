import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { BookOpen, Check, ChevronLeft, ChevronRight, Code2, Lightbulb, X } from 'lucide-react';
import type { GameState } from '../types';
import { GUIDE_CHAPTERS, guideProgress, type GuideChapter } from '../data/guide';
import { templateById } from '../data/templates';

interface Props {
  shownState: GameState;
  committedState: GameState;
  onLoadTemplate: (templateId: string) => void;
  onClose: () => void;
}

const POS_KEY = 'rewritten-guide-pos-v1';
const CHAPTER_COUNT = GUIDE_CHAPTERS.length;

function goalMet(chapter: GuideChapter, state: GameState): boolean {
  try {
    return chapter.goal(state);
  } catch {
    return false;
  }
}

/**
 * Floating, draggable Field Guide. Instead of dumping all fourteen chapters
 * on screen it shows the single guide that matches the current farm level,
 * with compact previous / next navigation for browsing.
 */
export function GuideWindow({ shownState, committedState, onLoadTemplate, onClose }: Props) {
  const panelRef = useRef<HTMLElement | null>(null);
  const done = guideProgress(shownState);
  const firstOpen = GUIDE_CHAPTERS.findIndex((c) => !goalMet(c, committedState));
  const currentIndex = firstOpen >= 0 ? firstOpen : CHAPTER_COUNT - 1;

  const [viewIndex, setViewIndex] = useState(currentIndex);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(() => {
    try {
      const raw = localStorage.getItem(POS_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { x?: unknown; y?: unknown };
      if (typeof parsed.x === 'number' && typeof parsed.y === 'number') return { x: parsed.x, y: parsed.y };
    } catch {
      // Storage unavailable: the guide falls back to its default corner.
    }
    return null;
  });
  const [dragging, setDragging] = useState(false);

  // Follow the farm's current level whenever progress advances.
  useEffect(() => {
    setViewIndex(currentIndex);
  }, [currentIndex]);

  // Keep the floating window inside the workspace after a resize.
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
    document.body.classList.add('is-dragging-guide');
    const onMove = (ev: PointerEvent) => {
      const x = Math.min(Math.max(0, ev.clientX - pr.left - grabX), Math.max(0, pr.width - width));
      const y = Math.min(Math.max(0, ev.clientY - pr.top - grabY), Math.max(0, pr.height - height));
      setPos({ x: Math.round(x), y: Math.round(y) });
    };
    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      document.body.classList.remove('is-dragging-guide');
      setDragging(false);
      const x = Math.min(Math.max(0, ev.clientX - pr.left - grabX), Math.max(0, pr.width - width));
      const y = Math.min(Math.max(0, ev.clientY - pr.top - grabY), Math.max(0, pr.height - height));
      const next = { x: Math.round(x), y: Math.round(y) };
      setPos(next);
      try {
        localStorage.setItem(POS_KEY, JSON.stringify(next));
      } catch {
        // Storage unavailable: position lasts for this session.
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const index = Math.min(CHAPTER_COUNT - 1, Math.max(0, viewIndex));
  const chapter = GUIDE_CHAPTERS[index];
  const complete = goalMet(chapter, shownState);
  const isCurrent = index === currentIndex;
  const template = chapter.templateId ? templateById(chapter.templateId) : undefined;

  return (
    <aside
      ref={panelRef}
      className={`panel guide-window ${dragging ? 'is-dragging' : ''}`}
      aria-label="Field guide"
      style={pos ? { left: pos.x, top: pos.y, right: 'auto' } : undefined}
    >
      <div className="guide-head" onPointerDown={handleHeadPointerDown}>
        <div className="guide-title">
          <BookOpen size={14} />
          <span className="guide-title-text">Field Guide</span>
          <span className="guide-level-badge">
            Level {index + 1} / {CHAPTER_COUNT}
          </span>
        </div>
        <button
          type="button"
          className="guide-close-btn"
          onClick={onClose}
          title="Close field guide"
          aria-label="Close field guide"
        >
          <X size={13} />
        </button>
      </div>

      <div className="guide-body">
        <div className="guide-meter" aria-hidden="true">
          <div className="progress-track grow">
            <span style={{ width: `${(done.done / done.total) * 100}%` }} />
          </div>
          <span className="guide-meter-label">
            {done.done}/{done.total} done
          </span>
        </div>

        <article
          className={`chapter-card guide-single ${complete ? 'is-done' : ''} ${isCurrent ? 'is-current' : ''}`}
        >
          <div className="chapter-mark" aria-hidden="true">
            {complete ? <Check size={14} /> : <span>{String(index + 1).padStart(2, '0')}</span>}
          </div>
          <div className="chapter-body">
            <div className="chapter-head">
              <span className="chapter-eyebrow">{chapter.eyebrow}</span>
              {isCurrent && <span className="chapter-now">Current level</span>}
              {complete && <span className="chapter-done-tag">Done</span>}
            </div>
            <h3>{chapter.title}</h3>
            <p>{chapter.description}</p>
            {chapter.tip && (
              <div className="chapter-tip">
                <Lightbulb size={13} />
                <span>{chapter.tip}</span>
              </div>
            )}
            <div className="chapter-foot">
              <span className="chapter-progress">{chapter.progress ? chapter.progress(shownState) : ''}</span>
              {template && (
                <button
                  type="button"
                  className="load-snippet-btn"
                  onClick={() => chapter.templateId && onLoadTemplate(chapter.templateId)}
                  title="Replace the editor contents with this starter program"
                >
                  <Code2 size={13} /> Load code
                </button>
              )}
            </div>
          </div>
        </article>

        <div className="guide-nav">
          <button
            type="button"
            className="guide-nav-btn"
            onClick={() => setViewIndex((v) => Math.max(0, Math.min(CHAPTER_COUNT - 1, v) - 1))}
            disabled={index <= 0}
            title="Previous level"
            aria-label="Previous guide chapter"
          >
            <ChevronLeft size={15} />
          </button>
          <span className="guide-nav-label">
            {complete ? 'Level complete' : 'Level guide'} · {index + 1} of {CHAPTER_COUNT}
          </span>
          <button
            type="button"
            className="guide-nav-btn"
            onClick={() => setViewIndex((v) => Math.min(CHAPTER_COUNT - 1, Math.max(0, v) + 1))}
            disabled={index >= CHAPTER_COUNT - 1}
            title="Next level"
            aria-label="Next guide chapter"
          >
            <ChevronRight size={15} />
          </button>
        </div>
      </div>
    </aside>
  );
}
