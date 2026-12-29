import { z } from "zod";

// What the remote model sends back. This only checks the shape. The sealed side
// must still treat every step as hostile and check it before running it (rule 9).

const step = z.discriminatedUnion("step", [
  z.strictObject({
    step: z.literal("sql"),
    /** Written by the remote model. */
    sql: z.string().min(1).max(20_000),
  }),
  z.strictObject({
    step: z.literal("chart"),
    chart: z.enum(["bar", "line", "scatter"]),
    /** Columns in the result of the SQL step before it. Written by the remote model. */
    x: z.string().min(1).max(100),
    y: z.string().min(1).max(100),
  }),
]);

export const recipeSchema = z.strictObject({
  kind: z.literal("recipe"),
  requestId: z.uuidv4(),
  /** Written by the remote model for the user. Show it as plain text. */
  explanation: z.string().max(10_000),
  steps: z.array(step).max(20),
});

export type Recipe = z.infer<typeof recipeSchema>;
