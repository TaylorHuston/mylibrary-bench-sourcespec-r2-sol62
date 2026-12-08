import { describe, expect, it } from "vitest";
import { canonicalIsbn } from "./isbn.js";

describe("canonical ISBN", () => {
  it.each([
    ["0-14-044913-2", "9780140449136"],
    ["978 0 14 044913 6", "9780140449136"],
    ["9780140449136", "9780140449136"],
    ["0441172717", "9780441172719"],
    ["0-8044-2957-x", "9780804429573"],
  ])("converts %s to %s", (input, expected) => {
    expect(canonicalIsbn(input)).toBe(expected);
  });

  it.each(["", "not a book", "9780140449137", "0-14-044913-3", "X804429571", "1111111111116"])(
    "rejects %s", (input) => expect(canonicalIsbn(input)).toBeNull(),
  );
});
