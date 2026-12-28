// Electron main process: the bridge on the primary monitor, the terminal on
// the second one if there is one. With one monitor the bridge shows the
// terminal over itself instead (handled in the page).
const { app, BrowserWindow, screen, ipcMain, dialog, shell, net } = require("electron");
const path = require("node:path");
const fs = require("node:fs/promises");
const { universePath } = require("./universe-path.cjs");
const { dice } = require("./dice.cjs");

// The app's data, the save game included (the windows' localStorage), lives in
// %APPDATA%\TravellerOne, whatever the package is called.
app.setName("TravellerOne");
{
  const data = path.join(app.getPath("appData"), "TravellerOne");
  // TRAVELLER_USERDATA=<folder> runs on a save of its own (for measuring and pictures), leaving the player's alone.
  app.setPath("userData", process.env.TRAVELLER_USERDATA || data);
}

// One copy of the game at a time: a second would share the save. Starting it again brings the running one forward
// (its second-instance handler, below). app.quit() only asks, and the rest of this file ran on and opened a bridge
// window for a moment: this one exits at once, and in case anything still runs, opens nothing (`first`).
const first = app.requestSingleInstanceLock();
if (!first) app.exit(0);
app.on("second-instance", () => {
  if (!bridge) return;
  if (bridge.isMinimized()) bridge.restore();
  bridge.focus();
});

// --pilot (or --pilot=<port>): Claude plays the game through the skill shipped beside it (skill/travellerone-pilot,
// docs/design.md "A Claude skill to pilot the release"). It opens Chromium's remote debugging port, by default 9333,
// on this machine only: the skill reads the pages and clicks their buttons through it, as a player would. The port has
// no password, so anything running on this computer can drive the game while it is open; without the flag nothing is
// opened. Given to a second copy, it does nothing: that copy exits, and the one already running has no port.
{
  const arg = process.argv.find((a) => a === "--pilot" || a.startsWith("--pilot="));
  if (arg) {
    const asked = Number(arg.slice("--pilot=".length));
    const port = Number.isInteger(asked) && asked >= 1024 && asked <= 65535 ? asked : 9333;
    app.commandLine.appendSwitch("remote-debugging-port", String(port));
    app.commandLine.appendSwitch("remote-debugging-address", "127.0.0.1");
  }
}

// Laptops with an NVIDIA GPU and an Intel iGPU otherwise often render on the iGPU.
app.commandLine.appendSwitch("force_high_performance_gpu");

// TRAVELLER_UNCAPPED=1 lifts the 60 fps cap to measure how much headroom the GPU has.
if (process.env.TRAVELLER_UNCAPPED) {
  app.commandLine.appendSwitch("disable-frame-rate-limit");
  app.commandLine.appendSwitch("disable-gpu-vsync");
}

const DEV_URL = process.env.VITE_DEV_URL;
const preload = path.join(__dirname, "preload.cjs");
// The preload in the pop-up terminal's frame too, for its dice (preload.cjs). Not throttled in the background: a window reloaded while covered or minimised still finishes loading.
const webPreferences = { preload, contextIsolation: true, sandbox: true, backgroundThrottling: false, nodeIntegrationInSubFrames: true };
const icon = path.join(__dirname, "icon.ico");

/** @type {BrowserWindow | null} */ let bridge = null;
/** @type {BrowserWindow | null} */ let terminal = null;
/**
 * The terminal runs the game's rules (encounters, upkeep, arrivals: terminal/main.ts), so closing its window only hides
 * it: the rules go on while the bridge is watched (the review, 15 December 2026). It closes for good when the game
 * quits, or when the settings put the terminal over the bridge instead (close-terminal).
 */
let quitting = false;
/** The dice window: a skill check rolled by the player. */
const table = dice({ load, options: { icon, webPreferences }, games: () => [bridge, terminal] });
app.on("before-quit", () => { quitting = true; });

function load(win, page, query = {}) {
  if (DEV_URL) {
    const url = new URL(page, DEV_URL);
    for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
    win.loadURL(url.href);
  } else win.loadFile(path.join(__dirname, "..", "dist", page), { query });
}

