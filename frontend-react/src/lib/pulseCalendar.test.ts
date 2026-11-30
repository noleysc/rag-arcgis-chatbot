import { describe, expect, it } from "vitest";
import { localDateKey, pickInitialCalendarMonth } from "./pulseCalendar";

describe("localDateKey", () => {
  it("formats the local calendar date as YYYY-MM-DD", () => {
    expect(localDateKey(new Date(2026, 10, 30))).toBe("2026-11-30");
  });
});

describe("pickInitialCalendarMonth", () => {
  it("keeps the current month when it still has upcoming items", () => {
    expect(
      pickInitialCalendarMonth("2026-11-15", ["2026-11-20", "2026-12-02"]),
    ).toEqual({ year: 2026, month: 10 });
  });

  it("jumps to the next event month when the current month is empty", () => {
    // Nov 30 with only December+ upcoming — the live Pulse bug.
    expect(
      pickInitialCalendarMonth("2026-11-30", ["2026-12-01", "2026-12-02", "2027-01-06"]),
    ).toEqual({ year: 2026, month: 11 });
  });

  it("falls back to today when there are no upcoming dates", () => {
    expect(pickInitialCalendarMonth("2026-11-30", [])).toEqual({
      year: 2026,
      month: 10,
    });
  });

  it("ignores past dates when choosing the jump target", () => {
    expect(
      pickInitialCalendarMonth("2026-11-30", ["2026-11-17", "2026-12-15"]),
    ).toEqual({ year: 2026, month: 11 });
  });
});
