export function calendarYear(value: unknown) {
  if (typeof value !== "string" || !/^\d{1,4}$/.test(value)) return null;
  const year = Number(value);
  return year > 0 ? year : null;
}

export function yearPrefix(year: number) {
  return `${String(year).padStart(4, "0")}-`;
}

export function localCalendarDate(now = new Date()) {
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part, index) =>
    String(part).padStart(index === 0 ? 4 : 2, "0")).join("-");
}
