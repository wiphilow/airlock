// Checks that a small local model runs inside the strict sandbox.
// Run with: node tests/seal/mac/model.ts
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tryModel, work } from "../model.ts";

// Node from Homebrew keeps its libraries in Homebrew's folder. The real app ships
// its own copy, so only this test needs to read them.
const profile = join(work, "test.sb");
const homebrew = '(allow file-read* (subpath "/opt/homebrew") (subpath "/usr/local"))';
const strict = readFileSync(join(import.meta.dirname, "strict.sb"), "utf8");
writeFileSync(profile, `${strict}\n${homebrew}\n`);

tryModel([
  { name: "none", command: [], sealed: false },
  {
    name: "strict",
    command: ["sandbox-exec", "-D", `READ=${work}`, "-f", profile],
    sealed: true,
  },
]);
