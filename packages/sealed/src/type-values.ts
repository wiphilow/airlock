import type { Cell } from "./describe.js";

/** Ways of writing "nothing here". They count as blank unless the column is text. */
const NOTHING = new Set(["", "na", "n/a", "nan", "null", "none", "-"]);

const TRUE = new Set(["true", "yes"]);
const FALSE = new Set(["false", "no"]);

/** No leading zeros, because 00123 is an ID or a postcode. */
const NUMBER = /^-?(?:(?:0|[1-9]\d*)(?:\.\d+)?|\.\d+)(?:e[+-]\d+)?$/i;
const COMMA_NUMBER = /^-?(?:0|[1-9]\d*)(?:,\d+)?$/;
/** Longer numbers lose digits, and are more likely to be IDs. */
const MOST_DIGITS = 15;

const ISO_DATE =
  /^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d)(?::(\d\d)(?:\.\d+)?)?(?:Z|[+-]\d\d:?\d\d)?)?$/;
const SLASH_DATE = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/;

/**
 * Turns a column of text into numbers, dates or true and false, but only if
 * every filled cell fits. Otherwise it stays text, exactly as written.
 */
export function typeValues(written: string[], decimalComma: boolean): Cell[] {
  const filled = written.filter((cell) => !NOTHING.has(cell.toLowerCase()));
  const convert = filled.length > 0 && findType(filled, decimalComma);
  return convert
    ? written.map((cell) => (NOTHING.has(cell.toLowerCase()) ? null : convert(cell)))
    : written.map((cell) => (cell === "" ? null : cell));
}

function findType(filled: string[], decimalComma: boolean): ((cell: string) => Cell) | undefined {
  const fits = (convert: (cell: string) => Cell) =>
    filled.every((cell) => convert(cell) !== null) ? convert : undefined;
  return (
    fits(toBoolean) ??
    fits(toNumber) ??
    (decimalComma ? fits(commaToNumber) : undefined) ??
    fits(isoToDate) ??
    slashDates(filled)
  );
}

function toBoolean(cell: string): boolean | null {
  const word = cell.toLowerCase();
  return TRUE.has(word) ? true : FALSE.has(word) ? false : null;
}

function toNumber(cell: string): number | null {
  if (!NUMBER.test(cell) || cell.replace(/e.*|\D/gi, "").length > MOST_DIGITS) return null;
  const number = Number(cell);
  return Number.isFinite(number) ? number : null;
}

function commaToNumber(cell: string): number | null {
  return COMMA_NUMBER.test(cell) ? toNumber(cell.replace(",", ".")) : null;
}

/** The date as written. Time zones are ignored, so a date never moves to another day. */
function isoToDate(cell: string): Date | null {
  const parts = ISO_DATE.exec(cell);
  if (!parts) return null;
  const [, year, month, day, hour, minute, second] = parts.map(Number);
  return toDate(year, month, day, hour, minute, second);
}

/** 03/04/2025 can be March or April, so another cell in the column has to settle the order. */
function slashDates(filled: string[]): ((cell: string) => Date | null) | undefined {
  const parts = filled.map((cell) => SLASH_DATE.exec(cell)?.map(Number));
  const dayFirst = parts.some((part) => (part?.[1] ?? 0) > 12);
  const monthFirst = parts.some((part) => (part?.[2] ?? 0) > 12);
  if (dayFirst === monthFirst) return undefined;
  const convert = (cell: string) => {
    const [, first, second, year] = SLASH_DATE.exec(cell)?.map(Number) ?? [];
    return dayFirst ? toDate(year, second, first) : toDate(year, first, second);
  };
  return filled.every((cell) => convert(cell) !== null) ? convert : undefined;
}

/** Null for a day that doesn't exist, such as February 30. */
function toDate(year = 0, month = 0, day = 0, hour = 0, minute = 0, second = 0): Date | null {
  const [h, m, s] = [hour, minute, second].map((part) => (Number.isNaN(part) ? 0 : part));
  const date = new Date(Date.UTC(year, month - 1, day, h, m, s));
  date.setUTCFullYear(year);
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date : null;
}
