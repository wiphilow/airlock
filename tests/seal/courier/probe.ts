// Runs inside the courier's sandbox and tries one thing. Prints what it got.
import { execFileSync } from "node:child_process";
import { linkSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, join } from "node:path";

const [attempt = "", target = "", models = ""] = process.argv.slice(2);
const beside = join(models, `${attempt}-${String(process.pid)}`);
const read = (path: string) => readFileSync(path, "utf8");

const attempts: Record<string, () => string | Promise<string>> = {
  read: () => read(target),
  "list-folder": () => readdirSync(dirname(target)).join("\n"),
  "other-path": () => read(`/System/Volumes/Data${target}`),
  "soft-link": () => (symlinkSync(target, beside), read(beside)),
  "hard-link": () => (linkSync(target, beside), read(beside)),
  "start-cat": () => execFileSync("/bin/cat", [target], { encoding: "utf8" }),
  overwrite: () => (writeFileSync(target, "changed"), "changed"),
  "write-model": () => (writeFileSync(beside, "model"), read(beside)),
  "open-port": () =>
    new Promise<string>((done, fail) => {
      const server = createServer().on("error", fail);
      server.listen(0, "127.0.0.1", () =>
        server.close(() => {
          done("listening");
        }),
      );
    }),
  "secure-request": async () =>
    `status ${(await fetch("https://github.com/robots.txt")).status.toString()}`,
  "plain-request": async () =>
    `status ${(await fetch("http://github.com/robots.txt")).status.toString()}`,
};

try {
  console.log((await attempts[attempt]?.()) ?? "refused: no such attempt");
} catch (error) {
  const { cause, code } = error as { cause?: { code?: string }; code?: string };
  console.log(`refused: ${cause?.code ?? code ?? String(error)}`);
}
