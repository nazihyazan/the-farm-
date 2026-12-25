// Renders each maze in each season with headless Chromium and saves a PNG.
// Used by the "Farm screens" workflow. Run from game/ after `npx vite build`.
//   npm install --no-save playwright@1.47.2 && npx playwright install chromium
//   node scripts/screenshots.mjs
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";

const PORT = 4173;
const BASE = `http://127.0.0.1:${PORT}/`;
const OUT = "screens";
const MAZES = ["spring-maze", "summer-maze", "winter-maze"];
const SEASONS = ["spring", "summer", "autumn", "winter"];

async function waitForServer(url, tries = 60) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // not up yet
    }
    await sleep(500);
  }
  throw new Error(`server did not start at ${url}`);
}

const server = spawn(
  "npx",
  ["vite", "preview", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"],
  { stdio: "inherit" },
);

try {
  await waitForServer(BASE);
  await mkdir(OUT, { recursive: true });

  const browser = await chromium.launch({
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  const problems = [];
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(`console: ${m.text()}`);
  });

  for (const lesson of MAZES) {
    for (const season of SEASONS) {
      await page.goto(`${BASE}?shot=${lesson}&season=${season}`);
      await page.waitForSelector(".farm-3d canvas", { timeout: 60000 });
      await sleep(2500); // let the camera settle and the final frame land
      await page.locator(".board").screenshot({ path: `${OUT}/${lesson}-${season}.png` });
      console.log(`saved ${lesson}-${season}.png`);
    }
  }
  await browser.close();

  await writeFile(`${OUT}/problems.txt`, problems.join("\n") + (problems.length ? "\n" : ""));
  console.log(problems.length ? `${problems.length} browser problem(s) logged` : "no browser errors");
} finally {
  server.kill();
}
