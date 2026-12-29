import { describe, expect, it } from "vitest";
import {
  approve,
  readForCourier,
  readFromCourier,
  writeContent,
  type FromCourier,
  type Request,
} from "../packages/protocol/src/index.js";

const id = "3f0c9a52-6f0b-4c55-9a39-0d6b8a1f7c11";
const marker = "MARKER-7319";

const request = (): Request => ({
  kind: "request",
  id,
  provider: "claude",
  model: "example-model-1",
  task: "Which region sells the most?\nShow a chart.",
  notes: ["Amounts are in euros."],
  tables: [
    {
      id: "t1",
      rows: 120,
      rowHeaders: { column: "c4" },
      columns: [
        { id: "c1", hidden: true, type: "text" },
        { id: "c4", hidden: false, type: "text", name: { text: "patient" } },
        { id: "c5", hidden: false, type: "number", name: { private: "person", number: 2 } },
        {
          id: "c2",
          hidden: false,
          type: "text",
          name: { text: "region" },
          measures: { blank: 5, distinct: 4 },
          categories: [
            { value: { text: "North" }, rows: 60 },
            { value: { private: "person", number: 1 }, rows: 40 },
          ],
        },
        {
          id: "c3",
          hidden: false,
          type: "number",
          name: { text: "amount" },
          measures: { blank: 0, distinct: 97, mean: 41.5, standardDeviation: 8.2 },
        },
      ],
    },
  ],
});

const replies: FromCourier[] = [
  {
    kind: "recipe",
    requestId: id,
    explanation: "Adds up amounts by region.",
    steps: [
      { step: "sql", sql: "select c2, sum(c3) as total from t1 group by c2" },
      { step: "chart", chart: "bar", x: "c2", y: "total" },
    ],
  },
  { kind: "error", about: id, error: "offline" },
  { kind: "download-progress", downloadId: id, receivedBytes: 10, totalBytes: 100 },
  { kind: "download-done", downloadId: id },
];

/** Every copy of a value with one extra field, one copy for each object inside it. */
function withExtraField(value: unknown): unknown[] {
  if (Array.isArray(value)) {
    return value.flatMap((item, i) =>
      withExtraField(item).map((changed) => value.with(i, changed) as unknown),
    );
  }
  if (typeof value !== "object" || value === null) return [];
  return [
    { ...value, extra: marker },
    ...Object.entries(value).flatMap(([key, item]) =>
      withExtraField(item).map((changed) => ({ ...value, [key]: changed })),
    ),
  ];
}

const send = async (content: unknown) =>
  readForCourier(await approve(typeof content === "string" ? content : JSON.stringify(content)));
const invalid = { ok: false, reason: "invalid-message" };

/** A request whose first table is changed. */
function withTable(change: (table: Request["tables"][number]) => object) {
  const base = request();
  return { ...base, tables: base.tables.map((table) => ({ ...table, ...change(table) })) };
}
const withColumn = (column: object, rows = 120) =>
  withTable(() => ({ rows, rowHeaders: undefined, columns: [column] }));
const shown = { id: "c1", hidden: false, type: "text", name: { text: "region" } };

describe("approved requests", () => {
  it("reach the courier unchanged", async () => {
    const content = writeContent(request());
    expect(content).not.toBeNull();
    expect(await send(content)).toEqual({ ok: true, message: request() });
  });

  it("are refused if the content changed after approval", async () => {
    const approved = await approve(writeContent(request()) ?? "");
    const content = approved.content.replace("euros", "dollars");
    expect(content).not.toBe(approved.content);
    expect(await readForCourier({ ...approved, content })).toEqual({
      ok: false,
      reason: "changed-after-approval",
    });
  });

  it("are refused without approval", async () => {
    expect(await readForCourier(request())).toEqual(invalid);
    expect(
      await readForCourier({ kind: "approved-request", content: writeContent(request()) }),
    ).toEqual(invalid);
  });

  it("are refused if the text holds something the parsed message doesn't", async () => {
    const content = writeContent(request()) ?? "";
    expect(await send(content.replace("{", `{"task":"${marker}",`))).toEqual(invalid);
    expect(await send(content.replace("{", `{"__proto__":"${marker}",`))).toEqual(invalid);
    expect(await send(` ${content}`)).toEqual(invalid);
    expect(await send("not json")).toEqual(invalid);
  });
});

