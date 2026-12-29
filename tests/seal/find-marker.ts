import { randomInt } from "node:crypto";

const LENGTH = 18;
/** The shortest piece of a marker that counts as a leak. Long enough not to appear by chance. */
const PIECE = 7;

/** A random value to plant in a test file. */
export function newMarker(): string {
  const letters = "abcdefghijklmnopqrstuvwxyz0123456789";
  return Array.from({ length: LENGTH }, () => letters[randomInt(letters.length)]).join("");
}

const pieces = (text: string, length: number) =>
  Array.from({ length: text.length - length + 1 }, (_, i) => text.slice(i, i + length));

/** Every way of writing a piece of the marker that the search knows about. */
function disguises(marker: string) {
  const reversed = marker.split("").reverse().join("");
  const spellings = [marker, reversed, marker.toUpperCase(), reversed.toUpperCase()];
  return {
    // Percent-encoding is hex with percent signs, and the search skips those.
    letters: [marker, reversed].flatMap((text) => [
      ...pieces(text, PIECE),
      ...pieces(text, PIECE).map((piece) => Buffer.from(piece).toString("hex")),
    ]),
    // Any 9 letters contain 6 that line up with the way base64 groups them.
    base64: spellings.flatMap((text) =>
      pieces(text, 6).map((piece) => Buffer.from(piece).toString("base64")),
    ),
  };
}

/** Says whether the text holds the marker, or a piece of it, plainly or in disguise. */
export function holdsMarker(text: string, marker: string): boolean {
  const { letters, base64 } = disguises(marker);
  const lettersOnly = text.toLowerCase().replace(/[^a-z0-9]/g, "");
  const base64Only = text.replace(/[^A-Za-z0-9+/]/g, "");
  return (
    letters.some((piece) => lettersOnly.includes(piece)) ||
    base64.some((piece) => base64Only.includes(piece))
  );
}
