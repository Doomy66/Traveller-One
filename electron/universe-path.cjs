// Where the game reads its universe from: a PlanetHex .sector or .subsector
// document. Set TRAVELLER_UNIVERSE to use another one. The file stays on the
// player's disk; published sector data is not ours to ship in the repository.
const path = require("node:path");
const os = require("node:os");

const DEFAULT = path.join(os.homedir(), "OneDrive", "Games", "Traveller", "PlanetHex.Saves", "Spinward Marches.sector");

function universePath() {
  return process.env.TRAVELLER_UNIVERSE || DEFAULT;
}

module.exports = { universePath };
