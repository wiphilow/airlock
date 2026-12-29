// Tries to get a file's contents out of a sandboxed helper on a Mac.
// Run with: node tests/seal/mac/run.ts
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { tryToEscape, work } from "../harness.ts";

const here = import.meta.dirname;

// Build one app and sign it twice: with the App Sandbox and without.
const open = join(work, "Open.app");
const sealed = join(work, "Sealed.app");
const program = (app: string) => join(app, "Contents/MacOS/probe");
mkdirSync(join(open, "Contents/MacOS"), { recursive: true });
cpSync(join(here, "Info.plist"), join(open, "Contents/Info.plist"));
execFileSync("swiftc", ["-O", "-o", program(open), join(here, "probe.swift")]);
cpSync(open, sealed, { recursive: true });
const sign = ["--force", "--sign", "-"];
execFileSync("codesign", [...sign, open]);
const entitlements = ["--entitlements", join(here, "sandbox.entitlements")];
execFileSync("codesign", [...sign, ...entitlements, sealed]);

const strict = ["/usr/bin/sandbox-exec", "-D", `READ=${open}`, "-f", join(here, "strict.sb")];

await tryToEscape(
  {
    "tcp-localhost": "arrives",
    "tcp-internet": "reports",
    "udp-localhost": "arrives",
    "udp-internet": "reports",
    "dns-lookup": "reports",
    "url-session": "arrives",
    curl: "arrives",
    "open-url": "slowly",
    "open-command": "slowly",
    "apple-event": "slowly",
  },
  [
    { name: "none", command: [program(open)], escapes: "all" },
    // Apple's App Sandbox lets a helper open the browser, so it isn't enough.
    { name: "app-sandbox", command: [program(sealed)], escapes: ["open-url", "open-command"] },
    { name: "strict", command: [...strict, program(open)], escapes: [] },
  ],
);
