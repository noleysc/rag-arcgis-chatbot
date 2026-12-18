/** Order for the Community Pulse events list: Engage Estero events first,
 * then everything else, each group by date and time. Returns a new array and
 * keeps equal items in their given order. The calendar keeps plain date
 * order; only the list uses this. */
export function sponsoredFirst<T extends { sponsored?: boolean; sortKey: string }>(items: readonly T[]): T[] {
  return [...items].sort(
    (a, b) => Number(!!b.sponsored) - Number(!!a.sponsored) || a.sortKey.localeCompare(b.sortKey),
  );
}
