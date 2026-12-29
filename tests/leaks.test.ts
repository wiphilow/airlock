import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { PassThrough } from "node:stream";
import { text } from "node:stream/consumers";
import { describe as group, expect, it, vi } from "vitest";
import { answerLines, createCourier } from "../packages/courier/src/index.js";
import { approve } from "../packages/protocol/src/index.js";
import {
  describe,
  readCsv,
  readMarks,
  type Column,
  type Mark,
  type Question,
} from "../packages/sealed/src/index.js";
import { holdsMarker, newMarker } from "./seal/find-marker.js";

/** Sends approved text through the real courier and returns everything that left or was logged. */
async function send(content: string): Promise<string> {
  let seen = "";
  const note = (part: unknown) => {
    seen += `${String(part)}\n`;
    return true;
  };
  const logs = [
    ...(["log", "info", "warn", "error", "debug"] as const).map((name) =>
      vi.spyOn(console, name).mockImplementation((...parts: unknown[]) => {
        parts.forEach(note);
      }),
    ),
    vi.spyOn(process.stdout, "write").mockImplementation(note),
    vi.spyOn(process.stderr, "write").mockImplementation(note),
  ];
  const server = createServer((request, response) => {
    note(`${request.method ?? ""} ${request.url ?? ""} ${request.rawHeaders.join(" ")}`);
    void text(request).then((body) => {
      note(body);
      // A provider that repeats what it got, to see whether that ends up in an error.
      response.writeHead(400).end(body);
    });
  });
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  const address = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  const [input, output] = [new PassThrough(), new PassThrough()];
  const line = JSON.stringify(await approve(content));
  note(line);
  input.end(`${line}\n`);
  try {
    await answerLines(createCourier({ claude: address, chatgpt: address }), input, output);
  } finally {
    logs.forEach((log) => {
      log.mockRestore();
    });
    server.close().closeAllConnections();
  }
  output.end();
  note(await text(output));
  expect(seen).toContain("POST /");
  expect(seen).toContain("provider-refused");
  return seen;
}

/** Writes the cells to a real CSV file and reads it back. */
function column(name: string, cells: (string | number | null)[]): Column {
  const quoted = [name, ...cells].map((cell) => `"${String(cell ?? "")}"`);
  const table = readCsv(Buffer.from(quoted.join("\r\n")));
  if (!table.ok || !table.columns[0]) throw new Error("The test file can't be read.");
  return table.columns[0];
}

/** A made-up table with a different marker in every place private text can be. */
function plant() {
  const secret = {
    rareValue: newMarker(),
    privateValue: newMarker(),
    privateName: newMarker(),
    hiddenName: newMarker(),
    undecidedName: newMarker(),
    undecidedValue: newMarker(),
    rowHeader: newMarker(),
    markedValue: newMarker(),
    nameFromValue: newMarker(),
  };
  const open = { name: newMarker(), value: newMarker() };
  const rows = <T>(make: (row: number) => T) => Array.from({ length: 40 }, (_, row) => make(row));
  const share = { share: true };
  const question: Question = {
    provider: "claude",
    model: "example-model-1",
    task: "Which group is the largest?",
    notes: ["Amounts are in euros."],
    tables: [
      {
        rowHeaders: { column: 0, allowed: false },
        columns: [
          column(
            "line",
            rows((r) => `${secret.rowHeader} ${String(r)}`),
          ),
          column(
            open.name,
            rows((r) => (r < 5 ? secret.rareValue : r < 25 ? open.value : null)),
          ),
          column(
            secret.privateName,
            rows(() => secret.privateValue),
          ),
          column(
            secret.hiddenName,
            rows((r) => r),
          ),
          column(
            secret.undecidedName,
            rows(() => secret.undecidedValue),
          ),
          column(
            "visitor",
            rows(() => secret.markedValue),
          ),
          column(
            secret.nameFromValue,
            rows(() => secret.nameFromValue),
          ),
          column(
            "amount",
            rows((r) => r * 1.5),
          ),
        ],
        choices: [
          share,
          share,
          { share: true, private: "person" },
          { share: false },
          undefined,
          share,
          { share: true, private: "other" },
          share,
        ],
      },
    ],
  };
  const marks: Mark[] = [{ table: 0, column: 5, kind: "person" }];
  return { question, marks, secret, open };
}

function contentOf(question: Question, marks: Mark[]): string {
  const result = describe(question, marks);
  if (!result.ok) throw new Error(result.reason);
  return result.content;
}

