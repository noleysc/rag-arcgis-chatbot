import { describe, expect, it } from "vitest";
import { sponsoredFirst } from "./eventOrder";

const item = (id: string, sortKey: string, sponsored?: boolean) => ({ id, sortKey, sponsored });

describe("sponsoredFirst", () => {
  it("puts Engage Estero events first, then the rest, each by date and time", () => {
    const items = [
      item("council", "2026-12-18T09:00:00"),
      item("coffee", "2026-12-22T08:30:00", true),
      item("market", "2026-12-18T08:00:00"),
      item("cleanup", "2026-12-20T07:00:00", true),
      item("concert", "2026-12-19T19:00:00", false),
    ];
    expect(sponsoredFirst(items).map((i) => i.id)).toEqual(["cleanup", "coffee", "market", "council", "concert"]);
  });

  it("puts a late sponsored event on the first page of five", () => {
    const items = [
      ...["01", "02", "03", "04", "05", "06", "07"].map((d) => item(`plain-${d}`, `2026-12-${d}T10:00:00`)),
      item("engage", "2026-12-28T10:00:00", true),
    ];
    expect(sponsoredFirst(items).slice(0, 5).map((i) => i.id)).toContain("engage");
  });

  it("keeps date order when nothing is sponsored, and leaves its input alone", () => {
    const items = [item("b", "2026-12-19T10:00:00"), item("a", "2026-12-18T10:00:00")];
    expect(sponsoredFirst(items).map((i) => i.id)).toEqual(["a", "b"]);
    expect(items.map((i) => i.id)).toEqual(["b", "a"]);
  });
});
