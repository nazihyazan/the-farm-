// Electron entry point: opens the game in a native window. The game has no
// server and no network access; everything runs locally in the renderer.
const { app, BrowserWindow, screen } = require("electron");
const path = require("path");

function createWindow() {
  // Start filling the usable screen area (the space above the taskbar), so the
  // bottom dock and the hint/solution panels are always on screen. Maximizing
  // is applied too, so window managers that ignore the bounds still fit.
  const area = screen.getPrimaryDisplay().workArea;
  const win = new BrowserWindow({
    x: area.x,
    y: area.y,
    width: area.width,
    height: area.height,
    minWidth: 800,
    minHeight: 560,
    title: "Rust Farm",
    backgroundColor: "#1d232b",
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.removeMenu();
  win.once("ready-to-show", () => {
    win.setBounds(area);
    win.maximize();
    win.show();
  });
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
