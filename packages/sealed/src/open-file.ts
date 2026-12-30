import { readSync } from "node:fs";

/**
 * Reads a file that another program opened and handed over. The sealed side
 * can't open files itself. Gives null if there is more than `most` bytes.
 */
export function readOpenFile(descriptor: number, most: number): Uint8Array | null {
  const parts: Buffer[] = [];
  let total = 0;
  for (;;) {
    const part = Buffer.allocUnsafe(1_000_000);
    const length = readSync(descriptor, part);
    if (length === 0) return Buffer.concat(parts);
    total += length;
    if (total > most) return null;
    parts.push(part.subarray(0, length));
  }
}
