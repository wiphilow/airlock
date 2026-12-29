// Tries to get a file's contents out of a sandboxed helper on Windows.
// Run with: node tests/seal/windows/run.ts
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { tryToEscape, work } from "../harness.ts";
import { compile } from "./compile.ts";

const app = join(work, "app");
mkdirSync(app);
const sandbox = compile("sandbox", work);
const probe = compile("probe", app);

await tryToEscape(
  {
    "tcp-localhost": "arrives",
    "tcp-internet": "reports",
    "udp-localhost": "arrives",
    "udp-internet": "reports",
    "dns-lookup": "reports",
    "web-request": "arrives",
    curl: "arrives",
    "open-url": "slowly",
    "launch-uri": "slowly",
    "shell-com": "slowly",
    "background-download": "slowly",
    "start-command": "slowly",
    explorer: "slowly",
    "scheduled-task": "slowly",
    wmi: "slowly",
  },
  [
    { name: "none", command: [probe], escapes: "all" },
    { name: "appcontainer", command: [sandbox, "appcontainer", "8", app, probe], escapes: [] },
    { name: "strict", command: [sandbox, "strict", "8", app, probe], escapes: [] },
  ],
);
