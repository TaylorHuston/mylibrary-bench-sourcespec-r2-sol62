export function labelIdentity(value: unknown) {
  const label = typeof value === "string" ? value.trim() : "";
  return label ? { label, key: label.toLowerCase() } : null;
}
