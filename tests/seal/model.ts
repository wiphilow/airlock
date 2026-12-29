// Shared by the Mac and Windows tests that run a small local model in a sandbox.
// Downloads about 640 MB into the temporary folder the first time.
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, realpathSync, renameSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

export const work = join(realpathSync(tmpdir()), "airlock-model-test");
mkdirSync(work, { recursive: true });

const model = join(work, "model.gguf");
if (!existsSync(model)) {
  const url = "https://huggingface.co/Qwen/Qwen3-0.6B-GGUF/resolve/main/Qwen3-0.6B-Q8_0.gguf";
  execFileSync("curl", ["-sSfL", "-o", `${model}.part`, url], { stdio: "inherit" });
  renameSync(`${model}.part`, model);
}
if (!existsSync(join(work, "node_modules"))) {
  // npm is a script on Windows, so it needs a shell.
  execFileSync("npm install --no-audit --no-fund --prefix . node-llama-cpp@3.22.5", {
    cwd: work,
    shell: true,
    stdio: "inherit",
  });
}
copyFileSync(join(import.meta.dirname, "model.mjs"), join(work, "model.mjs"));
const node = join(work, basename(process.execPath));
// Homebrew's Node is read-only, so an earlier copy can't be overwritten.
rmSync(node, { force: true });
copyFileSync(process.execPath, node);

/** Runs the model once in each sandbox. Each command starts Node inside that sandbox. */
export function tryModel(sandboxes: { name: string; command: string[]; sealed: boolean }[]) {
  let failed = false;
  for (const { name, command, sealed } of sandboxes) {
    // Without these flags Node looks up every parent folder, which a sandbox refuses.
    const flags = ["--preserve-symlinks", "--preserve-symlinks-main"];
    const [program, ...rest] = [...command, node, ...flags, join(work, "model.mjs"), model];
    const result = spawnSync(program, rest, {
      cwd: work,
      input: "What is the capital of France? Answer in one word.",
      encoding: "utf8",
      timeout: 120_000,
    });
    const ok =
      result.stdout.includes("Paris") && result.stdout.includes('"online":false') === sealed;
    failed ||= !ok;
    console.log(`${ok ? "ok  " : "FAIL"} ${name}: ${result.stdout.trim()}`);
    if (!ok) console.log(result.status, result.signal, result.stderr.slice(-1500));
  }
  process.exitCode = failed ? 1 : 0;
}
