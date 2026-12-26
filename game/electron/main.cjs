// Electron entry point: opens the game in a native window. The game has no
// server and no network access; everything runs locally in the renderer.
const { app, BrowserWindow, screen } = require("electron");
const path = require("path");

function createWindow() {
  // Fit the window to the screen, so small laptops can see the whole dashboard.
  const area = screen.getPrimaryDisplay().workAreaSize;
  const width = Math.min(1280, area.width - 40);
  const height = Math.min(820, area.height - 60);
  const win = new BrowserWindow({
    width,
    height,
    minWidth: 960,
    minHeight: 640,
    title: "Rust Farm",
    backgroundColor: "#1d232b",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.removeMenu();
  win.loadFile(path.join(__dirname, "..", "dist", "index.html"));
}

app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
