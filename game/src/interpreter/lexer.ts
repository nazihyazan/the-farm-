// Tokenizer for the Rust subset understood by Rust Farm.

export type TokKind = "id" | "int" | "str" | "op" | "eof";

export interface Token {
  kind: TokKind;
  value: string;
  line: number;
  col: number;
}

export class SyntaxError_ extends Error {
  constructor(message: string, public line: number, public col: number, public code?: string) {
    super(message);
  }
}

const OPS3 = ["..="];
const OPS2 = ["..", "==", "!=", "<=", ">=", "&&", "||", "+=", "-=", "*=", "/=", "->", "::"];
const OPS1 = "+-*/%<>=!(){}[],;:.&".split("");

export function tokenize(src: string): Token[] {
  const toks: Token[] = [];
  let i = 0;
  let line = 1;
  let col = 1;

  const advance = (n: number) => {
    for (let k = 0; k < n; k++) {
      if (src[i] === "\n") {
        line++;
        col = 1;
      } else {
        col++;
      }
      i++;
    }
  };

  while (i < src.length) {
    const c = src[i];
    if (c === " " || c === "\t" || c === "\r" || c === "\n") {
      advance(1);
      continue;
    }
    if (c === "/" && src[i + 1] === "/") {
      while (i < src.length && src[i] !== "\n") advance(1);
      continue;
    }
    if (c === "/" && src[i + 1] === "*") {
      advance(2);
      while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) advance(1);
      advance(2);
      continue;
    }
    const sl = line;
    const sc = col;
    if (/[A-Za-z_]/.test(c)) {
      let j = i;
      while (j < src.length && /[A-Za-z0-9_]/.test(src[j])) j++;
      toks.push({ kind: "id", value: src.slice(i, j), line: sl, col: sc });
      advance(j - i);
      continue;
    }
    if (/[0-9]/.test(c)) {
      let j = i;
      while (j < src.length && /[0-9_]/.test(src[j])) j++;
      // Allow an integer type suffix such as 10u32 or 5usize.
      const numText = src.slice(i, j).replace(/_/g, "");
      let k = j;
      while (k < src.length && /[A-Za-z0-9_]/.test(src[k])) k++;
      toks.push({ kind: "int", value: numText, line: sl, col: sc });
      advance(k - i);
      continue;
    }
    if (c === '"') {
      let j = i + 1;
      let out = "";
      while (j < src.length && src[j] !== '"') {
        if (src[j] === "\\" && j + 1 < src.length) {
          const e = src[j + 1];
          out += e === "n" ? "\n" : e === "t" ? "\t" : e;
          j += 2;
        } else {
          if (src[j] === "\n") {
            throw new SyntaxError_("unterminated string literal", sl, sc);
          }
          out += src[j];
          j++;
        }
      }
      if (j >= src.length) throw new SyntaxError_("unterminated string literal", sl, sc);
      toks.push({ kind: "str", value: out, line: sl, col: sc });
      advance(j + 1 - i);
      continue;
    }
    const three = src.slice(i, i + 3);
    const two = src.slice(i, i + 2);
    if (OPS3.includes(three)) {
      toks.push({ kind: "op", value: three, line: sl, col: sc });
      advance(3);
      continue;
    }
    if (OPS2.includes(two)) {
      toks.push({ kind: "op", value: two, line: sl, col: sc });
      advance(2);
      continue;
    }
    if (OPS1.includes(c)) {
      toks.push({ kind: "op", value: c, line: sl, col: sc });
      advance(1);
      continue;
    }
    throw new SyntaxError_(`unknown character \`${c}\``, sl, sc);
  }
  toks.push({ kind: "eof", value: "", line, col });
  return toks;
}
