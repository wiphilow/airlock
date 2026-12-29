import { z } from "zod";
import { approvedRequestSchema, openApproved } from "./approval.js";
import {
  downloadDoneSchema,
  downloadProgressSchema,
  downloadSchema,
  type Download,
} from "./download.js";
import { errorSchema } from "./error.js";
import { recipeSchema } from "./recipe.js";
import type { Request } from "./request.js";

export { approve, writeContent, type ApprovedRequest } from "./approval.js";
export {
  localModels,
  type Download,
  type DownloadDone,
  type DownloadProgress,
} from "./download.js";
export type { ErrorMessage } from "./error.js";
export type { Recipe } from "./recipe.js";
export { privateKinds, SMALLEST_GROUP, type PrivateKind, type Request } from "./request.js";

const toCourier = z.discriminatedUnion("kind", [approvedRequestSchema, downloadSchema]);

const fromCourier = z.discriminatedUnion("kind", [
  recipeSchema,
  errorSchema,
  downloadProgressSchema,
  downloadDoneSchema,
]);

export type FromCourier = z.infer<typeof fromCourier>;

/** The reason is a fixed word. The validator's own errors can quote the message. */
export type Read<Message, Reason> = { ok: true; message: Message } | { ok: false; reason: Reason };

/** The courier calls this on everything it receives. */
export async function readForCourier(
  received: unknown,
): Promise<Read<Request | Download, "invalid-message" | "changed-after-approval">> {
  const result = toCourier.safeParse(received);
  if (!result.success) return { ok: false, reason: "invalid-message" };
  if (result.data.kind === "download") return { ok: true, message: result.data };
  const request = await openApproved(result.data);
  return typeof request === "string"
    ? { ok: false, reason: request }
    : { ok: true, message: request };
}

/** The sealed side calls this on everything the courier sends back. */
export function readFromCourier(received: unknown): Read<FromCourier, "invalid-message"> {
  const result = fromCourier.safeParse(received);
  return result.success
    ? { ok: true, message: result.data }
    : { ok: false, reason: "invalid-message" };
}
