/* global console, fetch, process */
// Runs a small model on text from standard input. See model.ts.
import { readFileSync } from "node:fs";
import { getLlama, LlamaChatSession } from "node-llama-cpp";

const text = readFileSync(0, "utf8");
const online = await fetch("https://example.com").then(
  () => true,
  () => false,
);
const llama = await getLlama({ build: "never", gpu: process.argv[3] === "cpu" ? false : "auto" });
const model = await llama.loadModel({ modelPath: process.argv[2] });
const context = await model.createContext({ contextSize: 1024 });
const session = new LlamaChatSession({ contextSequence: context.getSequence() });
const start = Date.now();
const answer = await session.prompt(`${text}\n/no_think`, { maxTokens: 40, temperature: 0 });
const layers = model.gpuLayers;
console.log(JSON.stringify({ online, gpu: llama.gpu, layers, ms: Date.now() - start, answer }));
process.exit(0);
