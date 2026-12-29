import { z } from "zod";
import { requestSchema, type Request } from "./request.js";

/** Room for a request with many columns, and small enough to read through. */
const LONGEST_CONTENT = 500_000;

/**
 * A request with the user's approval. `content` is the exact text the user saw,
 * and `sha256` is the hash of that text at the moment they approved it.
 */
export const approvedRequestSchema = z.strictObject({
  kind: z.literal("approved-request"),
  content: z.string().max(LONGEST_CONTENT),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
});

export type ApprovedRequest = z.infer<typeof approvedRequestSchema>;

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Turns a request into the text to show on the approval screen, or null if it breaks a rule. */
export function writeContent(request: Request): string | null {
  const result = requestSchema.safeParse(request);
  if (!result.success) return null;
  const content = JSON.stringify(result.data);
  return content.length <= LONGEST_CONTENT ? content : null;
}

/** Call only when the user presses approve, with the text that was on screen. */
export async function approve(content: string): Promise<ApprovedRequest> {
  return { kind: "approved-request", content, sha256: await sha256(content) };
}

/** Reads the request back, or says why it can't be trusted. */
export async function openApproved(
  approved: ApprovedRequest,
): Promise<Request | "changed-after-approval" | "invalid-message"> {
  if ((await sha256(approved.content)) !== approved.sha256) return "changed-after-approval";
  let parsed: unknown;
  try {
    parsed = JSON.parse(approved.content);
  } catch {
    return "invalid-message";
  }
  const result = requestSchema.safeParse(parsed);
  if (!result.success) return "invalid-message";
  // Writing it out again must give the same text. This refuses anything JSON
  // would drop, such as a repeated field that hides a second value.
  return JSON.stringify(result.data) === approved.content ? result.data : "invalid-message";
}
