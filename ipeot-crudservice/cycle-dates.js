// AWP windows are kept in India time. The cycle screen sends a datetime-local
// value, which has no time zone. That clock time is IST. A value that already
// names a zone is left on that instant.

export function instituteInstant(value) {
  const text = String(value ?? "").trim();
  if (!text) return "";
  const zoned = /(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(text)
    ? text
    : `${/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(text) ? `${text}:00` : text}+05:30`;
  const ms = Date.parse(zoned);
  if (Number.isNaN(ms)) return "";
  return new Date(ms).toISOString();
}

export function parseWindow(openAt, closeAt) {
  const open = instituteInstant(openAt);
  const close = instituteInstant(closeAt);
  if (!open || !close) return { error: "Enter a valid open date and close date" };
  if (Date.parse(close) <= Date.parse(open)) return { error: "The close date must be after the open date" };
  return { open, close, reopen: Date.parse(close) > Date.now() };
}