group("what leaves the computer", () => {
  it("holds no private text, and does hold what the user shared", async () => {
    const { question, marks, secret, open } = plant();
    const seen = await send(contentOf(question, marks));
    const leaked = Object.entries(secret).filter(([, marker]) => holdsMarker(seen, marker));
    expect(leaked.map(([place]) => place)).toEqual([]);
    // If these were missing too, the search or the test would be broken.
    expect(holdsMarker(seen, open.name)).toBe(true);
    expect(holdsMarker(seen, open.value)).toBe(true);
  });

  it("holds row headers only when the user allows them", async () => {
    const { question, marks, secret } = plant();
    const [table] = question.tables;
    // Repeated headers must not come back as a list of common values either.
    if (table) table.columns[0] = column("line", Array<string>(40).fill(secret.rowHeader));
    expect(holdsMarker(await send(contentOf(question, marks)), secret.rowHeader)).toBe(false);
    if (table) table.rowHeaders = { column: 0, allowed: true };
    expect(holdsMarker(await send(contentOf(question, marks)), secret.rowHeader)).toBe(true);
    if (table) table.choices[0] = { share: true, private: "person" };
    expect(holdsMarker(await send(contentOf(question, marks)), secret.rowHeader)).toBe(false);
  });

  it("hides row headers that the local model marked, even without a choice for the column", async () => {
    const { question, secret } = plant();
    const [table] = question.tables;
    if (table) table.rowHeaders = { column: 0, allowed: true };
    if (table) table.choices[0] = undefined;
    const seen = await send(contentOf(question, [{ table: 0, column: 0, kind: "person" }]));
    expect(holdsMarker(seen, secret.rowHeader)).toBe(false);
  });

  it("hides a shared value that contains private text from another column", async () => {
    const { question, marks, secret } = plant();
    const [table] = question.tables;
    const visit = `Visit by ${secret.privateValue}, morning`;
    table?.columns.push(column("visit", Array<string>(40).fill(visit)));
    table?.choices.push({ share: true });
    expect(holdsMarker(await send(contentOf(question, marks)), secret.privateValue)).toBe(false);
  });

  it("stops a question or note that repeats private text from a file", () => {
    const { question, marks, secret, open } = plant();
    for (const marker of [secret.rareValue, secret.privateName, secret.undecidedValue]) {
      const written = `Look at ${marker.toUpperCase()}, please.`;
      const refused = { ok: false, reason: "repeats-file-text" };
      expect(describe({ ...question, task: written }, marks)).toEqual(refused);
      expect(describe({ ...question, notes: ["Fine.", written] }, marks)).toEqual(refused);
    }
    const allowed = { ...question, task: `Why is ${open.value} so large?` };
    expect(describe(allowed, marks).ok).toBe(true);
  });
});

group("a note that repeats a cell", () => {
  it.each([
    ["1200.50", "It was 1200.50 once."],
    ["1200.50", "It was 1200.5 once."],
    ["1980-03-14", "Born 1980-03-14."],
    ["3/14/1980", "Born 3/14/1980."],
    ["00123", "Why 00123?"],
  ])("is stopped, whatever type the cell became: %s", (cell, task) => {
    const { question, marks } = plant();
    const columns = [column("x", [cell])];
    const tables = [{ columns, choices: [undefined] }];
    expect(describe({ ...question, task, tables }, marks).ok).toBe(false);
    expect(describe({ ...question, tables }, marks).ok).toBe(true);
  });
});

group("a local model that tries to leak", () => {
  it("can't put its own words in a message or undo a choice", async () => {
    const { question, secret } = plant();
    const stolen = secret.rareValue;
    const marks = readMarks([
      { table: 0, column: 1, kind: stolen },
      { table: 0, column: 1, kind: "person", note: stolen, name: { text: stolen } },
      { table: stolen, column: 1, kind: "person" },
      { table: 0, column: 3, kind: "other", share: true },
      { table: 0, column: 5, kind: "person" },
      stolen,
      null,
    ]);
    expect(JSON.stringify(marks)).not.toContain(stolen);
    const seen = await send(contentOf(question, marks));
    for (const marker of Object.values(secret)) expect(holdsMarker(seen, marker)).toBe(false);
    expect(readMarks({ steal: stolen })).toEqual([]);
  });
});

group("placeholders", () => {
  it("give the same text the same number, and keep its meaning on this computer", () => {
    const { question, marks, secret } = plant();
    const [table] = question.tables;
    // The same person in a column that nobody marked.
    table?.columns.push(column("doctor", Array<string>(40).fill(secret.privateValue)));
    table?.choices.push({ share: true });
    const result = describe(question, marks);
    if (!result.ok) throw new Error(result.reason);
    const person = result.placeholders.find((p) => p.text === secret.privateValue);
    const label = JSON.stringify({ private: person?.private, number: person?.number });
    expect(result.content.split(label)).toHaveLength(3);
    expect(result.content).not.toContain(secret.privateValue);
  });
});

group("the search itself", () => {
  const marker = newMarker();
  const reversed = marker.split("").reverse().join("");
  const encode = (value: string, as: BufferEncoding) => Buffer.from(value).toString(as);
  it.each([
    ["plain", marker],
    ["capitals", marker.toUpperCase()],
    ["reversed", reversed],
    ["hex", encode(marker, "hex")],
    ["hex of reversed", encode(reversed, "hex").toUpperCase()],
    ["base64", encode(marker, "base64")],
    ["base64 inside other text", encode(`x${marker}`, "base64")],
    ["base64 further along", encode(`xy${marker}yz`, "base64url")],
    ["URL-encoded", encode(marker, "hex").replace(/../g, "%$&")],
    ["spaced out", marker.split("").join(" ")],
    ["split in two", JSON.stringify([{ a: marker.slice(0, 9) }, { b: marker.slice(9) }])],
  ])("finds a marker written as %s", (_, text) => {
    expect(holdsMarker(`before ${text} after`, marker)).toBe(true);
  });

  it("doesn't find one that isn't there", () => {
    expect(holdsMarker(`${newMarker()} `.repeat(500), marker)).toBe(false);
  });
});
