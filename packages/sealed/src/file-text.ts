/** Shorter values, such as "yes" or 12, turn up in ordinary sentences. */
const SHORTEST = 4;

/** Returns a function that says whether a text repeats any of the values (rule 7). */
export function findRepeats(values: Iterable<string>, allowed: Iterable<string> = []) {
  const known = new Set<string>();
  for (const value of values) known.add(simplify(value));
  for (const value of allowed) known.delete(simplify(value));
  let longest = 0;
  for (const value of known) longest = Math.max(longest, value.length);

  return (text: string): boolean => {
    const words = simplify(text).split(" ");
    return words.some((_, start) => {
      let run = "";
      for (const word of words.slice(start)) {
        run += run ? ` ${word}` : word;
        if (run.length > longest) return false;
        if (run.length >= SHORTEST && known.has(run)) return true;
      }
      return false;
    });
  };
}

/** Ignores capitals, punctuation and spacing, so "SMITH, Ann" matches "smith ann". */
function simplify(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
