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

  const problems = [];
  // CHROME_PATH lets the job (or a local run) use a specific Chromium build.
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-webgl"],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(`console: ${m.text()}`);
  });

  // Tell the log whether this browser can draw 3D at all, before any shot.
  await page.goto(BASE, { waitUntil: "load" });
  const webgl = await page.evaluate(() => {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2") || c.getContext("webgl");
    return gl ? `webgl ok (${gl.getParameter(gl.VERSION)})` : "NO WebGL in this browser";
  });
  console.log(webgl);
  problems.push(webgl);

  for (const lesson of MAZES) {
    for (const season of SEASONS) {
      const name = `${lesson}-${season}`;
      try {
        await page.goto(`${BASE}?shot=${lesson}&season=${season}`, { waitUntil: "load" });
        await page.waitForSelector(".farm-3d canvas", { timeout: 60000 });
        await sleep(2500); // let the camera settle and the final frame land
        // Clip the page screenshot to the board. An element screenshot waits for the
        // page to settle, which never happens while the 3D scene keeps animating.
        const box = await page.locator(".board").boundingBox();
        if (!box) throw new Error("board not on the page");
        await page.screenshot({ path: `${OUT}/${name}.png`, clip: box, timeout: 120000 });
        console.log(`saved ${name}.png`);
      } catch (err) {
        // Keep going so the other shots and the diagnostics still get saved.
        problems.push(`render failed for ${name}: ${String(err).split("\n")[0]}`);
        console.log(`FAILED ${name}: ${String(err).split("\n")[0]}`);
        await page.screenshot({ path: `${OUT}/debug-${name}.png` }).catch(() => {});
        const text = await page.evaluate(() => document.body.innerText).catch(() => "(no page text)");
        problems.push(`page text: ${text.slice(0, 300).replace(/\n/g, " | ")}`);
      }
    }
  }
  await browser.close();

  await writeFile(`${OUT}/problems.txt`, problems.join("\n") + (problems.length ? "\n" : ""));
  console.log(problems.length ? `${problems.length} problem(s):\n${problems.join("\n")}` : "no problems");
} finally {
  server.kill();
}
