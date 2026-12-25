//! Saves progress and code in the player's data folder.

use std::collections::HashSet;
use std::fs;
use std::path::PathBuf;

/// `%APPDATA%/RustFarm` on Windows, `~/.local/share/RustFarm` elsewhere.
pub fn data_dir() -> PathBuf {
    let base = if let Ok(appdata) = std::env::var("APPDATA") {
        PathBuf::from(appdata)
    } else if let Ok(home) = std::env::var("HOME") {
        PathBuf::from(home).join(".local").join("share")
    } else {
        PathBuf::from(".")
    };
    base.join("RustFarm")
}

pub fn load_set(file: &str) -> HashSet<String> {
    match fs::read_to_string(data_dir().join(file)) {
        Ok(text) => text
            .lines()
            .map(|l| l.trim().to_string())
            .filter(|l| !l.is_empty())
            .collect(),
        Err(_) => HashSet::new(),
    }
}

pub fn save_set(file: &str, set: &HashSet<String>) {
    let dir = data_dir();
    let _ = fs::create_dir_all(&dir);
    let mut items: Vec<&String> = set.iter().collect();
    items.sort();
    let text: String = items.iter().map(|s| format!("{}\n", s)).collect();
    let _ = fs::write(dir.join(file), text);
}

pub fn load_code(lesson_id: &str) -> Option<String> {
    fs::read_to_string(data_dir().join("code").join(format!("{}.rs", lesson_id))).ok()
}

pub fn save_code(lesson_id: &str, code: &str) {
    let dir = data_dir().join("code");
    let _ = fs::create_dir_all(&dir);
    let _ = fs::write(dir.join(format!("{}.rs", lesson_id)), code);
}
