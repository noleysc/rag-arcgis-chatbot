/** Local calendar YYYY-MM-DD (not UTC — evening ET must not shift the day). */
export function localDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Which month the Pulse calendar should open on.
 * If today'S month still has upcoming items, keep it; otherwise jump to the
 * month of the earliest upcoming event/meeting so end-of-month visitors don't
 * see an empty "November" list while December is full.
 * `month` is 0-indexed (Date-compatible).
 */
export function pickInitialCalendarMonth(
  todayKey: string,
  dateKeys: string[],
): { year: number; month: number } {
  const [ty, tm] = todayKey.split("-").map(Number);
  const currentPrefix = `${ty}-${String(tm).padStart(2, "0")}`;
  const upcoming = dateKeys.filter((key) => key >= todayKey).sort();
  const hasInCurrentMonth = upcoming.some((key) => key.startsWith(currentPrefix));
  if (hasInCurrentMonth || upcoming.length === 0) {
    return { year: ty, month: tm - 1 };
  }
  const [year, month] = upcoming[0].split("-").map(Number);
  return { year, month: month - 1 };
}
