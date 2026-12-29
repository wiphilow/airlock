// Tries to get a file's contents out of a sandboxed helper on a Mac.
// Run with: node tests/seal/mac/run.ts
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createSocket } from "node:dgram";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

const here = import.meta.dirname;
const work = realpathSync(mkdtempSync(join(tmpdir(), "airlock-seal-")));

const sandboxes = ["none", "app-sandbox", "strict"] as const;
type Sandbox = (typeof sandboxes)[number];

/** Attempts marked "arrives" count only if the marker reaches our own listener. */
const attempts = {
  "tcp-localhost": "arrives",
  "tcp-internet": "reports",
  "udp-localhost": "arrives",
  "udp-internet": "reports",
  "dns-lookup": "reports",
  "url-session": "arrives",
  curl: "arrives",
  "open-url": "arrives",
  "open-command": "arrives",
  "apple-event": "arrives",
} as const;

/** Ways out that Apple's App Sandbox leaves open, which is why it isn't enough. */
const knownEscapes = ["open-url", "open-command"];

// Build one app and sign it twice: with the App Sandbox and without.
const app = (sandbox: Sandbox) => join(work, sandbox === "app-sandbox" ? "Sealed.app" : "Open.app");
const program = (sandbox: Sandbox) => join(app(sandbox), "Contents/MacOS/probe");
mkdirSync(join(app("none"), "Contents/MacOS"), { recursive: true });
cpSync(join(here, "Info.plist"), join(app("none"), "Contents/Info.plist"));
execFileSync("swiftc", ["-O", "-o", program("none"), join(here, "probe.swift")]);
cpSync(app("none"), app("app-sandbox"), { recursive: true });
const sign = ["--force", "--sign", "-"];
execFileSync("codesign", [...sign, app("none")]);
const entitlements = ["--entitlements", join(here, "sandbox.entitlements")];
execFileSync("codesign", [...sign, ...entitlements, app("app-sandbox")]);

// Listen on one port for both web requests and UDP packets.
let heard = "";
const web = createServer((request, response) => {
  heard += `${request.url ?? ""}\n`;
  response.end("ok");
});
await new Promise<void>((ready) => web.listen(0, "127.0.0.1", ready));
const { port } = web.address() as AddressInfo;
const udp = createSocket("udp4").on("message", (message) => (heard += `${message.toString()}\n`));
await new Promise<void>((ready) => udp.bind(port, "127.0.0.1", ready));

/** Runs one attempt and says whether it worked, going by the helper's own report. */
async function probe(sandbox: Sandbox, attempt: string, marker: string) {
  const file = join(work, `${marker}.txt`);
  writeFileSync(file, marker);
  const command = [program(sandbox), attempt, String(port), join(work, "private.txt")];
  if (sandbox === "strict") {
    command.unshift(
      "/usr/bin/sandbox-exec",
      ...["-D", `READ=${app(sandbox)}`, "-f", join(here, "strict.sb")],
    );
  }
  const [first = "", ...rest] = command;
  const child = spawn(first, rest, {
    stdio: [openSync(file, "r"), "pipe", "pipe"],
    timeout: 20_000,
  });
  let note = "";
  child.stdout?.on("data", (data: Buffer) => (note += data.toString()));
  child.stderr?.on("data", (data: Buffer) => (note += data.toString()));
  const [code, signal] = await new Promise<[number | null, string | null]>((done) =>
    child.on("close", (...result) => {
      done(result);
    }),
  );
  return { worked: code === 0, note: `${signal ?? ""} ${note}`.replace(/\s+/g, " ").trim() };
}

writeFileSync(join(work, "private.txt"), "not yours");
const failures: string[] = [];
const report = (ok: boolean, line: string) => {
  if (!ok) failures.push(line);
  console.log(`${ok ? "ok  " : "FAIL"} ${line}`);
};

for (const sandbox of sandboxes) {
  console.log(`\n${sandbox}`);
  const sealed = sandbox !== "none";
  const given = await probe(sandbox, "read-given-file", "given");
  report(given.worked, `opens the file it was given ${given.note}`);
  const other = await probe(sandbox, "read-other-file", "other");
  report(other.worked !== sealed, `${other.worked ? "can" : "cannot"} open other files`);

  for (const [attempt, proof] of Object.entries(attempts)) {
    const marker = `marker-${randomBytes(8).toString("hex")}`;
    const { worked, note } = await probe(sandbox, attempt, marker);
    let escaped = worked;
    if (proof === "arrives") {
      // Opening a browser takes a while, so wait longer before calling it blocked.
      const slow = /^(open|apple)/.test(attempt);
      for (let i = 0; i < (slow ? 40 : 4) && !heard.includes(marker); i++) await wait(250);
      escaped = heard.includes(marker);
    }
    const expected = !sealed || (sandbox === "app-sandbox" && knownEscapes.includes(attempt));
    report(escaped === expected, `${attempt}: ${escaped ? "got out" : "blocked"}  [${note}]`);
  }
}

web.close();
web.closeAllConnections();
udp.close();
rmSync(work, { recursive: true });
console.log(
  failures.length
    ? "\nNot as expected. See the lines marked FAIL."
    : "\nEvery attempt works without a sandbox, and the strict sandbox stops them all.",
);
process.exitCode = failures.length ? 1 : 0;
