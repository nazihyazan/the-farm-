import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
} from 'react';
import { Compartment, EditorState, StateEffect, StateField, type Range } from '@codemirror/state';
import {
  Decoration,
  EditorView,
  WidgetType,
  keymap,
  lineNumbers,
  highlightActiveLine,
  highlightActiveLineGutter,
  drawSelection,
  dropCursor,
  highlightSpecialChars,
  rectangularSelection,
  crosshairCursor,
  type DecorationSet,
} from '@codemirror/view';
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from '@codemirror/commands';
import {
  bracketMatching,
  foldGutter,
  foldKeymap,
  indentOnInput,
  indentUnit,
  syntaxHighlighting,
  HighlightStyle,
  defaultHighlightStyle,
} from '@codemirror/language';
import { rust } from '@codemirror/lang-rust';
import { tags } from '@lezer/highlight';
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
} from '@codemirror/autocomplete';
import type { ExecSnapshot } from '../game/replay';

export interface CodeEditorHandle {
  focus: () => void;
  goToLine: (line: number, column?: number) => void;
}

interface Props {
  value: string;
  onChange: (next: string) => void;
  onRun: () => void;
  /** Locks editing while a shift replay is active. */
  locked?: boolean;
  /** Sampled execution state, polled every animation frame when provided. */
  getExec?: () => ExecSnapshot | null;
  /** Stage lifecycle flag; lets the editor clear highlights in the same commit. */
  execStatus?: string;
}

const farmHighlight = HighlightStyle.define([
  { tag: [tags.keyword, tags.controlKeyword, tags.moduleKeyword, tags.operatorKeyword], color: '#ffd45a' },
  { tag: [tags.bool, tags.null, tags.atom], color: '#ffd45a' },
  { tag: [tags.string, tags.special(tags.string)], color: '#b9d96a' },
  { tag: [tags.number, tags.integer, tags.float], color: '#e8d267' },
  { tag: [tags.comment, tags.lineComment, tags.blockComment], color: '#7e7e7e', fontStyle: 'italic' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: '#f2e7a4' },
  { tag: [tags.typeName, tags.className, tags.namespace], color: '#cfe17e' },
  { tag: [tags.macroName, tags.special(tags.variableName)], color: '#ffcf58' },
  { tag: [tags.definition(tags.variableName), tags.variableName], color: '#f4f1e8' },
  { tag: [tags.propertyName], color: '#e9e4d2' },
  { tag: [tags.operator, tags.punctuation], color: '#d9d3c2' },
  { tag: tags.meta, color: '#a9a79f' },
  { tag: tags.heading, fontWeight: '700' },
  { tag: tags.strong, fontWeight: '700' },
  { tag: tags.emphasis, fontStyle: 'italic' },
]);

const editorTheme = EditorView.theme(
  {
    '&': {
      color: '#f2efe6',
      backgroundColor: 'transparent',
      height: '100%',
      fontSize: 'var(--editor-font-size, 13px)',
    },
    '.cm-scroller': {
      fontFamily: '"JetBrains Mono Variable", "JetBrains Mono", "DejaVu Sans Mono", ui-monospace, monospace',
      lineHeight: '1.62',
      overflow: 'auto',
    },
    '.cm-content': {
      caretColor: '#ffd45a',
      padding: '10px 0 18px',
    },
    '.cm-line': { padding: '0 16px 0 10px' },
    '.cm-cursor, .cm-dropCursor': { borderLeftColor: '#ffd45a', borderLeftWidth: '2px' },
    '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection':
      { backgroundColor: 'rgba(255, 224, 140, 0.28)' },
    '.cm-activeLine': { backgroundColor: '#2b2b2b' },
    '.cm-activeLine.cm-exec-line': { backgroundColor: 'transparent' },
    '.cm-gutters': {
      backgroundColor: '#222222',
      color: '#8c8c8c',
      border: 'none',
      borderRight: '1px solid #353535',
      paddingLeft: '4px',
    },
    '.cm-lineNumbers .cm-gutterElement': { padding: '0 9px 0 8px', minWidth: '32px' },
    '.cm-activeLineGutter': {
      backgroundColor: '#2b2b2b',
      color: '#f4f1e8',
    },
    '.cm-foldGutter .cm-gutterElement': { color: '#8c8c8c', padding: '0 4px' },
    '.cm-matchingBracket': {
      backgroundColor: 'rgba(244, 219, 140, 0.2)',
      outline: '1px solid rgba(244, 219, 140, 0.5)',
      color: '#fff8e8',
    },
    '.cm-selectionMatch': { backgroundColor: 'rgba(244, 219, 140, 0.16)' },
    '.cm-tooltip': {
      backgroundColor: '#2c2c2c',
      border: '1px solid #4d4d4d',
      borderRadius: '3px',
      boxShadow: '0 14px 34px rgba(0, 0, 0, 0.55)',
      color: '#f2efe6',
      overflow: 'hidden',
    },
    '.cm-tooltip-autocomplete > ul > li[aria-selected]': {
      backgroundColor: 'rgba(244, 219, 140, 0.22)',
      color: '#fff8e8',
    },
    '.cm-tooltip-autocomplete > ul': { fontFamily: '"JetBrains Mono Variable", monospace', fontSize: '12.5px' },
    '.cm-panels': { backgroundColor: '#2a2a2a', color: '#f2efe6' },
    '.cm-searchMatch': { backgroundColor: 'rgba(244, 219, 140, 0.25)' },
  },
  { dark: true },
);

