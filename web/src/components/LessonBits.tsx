import { Fragment, type ReactNode } from 'react';
import { Check, Terminal, TriangleAlert } from 'lucide-react';
import type { GameState, ItemId, RunResponse } from '../types';
import { ITEM_NAMES, levelOf } from '../game/format';

/** Renders `backtick` code chips and **bold** emphasis inside lesson / trial prose. */
export function inlineCode(text: string): ReactNode {
  const parts = text.split(/(`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.length > 1 && part.startsWith('`') && part.endsWith('`')) {
      return <code key={i}>{part.slice(1, -1)}</code>;
    }
    if (!part.includes('**')) return <Fragment key={i}>{part}</Fragment>;
    const pieces = part.split(/(\*\*[^*]+\*\*)/g);
    return (
      <Fragment key={i}>
        {pieces.map((piece, j) =>
          piece.length > 4 && piece.startsWith('**') && piece.endsWith('**') ? (
            <strong key={j}>{piece.slice(2, -2)}</strong>
          ) : (
            <Fragment key={j}>{piece}</Fragment>
          ),
        )}
      </Fragment>
    );
  });
}

// ---------------------------------------------------------------------------
// Simulated plot chips
// ---------------------------------------------------------------------------

interface PlotChipsProps {
  start: GameState;
  label?: string;
  note?: string;
}

export function PlotChips({
  start,
  label = 'Training plot',
  note = 'isolated from your main farm',
}: PlotChipsProps) {
  const chips: string[] = [`Field ${start.size}×${start.size}`];
  const plantLevel = levelOf(start, 'plant');
  const megaLevel = levelOf(start, 'megafarm');
  if (plantLevel > 0) chips.push(`Planting Lv ${plantLevel}`);
  if (megaLevel > 0) chips.push(`Megafarm Lv ${megaLevel}`);
  let crops = 0;
  for (const tile of start.tiles) if (tile.plant) crops++;
  if (crops > 0) chips.push(`${crops} crop${crops === 1 ? '' : 's'} on the plot`);
  for (const [id, amount] of Object.entries(start.resources) as Array<[ItemId, number | undefined]>) {
    if ((amount ?? 0) > 0) chips.push(`${ITEM_NAMES[id]} ×${amount}`);
  }
  return (
    <div className="academy-plot-chips" aria-label="Plot summary">
      <span className="academy-plot-label">{label}</span>
      {chips.map((chip) => (
        <span key={chip} className="academy-plot-chip">
          {chip}
        </span>
      ))}
      <span className="academy-plot-note">{note}</span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Output & diagnostics panel
// ---------------------------------------------------------------------------

function stripAnsi(text: string): string {
  return text.replace(/\u001b\[[0-9;]*m/g, '');
}

interface RunOutputProps {
  response: RunResponse;
  /** Noun used in the retry tip: "lesson" (default) or "trial". */
  context?: 'lesson' | 'trial';
}

export function RunOutput({ response, context = 'lesson' }: RunOutputProps) {
  if (response.ok) {
    const stdout = response.stdout.replace(/\s+$/, '');
    const stderr = response.stderr.replace(/\s+$/, '');
    const meta = response.result.meta;
    const elapsed = Math.max(0, meta.time_end - meta.time_start);
    return (
      <section className="academy-card academy-output-card" role="status" aria-live="polite">
        <header className="academy-card-head">
          <Terminal size={14} />
          <h4>Run output</h4>
          <span className="academy-output-badge is-ok">
            <Check size={11} /> Ran natively
          </span>
        </header>
        <div className="academy-output-meta">
          Compiled in {response.compile_ms} ms · simulated {elapsed.toFixed(2)}s · {meta.actions} actions ·{' '}
          {meta.api_calls} API calls
          {meta.budget_hit && <span className="academy-output-warn"> · shift guard hit</span>}
        </div>
        {stdout ? (
          <pre className="academy-stdout" aria-label="Program stdout">
            {stdout}
          </pre>
        ) : (
          <p className="academy-output-empty">
            The program ran, but printed nothing. Use <code>println!(...)</code> to see values.
          </p>
        )}
        {stderr && (
          <pre className="academy-stderr" aria-label="Program stderr">
            {stderr}
          </pre>
        )}
      </section>
    );
  }

  const failure = response;
  const isCompile = failure.phase === 'compile';
  const diags = failure.diagnostics ?? [];
  const raw = failure.raw ? stripAnsi(failure.raw).replace(/\s+$/, '') : '';
  return (
    <section className="academy-card academy-output-card is-error" role="alert">
      <header className="academy-card-head">
        <TriangleAlert size={14} />
        <h4>{isCompile ? 'Compiler diagnostics' : 'Runtime error'}</h4>
        <span className={`academy-output-badge ${isCompile ? 'is-compile' : 'is-runtime'}`}>
          {isCompile ? 'Compile error' : 'Runtime error'}
        </span>
      </header>
      <p className="academy-failure-msg">
        {failure.message || (isCompile ? 'Compilation failed.' : 'The program stopped with a runtime error.')}
      </p>
      {isCompile && diags.length > 0 && (
        <ul className="academy-diagnostics">
          {diags.slice(0, 8).map((diag, i) => (
            <li key={`${diag.line ?? 'x'}-${i}`} className={`academy-diag ${diag.level}`}>
              <span className="academy-diag-loc">
                {diag.line ? `Ln ${diag.line}${diag.column ? `:${diag.column}` : ''}` : diag.level}
              </span>
              <span className="academy-diag-msg">
                {diag.code && <span className="academy-diag-code">{diag.code}</span>}
                {diag.message}
              </span>
            </li>
          ))}
        </ul>
      )}
      {isCompile && raw && (
        <details className="academy-raw">
          <summary>Full rustc message</summary>
          <pre>{raw}</pre>
        </details>
      )}
      {!isCompile && failure.stdout && failure.stdout.trim() && (
        <pre className="academy-stdout" aria-label="Program stdout before the error">
          {failure.stdout.replace(/\s+$/, '')}
        </pre>
      )}
      {!isCompile && failure.stderr && failure.stderr.trim() && (
        <pre className="academy-stderr" aria-label="Program stderr">
          {failure.stderr.replace(/\s+$/, '')}
        </pre>
      )}
      <p className="academy-output-tip">
        {isCompile
          ? `The compiler points at the exact line. Fix it in the editor and run the ${context} again.`
          : `The program stopped before the bell. Read the message above, adjust your code, and try the ${context} again.`}
      </p>
    </section>
  );
}
