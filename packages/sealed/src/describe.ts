import {
  privateKinds,
  SMALLEST_GROUP,
  writeContent,
  type PrivateKind,
  type Request,
} from "@airlock/protocol";
import { randomInt, randomUUID } from "node:crypto";
import { FileText } from "./file-text.js";

export type Cell = string | number | boolean | Date | null;

export interface Column {
  name: string;
  values: Cell[];
  /** Each cell as text, as it is in the file, so that copied text can be recognized. */
  written: string[];
}

/** What the user decided about a column on the review screen. */
export interface Choice {
  /** Send its name and measurements. A column without a choice stays hidden. */
  share: boolean;
  /** Send its name and values as placeholders of this kind. */
  private?: PrivateKind;
}

export interface Table {
  columns: Column[];
  choices: (Choice | undefined)[];
  /** The position of the column that names each row, and whether the user allowed sending it. */
  rowHeaders?: { column: number; allowed: boolean };
}

/** A column that the local model thinks is private. */
export interface Mark {
  table: number;
  column: number;
  kind: PrivateKind;
}

export interface Question {
  provider: Request["provider"];
  model: string;
  task: string;
  notes: string[];
  tables: Table[];
}

export type Described =
  | { ok: true; content: string; placeholders: Placeholder[] }
  /** The task or a note repeats something from a file, so it can't be sent (rule 7). */
  | { ok: false; reason: "repeats-file-text" }
  | { ok: false; reason: "not-valid" };

/** What a placeholder stands for. This list must stay on the sealed side. */
export interface Placeholder {
  private: PrivateKind;
  number: number;
  text: string;
}

type SentTable = Request["tables"][number];
type SentColumn = SentTable["columns"][number];
type Label = { text: string } | { private: PrivateKind; number: number };

/**
 * Keeps the parts of the local model's answer that have the right shape. It can
 * only point at columns and pick a kind, so its own words go nowhere (rule 5).
 */
export function readMarks(answer: unknown): Mark[] {
  if (!Array.isArray(answer)) return [];
  return answer.flatMap((item: unknown) => {
    const { table, column, kind } = (item ?? {}) as Record<string, unknown>;
    const known = privateKinds.find((k) => k === kind);
    return Number.isInteger(table) && Number.isInteger(column) && known
      ? [{ table: table as number, column: column as number, kind: known }]
      : [];
  });
}

/** Writes the exact text for the approval screen. Nothing else about the files may be sent. */
export function describe(question: Question, marks: Mark[]): Described {
  const { tables, ...words } = question;
  const fileText = new FileText();
  for (const { written, values } of tables.flatMap((table) => table.columns)) {
    written.forEach((text, row) => {
      fileText.add(text);
      // A number may be written as 1200.50 in the file and as 1200.5 in a note.
      const value = values[row];
      if (typeof value === "number" && String(value) !== text) fileText.add(String(value));
    });
  }
  const labels = new Labels(fileText);
  const counts = new Map<Column, Counts>();
  const describeAll = () =>
    tables.map((table, t) => {
      const choices = table.choices.map((choice, c) => {
        const mark = marks.find((m) => m.table === t && m.column === c);
        // A mark only adds privacy. It never shares a column or replaces the user's kind.
        return mark ? { share: false, private: mark.kind, ...choice } : choice;
      });
      return describeTable({ ...table, choices }, t, labels, counts);
    });
  // The first pass finds everything private, so that numbers can be given out at random.
  describeAll();
  labels.hideRepeats();
  labels.shuffle();
  const described = describeAll();
  // The user's own words may repeat only what the message already shows.
  const placeholders = labels.list();
  for (const { text } of placeholders) fileText.add(text);
  if ([words.task, ...words.notes].some((text) => fileText.isRepeatedIn(text, labels.shown))) {
    return { ok: false, reason: "repeats-file-text" };
  }
  const content = writeContent({
    kind: "request",
    id: randomUUID(),
    ...words,
    tables: described,
  });
  return content === null
    ? { ok: false, reason: "not-valid" }
    : { ok: true, content, placeholders };
}

function describeTable(
  table: Table,
  position: number,
  labels: Labels,
  counts: Map<Column, Counts>,
): SentTable {
  const { columns, rowHeaders } = table;
  const rows = columns[0]?.values.length ?? 0;
  const header = rowHeaders && columns[rowHeaders.column];
  return {
    id: `t${String(position + 1)}`,
    rows,
    ...(rowHeaders &&
      header && {
        rowHeaders: {
          column: columnId(rowHeaders.column),
          ...(rowHeaders.allowed && {
            allowedByUser: header.written.map((text) =>
              cleanUp(text) === ""
                ? null
                : labels.give(text, table.choices[rowHeaders.column]?.private),
            ),
          }),
        },
      }),
    columns: columns.map((column, c) => {
      const choice = table.choices[c];
      // Counting is slow in large files, so do it once.
      const count = counts.get(column) ?? countValues(choice?.share ? column.values : []);
      counts.set(column, count);
      const isHeader = rowHeaders?.column === c;
      return describeColumn(column, count, columnId(c), choice, isHeader, labels);
    }),
  };
}

