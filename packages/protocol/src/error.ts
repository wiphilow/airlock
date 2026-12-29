import { z } from "zod";

/** Errors are a type and nothing else, because error text can quote data (rule 10). */
export const errorSchema = z.strictObject({
  kind: z.literal("error"),
  /** The request or download that failed, or null if the message couldn't be read. */
  about: z.uuidv4().nullable(),
  error: z.enum([
    "invalid-message",
    "changed-after-approval",
    "already-sent",
    "sign-in-needed",
    "offline",
    "timed-out",
    "too-many-requests",
    "provider-refused",
    "provider-failed",
    "unusable-reply",
    "download-failed",
    "download-damaged",
    "disk-full",
  ]),
});

export type ErrorMessage = z.infer<typeof errorSchema>;