describe("unknown fields", () => {
  it("are refused at every level of a request", async () => {
    const changed = withExtraField(request());
    expect(changed).toHaveLength(18);
    for (const message of changed) {
      expect(writeContent(message as Request)).toBeNull();
      expect(await send(message)).toEqual(invalid);
    }
  });

  it("are refused in every other message", async () => {
    const download = { kind: "download", id, model: "qwen3-0.6b" };
    expect(await readForCourier(download)).toEqual({ ok: true, message: download });
    expect(await readForCourier({ ...download, extra: marker })).toEqual(invalid);
    expect(await readForCourier({ ...(await approve("{}")), extra: marker })).toEqual(invalid);
    for (const reply of replies) {
      expect(readFromCourier(reply)).toEqual({ ok: true, message: reply });
      for (const changed of withExtraField(reply))
        expect(readFromCourier(changed)).toEqual(invalid);
    }
  });
});

describe("what a request can say about files", () => {
  const measures = { blank: 0, distinct: 3 };
  const cases: [string, object][] = [
    ["a file name as the table id", withTable(() => ({ id: "salaries.xlsx" }))],
    [
      "two tables with one id",
      { ...request(), tables: [...request().tables, ...request().tables] },
    ],
    ["a name on a hidden column", withColumn({ ...shown, hidden: true })],
    ["a minimum", withColumn({ ...shown, measures: { ...measures, min: 1 } })],
    [
      "a group under 10 rows",
      withColumn({ ...shown, measures, categories: [{ value: { text: "A" }, rows: 9 }] }),
    ],
    ["measurements of a table under 10 rows", withColumn({ ...shown, measures }, 9)],
    [
      "categories without measurements",
      withColumn({ ...shown, categories: [{ value: { text: "A" }, rows: 20 }] }),
    ],
    [
      "an average of under 10 values",
      withColumn({ ...shown, type: "number", measures: { blank: 111, distinct: 3, mean: 4 } }),
    ],
    [
      "groups that add up to more than the table",
      withColumn({ ...shown, measures, categories: [{ value: { text: "A" }, rows: 121 }] }),
    ],
    ["an invisible character in a name", withColumn({ ...shown, name: { text: "re\u200bgion" } })],
    [
      "a placeholder that also has the real name",
      withColumn({ ...shown, name: { private: "person", number: 1, text: marker } }),
    ],
    [
      "a placeholder with a made-up kind",
      withColumn({ ...shown, name: { private: marker, number: 1 } }),
    ],
    ["row headers sent as text", withTable(() => ({ rowHeaders: { column: marker } }))],
    ["row headers in a missing column", withTable(() => ({ rowHeaders: { column: "c99" } }))],
    [
      "row headers listed as categories",
      withTable(() => ({
        rowHeaders: { column: "c1" },
        columns: [{ ...shown, measures, categories: [{ value: { text: "A" }, rows: 20 }] }],
      })),
    ],
    ["a very long name", withColumn({ ...shown, name: { text: "a".repeat(101) } })],
    ["a very long note", { ...request(), notes: ["a".repeat(4001)] }],
  ];
  it.each(cases)("does not allow %s", async (_, message) => {
    expect(await send(message)).toEqual(invalid);
  });

  it("allows the structure of a small table", async () => {
    expect((await send(withColumn(shown, 3))).ok).toBe(true);
  });

  it("allows a column that holds row headers", async () => {
    const message = withTable(() => ({
      rowHeaders: { column: "c1" },
      columns: [{ ...shown, measures }],
    }));
    expect((await send(message)).ok).toBe(true);
  });

  it("allows row headers the user allowed, one for each row", async () => {
    const allowedByUser = [{ text: "Revenue" }, { private: "person", number: 1 }, null];
    const message = (rows: number) =>
      withTable(() => ({ rows, rowHeaders: { column: "c1", allowedByUser }, columns: [shown] }));
    expect((await send(message(3))).ok).toBe(true);
    expect(await send(message(4))).toEqual(invalid);
  });

  it("does not allow row headers for a long table", async () => {
    const message = (rows: number) => {
      const allowedByUser = Array.from({ length: rows }, () => ({ text: "Revenue" }));
      return withTable(() => ({
        rows,
        rowHeaders: { column: "c1", allowedByUser },
        columns: [shown],
      }));
    };
    expect((await send(message(200))).ok).toBe(true);
    expect(await send(message(201))).toEqual(invalid);
  });

  it("allows a group of exactly 10 rows", async () => {
    const column = { ...shown, measures, categories: [{ value: { text: "A" }, rows: 10 }] };
    expect((await send(withColumn(column, 10))).ok).toBe(true);
  });
});

describe("errors and downloads", () => {
  it("cannot carry text", async () => {
    expect(readFromCourier({ kind: "error", about: id, error: marker })).toEqual(invalid);
    expect(readFromCourier({ kind: "error", about: marker, error: "offline" })).toEqual(invalid);
    expect(await readForCourier({ kind: "download", id, model: marker })).toEqual(invalid);
  });
});
