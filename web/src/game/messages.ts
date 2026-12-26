/**
 * Playful drone speech-bubble quips for common mistakes.
 *
 * Ported from the Electron edition's `src/farm/messages.ts` and adapted to
 * the real-Rust diagnostics this edition receives from `rustc` and the farm
 * runtime. Pure data + one lookup: the canvas renderer draws the quip as a
 * speech bubble above the lead drone, and the fallback covers anything the
 * rules do not recognise.
 */

interface QuipRule {
  /** Lower-case needles matched against the diagnostic / error text. */
  match: string[];
  quip: string;
}

/**
 * Ordered from specific to general: a panic that mentions "index out of
 * bounds" should pick the bounds quip, not the generic panic one.
 */
const RULES: QuipRule[] = [
  {
    match: ['e0384', 'cannot assign twice to immutable'],
    quip: 'Two assignments to one immutable `let` — add `mut` and ask nicely.',
  },
  {
    match: ['e0425', 'cannot find value'],
    quip: 'The compiler searched every furrow and found no such name.',
  },
  {
    match: ['e0433', 'failed to resolve', 'undeclared crate or module'],
    quip: 'That path is not on the farm — try `use farm::*;` at the top.',
  },
  {
    match: ['e0432', 'unresolved import'],
    quip: 'That import is not in the barn. Check the module path.',
  },
  {
    match: ['e0599', 'no method named', 'no function or associated item'],
    quip: 'No such method grows here. Check the name and the value’s type.',
  },
  {
    match: ['e0308', 'mismatched types'],
    quip: 'Mismatched types — that seed does not fit this furrow.',
  },
  {
    match: ['e0277', 'trait bound', 'the trait bound', 'is not satisfied'],
    quip: 'That type does not satisfy the trait. Wrong tool for the row.',
  },
  {
    match: ['e0061', 'this function takes', 'arguments but'],
    quip: 'Wrong number of arguments — check the signature in the API tab.',
  },
  {
    match: ['e0268', '`break` outside of a loop', '`continue` outside of a loop', 'break` or `continue'],
    quip: '`break` and `continue` only belong inside a loop.',
  },
  {
    match: ['e0601', '`main` function not found'],
    quip: 'Every farm program needs a `fn main()` to start the shift.',
  },
  {
    match: ['e0428', 'defined multiple times'],
    quip: 'Two things with the same name — even barns need one label each.',
  },
  {
    match: ['e0502', 'e0503', 'e0499', 'cannot borrow'],
    quip: 'The borrow checker says not while it is borrowed — finish first.',
  },
  {
    match: ['timed out', 'never yielded back'],
    quip: 'Going in circles. Infinite loops need a farm call to hand the clock back.',
  },
  {
    match: ['index out of bounds'],
    quip: 'That index is off the edge of the field.',
  },
  {
    match: ['divide by zero', 'attempt to divide', 'remainder with a divisor of zero'],
    quip: 'Dividing by zero. The universe has notes.',
  },
  {
    match: ['not ripe'],
    quip: 'Not ripe. Staring won’t help.',
  },
  {
    match: ['shift is over'],
    quip: 'The shift bell rang. The drone has clocked out.',
  },
  {
    match: ['budget', 'ran for too long'],
    quip: 'Shift cut short — the drone hit the action budget going in circles.',
  },
  {
    match: ['panicked', 'panic'],
    quip: 'The drone panicked mid-air. Read the output, breathe, try again.',
  },
];

/** Friendly line for a known mistake, or null to use the plain fallback. */
export function funnyFor(text: string): string | null {
  if (!text) return null;
  const haystack = text.toLowerCase();
  for (const rule of RULES) {
    if (rule.match.some((needle) => haystack.includes(needle))) return rule.quip;
  }
  return null;
}

/** Short fallback shown in the bubble when no rule matches. */
export const FALLBACK_QUIP = 'The drone hit a snag — check the Output tab.';

/** Always returns a speech-bubble line for a failed run. */
export function funnyOrFallback(text: string): string {
  return funnyFor(text) ?? FALLBACK_QUIP;
}
