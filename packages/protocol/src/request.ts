import { z } from "zod";

// The only message that carries anything about the user's files to the cloud.
// Read docs/architecture.md before adding a field.

/** A group, or a table, smaller than this is too small to describe (rule 6). */
export const SMALLEST_GROUP = 10;

const count = z.int().nonnegative();

/** Text the user typed. The user sees it in full before it is sent. */
const userText = z
  .string()
  .min(1)
  .max(4000)
  .regex(/^(?:[\n\t]|\P{Cc})*$/u);

/**
 * A column name or category value, copied from a file by code and never written
 * by the local model. Allowed only under rules 6 and 7. Invisible characters
 * are refused, so the approval screen shows everything that is sent.
 */
const nameFromFile = z
  .string()
  .min(1)
  .max(100)
  .regex(/^\P{C}*$/u);

/** What kind of private thing a placeholder stands for. The local model picks from this list. */
export const privateKinds = [
  "person",
  "contact",
  "address",
  "date",
  "id-number",
  "health",
  "organization",
  "other",
] as const;

export type PrivateKind = (typeof privateKinds)[number];

/**
 * Stands in for private text, such as "person 1" for a patient's name. The same
 * text always gets the same number within a request. The list of what each one
 * means stays on this computer and has no field in any message.
 */
const placeholder = z.strictObject({
  private: z.enum(privateKinds),
  number: z.int().positive().max(100_000),
});

const label = z.union([z.strictObject({ text: nameFromFile }), placeholder]);

const columnType = z.enum(["text", "number", "date", "boolean", "other"]);
const columnId = z.string().regex(/^c[1-9]\d{0,3}$/);

/** A column the user hid completely. Its name and measurements stay on this computer. */
const hiddenColumn = z.strictObject({
  id: columnId,
  hidden: z.literal(true),
  type: columnType,
});

const shownColumn = z.strictObject({
  id: columnId,
  hidden: z.literal(false),
  type: columnType,
  name: label,
  // There is no minimum, maximum or median, because each can be a real cell value.
  measures: z
    .strictObject({
      blank: count,
      distinct: count,
      mean: z.number().optional(),
      standardDeviation: z.number().nonnegative().optional(),
    })
    .optional(),
  categories: z
    .array(z.strictObject({ value: label, rows: z.int().min(SMALLEST_GROUP) }))
    .min(1)
    .max(50)
    .optional(),
});

const unique = (values: string[]) => new Set(values).size === values.length;

/** The column that names each row, for tables such as budgets. */
const rowHeaders = z.strictObject({
  column: columnId,
  /**
   * The headers themselves, one per row in order, with null for a blank one.
   * Leave this out unless the user allowed it for this table. It is the one
   * exception to rule 4 for single rows, so only short tables can use it.
   */
  allowedByUser: z.array(label.nullable()).min(1).max(200).optional(),
});

const table = z
  .strictObject({
    // A number given by the app, never the file or sheet name.
    id: z.string().regex(/^t[1-9]\d{0,2}$/),
    rows: count,
    rowHeaders: rowHeaders.optional(),
    columns: z
      .array(z.discriminatedUnion("hidden", [hiddenColumn, shownColumn]))
      .min(1)
      .max(2000),
  })
  .refine((t) => unique(t.columns.map((column) => column.id)))
  .refine(
    (t) => !t.rowHeaders || isPlainColumn(t.columns.find((c) => c.id === t.rowHeaders?.column)),
  )
  .refine((t) => !t.rowHeaders?.allowedByUser || t.rowHeaders.allowedByUser.length === t.rows)
  .refine((t) => t.columns.every((column) => column.hidden || describesEnoughRows(t.rows, column)));

/** Row headers are cell values, so their column can't list any as categories. */
function isPlainColumn(column: z.infer<typeof hiddenColumn | typeof shownColumn> | undefined) {
  return column !== undefined && (column.hidden || !column.categories);
}

function describesEnoughRows(rows: number, column: z.infer<typeof shownColumn>): boolean {
  const { measures, categories } = column;
  if (!measures) return !categories;
  const filled = rows - measures.blank;
  const hasAverage = measures.mean !== undefined || measures.standardDeviation !== undefined;
  const inCategories = (categories ?? []).reduce((total, category) => total + category.rows, 0);
  return (
    rows >= SMALLEST_GROUP &&
    measures.distinct <= filled &&
    inCategories <= filled &&
    (!hasAverage || (column.type === "number" && filled >= SMALLEST_GROUP)) &&
    unique((categories ?? []).map((category) => JSON.stringify(category.value)))
  );
}

export const requestSchema = z.strictObject({
  kind: z.literal("request"),
  /** Random, and new for every send, so an approval can be used only once. */
  id: z.uuidv4(),
  provider: z.enum(["claude", "chatgpt"]),
  /** Picked by the user from the provider's list. */
  model: z.string().regex(/^[a-z0-9][a-z0-9.-]{0,63}$/),
  task: userText,
  notes: z.array(userText).max(20),
  tables: z
    .array(table)
    .max(100)
    .refine((tables) => unique(tables.map((t) => t.id))),
});

export type Request = z.infer<typeof requestSchema>;
