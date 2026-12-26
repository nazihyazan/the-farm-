"""Analyses the rendered maze screens and writes a report.

For each maze it compares the four seasons: how bright, how much snow (white),
how much green and how much warm colour the picture has, and how different
each season looks from the others. Blank renders are flagged.

Usage (from game/): python3 scripts/analyze_screens.py
Writes screens/report.md and, when running in GitHub Actions, the job summary.
"""

import glob
import os
import sys

import numpy as np
from PIL import Image

SCREENS = "screens"
MAZES = ["spring-maze", "summer-maze", "winter-maze"]
SEASONS = ["spring", "summer", "autumn", "winter"]


def stats(path):
    img = np.asarray(Image.open(path).convert("RGB")).astype(float)
    r, g, b = img[..., 0], img[..., 1], img[..., 2]
    total = img.shape[0] * img.shape[1]
    return {
        "brightness": img.mean(),
        "spread": img.std(),
        # Snow is bright and nearly grey. Lit snow is rarely pure white, so the bar is lower.
        "snow": (((np.minimum(np.minimum(r, g), b) > 170) & ((np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)) < 45)).sum()) / total,
        "green": ((g > r + 20) & (g > b + 20)).sum() / total,
        "warm": ((r > g + 20) & (r > b + 30)).sum() / total,
        "mean": img.reshape(-1, 3).mean(axis=0),
    }


def main():
    rows = []
    problems = []
    for maze in MAZES:
        found = {}
        for season in SEASONS:
            path = os.path.join(SCREENS, f"{maze}-{season}.png")
            if not os.path.exists(path):
                problems.append(f"missing {path}")
                continue
            s = stats(path)
            found[season] = s
            if s["spread"] < 4:
                problems.append(f"{maze} {season}: looks blank (spread {s['spread']:.1f})")
            rows.append((maze, season, s))

        # Each season should look different from the others.
        for a in found:
            for b in found:
                if a < b:
                    d = float(np.linalg.norm(found[a]["mean"] - found[b]["mean"]))
                    if d < 8:
                        problems.append(f"{maze}: {a} and {b} look almost the same (colour distance {d:.1f})")
        # Season character checks, as warnings.
        if {"summer", "winter"} <= found.keys() and found["winter"]["snow"] <= found["summer"]["snow"]:
            problems.append(f"{maze}: winter has no more snow than summer")
        if {"summer", "autumn"} <= found.keys() and found["autumn"]["warm"] <= found["summer"]["warm"]:
            problems.append(f"{maze}: autumn is not warmer than summer")

    lines = ["# Farm screens report", "", "| Maze | Season | Brightness | Snow | Green | Warm |", "|---|---|---|---|---|---|"]
    for maze, season, s in rows:
        lines.append(
            f"| {maze} | {season} | {s['brightness']:.0f} | {s['snow'] * 100:.1f}% | "
            f"{s['green'] * 100:.1f}% | {s['warm'] * 100:.1f}% |"
        )
    lines += ["", "## Checks"]
    lines += [f"- {p}" for p in problems] or ["- All checks passed: every season renders and looks distinct."]
    report = "\n".join(lines) + "\n"

    os.makedirs(SCREENS, exist_ok=True)
    with open(os.path.join(SCREENS, "report.md"), "w") as f:
        f.write(report)
    print(report)

    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a") as f:
            f.write(report)

    # Missing screens are a real failure. Look-alike seasons are reported, not fatal.
    if any(p.startswith("missing") for p in problems) or not glob.glob(os.path.join(SCREENS, "*.png")):
        sys.exit(1)


if __name__ == "__main__":
    main()
