# Rust Farm — learn Rust by programming a farm drone

A standalone desktop game (Electron) for learning Rust step by step.
You type Rust in the editor, it compiles automatically as you type, and the
farm on the right reacts instantly to what your code does.

- **Compile on type.** Syntax and name errors appear with rustc-style codes (`E0425`, `E0384`, …).
- **Live farm.** Every `move_dir`, `till`, `plant`, `harvest` and `wait` is replayed on the board.
- **Goals.** Each lesson checks what your program actually did; a lesson completes when all goals pass.
- **Offline.** No server, no account, no network needed.

## Look and feel

- **Just the farm and the code.** A floating 3D farm board on the right and a code box on the left. Everything else lives in the dock at the bottom.
- **Dock menu.** Lessons (grouped into 5 levels), Hint, Solution, Goals (mission, output, stats), Replay, Hats and Settings. Each button makes its panel spread out of the dock; Hint floats up first.
- **Real motion.** The drone glides between tiles, hops, tilts and spins its rotors. Moves kick up dust, harvests throw sparks and a `+1`, and the harvested crop flips away.
- **Sound.** Button clicks, drone steps, tilling, planting, harvesting, errors and lesson wins. Made with the Web Audio API, so there are no sound files; turn them off in Settings.
- **Code feedback.** Lines with errors turn red, the drone's current line is highlighted, the box glows green when the code compiles and flashes when the lesson is complete. Ctrl+Enter runs the code.
- **Live preview** runs your code while you type (switch it off in the code box or Settings).
- **Locked features:** `loop`/`for`/`while`, `if` and `fn` unlock as you finish lessons. Using a locked feature shows a speech bubble that says which lesson unlocks it.
- **Hats** are earned by play: Top Hat (first harvest), Chef Hat (first carrot), Straw Hat (six lessons).

## What runs the code

The game ships its own interpreter for a Rust subset (`src/interpreter/`):
`let`/`let mut`, `fn` with parameters and return values, `i32`/`bool`, arithmetic and
comparisons, `if`/`else`, `while`, `loop`, `for x in a..b`, `break`/`continue`, `println!("{}", …)`,
and the farm enums `Direction`, `Entity`, `GroundType`.

It is **not** `rustc`. Error messages imitate rustc, but it does not check every rule
(for example, borrowing and ownership are not modelled). This keeps the game
self-contained: players do not need a Rust toolchain installed.

## Install on Pop!_OS / Ubuntu

Linux builds are produced by the **Rust Farm (Electron, Linux)** GitHub Actions workflow
(`.github/workflows/game-linux.yml`). Download the `rust-farm-linux` artifact from the run, then:

```bash
sudo apt install ./rust-farm-1.0.0-amd64.deb     # Pop!_OS / Ubuntu / Debian
# or, for the portable build:
chmod +x rust-farm-1.0.0-x64.AppImage && ./rust-farm-1.0.0-x64.AppImage
```

To build locally on a Linux machine with internet access:

```bash
npm ci
npm run dist:linux     # writes release/*.deb and release/*.AppImage
```

## Run it

```bash
cd game
npm install
npm start          # builds the UI and opens the game window
```

`ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm install` skips the Electron binary download
(useful in CI or sandboxes); run `npx electron-builder install-app-deps` / `npm rebuild electron` later to fetch it.

Other scripts:

| Script | What it does |
| --- | --- |
| `npm run dev` | Vite dev server for the UI in a browser |
| `npm test` | Checks the interpreter, the compile errors and that every lesson's reference solution passes its goals |
| `npm run build` | Type-checks and builds `dist/` |
| `npm run dist` | Builds installers with electron-builder into `release/` (Windows NSIS, Linux AppImage, macOS DMG) |

## Adding lessons

Lessons live in `src/lessons/lessons.ts`. Each lesson has a `scenario` (the farm
at the start), `goals` (checked against the real run), a `hint`, and a `solution`.
`npm test` runs every solution, so a broken lesson fails the build.

## Steam release checklist

1. Build installers with `npm run dist` on each target OS (or use CI runners per OS).
2. Create the app in the Steamworks partner portal and upload the platform depots with SteamCMD.
3. Optional: add Steamworks achievements through `steamworks.js` in `electron/main.cjs`.
4. Replace the placeholder `appId` (`com.example.rustfarm`) and the icon in `package.json` before release.

## Maze lessons and seasons

Three maze lessons use hedges (`#` in the map text). A hedge blocks the drone: call `can_move(Direction::...)` before you step. Each map has a season: spring, summer, autumn or winter. A season only changes colours.

To render every maze in every season (also run in GitHub Actions as "Farm screens"):

```sh
cd game
npm ci && npx vite build
npm install --no-save playwright@1.47.2 && npx playwright install chromium
node scripts/screenshots.mjs
python3 scripts/analyze_screens.py   # writes screens/report.md
```

## 3D models (Blender)

The drone, trees, hedge bushes and grass tuft are built with Blender and shipped as `public/models/*.glb`. To rebuild them:

```sh
# Option 1: Blender installed
blender --background --python models/build_models.py
# Option 2: Blender as a Python module
pip install bpy && python models/build_models.py
```

The game loads the models at start-up. If they fail to load, it falls back to simple shapes.
