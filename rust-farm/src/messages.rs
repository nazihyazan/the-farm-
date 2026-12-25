//! Playful drone speech for common mistakes. Shown in a speech bubble on the farm.

const RULES: [(&str, &str); 10] = [
    ("not ripe", "Not ripe. Staring won't help."),
    ("nothing to harvest", "Harvesting air is a bold strategy."),
    ("needs Soil", "Soil first. Seeds are picky."),
    ("already has a crop", "That tile is taken. Farms are not a sharing economy."),
    ("cannot till a tile", "Never plow over a crop. Be gentle."),
    ("divide by zero", "Dividing by zero. The universe has notes."),
    ("ran for too long", "Going in circles. Literally."),
    ("shift is over", "The shift bell rang. The drone has clocked out."),
    ("stack overflow", "The function called itself until it gave up."),
    ("overflow", "That number is too big for one drone. Try smaller steps."),
];

/// A friendly line for a known mistake, or None to show the raw message.
pub fn funny_for(message: &str) -> Option<&'static str> {
    RULES
        .iter()
        .find(|r| message.contains(r.0))
        .map(|r| r.1)
}

/// Hats the drone can earn: (id, name, how to earn it).
pub const HATS: [(&str, &str, &str); 3] = [
    ("top", "Top Hat", "Harvest your first crop"),
    ("chef", "Chef Hat", "Harvest your first carrot"),
    ("straw", "Straw Hat", "Finish six lessons"),
];
