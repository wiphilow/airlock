import { randomUUID } from "node:crypto";
import { createServer, type RequestListener, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { PassThrough } from "node:stream";
import { text } from "node:stream/consumers";
import { afterEach, describe, expect, it } from "vitest";
import { answerLines, createCourier, hosts } from "../packages/courier/src/index.js";
import { approve, writeContent, type Request } from "../packages/protocol/src/index.js";

const servers: Server[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) server.close().closeAllConnections();
});

async function listen(handler: RequestListener): Promise<string> {
  const server = createServer(handler);
  servers.push(server);
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  return `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
}

/** A stand-in for a provider. It keeps what it receives. */
async function provider(reply: (id: string) => { status?: number; body?: unknown } = recipe) {
  const received: string[] = [];
  const address = await listen((incoming, response) => {
    void text(incoming).then((body) => {
      received.push(body);
      const { status = 200, body: answer } = reply((JSON.parse(body) as Request).id);
      response.writeHead(status).end(JSON.stringify(answer));
    });
  });
  return { received, address };
}

const recipe = (requestId: string) => ({
  body: { kind: "recipe", requestId, explanation: "Counts the rows.", steps: [] },
});

function contentFor(id: string, name: Request["provider"] = "claude"): string {
  const content = writeContent({
    kind: "request",
    id,
    provider: name,
    model: "example-model-1",
    task: "How many rows are there?",
    notes: [],
    tables: [],
  });
  if (content === null) throw new Error("The test request is not valid.");
  return content;
}

const unused = "http://127.0.0.1:9";

describe("sending", () => {
  it("sends exactly what was approved, and only to the chosen provider", async () => {
    const claude = await provider();
    const chatgpt = await provider();
    const answer = createCourier({ claude: claude.address, chatgpt: chatgpt.address });
    const id = randomUUID();
    const content = contentFor(id, "chatgpt");
    expect(await answer(await approve(content))).toEqual(recipe(id).body);
    expect(chatgpt.received).toEqual([content]);
    expect(claude.received).toEqual([]);
  });

  it("sends nothing that is malformed, unapproved or changed after approval", async () => {
    const claude = await provider();
    const answer = createCourier({ claude: claude.address, chatgpt: unused });
    const content = contentFor(randomUUID());
    const approved = await approve(content);
    const refused: [unknown, string][] = [
      [undefined, "invalid-message"],
      [JSON.parse(content), "invalid-message"],
      [{ ...approved, address: "https://example.com" }, "invalid-message"],
      [{ ...approved, content: content.replace("rows", "cells") }, "changed-after-approval"],
      [await approve('{"kind":"request"}'), "invalid-message"],
    ];
    for (const [message, error] of refused) {
      expect(await answer(message)).toEqual({ kind: "error", about: null, error });
    }
    expect(claude.received).toEqual([]);
  });

  it("uses each approval once, even if the send failed", async () => {
    const claude = await provider(() => ({ status: 503 }));
    const answer = createCourier({ claude: claude.address, chatgpt: unused });
    const approved = await approve(contentFor(randomUUID()));
    const answers = await Promise.all([answer(approved), answer(approved)]);
    expect(answers.map((a) => a.kind === "error" && a.error).sort()).toEqual([
      "already-sent",
      "provider-failed",
    ]);
    expect(claude.received).toHaveLength(1);
  });

  it("does not follow a redirect to another host", async () => {
    const other = await provider();
    const redirect = await listen((_, response) => {
      response.writeHead(307, { location: other.address }).end();
    });
    const answer = createCourier({ claude: redirect, chatgpt: unused });
    const result = await answer(await approve(contentFor(randomUUID())));
    expect(result).toMatchObject({ error: "provider-refused" });
    expect(other.received).toEqual([]);
  });

  it("lists only secure provider addresses", () => {
    expect(hosts).toEqual({
      claude: "https://api.anthropic.com",
      chatgpt: "https://api.openai.com",
    });
  });
});

describe("answers", () => {
  const cases: [string, (id: string) => { status?: number; body?: unknown }][] = [
    ["sign-in-needed", () => ({ status: 401, body: "secret detail" })],
    ["too-many-requests", () => ({ status: 429 })],
    ["provider-failed", () => ({ status: 500, body: "secret detail" })],
    ["provider-refused", () => ({ status: 400, body: "secret detail" })],
    ["unusable-reply", () => ({ body: "secret detail" })],
    ["unusable-reply", () => recipe(randomUUID())],
    ["unusable-reply", (id) => ({ body: { ...recipe(id).body, extra: "secret detail" } })],
    ["unusable-reply", (id) => ({ body: { ...recipe(id).body, pad: "x".repeat(1_100_000) } })],
  ];
  it.each(cases)("gives only an error type: %s", async (error, reply) => {
    const claude = await provider(reply);
    const answer = createCourier({ claude: claude.address, chatgpt: unused });
    const id = randomUUID();
    const result = await answer(await approve(contentFor(id)));
    expect(result).toEqual({ kind: "error", about: id, error });
  });

  it("says when it can't connect", async () => {
    const id = randomUUID();
    const answer = createCourier({ claude: unused, chatgpt: unused });
    expect(await answer(await approve(contentFor(id)))).toMatchObject({ error: "offline" });
  });
});

describe("the pipes", () => {
  it("answers every line, including broken ones", async () => {
    const claude = await provider();
    const answer = createCourier({ claude: claude.address, chatgpt: unused });
    const [input, output] = [new PassThrough(), new PassThrough()];
    const id = randomUUID();
    const line = JSON.stringify(await approve(contentFor(id)));
    input.write(`not json\n${line.slice(0, 40)}`);
    input.end(`${line.slice(40)}\n`);
    await answerLines(answer, input, output);
    output.end();
    const answers = (await text(output))
      .trim()
      .split("\n")
      .map((a) => JSON.parse(a) as unknown);
    expect(answers).toHaveLength(2);
    expect(answers).toContainEqual(recipe(id).body);
    expect(answers).toContainEqual({ kind: "error", about: null, error: "invalid-message" });
  });

  it("stops reading a line that never ends", async () => {
    const answer = createCourier({ claude: unused, chatgpt: unused });
    const [input, output] = [new PassThrough(), new PassThrough()];
    input.write("x".repeat(5_000_001));
    await answerLines(answer, input, output);
    output.end();
    expect(JSON.parse(await text(output))).toMatchObject({ error: "invalid-message" });
  });
});
