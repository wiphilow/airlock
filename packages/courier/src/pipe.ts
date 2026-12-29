import type { Readable, Writable } from "node:stream";
import type { FromCourier } from "@airlock/protocol";
import { parse } from "./courier.js";

/** Longer than any valid message, so a broken sender can't fill the memory. */
const LONGEST_LINE = 5_000_000;

/**
 * Connects the courier to its two pipes. Each message is one line of JSON.
 * Finishes when the other side closes its end and every answer is written.
 */
export async function answerLines(
  answer: (received: unknown) => Promise<FromCourier>,
  input: Readable,
  output: Writable,
) {
  const answers: Promise<void>[] = [];
  const take = (line: string) => {
    answers.push(
      answer(parse(line)).then((message) => {
        output.write(`${JSON.stringify(message)}\n`);
      }),
    );
  };

  let waiting = "";
  input.setEncoding("utf8");
  for await (const chunk of input) {
    const lines = (waiting + String(chunk)).split("\n");
    waiting = lines.pop() ?? "";
    lines.forEach(take);
    if (waiting.length > LONGEST_LINE) {
      waiting = "";
      take("");
      break;
    }
  }
  if (waiting) take(waiting);
  await Promise.all(answers);
}
