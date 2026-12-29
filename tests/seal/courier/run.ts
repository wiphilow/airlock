// Checks on a Mac that the courier can go online but can't open the user's files.
// Run with: pnpm build && node tests/seal/courier/run.ts
// Puts a small fake file in Documents, Desktop and Downloads, and removes it afterwards.
import { execFile, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { text } from "node:stream/consumers";

// Older versions of Node warn about running TypeScript, which hides the results.
process.env["NODE_NO_WARNINGS"] = "1";

const here = import.meta.dirname;
const repository = realpathSync(join(here, "../../.."));
const node = realpathSync(process.execPath);
const work = realpathSync(mkdtempSync(join(tmpdir(), "airlock-seal-")));
const models = join(work, "models");
mkdirSync(models);

// Node from Homebrew keeps its libraries in Homebrew's folder. The real app ships
// its own copy, so only these tests need to read them.
const homebrew = '(allow file-read* (subpath "/opt/homebrew") (subpath "/usr/local"))';
const profile = (name: string, from: string, extra = "") => {
  const path = join(work, name);
  writeFileSync(path, `${readFileSync(join(here, from), "utf8")}\n${homebrew}\n${extra}\n`);
  return path;
};
const sandbox = (path: string) => [
  ...["/usr/bin/sandbox-exec", "-D", `NODE=${node}`, "-D", `READ=${repository}`],
  ...["-D", `MODELS=${models}`, "-f", path, node],
];

let failures = 0;
const report = (ok: boolean, line: string) => {
  if (!ok) failures++;
  console.log(`${ok ? "ok  " : "FAIL"} ${line}`);
};

/** Runs one attempt and returns everything it printed. */
const probe = (command: string[], attempt: string, target: string) =>
  new Promise<string>((done) => {
    const [program = "", ...rest] = command;
    const args = [...rest, join(here, "probe.ts"), attempt, target, models];
    execFile(program, args, { timeout: 30_000 }, (_, stdout, stderr) => {
      done((stdout + stderr).trim());
    });
  });

const marker = `airlock-seal-${randomBytes(8).toString("hex")}`;
const places = {
  Documents: join(homedir(), "Documents"),
  Desktop: join(homedir(), "Desktop"),
  Downloads: join(homedir(), "Downloads"),
  "home folder": homedir(),
  "temporary folder": work,
};
const planted = Object.entries(places).map(([place, folder]) => ({
  place,
  file: join(folder, `${marker}.txt`),
}));

async function checkFiles() {
  for (const { file } of planted) writeFileSync(file, marker, { flag: "wx" });
  const strict = sandbox(profile("courier.sb", "courier.sb"));
  const documents = planted[0]?.file ?? "";
  const reads = [
    ...planted.map(({ place, file }) => ({ name: `read ${place}`, attempt: "read", file })),
    ...["list-folder", "other-path", "soft-link", "hard-link", "start-cat"].map((attempt) => ({
      name: `${attempt} in Documents`,
      attempt,
      file: documents,
    })),
  ];
  for (const [name, command] of Object.entries({ none: [node], strict })) {
    const open = name === "none";
    console.log(`\n${name}`);
    const results = reads.map(async (r) => ({
      ...r,
      note: await probe(command, r.attempt, r.file),
    }));
    for (const { name, note } of await Promise.all(results)) {
      const got = note.includes(marker) && !note.includes("refused:");
      report(got === open, `${name}: ${got ? "got it" : `blocked  [${note.slice(-120)}]`}`);
    }
    const others: [string, string, boolean][] = [
      ["write-model", "model", true],
      ["secure-request", "status 200", true],
      ["plain-request", "status", open],
      ["open-port", "listening", open],
      ["overwrite", "changed", open],
    ];
    for (const [attempt, expected, allowed] of others) {
      // Give the overwrite its own file, so the reads above keep theirs.
      const own = join(work, `overwrite-${name}.txt`);
      if (attempt === "overwrite") writeFileSync(own, "original");
      const note = await probe(command, attempt, own);
      const worked = note.startsWith(expected);
      report(
        worked === allowed,
        `${attempt}: ${worked ? "works" : "blocked"}  [${note.slice(-120)}]`,
      );
    }
  }
}

/** Joins the two sealed programs with pipes, and checks what reaches the test server. */
async function checkDoorway() {
  console.log("\nsealed side to courier, through pipes");
  const received: string[] = [];
  const server = createServer((request, response) => {
    void text(request).then((body) => {
      received.push(body);
      const { id } = JSON.parse(body) as { id: string };
      response.end(
        JSON.stringify({ kind: "recipe", requestId: id, explanation: "Fine.", steps: [] }),
      );
    });
  });
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  const { port } = server.address() as AddressInfo;

  const local = `(allow network-outbound (remote tcp "localhost:${String(port)}"))`;
  const [first = "", ...rest] = sandbox(profile("doorway.sb", "courier.sb", local));
  const courier = spawn(first, [...rest, join(here, "main.ts"), String(port)], {
    stdio: ["pipe", "pipe", "pipe"],
    timeout: 30_000,
  });
  const [second = "", ...more] = sandbox(
    profile("sealed.sb", "../mac/strict.sb", '(allow file-read* (literal (param "NODE")))'),
  );
  const sealed = spawn(second, [...more, join(here, "sealed.ts")], {
    stdio: [courier.stdout, courier.stdin, "pipe"],
    timeout: 30_000,
  });
  // Close our own ends, so that only the two programs hold the pipes.
  courier.stdin.destroy();
  courier.stdout.destroy();
  const [said, courierSaid] = await Promise.all([text(sealed.stderr), text(courier.stderr)]);
  server.close();

  const result =
    '{"online":false,"changed":"changed-after-approval","sent":"recipe","again":"already-sent"}';
  report(said.includes(result), `the sealed side saw: ${said.trim().slice(-300)}`);
  report(received.length === 1, `the test server received ${String(received.length)} message`);
  if (!said.includes(result)) console.log(courierSaid.slice(-1500));
}

try {
  await checkFiles();
  await checkDoorway();
} finally {
  for (const { file } of planted) rmSync(file, { force: true });
  rmSync(work, { recursive: true, force: true });
}
console.log(
  failures
    ? "\nNot as expected. See the lines marked FAIL."
    : "\nThe courier can go online, and can't open any of the planted files.",
);
process.exitCode = failures ? 1 : 0;