// ---------------------------------------------------------------------------
// Execution decorations (line band, sweep selection, gold caret, drone chips)
// ---------------------------------------------------------------------------

const setExecDecorations = StateEffect.define<DecorationSet>();

const execDecorationsField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    let next = value.map(tr.changes);
    for (const effect of tr.effects) {
      if (effect.is(setExecDecorations)) next = effect.value;
    }
    return next;
  },
  provide: (field) => EditorView.decorations.from(field),
});

class ExecCaretWidget extends WidgetType {
  eq(): boolean {
    return true;
  }
  toDOM(): HTMLElement {
    const el = document.createElement('span');
    el.className = 'cm-exec-caret';
    el.setAttribute('aria-hidden', 'true');
    return el;
  }
  ignoreEvent(): boolean {
    return true;
  }
}

class ExecBadgesWidget extends WidgetType {
  constructor(readonly label: string) {
    super();
  }
  eq(other: ExecBadgesWidget): boolean {
    return other.label === this.label;
  }
  toDOM(): HTMLElement {
    const el = document.createElement('span');
    el.className = 'cm-exec-badges';
    for (const token of this.label.split(' ')) {
      if (!token) continue;
      const chip = document.createElement('span');
      chip.className = 'cm-exec-badge';
      chip.textContent = token;
      chip.title = token.startsWith('D') ? `Drone ${token.slice(1)} executing` : `${token} drones executing`;
      el.appendChild(chip);
    }
    return el;
  }
  ignoreEvent(): boolean {
    return true;
  }
}

const IDENT_RE = /[A-Za-z0-9_]/;

/** Finds the end offset (exclusive) of the call expression starting at `startIdx`. */
function findStatementEnd(text: string, startIdx: number): number {
  let i = startIdx;
  if (i >= text.length) return i;
  if (!IDENT_RE.test(text[i])) {
    return Math.max(i, text.replace(/\s+$/, '').length);
  }
  while (i < text.length) {
    while (i < text.length && IDENT_RE.test(text[i])) i++;
    if (text[i] === ':' && text[i + 1] === ':') {
      i += 2;
      continue;
    }
    break;
  }
  if (text[i] === '!') i++;
  if (text[i] === '(') {
    let depth = 0;
    while (i < text.length) {
      const ch = text[i];
      if (ch === '(') depth++;
      else if (ch === ')') {
        depth--;
        i++;
        if (depth === 0) break;
        continue;
      }
      i++;
    }
  }
  return Math.max(startIdx, i);
}

function buildExecDecorations(
  view: EditorView,
  snap: ExecSnapshot | null,
): { deco: DecorationSet; key: string } {
  if (!snap || !snap.primary) {
    return { deco: Decoration.none, key: 'none' };
  }
  const doc = view.state.doc;
  const call = snap.primary;
  const lineNo = Math.max(1, Math.min(doc.lines, Math.round(call.line)));
  if (doc.lines < 1) return { deco: Decoration.none, key: 'none' };
  const line = doc.line(lineNo);
  const startOff = Math.max(0, Math.min(line.length, Math.round(call.col) - 1));
  const endOff = Math.max(startOff, Math.min(line.length, findStatementEnd(line.text, startOff)));
  const startPos = line.from + startOff;
  const endPos = line.from + endOff;
  const progress = call.progress <= 0 ? 0 : call.progress >= 1 ? 1 : call.progress;
  const caretPos = startOff === endOff ? startPos : startPos + Math.round((endPos - startPos) * progress);

  const uniqueDrones = snap.calls
    .map((c) => c.drone)
    .filter((id, i, arr) => arr.indexOf(id) === i)
    .sort((a, b) => a - b);
  const badgeTokens = uniqueDrones.slice(0, 4).map((id) => `D${id}`);
  if (uniqueDrones.length > 4) badgeTokens.push(`+${uniqueDrones.length - 4}`);
  const badgeLabel = badgeTokens.join(' ');

  const ranges: Range<Decoration>[] = [];
  ranges.push(Decoration.line({ class: 'cm-exec-line' }).range(line.from));
  if (endPos > startPos) {
    if (caretPos > startPos) {
      ranges.push(Decoration.mark({ class: 'cm-exec-sweep' }).range(startPos, caretPos));
    }
    if (endPos > caretPos) {
      ranges.push(Decoration.mark({ class: 'cm-exec-pending' }).range(caretPos, endPos));
    }
  }
  ranges.push(Decoration.widget({ widget: new ExecCaretWidget(), side: 1 }).range(caretPos));
  if (badgeTokens.length) {
    ranges.push(Decoration.widget({ widget: new ExecBadgesWidget(badgeLabel), side: 1 }).range(endPos));
  }
  const key = `${doc.length}:${lineNo}:${startPos}:${caretPos}:${endPos}:${badgeLabel}:${snap.calls.length}`;
  return { deco: Decoration.set(ranges, true), key };
}

