import { closeSync, mkdtempSync, openSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LARGEST_FILE, readCsv, readOpenFile } from "../packages/sealed/src/index.js";

const marker = "MARKER-7319";

function read(file: string | Uint8Array) {
  const table = readCsv(typeof file === "string" ? Buffer.from(file) : file);
  if (!table.ok) throw new Error(table.reason);
  return Object.fromEntries(table.columns.map(({ name, values }) => [name, values]));
}
const reason = (file: string | Uint8Array) => {
  const table = readCsv(typeof file === "string" ? Buffer.from(file) : file);
  expect(JSON.stringify(table)).not.toContain(marker);
  return table.ok ? "ok" : table.reason;
};
const day = (text: string) => new Date(`${text}T00:00:00Z`);

describe("the shape of a file", () => {
  const expected = { city: ["Oslo", "Rome"], sales: [1, 2] };
  it.each([
    ["commas", "city,sales\nOslo,1\nRome,2\n"],
    ["no line break at the end", "city,sales\nOslo,1\nRome,2"],
    ["Windows line breaks", "city,sales\r\nOslo,1\r\nRome,2\r\n"],
    ["old Mac line breaks", "city,sales\rOslo,1\rRome,2"],
    ["semicolons", "city;sales\nOslo;1\nRome;2"],
    ["tabs", "city\tsales\nOslo\t1\nRome\t2"],
    ["a named delimiter", "sep=|\r\ncity|sales\nOslo|1\nRome|2"],
    ["the invisible mark from Excel", "\uFEFFcity,sales\nOslo,1\nRome,2"],
    ["empty lines", "city,sales\n\nOslo,1\n\nRome,2\n\n"],
    ["quotes and spaces", '"city", sales\n"Oslo" , 1\nRome,"2"'],
  ])("reads %s", (_, file) => {
    expect(read(file)).toEqual(expected);
  });

  it("keeps delimiters, quotes and line breaks inside quotes", () => {
    expect(read('a,b\n"x, ""y""\nz",1\n')).toEqual({ a: ['x, "y"\nz'], b: [1] });
  });

  it("fills short rows and missing or repeated names", () => {
    expect(read("a,,a\n1,2,3,4\n5\n")).toEqual({
      a: [1, 5],
      "Column 2": [2, null],
      "a (2)": [3, null],
      "Column 4": [4, null],
    });
    expect(read("a,b\n1,")).toEqual({ a: [1], b: [null] });
  });

  it("reads other encodings", () => {
    expect(read(Buffer.from("\uFEFFname\nZoë", "utf16le"))).toEqual({ name: ["Zoë"] });
    expect(read(Buffer.from("name\nZoë", "latin1"))).toEqual({ name: ["Zoë"] });
  });

  it("reads back any text that was written with quotes", () => {
    const parts = ['"', ",", ";", "\n", "\r\n", "a", "é", " b", "'", "\t"];
    let seed = 7;
    const next = (below: number) => (seed = (seed * 48271) % 2147483647) % below;
    for (let i = 0; i < 300; i++) {
      const cells = Array.from(
        { length: 6 },
        () => `x${Array.from({ length: next(8) }, () => parts[next(parts.length)]).join("")}x`,
      );
      const quote = (cell = "") => `"${cell.replaceAll('"', '""')}"`;
      const [a, b, c, d, e, f] = cells;
      const file = `one,two\n${[a, b].map(quote).join()}\n${[c, d].map(quote).join()}\n${[e, f].map(quote).join()}`;
      expect(read(file)).toEqual({ one: [a, c, e], two: [b, d, f] });
    }
  });
});

describe("types", () => {
  const column = (cells: string[], header = "x") => read([header, ...cells].join("\n"))[header];

  it("finds numbers, and leaves IDs as text", () => {
    expect(column(["1", "-2.5", "1.2E+03", ".5"])).toEqual([1, -2.5, 1200, 0.5]);
    for (const id of ["00123", "1234567890123456", "12E5", "1,234", "0x10", "1e+999"]) {
      expect(column([`"${id}"`, "7"])).toEqual([id, "7"]);
    }
  });

  it("reads a decimal comma only when semicolons separate the columns", () => {
    expect(read("a;b\n1,5;2\n3;4,25")).toEqual({ a: [1.5, 3], b: [2, 4.25] });
    expect(read('a,b\n"1,5",2')).toEqual({ a: ["1,5"], b: [2] });
  });

  it("finds dates, and leaves unclear or impossible ones as text", () => {
    expect(column(["2025-03-04", "2024-02-29"])).toEqual([day("2025-03-04"), day("2024-02-29")]);
    expect(column(["2025-03-04T23:30:00-08:00"])).toEqual([new Date("2025-03-04T23:30:00Z")]);
    expect(column(["3/4/2025", "3/14/2025"])).toEqual([day("2025-03-04"), day("2025-03-14")]);
    expect(column(["3/4/2025", "14/3/2025"])).toEqual([day("2025-04-03"), day("2025-03-14")]);
    for (const unclear of [["3/4/2025"], ["3/14/2025", "14/3/2025"], ["2025-02-30"]]) {
      expect(column(unclear)).toEqual(unclear);
    }
  });

  it("finds true and false", () => {
    expect(column(["yes", "No", ""], "x,y")).toBeUndefined();
    expect(column(["TRUE", "no"])).toEqual([true, false]);
  });

  it("treats words for nothing as blank, except in text", () => {
    expect(column(["1", "N/A", "2"])).toEqual([1, null, 2]);
    expect(column(["Ann", "NA"])).toEqual(["Ann", "NA"]);
  });
});

describe("files it can't read", () => {
  it("gives a fixed reason that doesn't quote the file", () => {
    expect(reason("")).toBe("empty");
    expect(reason("\n\n")).toBe("empty");
    expect(reason(`a,b\n1,"${marker}\n2,3`)).toBe("unclosed-quote");
    expect(reason(`${marker}\0\u0001`)).toBe("not-a-table");
    expect(reason(`${marker},`.repeat(2001))).toBe("too-many-columns");
    expect(reason(new Uint8Array(LARGEST_FILE + 1))).toBe("too-large");
  });
});

describe("a file opened by another program", () => {
  it("is read in full, up to a limit", () => {
    const folder = mkdtempSync(join(tmpdir(), "airlock-test-"));
    const path = join(folder, "file.csv");
    writeFileSync(path, "x".repeat(2_500_000));
    const open = openSync(path, "r");
    expect(readOpenFile(open, 2_500_000)?.length).toBe(2_500_000);
    closeSync(open);
    const again = openSync(path, "r");
    expect(readOpenFile(again, 2_499_999)).toBeNull();
    closeSync(again);
    rmSync(folder, { recursive: true });
  });
});
