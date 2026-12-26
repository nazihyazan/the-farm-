// Plain-English meanings for the Rust words and drone actions the lessons use.
// Shown in the Hint panel, only for the words that appear in the lesson text.

export interface Word {
  word: string;
  pattern: RegExp;
  meaning: string;
}

export const GLOSSARY: Word[] = [
  { word: "mut", pattern: /\bmut\b/, meaning: "lets a named value change later. Without mut, the box is sealed and = will not work." },
  { word: "Entity", pattern: /\bEntity\b/, meaning: "a list of crops, like Entity::Carrot. The drone's tag shows the crop you are holding." },
  { word: "bool", pattern: /\bbool\b/, meaning: "a true-or-false value, like the answer from can_harvest()." },
  { word: "fn", pattern: /\bfn\b/, meaning: "a function: a named block of code. main is where the drone starts." },
  { word: "let", pattern: /\blet\b/, meaning: "gives a value a name, like a labelled box: let seed = Entity::Carrot;" },
  { word: "for", pattern: /\bfor\b/, meaning: "repeats the code inside { } a set number of times." },
  { word: "while", pattern: /\bwhile\b/, meaning: "repeats the code inside { } as long as the check is true." },
  { word: "if", pattern: /\bif\b/, meaning: "runs the code inside { } only when the check is true." },
  { word: "else", pattern: /\belse\b/, meaning: "runs its code when the if check was false." },
  { word: "break", pattern: /\bbreak\b/, meaning: "leaves a loop right away." },
  { word: "return", pattern: /\breturn\b/, meaning: "gives a value back from a function." },
  { word: "!", pattern: /!\s*[a-z_]/, meaning: "not: !can_harvest() means 'the crop is not ready yet'." },
  { word: "&& ||", pattern: /&&|\|\|/, meaning: "and, or: combine two true-or-false checks." },
  { word: "::", pattern: /::/, meaning: "picks one option from a list, like Entity::Carrot or Direction::East." },
  { word: "println!", pattern: /println!/, meaning: "prints text. The ! marks a built-in helper called a macro." },
  { word: "move_dir", pattern: /\bmove_dir\b/, meaning: "moves the drone one tile in the direction you give." },
  { word: "till", pattern: /\btill\b/, meaning: "turns grass into Soil so you can plant." },
  { word: "plant", pattern: /\bplant\b/, meaning: "plants a crop on the Soil under the drone." },
  { word: "harvest", pattern: /\bharvest\b/, meaning: "picks a ripe crop from the tile under the drone." },
  { word: "wait", pattern: /\bwait\b/, meaning: "lets one tick pass without doing anything." },
  { word: "can_harvest", pattern: /\bcan_harvest\b/, meaning: "true when the crop under the drone is ripe." },
  { word: "can_move", pattern: /\bcan_move\b/, meaning: "true when the tile in that direction is not a hedge." },
  { word: "get_entity_type", pattern: /\bget_entity_type\b/, meaning: "tells you what is on the tile under the drone." },
  { word: "get_harvested", pattern: /\bget_harvested\b/, meaning: "how many crops you have picked so far." },
  { word: "mow", pattern: /\bmow\b/, meaning: "cuts the grass on the tile under the drone." },
];

/** The glossary entries for the words that appear in `source`, in glossary order. */
export function wordsIn(source: string): { word: string; meaning: string }[] {
  return GLOSSARY.filter((w) => w.pattern.test(source)).map(({ word, meaning }) => ({ word, meaning }));
}