export const CodeEditor = forwardRef<CodeEditorHandle, Props>(function CodeEditor(
  { value, onChange, onRun, locked = false, getExec, execStatus },
  ref,
) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const readonlyCompartmentRef = useRef<Compartment | null>(null);
  if (!readonlyCompartmentRef.current) readonlyCompartmentRef.current = new Compartment();
  const onChangeRef = useRef(onChange);
  const onRunRef = useRef(onRun);
  const lockedRef = useRef(locked);
  const getExecRef = useRef(getExec);
  const lastExecKeyRef = useRef('none');
  onChangeRef.current = onChange;
  onRunRef.current = onRun;
  lockedRef.current = locked;
  getExecRef.current = getExec;

  useEffect(() => {
    if (!hostRef.current) return;
    const readonlyCompartment = readonlyCompartmentRef.current!;
    const view = new EditorView({
      parent: hostRef.current,
      state: EditorState.create({
        doc: value,
        extensions: [
          lineNumbers(),
          highlightActiveLineGutter(),
          highlightSpecialChars(),
          history(),
          foldGutter(),
          drawSelection(),
          dropCursor(),
          EditorState.allowMultipleSelections.of(true),
          indentOnInput(),
          indentUnit.of('    '),
          EditorState.tabSize.of(4),
          bracketMatching(),
          closeBrackets(),
          autocompletion({ activateOnTyping: true, maxRenderedOptions: 12 }),
          rectangularSelection(),
          crosshairCursor(),
          highlightActiveLine(),
          EditorView.lineWrapping,
          rust(),
          syntaxHighlighting(farmHighlight),
          syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
          editorTheme,
          execDecorationsField,
          readonlyCompartment.of([
            EditorState.readOnly.of(lockedRef.current),
            EditorView.editable.of(!lockedRef.current),
          ]),
          keymap.of([
            {
              key: 'Mod-Enter',
              run: () => {
                onRunRef.current();
                return true;
              },
            },
            ...closeBracketsKeymap,
            ...defaultKeymap,
            ...historyKeymap,
            ...foldKeymap,
            ...completionKeymap,
            indentWithTab,
          ]),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
              onChangeRef.current(update.state.doc.toString());
            }
          }),
          EditorView.contentAttributes.of({
            'aria-label': 'Rust program editor',
            spellcheck: 'false',
            autocapitalize: 'off',
          }),
        ],
      }),
    });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // The editor is created once and kept in sync by the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== value) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
      });
    }
  }, [value]);

  // Lock the editor while a replay is active.
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: readonlyCompartmentRef.current!.reconfigure([
        EditorState.readOnly.of(locked),
        EditorView.editable.of(!locked),
      ]),
    });
    if (!locked && lastExecKeyRef.current !== 'none') {
      lastExecKeyRef.current = 'none';
      view.dispatch({ effects: setExecDecorations.of(Decoration.none) });
    }
  }, [locked]);

  // Poll the replay engine every frame and paint execution decorations.
  // Replays in lessons/trials keep the editor editable, so polling follows
  // the presence of `getExec` rather than the lock flag.
  const hasExec = Boolean(getExec);
  useEffect(() => {
    if (!hasExec) return;
    let raf = 0;
    const tick = () => {
      const view = viewRef.current;
      if (view) {
        const snap = getExecRef.current?.() ?? null;
        const { deco, key } = buildExecDecorations(view, snap);
        if (key !== lastExecKeyRef.current) {
          lastExecKeyRef.current = key;
          view.dispatch({ effects: setExecDecorations.of(deco) });
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [hasExec]);

  // Keep decorations in lockstep with replay lifecycle updates so a finished
  // stage never shows a stale execution highlight for an extra frame.
  useLayoutEffect(() => {
    const view = viewRef.current;
    if (!view || !hasExec) return;
    const snap = getExecRef.current?.() ?? null;
    const { deco, key } = buildExecDecorations(view, snap);
    if (key !== lastExecKeyRef.current) {
      lastExecKeyRef.current = key;
      view.dispatch({ effects: setExecDecorations.of(deco) });
    }
  }, [execStatus, hasExec]);

  useImperativeHandle(ref, () => ({
    focus: () => viewRef.current?.focus(),
    goToLine: (line: number, column = 1) => {
      const view = viewRef.current;
      if (!view) return;
      const doc = view.state.doc;
      const lineNo = Math.max(1, Math.min(doc.lines, Math.round(line)));
      const lineInfo = doc.line(lineNo);
      const pos = Math.min(lineInfo.to, lineInfo.from + Math.max(0, column - 1));
      view.dispatch({
        selection: { anchor: pos },
        effects: EditorView.scrollIntoView(pos, { y: 'center' }),
      });
      view.focus();
    },
  }));

  return <div ref={hostRef} className={`code-editor-host ${locked ? 'is-locked' : ''}`} />;
});
