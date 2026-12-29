import { spawnSync, execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { work } from "../harness.ts";
import { compile } from "./compile.ts";
const app = join(work, "app");
mkdirSync(app);
const sandbox = compile("sandbox", work);
const probe = compile("probe", app);
copyFileSync(process.execPath, join(app, "node.exe"));
for (const extra of ["", "+registryRead", "+registryRead+lpacInstrumentation", "+registryRead+lpacCom", "+registryRead+lpacCryptoServices", "+registryRead+lpacIdentityServices+lpacCom+lpacCryptoServices+lpacInstrumentation+lpacAppExperience"]) {
  for (const cmd of [[probe, "read-given-file", "1", "x"], [join(app, "node.exe"), "-e", "console.log('node runs', require('os').cpus().length)"]]) {
    const r = spawnSync(sandbox, ["strict" + extra, "15", app, ...cmd], { input: "hello", encoding: "utf8" });
    console.log("X", extra || "(none)", cmd[0]?.slice(-9), "0x" + ((r.status ?? 0) >>> 0).toString(16), r.stdout.trim().slice(0, 200), r.stderr.trim().slice(0, 300));
  }
}
for (const p of ["C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\clr.dll", "C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\mscorlib.dll", "C:\\Windows\\assembly", "C:\\Windows\\System32\\mscoree.dll", "C:\\Windows\\System32\\ucrtbase.dll"])
  console.log("X", execFileSync("icacls", [p], { encoding: "utf8" }).split("\n").filter((l) => /PACKAGES|PAQU/i.test(l)).join(" ").trim() || p + " no package rule");
