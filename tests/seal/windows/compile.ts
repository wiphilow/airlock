import { execFileSync } from "node:child_process";
import { join } from "node:path";

// Every copy of Windows comes with this compiler.
const windows = process.env.SystemRoot ?? "C:\\Windows";
const compiler = join(windows, "Microsoft.NET/Framework64/v4.0.30319/csc.exe");

/** Builds a .cs file from this folder and returns the path of the program. */
export function compile(name: string, folder: string): string {
  const program = join(folder, `${name}.exe`);
  const source = join(import.meta.dirname, `${name}.cs`);
  execFileSync(compiler, ["/nologo", `/out:${program}`, source], { stdio: "inherit" });
  return program;
}
