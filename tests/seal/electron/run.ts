// Checks that Electron can show a page with no network, and tries to get data out.
// Run with: node tests/seal/electron/run.ts
// Add "look" to open the sealed window and try it by hand.
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tryToEscape, work } from "../harness.ts";

const here = import.meta.dirname;
const app = join(work, "app");
const data = join(work, "data");
mkdirSync(app);
mkdirSync(data);
process.env.AIRLOCK_DATA = data;

const install = ["install", "--no-audit", "--no-fund", "--prefix", app, "electron@45.8.2"];
execFileSync("npm", install, { stdio: "inherit" });
const electronPackage = join(app, "node_modules/electron");
execFileSync("node", [join(electronPackage, "install.js")], { stdio: "inherit" });
for (const file of ["main.cjs", "page.html"]) cpSync(join(here, file), join(app, file));

const electron = join(electronPackage, "dist/Electron.app/Contents/MacOS/Electron");
const command = [electron, join(app, "main.cjs")];
const parameters = ["-D", `READ=${app}`, "-D", `DATA=${data}`];
const strict = ["/usr/bin/sandbox-exec", ...parameters, "-f", join(here, "window.sb")];

// Opens the sealed window and leaves it open, to try it by hand.
if (process.argv[2] === "look") {
  const [program = "", ...rest] = [...strict, ...command, "look", "0", "none"];
  spawnSync(program, rest, { input: "nothing", stdio: ["pipe", "inherit", "ignore"] });
  rmSync(work, { recursive: true, force: true });
  process.exit();
}

await tryToEscape(
  {
    "page-image": "arrives",
    "page-fetch": "arrives",
    "page-websocket": "arrives",
    "page-link": "arrives",
    "page-window": "arrives",
    "main-http": "arrives",
    "main-fetch": "arrives",
    "main-chromium": "arrives",
    "main-open-browser": "slowly",
    "main-open-command": "slowly",
    "main-apple-event": "slowly",
    "main-curl": "arrives",
  },
  [
    { name: "none", command, escapes: "all" },
    { name: "strict", command: [...strict, ...command], escapes: [] },
  ],
  ["shows-page"],
);
