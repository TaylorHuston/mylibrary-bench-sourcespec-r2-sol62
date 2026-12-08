function checkDigit(digits: string) {
  const sum = [...digits].reduce((total, digit, index) => total + Number(digit) * (index % 2 ? 3 : 1), 0);
  return String((10 - sum % 10) % 10);
}

export function canonicalIsbn(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const isbn = value.replace(/[\s-]/g, "").toUpperCase();
  if (/^97[89]\d{10}$/.test(isbn)) {
    return isbn[12] === checkDigit(isbn.slice(0, 12)) ? isbn : null;
  }
  if (!/^\d{9}[\dX]$/.test(isbn)) return null;
  const sum = [...isbn].reduce((total, digit, index) =>
    total + (digit === "X" ? 10 : Number(digit)) * (10 - index), 0);
  if (sum % 11) return null;
  const prefix = "978" + isbn.slice(0, 9);
  return prefix + checkDigit(prefix);
}
