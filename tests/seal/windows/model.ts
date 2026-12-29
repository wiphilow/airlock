// Checks that a small local model runs inside the Windows sandbox.
// Run with: node tests/seal/windows/model.ts
import { tryModel, work } from "../model.ts";
import { compile } from "./compile.ts";

const sandbox = compile("sandbox", work);

tryModel([
  { name: "none", command: [], sealed: false },
  { name: "strict", command: [sandbox, "strict", "100", work], sealed: true },
]);
