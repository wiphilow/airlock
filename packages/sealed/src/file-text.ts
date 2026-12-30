/** Shorter values, such as "yes" or 12, turn up in ordinary sentences. */
const SHORTEST = 4;

/** Finds text that was copied from a file, even if it is written a little differently (rule 7). */
export class FileText {
  #known = new Set<string>();
  #longest = 0;

  add(value: string) {
    const simple = simplify(value);
    if (simple.length < SHORTEST) return;
    this.#known.add(simple);
    this.#longest = Math.max(this.#longest, simple.length);
  }

  /** Says whether the text repeats anything from the file, other than what is allowed. */
  isRepeatedIn(text: string, allowed: Iterable<string> = []): boolean {
    const fine = new Set(Array.from(allowed, simplify));
    const words = simplify(text).split(" ");
    return words.some((_, start) => {
      let run = "";
      for (const word of words.slice(start)) {
        run += run ? ` ${word}` : word;
        if (run.length > this.#longest) return false;
        if (this.#known.has(run) && !fine.has(run)) return true;
      }
      return false;
    });
  }
}

/** Ignores capitals, punctuation and spacing, so "SMITH, Ann" matches "smith ann". */
function simplify(text: string): string {
  // Most cells are plain already, and large files have millions of them.
  if (/^[a-z0-9]*$/.test(text)) return text;
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
