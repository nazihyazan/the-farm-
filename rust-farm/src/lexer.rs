//! Turns source text into tokens.

#[derive(Debug, Clone, PartialEq)]
pub enum Tok {
    Id(String),
    Int(i64),
    Str(String),
    Op(String),
    Eof,
}

#[derive(Debug, Clone)]
pub struct Token {
    pub tok: Tok,
    pub line: usize,
    pub col: usize,
    /// Length of the token in characters (used for "expected `;`" positions).
    pub len: usize,
}

#[derive(Debug, Clone)]
pub struct SynErr {
    pub msg: String,
    pub line: usize,
    pub col: usize,
}

const OPS2: [&str; 13] = [
    "..", "==", "!=", "<=", ">=", "&&", "||", "+=", "-=", "*=", "/=", "->", "::",
];
const OPS1: &str = "+-*/%<>=!(){}[],;:.&";

fn op_token(s: &str, line: usize, col: usize) -> Token {
    Token {
        tok: Tok::Op(s.to_string()),
        line,
        col,
        len: s.chars().count(),
    }
}

pub fn tokenize(src: &str) -> Result<Vec<Token>, SynErr> {
    let chars: Vec<char> = src.chars().collect();
    let n = chars.len();
    let mut toks: Vec<Token> = Vec::new();
    let mut i = 0usize;
    let mut line = 1usize;
    let mut col = 1usize;

    while i < n {
        let c = chars[i];
        if c == '\n' {
            i += 1;
            line += 1;
            col = 1;
            continue;
        }
        if c == ' ' || c == '\t' || c == '\r' {
            i += 1;
            col += 1;
            continue;
        }
        // Line comment.
        if c == '/' && i + 1 < n && chars[i + 1] == '/' {
            while i < n && chars[i] != '\n' {
                i += 1;
                col += 1;
            }
            continue;
        }
        // Block comment.
        if c == '/' && i + 1 < n && chars[i + 1] == '*' {
            i += 2;
            col += 2;
            while i < n && !(chars[i] == '*' && i + 1 < n && chars[i + 1] == '/') {
                if chars[i] == '\n' {
                    line += 1;
                    col = 1;
                } else {
                    col += 1;
                }
                i += 1;
            }
            i = (i + 2).min(n);
            col += 2;
            continue;
        }

        let (sl, sc) = (line, col);

        if c.is_ascii_alphabetic() || c == '_' {
            let start = i;
            while i < n && (chars[i].is_ascii_alphanumeric() || chars[i] == '_') {
                i += 1;
            }
            let word: String = chars[start..i].iter().collect();
            let len = i - start;
            col += len;
            toks.push(Token {
                tok: Tok::Id(word),
                line: sl,
                col: sc,
                len,
            });
            continue;
        }

        if c.is_ascii_digit() {
            let start = i;
            while i < n && (chars[i].is_ascii_digit() || chars[i] == '_') {
                i += 1;
            }
            let digits: String = chars[start..i].iter().filter(|ch| **ch != '_').collect();
            // Skip an integer type suffix such as u32 or usize.
            while i < n && (chars[i].is_ascii_alphanumeric() || chars[i] == '_') {
                i += 1;
            }
            let len = i - start;
            let value: i64 = digits.parse().map_err(|_| SynErr {
                msg: "this integer literal is too large".to_string(),
                line: sl,
                col: sc,
            })?;
            col += len;
            toks.push(Token {
                tok: Tok::Int(value),
                line: sl,
                col: sc,
                len,
            });
            continue;
        }

        if c == '"' {
            let mut j = i + 1;
            let mut out = String::new();
            loop {
                if j >= n || chars[j] == '\n' {
                    return Err(SynErr {
                        msg: "unterminated string literal".to_string(),
                        line: sl,
                        col: sc,
                    });
                }
                if chars[j] == '"' {
                    break;
                }
                if chars[j] == '\\' && j + 1 < n {
                    let e = chars[j + 1];
                    out.push(match e {
                        'n' => '\n',
                        't' => '\t',
                        other => other,
                    });
                    j += 2;
                } else {
                    out.push(chars[j]);
                    j += 1;
                }
            }
            let len = j + 1 - i;
            col += len;
            i = j + 1;
            toks.push(Token {
                tok: Tok::Str(out),
                line: sl,
                col: sc,
                len,
            });
            continue;
        }

        let s3: String = chars[i..(i + 3).min(n)].iter().collect();
        if s3 == "..=" {
            toks.push(op_token(&s3, sl, sc));
            i += 3;
            col += 3;
            continue;
        }
        let s2: String = chars[i..(i + 2).min(n)].iter().collect();
        if OPS2.contains(&s2.as_str()) {
            toks.push(op_token(&s2, sl, sc));
            i += 2;
            col += 2;
            continue;
        }
        if OPS1.contains(c) {
            let s1 = c.to_string();
            toks.push(op_token(&s1, sl, sc));
            i += 1;
            col += 1;
            continue;
        }
        return Err(SynErr {
            msg: format!("unknown character `{}`", c),
            line: sl,
            col: sc,
        });
    }

    toks.push(Token {
        tok: Tok::Eof,
        line,
        col,
        len: 0,
    });
    Ok(toks)
}
