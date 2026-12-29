// Checks that a small local model runs inside the strict sandbox.
// Run with: node tests/seal/mac/model.ts
// Downloads about 640 MB into the temporary folder the first time.
import { execFileSync, spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const here = import.meta.dirname;
const work = join(realpathSync(tmpdir()), "airlock-model-test");
mkdirSync(work, { recursive: true });

const model = join(work, "model.gguf");
if (!existsSync(model)) {
  const url = "https://huggingface.co/Qwen/Qwen3-0.6B-GGUF/resolve/main/Qwen3-0.6B-Q8_0.gguf";
  execFileSync("curl", ["-sSfL", "-o", `${model}.part`, url], { stdio: "inherit" });
  renameSync(`${model}.part`, model);
}
if (!existsSync(join(work, "node_modules"))) {
  const install = ["install", "--prefix", work, "--no-audit", "--no-fund"];
  execFileSync("npm", [...install, "node-llama-cpp@3.22.5"], { stdio: "inherit" });
}
copyFileSync(join(here, "model.mjs"), join(work, "model.mjs"));
// Homebrew's Node is read-only, so an earlier copy can't be overwritten.
rmSync(join(work, "node"), { force: true });
copyFileSync(process.execPath, join(work, "node"));

// Node from Homebrew keeps its libraries in Homebrew's folder. The real app ships
// its own copy, so only this test needs to read them.
const profile = join(work, "test.sb");
const homebrew = '(allow file-read* (subpath "/opt/homebrew") (subpath "/usr/local"))';
writeFileSync(profile, `${readFileSync(join(here, "strict.sb"), "utf8")}\n${homebrew}\n`);

const input = "What is the capital of France? Answer in one word.";
let failed = false;
for (const sandbox of ["none", "strict"]) {
  const command = [join(work, "node"), join(work, "model.mjs"), model];
  if (sandbox === "strict") {
    command.unshift("sandbox-exec", "-D", `READ=${work}`, "-f", profile);
  }
  const [first = "", ...rest] = command;
  const result = spawnSync(first, rest, { cwd: work, input, encoding: "utf8", timeout: 120_000 });
  const ok =
    result.stdout.includes("Paris") &&
    result.stdout.includes('"online":false') === (sandbox === "strict");
  failed ||= !ok;
  console.log(`${ok ? "ok  " : "FAIL"} ${sandbox}: ${result.stdout.trim()}`);
  if (!ok) console.log(result.signal, result.stderr.slice(-1500));
}
process.exitCode = failed ? 1 : 0;
