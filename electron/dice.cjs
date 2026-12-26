// The dice window (src/dice): a skill check's dice, rolled by the player. The page that asks waits for the answer in
// the middle of a rule (ipcRenderer.sendSync), so the other game window is held too: it would write the game under it.
const { BrowserWindow, ipcMain } = require("electron");

/** The last result stays up this long before the next check takes its place, ms. */
const SEEN_MS = 1200;
/** The other window is let go once no more dice have been asked for in this long, ms. */
const FREE_MS = 300;

/**
 * `load(win, page)` opens one of the game's pages in a window; `options` are a window's (icon, webPreferences);
 * `games()` are the game's own windows.
 */
exports.dice = ({ load, options, games }) => {
  /** @type {BrowserWindow | null} */ let win = null;
  let ready = null, cur = null, landedAt = 0, moved = false, ending = false, timer = null, freeing = null;
  const queue = [], held = [];
  const alive = (w) => !!w && !w.isDestroyed();
  const owner = (e) => { const w = BrowserWindow.fromWebContents(e.sender); return alive(w) && w.isVisible() ? w : games().find((x) => alive(x) && x.isVisible()); };

  function open() {
    win = new BrowserWindow({ ...options, width: 400, height: 480, useContentSize: true, show: false, frame: false, resizable: false, minimizable: false, maximizable: false, skipTaskbar: true, title: "TravellerOne - Dice", backgroundColor: "#050c15" });
    win.setMenu(null);
    ready = new Promise((ok) => win.webContents.once("did-finish-load", ok));
    // A page that won't load, or falls over, mustn't leave the game waiting.
    win.webContents.on("did-fail-load", settle);
    win.webContents.on("render-process-gone", () => { settle(); win?.destroy(); });
    win.on("will-move", () => { moved = true; });
    win.on("close", (e) => { if (!ending) { e.preventDefault(); settle(); win.hide(); } });
    win.on("closed", () => { win = null; moved = false; settle(); });
    load(win, "dice.html");
  }

  /** The next check waiting, once the last one's result has been up long enough to read. */
  async function next() {
    clearTimeout(timer);
    if (cur || !queue.length) return;
    const wait = landedAt + SEEN_MS - Date.now();
    if (wait > 0 && alive(win) && win.isVisible()) { timer = setTimeout(next, wait); return; }
    const mine = cur = queue.shift();
    clearTimeout(freeing);
    for (const w of games()) if (alive(w) && w.webContents !== mine.e.sender) w.webContents.send("dice-out");
    if (!alive(win)) open();
    await ready;
    if (cur !== mine || !alive(win)) return;
    const by = owner(mine.e);
    if (by) win.setParentWindow(by);
    win.webContents.send("dice-ask", mine.ask);
  }

  function answer(value) {
    const { e } = cur;
    cur = null; landedAt = Date.now();
    if (!e.sender.isDestroyed()) e.returnValue = value;
    clearTimeout(freeing);
    freeing = setTimeout(() => { if (!cur && !queue.length) letGo(); }, FREE_MS);
    void next();
  }
  function letGo() { for (const e of held.splice(0)) if (!e.sender.isDestroyed()) e.returnValue = true; }
  /** Nobody to roll them (a window closing): every check waiting is rolled by the game. */
  function settle() {
    if (cur) queue.unshift(cur);
    cur = null;
    for (const { e } of queue.splice(0)) if (!e.sender.isDestroyed()) e.returnValue = null;
    letGo();
  }

  ipcMain.on("roll-dice", (e, ask) => { if (ending) { e.returnValue = null; return; } queue.push({ e, ask }); void next(); });
  ipcMain.on("dice-wait", (e) => { if (cur || queue.length) held.push(e); else e.returnValue = true; });
  // The page has drawn the check: sized to it and shown, over the middle of the window that asked until it is moved.
  ipcMain.on("dice-size", (_e, height) => {
    if (!alive(win)) return;
    win.setContentSize(400, Math.max(200, Math.min(900, Math.round(height))));
    const by = win.getParentWindow();
    if (!moved && by) { const b = by.getBounds(), [w, h] = win.getSize(); win.setPosition(Math.round(b.x + (b.width - w) / 2), Math.round(b.y + (b.height - h) / 2)); }
    win.show(); win.focus();
  });
  ipcMain.on("dice-landed", (_e, roll, skip) => {
    if (!cur) return;
    const { e } = cur;
    answer({ dice: roll, skip: !!skip });
    // The keys back to the game, where the page doesn't have another check to roll.
    if (!queue.length && alive(win) && !win.webContents.isDevToolsOpened()) owner(e)?.focus();
  });
  ipcMain.on("dice-hide", () => { if (alive(win) && !cur) win.hide(); });

  return { settle, end() { ending = true; settle(); if (alive(win)) win.destroy(); } };
};