/** Makes text fit for a message, which refuses invisible characters and long names. */
const cleanUp = (text: string) =>
  text
    .replace(/[\p{C}\s]+/gu, " ")
    .slice(0, 100)
    // The cut can leave half of an emoji.
    .replace(/\p{Cs}$/u, "")
    .trim();

const columnId = (position: number) => `c${String(position + 1)}`;

/** How many rows hold each value. Dates are counted by their time. */
type Counts = Map<string | number | boolean, number>;

function countValues(values: Cell[]): Counts {
  const counts: Counts = new Map();
  for (const value of values) {
    if (value === null) continue;
    const key = value instanceof Date ? value.getTime() : value;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

function describeColumn(
  column: Column,
  counts: Counts,
  id: string,
  choice: Choice | undefined,
  isHeader: boolean,
  labels: Labels,
): SentColumn {
  const filled = column.values.filter((value) => value !== null);
  const type = typeOf(filled);
  if (!choice?.share) return { id, hidden: true, type };

  const name = labels.giveName(column.name, choice.private);
  if (column.values.length < SMALLEST_GROUP) return { id, hidden: false, type, name };

  const categories =
    type === "text" && !isHeader
      ? [...counts]
          .map(([value, count]) => [String(value), count] as const)
          .filter(([value, count]) => count >= SMALLEST_GROUP && cleanUp(value) === value)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 50)
          .map(([value, count]) => ({ value: labels.give(value, choice.private), rows: count }))
      : [];
  return {
    id,
    hidden: false,
    type,
    name,
    measures: {
      blank: column.values.length - filled.length,
      distinct: counts.size,
      // The average of one repeated number is that number.
      ...(type === "number" &&
        filled.length >= SMALLEST_GROUP &&
        counts.size > 1 &&
        average(filled as number[])),
    },
    ...(categories.length > 0 && { categories }),
  };
}

function typeOf(filled: Cell[]): SentColumn["type"] {
  const types = new Set(filled.map((value) => (value instanceof Date ? "date" : typeof value)));
  const [only] = types;
  if (types.size !== 1) return "other";
  if (only === "string") return "text";
  return only === "number" || only === "boolean" || only === "date" ? only : "other";
}

function average(numbers: number[]) {
  const mean = numbers.reduce((total, n) => total + n, 0) / numbers.length;
  const variance = numbers.reduce((total, n) => total + (n - mean) ** 2, 0) / numbers.length;
  return { mean, standardDeviation: Math.sqrt(variance) };
}

/** Gives the same placeholder to the same private text everywhere in one request. */
class Labels {
  #given = new Map<string, Placeholder>();
  #fileText: FileText;
  /** File text that the message shows as it is. */
  readonly shown = new Set<string>();

  constructor(fileText: FileText) {
    this.#fileText = fileText;
  }

  /** A column name that repeats a value may be a row that was read as the header. */
  giveName(name: string, kind: PrivateKind | undefined): Label {
    return this.give(name, kind ?? (this.#fileText.isRepeatedIn(name) ? "other" : undefined));
  }

  give(text: string, kind: PrivateKind | undefined): Label {
    const known = this.#given.get(text);
    if (known) return { private: known.private, number: known.number };
    if (!kind) {
      this.shown.add(text);
      return { text: cleanUp(text) };
    }
    const number = this.#given.size + 1;
    this.#given.set(text, { private: kind, number, text });
    return { private: kind, number };
  }

  /** Hides text that contains something private, such as "Visit by Ann Smith". */
  hideRepeats() {
    const hidden = new FileText();
    for (const text of this.#given.keys()) hidden.add(text);
    for (const text of this.shown) if (hidden.isRepeatedIn(text)) this.give(text, "other");
  }

  /** Renumbers in random order, because the order found is the order in the file. */
  shuffle() {
    this.shown.clear();
    const all = this.list();
    for (let i = all.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [all[i], all[j]] = [all[j] as Placeholder, all[i] as Placeholder];
    }
    const next = new Map<PrivateKind, number>();
    for (const placeholder of all) {
      const number = (next.get(placeholder.private) ?? 0) + 1;
      next.set(placeholder.private, number);
      this.#given.set(placeholder.text, { ...placeholder, number });
    }
  }

  list(): Placeholder[] {
    return [...this.#given.values()];
  }
}
