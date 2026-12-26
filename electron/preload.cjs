// The only bridge between the pages and Electron. In a plain browser
// window.traveller is undefined and the pages fall back to one screen.
const { contextBridge, ipcRenderer } = require("electron");

// The dice (src/shared/rolling.ts): the page waits where it is, in the middle of a rule, for the player's roll
// (electron/dice.cjs). In the terminal as a pop-up too, a frame of the bridge's page, which gets nothing else from here.
contextBridge.exposeInMainWorld("travellerDice", {
  ask: (check) => ipcRenderer.sendSync("roll-dice", check),
  onAsk: (show) => ipcRenderer.on("dice-ask", (_e, check) => show(check)),
  landed: (dice, skip) => ipcRenderer.send("dice-landed", dice, skip),
  size: (height) => ipcRenderer.send("dice-size", height),
  hide: () => ipcRenderer.send("dice-hide"),
});
// Dice out for the other window: this one stands still too, or it would write the game under the rule that is waiting.
ipcRenderer.on("dice-out", () => { ipcRenderer.sendSync("dice-wait"); });

if (window === window.top) contextBridge.exposeInMainWorld("traveller", {
  hasSecondScreen: () => ipcRenderer.invoke("has-second-screen"),
  readUniverse: () => ipcRenderer.invoke("read-universe"),
  openTerminal: (station, anyScreen, hidden) => ipcRenderer.send("open-terminal", station, !!anyScreen, !!hidden),
  closeTerminal: () => ipcRenderer.send("close-terminal"),
  onStation: (callback) => ipcRenderer.on("station", (_e, station) => callback(station)),
  stationShown: (station) => ipcRenderer.send("station-shown", station),
  onShown: (callback) => ipcRenderer.on("terminal-shown", (_e, shown) => callback(!!shown)),
  onLookAt: (callback) => ipcRenderer.on("look-at", (_e, station) => callback(station)),
  // Save and load games as files, through the system's own dialogs: resolves to the file's path (and text), or null if cancelled.
  saveGame: (text, name) => ipcRenderer.invoke("save-game", text, name),
  loadGame: () => ipcRenderer.invoke("load-game"),
  // The crew as Char-Gen files: one where the player picks (its path, or null if cancelled), or all in a folder beside
  // a saved game (the folder's path).
  saveCharacter: (text, name) => ipcRenderer.invoke("save-character", text, name),
  saveCharGen: (gamePath, files) => ipcRenderer.invoke("save-chargen", gamePath, files),
  // A crew member opened in Char-Gen, in a window of the game's; saved there, they come back to onCharGenReturned.
  editInCharGen: (text, key) => ipcRenderer.invoke("edit-in-chargen", text, key),
  onCharGenReturned: (callback) => ipcRenderer.on("chargen-returned", (_e, r) => callback(r)),
  // The ship opened in the Ship Designer the same way; saved there, her design comes back to onShipReturned.
  editInShipDesigner: (text, name) => ipcRenderer.invoke("edit-in-shipdesigner", text, name),
  onShipReturned: (callback) => ipcRenderer.on("ship-returned", (_e, r) => callback(r)),
  // Open PlanetHex or CharGen in the system's browser.
  openApp: (which) => ipcRenderer.send("open-app", which),
  // A later release on GitHub, asked for at start-up (null if none, or offline); its release notes or download opened.
  checkUpdate: () => ipcRenderer.invoke("check-update"),
  openUpdate: (which) => ipcRenderer.send("open-update", which),
});
