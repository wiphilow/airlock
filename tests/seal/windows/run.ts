// Tries to get a file's contents out of a sandboxed helper on Windows.
// Run with: node tests/seal/windows/run.ts
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { tryToEscape, work } from "../harness.ts";

const here = import.meta.dirname;

// Every copy of Windows comes with this compiler.
const windows = process.env.SystemRoot ?? "C:\\Windows";
const compiler = join(windows, "Microsoft.NET/Framework64/v4.0.30319/csc.exe");
const app = join(work, "app");
mkdirSync(app);
const build = (name: string, folder: string) => {
  const out = join(folder, `${name}.exe`);
  execFileSync(compiler, ["/nologo", `/out:${out}`, join(here, `${name}.cs`)], {
    stdio: "inherit",
  });
  return out;
};
const sandbox = build("sandbox", work);
const probe = build("probe", app);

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
    { name: "appcontainer", command: [sandbox, "appcontainer", app, probe], escapes: [] },
    { name: "strict", command: [sandbox, "strict", app, probe], escapes: [] },
  ],
);
