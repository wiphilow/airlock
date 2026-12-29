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

const columnType = z.enum(["text", "number", "date", "boolean", "other"]);
const columnId = z.string().regex(/^c[1-9]\d{0,3}$/);

/** A column the user flagged. Its name and measurements stay on this computer. */
const hiddenColumn = z.strictObject({
  id: columnId,
  hidden: z.literal(true),
  type: columnType,
});

const shownColumn = z.strictObject({
  id: columnId,
  hidden: z.literal(false),
  type: columnType,
  name: nameFromFile,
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
    .array(z.strictObject({ value: nameFromFile, rows: z.int().min(SMALLEST_GROUP) }))
    .min(1)
    .max(50)
    .optional(),
});

const unique = (values: string[]) => new Set(values).size === values.length;

const table = z
  .strictObject({
    // A number given by the app, never the file or sheet name.
    id: z.string().regex(/^t[1-9]\d{0,2}$/),
    rows: count,
    columns: z
      .array(z.discriminatedUnion("hidden", [hiddenColumn, shownColumn]))
      .min(1)
      .max(2000),
  })
  .refine((t) => unique(t.columns.map((column) => column.id)))
  .refine((t) => t.columns.every((column) => column.hidden || describesEnoughRows(t.rows, column)));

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
    unique((categories ?? []).map((category) => category.value))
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
