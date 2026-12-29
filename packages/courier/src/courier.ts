import {
  readForCourier,
  readFromCourier,
  type ErrorMessage,
  type FromCourier,
  type Request,
} from "@airlock/protocol";
import type { Hosts } from "./hosts.js";

const LONGEST_REPLY = 1_000_000;
const LONGEST_WAIT_MS = 120_000;

/** Returns a function that takes one received message and gives back the answer to it. */
export function createCourier(hosts: Hosts) {
  const used = new Set<string>();

  return async (received: unknown): Promise<FromCourier> => {
    const read = await readForCourier(received);
    if (!read.ok) return failed(null, read.reason);
    const { message } = read;
    // Downloads come with their own issue.
    if (message.kind === "download") return failed(message.id, "download-failed");
    // One approval is good for one send, even if that send fails (rule 8).
    if (used.has(message.id)) return failed(message.id, "already-sent");
    used.add(message.id);
    return send(message, hosts[message.provider]);
  };
}

async function send(request: Request, address: string): Promise<FromCourier> {
  let status: number;
  let text: string | null;
  try {
    const response = await fetch(address, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(request),
      // Following a redirect could take the request to a host that isn't listed.
      redirect: "manual",
      signal: AbortSignal.timeout(LONGEST_WAIT_MS),
    });
    status = response.status;
    text = await readShort(response);
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    return failed(request.id, timedOut ? "timed-out" : "offline");
  }
  if (status === 401) return failed(request.id, "sign-in-needed");
  if (status === 429) return failed(request.id, "too-many-requests");
  if (status >= 500) return failed(request.id, "provider-failed");
  if (status !== 200) return failed(request.id, "provider-refused");

  const reply = readFromCourier(parse(text));
  return reply.ok && reply.message.kind === "recipe" && reply.message.requestId === request.id
    ? reply.message
    : failed(request.id, "unusable-reply");
}

/** Reads the reply, or gives up with null if it is too long. */
async function readShort(response: Response): Promise<string | null> {
  const decoder = new TextDecoder();
  let text = "";
  for await (const chunk of response.body ?? []) {
    text += decoder.decode(chunk as Uint8Array, { stream: true });
    if (text.length > LONGEST_REPLY) return null;
  }
  return text;
}

export function parse(text: string | null): unknown {
  try {
    return text === null ? undefined : JSON.parse(text);
  } catch {
    return undefined;
  }
}

function failed(about: string | null, error: ErrorMessage["error"]): ErrorMessage {
  return { kind: "error", about, error };
}
