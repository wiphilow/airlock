import type { Column } from "./describe.js";
import { typeValues } from "./type-values.js";

export type ReadTable =
  | { ok: true; columns: Column[] }
  /** The reason is a fixed word, so an error can't quote the file (rule 10). */
  | {
      ok: false;
      reason: "empty" | "too-large" | "too-many-columns" | "not-a-table" | "unclosed-quote";
    };

export const LARGEST_FILE = 100_000_000;
const MOST_CELLS = 10_000_000;
/** The most that fit in one message. */
const MOST_COLUMNS = 2000;

const DELIMITERS = [",", ";", "\t", "|"];
/** How much of the file to look at when working out the delimiter. */
const SAMPLE = 64_000;

/** Reads a CSV file. The first row must hold the column names. */
export function readCsv(bytes: Uint8Array): ReadTable {
  if (bytes.length > LARGEST_FILE) return { ok: false, reason: "too-large" };
  let text = decode(bytes);
  if (text.includes("\0")) return { ok: false, reason: "not-a-table" };

  // Excel sometimes names the delimiter on a line of its own.
  const named = /^sep=(.)\r?\n/i.exec(text);
  if (named) text = text.slice(named[0].length);
  const delimiter = named?.[1] ?? findDelimiter(text);

  const { rows, stopped } = split(text, delimiter, MOST_CELLS);
  if (stopped) return { ok: false, reason: stopped };
  const width = rows.reduce((widest, row) => Math.max(widest, row.length), 0);
  // An empty line is a blank value if there is only one column.
  const isLine = (row: string[]) => row.length > 1 || row[0] !== "";
  const first = rows.findIndex(isLine);
  const header = rows[first];
  if (!header) return { ok: false, reason: "empty" };
  const after = rows.slice(first + 1);
  const records = width > 1 ? after.filter(isLine) : after;
  if (width > MOST_COLUMNS) return { ok: false, reason: "too-many-columns" };

  const names = nameColumns(header, width);
  const columns = names.map((name, c) => {
    const written = records.map((record) => record[c]?.trim() ?? "");
    return { name, written, values: typeValues(written, delimiter === ";") };
  });
  return { ok: true, columns };
}

function decode(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    // Older versions of Excel save in this one.
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/** Picks the delimiter that splits the first rows most evenly. */
function findDelimiter(text: string): string {
  let best = { delimiter: ",", even: 0, columns: 1 };
  for (const delimiter of DELIMITERS) {
    const { rows } = split(text.slice(0, SAMPLE), delimiter, SAMPLE);
    // The sample may end in the middle of a row.
    if (text.length > SAMPLE && rows.length > 1) rows.pop();
    const columns = rows[0]?.length ?? 0;
    const even = rows.filter((row) => row.length === columns).length / rows.length;
    if (columns > 1 && (even > best.even || (even === best.even && columns > best.columns))) {
      best = { delimiter, even, columns };
    }
  }
  return best.delimiter;
}

/** Splits text into rows of cells, following the usual rules for quotes. */
function split(text: string, delimiter: string, mostCells: number) {
  const rows: string[][] = [];
  let row: string[] = [];
  let cells = 0;
  let at = 0;
  // A line break at the very end doesn't start another row.
  while (at < text.length) {
    let cell = "";
    if (text[at] === '"') {
      // A doubled quote inside quotes stands for one quote.
      let from = at + 1;
      for (;;) {
        const quote = text.indexOf('"', from);
        if (quote === -1) return { rows, stopped: "unclosed-quote" as const };
        cell += text.slice(from, quote);
        at = quote + 1;
        if (text[at] !== '"') break;
        cell += '"';
        from = at + 1;
      }
    }
    const start = at;
    while (at < text.length && text[at] !== delimiter && text[at] !== "\n" && text[at] !== "\r") {
      at++;
    }
    row.push(cell + text.slice(start, at));
    if (++cells > mostCells) return { rows, stopped: "too-large" as const };

    if (text[at] === delimiter) {
      at++;
      // A delimiter at the very end is followed by one more empty cell.
      if (at < text.length) continue;
      row.push("");
    } else {
      at += text.startsWith("\r\n", at) ? 2 : 1;
    }
    rows.push(row);
    row = [];
  }
  return { rows, stopped: null };
}

/** Fills in missing names, and tells repeated ones apart. */
function nameColumns(header: string[], width: number): string[] {
  const used = new Set<string>();
  return Array.from({ length: width }, (_, c) => {
    const written = header[c]?.trim() ?? "";
    const base = written === "" ? `Column ${String(c + 1)}` : written;
    let name = base;
    for (let n = 2; used.has(name); n++) name = `${base} (${String(n)})`;
    used.add(name);
    return name;
  });
}