/** The first display that isn't the primary one, if there is one now. */
function secondDisplay() {
  const primary = screen.getPrimaryDisplay();
  return screen.getAllDisplays().find((d) => d.id !== primary.id);
}

/** Open the terminal window on a monitor, optionally at a station; on the bridge's own monitor, a window beside it rather than over it all. */
function openTerminalWindow(display, station, hidden = false) {
  const own = display.id === screen.getPrimaryDisplay().id;
  const win = makeWindow(display, "terminal.html", "TravellerOne - Terminal", station ? { station } : {}, !own, !hidden);
  terminal = win;
  if (DEV_URL) win.webContents.on("console-message", (e) => { const m = String(e.message); if (m.startsWith("[dbg]") || e.level === "error") console.log(`terminal: ${m}`); });
  win.on("close", (e) => { if (!quitting) { e.preventDefault(); win.hide(); } });
  // Out of sight, it draws nothing (terminal/shell.ts setAsleep); told again after a reload of its own.
  const tell = () => { if (!win.isDestroyed()) win.webContents.send("terminal-shown", win.isVisible()); };
  win.on("show", tell);
  win.on("hide", tell);
  win.webContents.on("did-finish-load", tell);
  win.on("closed", () => { if (terminal === win) terminal = null; });
}

function makeWindow(display, page, title, query, maximize = true, show = true) {
  const a = display.workArea;
  const width = maximize ? a.width : Math.min(1280, a.width), height = maximize ? a.height : Math.min(820, a.height);
  const win = new BrowserWindow({
    x: a.x + Math.round((a.width - width) / 2), y: a.y + Math.round((a.height - height) / 2), width, height, title, show,
    backgroundColor: "#000000",
    // The game's icon (public/icon.svg, made into a .ico): the title bar and the taskbar.
    icon,
    autoHideMenuBar: true,
    webPreferences,
  });
  win.setMenu(null);
  // A link out (the About screen's): to the system's browser, not a new window of the game.
  win.webContents.setWindowOpenHandler(({ url: to }) => {
    if (/^https?:\/\//.test(to)) void shell.openExternal(to);
    return { action: "deny" };
  });
  // Opened hidden (the terminal, its rules running behind the bridge): maximised when first shown.
  if (maximize) { if (show) win.maximize(); else win.once("show", () => win.maximize()); }
  win.webContents.on("before-input-event", (_e, input) => {
    if (input.type === "keyDown" && input.key === "F11") win.setFullScreen(!win.isFullScreen());
    if (input.type === "keyDown" && input.key === "F12") win.webContents.toggleDevTools();
    // Reload: F5 or Ctrl+R (the menu that would give them is hidden); with Shift, past the cache too.
    if (input.type === "keyDown" && (input.key === "F5" || (input.control && input.key.toLowerCase() === "r"))) {
      if (input.shift) win.webContents.reloadIgnoringCache(); else win.webContents.reload();
    }
  });
  load(win, page, query);
  return win;
}

app.whenReady().then(() => {
  if (!first) return;
  bridge = makeWindow(screen.getPrimaryDisplay(), "index.html", "TravellerOne - Bridge");
  // The bridge opens the terminal window on a second monitor itself, if the settings want one there.

  // Changes not saved back in Char-Gen or the Ship Designer: asked about while there is still a game to stay for.
  bridge.on("close", (e) => {
    // Dice out: the game rolls them, as a page waiting for them can't close.
    table.settle();
    const win = Object.values(sisters).map((x) => x.win).find((w) => w && !w.isDestroyed());
    if (!win) return;
    e.preventDefault();
    leaving = true;
    win.close();
  });
  bridge.on("closed", () => { bridge = null; quitting = true; table.end(); terminal?.close(); app.quit(); });
  // TRAVELLER_ONTOP=1 keeps the bridge in front while measuring: a covered window reports a false frame rate.
  if (process.env.TRAVELLER_ONTOP) bridge.setAlwaysOnTop(true);
  // Developing: the bridge's frame-rate reports ("[perf] ...") printed where the dev server runs.
  if (DEV_URL) {
    bridge.webContents.on("console-message", (e) => { const m = String(e.message); if (process.env.TRAVELLER_LOGALL || m.startsWith("[perf]") || m.startsWith("[dbg]") || e.level === "error") console.log(`bridge: ${m}`); });
  }

  // Test hook: TRAVELLER_CAPTURE=<folder> saves screenshots of both windows
  // after TRAVELLER_CAPTURE_DELAY seconds, runs TRAVELLER_EVAL in the bridge
  // first if set, then quits.
  const out = process.env.TRAVELLER_CAPTURE;
  if (out) {
    const { mkdirSync, writeFileSync } = require("node:fs");
    const delay = Number(process.env.TRAVELLER_CAPTURE_DELAY ?? 12) * 1000;
    const log = [];
    bridge.webContents.on("console-message", (e) => log.push(`[${e.level}] ${e.message}`));
    bridge.webContents.on("render-process-gone", (_e, d) => log.push(`[gone] ${JSON.stringify(d)}`));
    setTimeout(async () => {
      mkdirSync(out, { recursive: true });
      try {
        if (process.env.TRAVELLER_EVAL) await bridge.webContents.executeJavaScript(process.env.TRAVELLER_EVAL);
      } catch (err) {
        log.push(`[eval failed] ${err}`);
      }
      await new Promise((r) => setTimeout(r, 1500));
      writeFileSync(path.join(out, "bridge.png"), (await bridge.webContents.capturePage()).toPNG());
      if (terminal) writeFileSync(path.join(out, "terminal.png"), (await terminal.webContents.capturePage()).toPNG());
      const hud = await bridge.webContents.executeJavaScript("document.getElementById('hud')?.textContent ?? ''");
      writeFileSync(path.join(out, "hud.txt"), hud);
      writeFileSync(path.join(out, "console.txt"), log.join("\n"));
      app.quit();
    }, delay);
  }
});

// The PlanetHex document the game is played in; null where the file isn't there (a first run fetches the sector).
// Installed, only TRAVELLER_UNIVERSE names one: the developer's default path (universe-path.cjs) is for npm run dev,
// so a player always gets the first run's choice of sector.
ipcMain.handle("read-universe", async () => {
  if (app.isPackaged && !process.env.TRAVELLER_UNIVERSE) return null;
  const file = universePath();
  try {
    return { path: file, text: await fs.readFile(file, "utf8") };
  } catch (err) {
    if (err && err.code === "ENOENT") return null;
    throw err;
  }
});

ipcMain.handle("has-second-screen", () => secondDisplay() !== undefined);

// The sister apps, opened in the player's own browser (where their file pickers work): only these, by name.
const APPS = { planethex: "https://doomy66.github.io/PlanetHex/", chargen: "https://doomy66.github.io/Traveller-Char-Gen/", shipdesign: "https://doomy66.github.io/Traveller-Ship-Design/" };
ipcMain.on("open-app", (_e, which) => { if (Object.hasOwn(APPS, which)) void shell.openExternal(APPS[which]); });

// A later release (Settings, Updates): GitHub asked once at start-up for its latest release of the game. Installed or
// run from source, the version here is package.json's; TRAVELLER_UPDATE_TEST=<version> asks from source too, as if
// this were that version. The links opened are made here, from the release's number, never taken from the reply.
const RELEASES = "https://github.com/Doomy66/Traveller-One/releases";
/** @type {{ notes: string, download: string } | null} */ let update = null;
const newer = (a, b) => {
  const x = a.split(".").map(Number), y = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
};
ipcMain.handle("check-update", async () => {
  const test = process.env.TRAVELLER_UPDATE_TEST;
  if (!app.isPackaged && !test) return null;
  const current = test && /^\d+\.\d+\.\d+$/.test(test) ? test : app.getVersion();
  try {
    const r = await net.fetch("https://api.github.com/repos/Doomy66/Traveller-One/releases/latest",
      { headers: { Accept: "application/vnd.github+json", "User-Agent": "TravellerOne" }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) return null;
    const rel = await r.json();
    const version = String(rel.tag_name ?? "").replace(/^v/, "");
    if (!/^\d+\.\d+\.\d+$/.test(version) || !newer(version, current)) return null;
    // The portable .exe (electron-builder sets PORTABLE_EXECUTABLE_FILE) is replaced by the new one; installed, the installer.
    const portable = !!process.env.PORTABLE_EXECUTABLE_FILE;
    const file = `TravellerOne-${portable ? "Portable" : "Setup"}-${version}.exe`;
    const notes = `${RELEASES}/tag/v${version}`;
    const has = Array.isArray(rel.assets) && rel.assets.some((a) => a && a.name === file);
    update = { notes, download: has ? `${RELEASES}/download/v${version}/${file}` : notes };
    return { version, current, portable };
  } catch {
    // Offline, GitHub slow or refusing: nothing to say.
    return null;
  }
});
ipcMain.on("open-update", (_e, which) => { if (update && (which === "notes" || which === "download")) void shell.openExternal(update[which]); });

// Saved games: files the player keeps, in Documents\TravellerOne unless they choose elsewhere.
const savesFolder = () => path.join(app.getPath("documents"), "TravellerOne");
const SAVE_FILTERS = [{ name: "TravellerOne saved game", extensions: ["travellerone"] }, { name: "All files", extensions: ["*"] }];
ipcMain.handle("save-game", async (e, text, name) => {
  await fs.mkdir(savesFolder(), { recursive: true });
  const win = BrowserWindow.fromWebContents(e.sender);
  const r = await dialog.showSaveDialog(win, { title: "Save game", defaultPath: path.join(savesFolder(), name), filters: SAVE_FILTERS });
  if (r.canceled || !r.filePath) return null;
  await fs.writeFile(r.filePath, text, "utf8");
  return r.filePath;
});
ipcMain.handle("load-game", async (e) => {
  await fs.mkdir(savesFolder(), { recursive: true });
  const win = BrowserWindow.fromWebContents(e.sender);
  const r = await dialog.showOpenDialog(win, { title: "Load game", defaultPath: savesFolder(), filters: SAVE_FILTERS, properties: ["openFile"] });
  if (r.canceled || !r.filePaths[0]) return null;
  return { path: r.filePaths[0], text: await fs.readFile(r.filePaths[0], "utf8") };
});

// The crew as Traveller-Char-Gen files (.traveller): one, where the player picks, or all beside a saved game.
const CHAR_FILTERS = [{ name: "Traveller-Char-Gen character", extensions: ["traveller"] }, { name: "All files", extensions: ["*"] }];
/** A file name the page sent: no folders in it, and a .traveller one. */
const charFile = (name) => {
  const base = path.basename(String(name));
  if (!/\.traveller$/i.test(base) || base !== String(name)) throw new Error(`Not a character file name: ${name}`);
  return base;
};
ipcMain.handle("save-character", async (e, text, name) => {
  await fs.mkdir(savesFolder(), { recursive: true });
  const win = BrowserWindow.fromWebContents(e.sender);
  const r = await dialog.showSaveDialog(win, { title: "Save as a Char-Gen character", defaultPath: path.join(savesFolder(), charFile(name)), filters: CHAR_FILTERS });
  if (r.canceled || !r.filePath) return null;
  await fs.writeFile(r.filePath, text, "utf8");
  return r.filePath;
});
// A crew member edited in Char-Gen and brought back (the user's, 12 December 2026), and the ship in the Ship Designer
// (22 December 2026): the published site, in a window of our own with its own storage. What is saved there as a file of
// its kind lands in a temp folder instead of asking where, and goes back to the window that sent it. Other downloads
// ask as usual.
const SISTERS = {
  chargen: { title: "Char-Gen - TravellerOne", width: 1300, file: /\.traveller$/i, returned: "chargen-returned" },
  shipdesign: { title: "Ship Designer - TravellerOne", width: 1500, file: /\.ship$/i, returned: "ship-returned" },
};
/** Each one's window, and who its work goes back to: the page that sent it, and what it is there. */
/** @type {Record<string, { win: BrowserWindow | null, back: { to: Electron.WebContents, key: string } | null, watched: boolean }>} */
const sisters = { chargen: { win: null, back: null, watched: false }, shipdesign: { win: null, back: null, watched: false } };
const sisterTemp = (which) => path.join(app.getPath("temp"), `TravellerOne-${which}`);
/** The bridge is waiting for the sister apps' windows to close before it does. */
let leaving = false;
/** The sister app's window, loaded afresh, for the page `to` to send work to; null if the player keeps what is open there. */
async function sisterWindow(which, to, key) {
  const { title, width, file, returned } = SISTERS[which], it = sisters[which];
  await fs.mkdir(sisterTemp(which), { recursive: true });
  if (!it.win || it.win.isDestroyed()) {
    const win = it.win = new BrowserWindow({
      width, height: 900, title, backgroundColor: "#000000", icon,
      autoHideMenuBar: true, webPreferences: { partition: `persist:${which}`, contextIsolation: true, sandbox: true },
    });
    win.setMenu(null);
    win.webContents.setWindowOpenHandler(({ url: link }) => {
      if (/^https?:\/\//.test(link)) void shell.openExternal(link);
      return { action: "deny" };
    });
    // Changes not saved there: the page asks to stay, which in this window would only leave its close button dead.
    win.webContents.on("will-prevent-unload", (e) => {
      const go = dialog.showMessageBoxSync(win, { type: "question", title, message: "There are changes here that haven't been saved back to TravellerOne.", detail: "Stay, and press Save there to send them back.",
        buttons: ["Lose them", "Stay"], defaultId: 1, cancelId: 1 });
      if (go === 0) e.preventDefault(); else leaving = false;
    });
    win.on("closed", () => { it.win = null; it.back = null; if (leaving) bridge?.close(); });
  }
  const win = it.win;
  if (!it.watched) {
    it.watched = true;
    win.webContents.session.on("will-download", (_e, item) => {
      const name = path.basename(item.getFilename()), back = it.back;
      if (!back || !file.test(name)) return;
      const at = path.join(sisterTemp(which), `${Date.now()}-${name}`);
      item.setSavePath(at);
      item.once("done", async (_d, state) => {
        if (state !== "completed") return;
        try {
          const text = await fs.readFile(at, "utf8");
          if (!back.to.isDestroyed()) back.to.send(returned, { key: back.key, text });
          if (which === "chargen" && it.win && !it.win.isDestroyed()) await it.win.webContents.executeJavaScript(`window.savedBack?.(${JSON.stringify(text)}); true`);
        } catch (err) { console.error(`${title}, return:`, err); }
        await fs.rm(at, { force: true });
      });
    });
  }
  try { await win.loadURL(APPS[which]); } catch (err) {
    // The player chose to stay with what is open there.
    if (/ERR_ABORTED/.test(String(err)) && win.webContents.getURL().startsWith(APPS[which])) { showSister(win); return null; }
    throw err;
  }
  it.back = { to, key };
  return win;
}
function showSister(win) {
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}
// The character goes in as Char-Gen's stored session, and its Resume button opens it.
const CHARGEN_STORE = "traveller-char-gen.session";
// Char-Gen keeps what is done to a character as it is done, but doesn't ask before its page goes. This does (the user's,
// 27 December 2026): it asks to stay while what is kept isn't what last went to or came from the game. Runs in its page.
function watchUnsaved(store) {
  const now = (text) => { try { const { setup, transcript, post, traveller } = JSON.parse(text); return JSON.stringify([setup, transcript, post, traveller]); } catch { return ""; } };
  let sent = now(localStorage.getItem(store));
  window.savedBack = (text) => { sent = now(text); };
  window.addEventListener("beforeunload", (e) => { if (now(localStorage.getItem(store)) !== sent) e.preventDefault(); });
}
ipcMain.handle("edit-in-chargen", async (e, text, key) => {
  JSON.parse(text);
  const win = await sisterWindow("chargen", e.sender, String(key));
  if (!win) return false;
  await win.webContents.executeJavaScript(`localStorage.setItem(${JSON.stringify(CHARGEN_STORE)}, ${JSON.stringify(text)}); true`);
  await win.loadURL(APPS.chargen);
  // Its Resume button, once the landing page has drawn it (up to 5 seconds).
  await win.webContents.executeJavaScript(`new Promise((done) => { let n = 0; const go = () => { const b = document.getElementById("landing-resume"); if (b) { b.click(); done(true); } else if (++n > 50) done(false); else setTimeout(go, 100); }; go(); })`);
  await win.webContents.executeJavaScript(`(${watchUnsaved})(${JSON.stringify(CHARGEN_STORE)}); true`);
  showSister(win);
  return true;
});
// The ship goes in as the file its Open button picks: a stand-in, whose Save comes back here as a download. Its other
// buttons are as ever: Open again, or Save as, picks a real file.
function shipHandover(text, shown, file) {
  const real = window.showOpenFilePicker;
  window.showOpenFilePicker = async () => {
    window.showOpenFilePicker = real;
    return [{
      name: shown,
      getFile: async () => new File([text], file, { type: "application/json" }),
      createWritable: async () => {
        let out = "";
        return {
          write: async (part) => { out += part; },
          close: async () => {
            const a = document.createElement("a");
            a.href = URL.createObjectURL(new Blob([out], { type: "application/json" }));
            a.download = file;
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 60000);
          },
        };
      },
    }];
  };
  return new Promise((done) => {
    let n = 0;
    const go = () => {
      const b = document.getElementById("landing-open");
      if (b) { b.click(); done(true); } else if (++n > 50) done(false); else setTimeout(go, 100);
    };
    go();
  });
}
ipcMain.handle("edit-in-shipdesigner", async (e, text, name) => {
  JSON.parse(text);
  const win = await sisterWindow("shipdesign", e.sender, text);
  if (!win) return false;
  const file = `${String(name).replace(/[^A-Za-z0-9 _-]/g, "").trim() || "ship"}.ship`;
  const opened = await win.webContents.executeJavaScript(`(${shipHandover})(${[text, `${name}: Save sends her back to TravellerOne`, file].map((x) => JSON.stringify(x)).join(", ")})`);
  showSister(win);
  if (!opened) throw new Error("the Ship Designer's page had no Open button.");
  return true;
});

// Beside a saved game "X.travellerone", the folder "X.chargen" (the user's, 12 December 2026). Saving over a game
// saves over its characters too: .traveller files already in the folder go first, so no one who has since left stays.
ipcMain.handle("save-chargen", async (_e, gamePath, files) => {
  const folder = path.join(path.dirname(gamePath), `${path.basename(gamePath, path.extname(gamePath))}.chargen`);
  await fs.mkdir(folder, { recursive: true });
  for (const f of await fs.readdir(folder)) if (/\.traveller$/i.test(f)) await fs.rm(path.join(folder, f));
  for (const f of files) await fs.writeFile(path.join(folder, charFile(f.name)), f.text, "utf8");
  return folder;
});

// Open a station on the second monitor. If the player closed the terminal
// window, open it again there; with one monitor the bridge shows it instead.
// `hidden`: opened out of sight, for its rules to run (the bridge at start, the terminal set to its own window on one
// monitor); shown when a station is chosen.
ipcMain.on("open-terminal", (_e, station, anyScreen, hidden) => {
  if (terminal) {
    if (station) terminal.webContents.send("station", station);
    if (!hidden) { terminal.show(); terminal.focus(); }
    return;
  }
  const second = secondDisplay();
  if (second) openTerminalWindow(second, station, !!hidden);
  else if (anyScreen) openTerminalWindow(screen.getPrimaryDisplay(), station, !!hidden);
  else if (station) bridge?.webContents.send("station", station);
});

// The settings want the terminal as a pop-up over the bridge: no window (the bridge's pop-up runs the rules now).
ipcMain.on("close-terminal", () => { terminal?.destroy(); terminal = null; });

// The terminal changed station from its own tabs or keys: turn the bridge view to that console.
ipcMain.on("station-shown", (_e, station) => {
  bridge?.webContents.send("look-at", station);
});

app.on("window-all-closed", () => app.quit());
