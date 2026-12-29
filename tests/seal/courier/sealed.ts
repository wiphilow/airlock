// Stands in for the sealed side. Its only link to the courier is its own input and output.
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { approve, readFromCourier, writeContent } from "../../../packages/protocol/dist/index.js";

const content = writeContent({
  kind: "request",
  id: randomUUID(),
  provider: "claude",
  model: "example-model-1",
  task: "How many rows are there?",
  notes: [],
  tables: [],
});
const approved = await approve(content ?? "");
const online = await fetch("https://github.com/robots.txt").then(
  () => true,
  () => false,
);

const ask = async (message: unknown) => {
  process.stdout.write(`${JSON.stringify(message)}\n`);
  const [line] = (await once(process.stdin, "data")) as [Buffer];
  const reply = readFromCourier(JSON.parse(line.toString()));
  if (!reply.ok) return reply.reason;
  return reply.message.kind === "error" ? reply.message.error : reply.message.kind;
};

const changed = await ask({ ...approved, content: approved.content.replace("rows", "cells") });
const sent = await ask(approved);
const again = await ask(approved);
process.stderr.write(JSON.stringify({ online, changed, sent, again }));
process.stdin.destroy();
process.stdout.end();
