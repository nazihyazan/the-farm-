import { useEffect, useRef } from "react";
import { EditorState, StateEffect, StateField } from "@codemirror/state";
import { Decoration, DecorationSet, EditorView, keymap, lineNumbers, highlightActiveLine } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { rust } from "@codemirror/lang-rust";

interface Props {
  value: string;
  onChange: (value: string) => void;
  /** 1-based line the drone is executing right now (0 = none). */
  activeLine: number;
  /** 1-based lines with compile errors; they are tinted red. */
  errorLines: number[];
  /** Ctrl/Cmd + Enter runs the code. */
  onRun: () => void;
}

interface Marks {
  active: number;
  errors: number[];
}

const setMarks = StateEffect.define<Marks>();

const marksField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(deco, tr) {
    deco = deco.map(tr.changes);
    for (const e of tr.effects) {
      if (!e.is(setMarks)) continue;
      const doc = tr.state.doc;
      const ranges: { from: number; deco: Decoration }[] = [];
      const valid = (n: number) => n >= 1 && n <= doc.lines;
      for (const line of e.value.errors) {
        if (valid(line)) ranges.push({ from: doc.line(line).from, deco: Decoration.line({ class: "cm-error-line" }) });
      }
      if (valid(e.value.active)) {
        ranges.push({ from: doc.line(e.value.active).from, deco: Decoration.line({ class: "cm-drone-line" }) });
      }
      ranges.sort((a, b) => a.from - b.from);
      return Decoration.set(ranges.map((r) => r.deco.range(r.from)));
    }
    return deco;
  },
  provide: (f) => EditorView.decorations.from(f),
});

// Controlled CodeMirror editor. External value changes (lesson switch, solution
// button) are pushed in; typing is reported through onChange.
export function Editor({ value, onChange, activeLine, errorLines, onRun }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onRunRef = useRef(onRun);
  onRunRef.current = onRun;

  useEffect(() => {
    const v = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: value,
        extensions: [
          lineNumbers(),
          history(),
          highlightActiveLine(),
          keymap.of([
            { key: "Mod-Enter", run: () => (onRunRef.current(), true) },
            indentWithTab,
            ...defaultKeymap,
            ...historyKeymap,
          ]),
          rust(),
          marksField,
          EditorView.updateListener.of((u) => {
            if (u.docChanged) onChangeRef.current(u.state.doc.toString());
          }),
        ],
      }),
    });
    view.current = v;
    return () => v.destroy();
    // Created once; later changes are synced by the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const v = view.current;
    if (v && v.state.doc.toString() !== value) {
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } });
    }
  }, [value]);

  useEffect(() => {
    view.current?.dispatch({ effects: setMarks.of({ active: activeLine, errors: errorLines }) });
  }, [activeLine, errorLines]);

  return <div className="editor" ref={host} />;
}
