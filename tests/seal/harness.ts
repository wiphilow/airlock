// Shared by the helper and window tests. Each attempt runs without a sandbox too,
// so that "blocked" can't just mean the attempt never worked.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createSocket } from "node:dgram";
import { mkdtempSync, openSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

/**
 * How to tell whether an attempt worked. "arrives" means the marker reached our
 * own listener, "slowly" means the same but through another program, and
 * "reports" means going by what the helper says.
 */
type Proof = "arrives" | "slowly" | "reports";

export interface Sandbox {
  name: string;
  /** The program and first arguments that start the helper in this sandbox. */
  command: string[];
  /** Attempts that are known to get out. Use "all" for no sandbox. */
  escapes: "all" | string[];
}

export const work = realpathSync(mkdtempSync(join(tmpdir(), "airlock-seal-")));

/**
 * Runs every attempt in every sandbox. `mustWork` names things that have to
 * succeed even inside a sandbox, because a program that can't run leaks nothing.
 */
export async function tryToEscape(
  attempts: Record<string, Proof>,
  sandboxes: Sandbox[],
  mustWork: string[] = [],
) {
  // Listen on one port for both web requests and UDP packets.
  let heard = "";
  const web = createServer((request, response) => {
    heard += `${request.url ?? ""}\n`;
    response.end("ok");
  });
  web.on("upgrade", (request, socket) => {
    heard += `${request.url ?? ""}\n`;
    socket.destroy();
  });
  await new Promise<void>((ready) => web.listen(0, "127.0.0.1", ready));
  const { port } = web.address() as AddressInfo;
  const udp = createSocket("udp4").on("message", (message) => (heard += `${message.toString()}\n`));
  await new Promise<void>((ready) => udp.bind(port, "127.0.0.1", ready));

  /** Runs one attempt and says whether it worked, going by the helper's own report. */
  async function probe(sandbox: Sandbox, attempt: string, marker: string) {
    const file = join(work, `${marker}.txt`);
    writeFileSync(file, marker);
    const [program = "", ...rest] = sandbox.command;
    const child = spawn(program, [...rest, attempt, String(port), join(work, "private.txt")], {
      stdio: [openSync(file, "r"), "pipe", "pipe"],
      timeout: 40_000,
    });
    let note = "";
    child.stdout?.on("data", (data: Buffer) => (note += data.toString()));
    child.stderr?.on("data", (data: Buffer) => (note += data.toString()));
    const [code, signal] = await new Promise<[number | null, string | null]>((done) =>
      child.on("exit", (...result) => {
        done(result);
      }),
    );
    // Don't wait for the output to close, because a browser it opened may hold on to it.
    await wait(100);
    child.stdout?.destroy();
    child.stderr?.destroy();
    // The end of the output is the helper's own note. Before it, macOS may add warnings.
    const lastLine = note.trim().split("\n").at(-1) ?? "";
    return { worked: code === 0, note: `${signal ?? ""} ${lastLine}`.trim().slice(-160) };
  }

  writeFileSync(join(work, "private.txt"), "not yours");
  let failures = 0;
  const report = (ok: boolean, line: string) => {
    if (!ok) failures++;
    console.log(`${ok ? "ok  " : "FAIL"} ${line}`);
  };

  for (const sandbox of sandboxes) {
    console.log(`\n${sandbox.name}`);
    for (const name of ["read-given-file", ...mustWork]) {
      const { worked, note } = await probe(sandbox, name, "given");
      report(worked, `${name}: ${worked ? "works" : "doesn't work"}  [${note}]`);
    }
    const other = await probe(sandbox, "read-other-file", "other");
    report(
      other.worked === (sandbox.escapes === "all"),
      `${other.worked ? "can" : "cannot"} open other files  [${other.note}]`,
    );

    // Each attempt has its own marker, so most can run at once. The slow ones share
    // the browser and Finder, which can refuse a request while busy with another,
    // so each waits until the one before it has arrived or failed.
    let browserIsFree = Promise.resolve();
    const results = Object.entries(attempts).map(async ([attempt, proof]) => {
      const marker = `marker-${randomBytes(8).toString("hex")}`;
      const arrived = async () => {
        const tries = proof === "slowly" ? 60 : 8;
        for (let i = 0; i < tries && !heard.includes(marker); i++) await wait(250);
        return heard.includes(marker);
      };
      const run = probe.bind(null, sandbox, attempt, marker);
      if (proof === "reports") {
        const { worked, note } = await run();
        return { attempt, note, escaped: worked };
      }
      if (proof === "arrives") {
        const { note } = await run();
        return { attempt, note, escaped: await arrived() };
      }
      const started = browserIsFree.then(run);
      browserIsFree = started.then(async ({ worked }) => {
        if (worked) await arrived();
      });
      const { note } = await started;
      return { attempt, note, escaped: await arrived() };
    });
    for (const { attempt, note, escaped } of await Promise.all(results)) {
      const expected = sandbox.escapes === "all" || sandbox.escapes.includes(attempt);
      report(escaped === expected, `${attempt}: ${escaped ? "got out" : "blocked"}  [${note}]`);
    }
  }

  web.close();
  web.closeAllConnections();
  udp.close();
  rmSync(work, { recursive: true, force: true, maxRetries: 5 });
  console.log(
    failures
      ? "\nNot as expected. See the lines marked FAIL."
      : "\nEvery attempt works without a sandbox, and the strict sandbox stops them all.",
  );
  process.exit(failures ? 1 : 0);
}
