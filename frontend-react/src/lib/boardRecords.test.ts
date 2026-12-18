import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchProjectsPage, projectKey, type ProjectsPage } from "./boardRecords";

/** A layer row (one agenda item) for project `name`. */
const row = (id: number, name: string) => ({
  ObjectId: id,
  ProjectName: name,
  LayerCategory: "Zoning",
  MeetingDate: "2026-12-01",
  Board: "Village Council",
  AgendaItemType: "Vote",
  ActionTaken: "",
  ApplicationID: "",
  Document_Link: "",
  Latitude: 26.43,
  Longitude: -81.8,
  GeocodeConfidence: 1,
  ParcelID: "",
  LocationName: "",
});

/** Serve `rows` (already newest first) honoring resultOffset and
 * resultRecordCount, capped at `serverMax` like an ArcGIS layer. */
function serveLayer(rows: ReturnType<typeof row>[], serverMax = Infinity) {
  const fn = vi.fn(async (input: RequestInfo | URL) => {
    const params = new URL(String(input)).searchParams;
    const offset = Number(params.get("resultOffset"));
    const want = Number(params.get("resultRecordCount"));
    const take = Math.min(want, serverMax);
    const page = rows.slice(offset, offset + take);
    const body = { features: page.map((attributes) => ({ attributes })), exceededTransferLimit: offset + take < rows.length && take < want };
    return new Response(JSON.stringify(body));
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

/** Page through everything the way MapPage's "Show more" does. */
async function allPages(limit: number) {
  const pages: ProjectsPage[] = [];
  let shown: string[] = [];
  let offset = 0;
  for (;;) {
    const page = await fetchProjectsPage({ limit, offset, seen: new Set(shown) });
    pages.push(page);
    shown = [...shown, ...page.projects.map(projectKey)];
    offset = page.nextOffset;
    if (!page.hasMore) return { pages, shown };
  }
}

afterEach(() => vi.unstubAllGlobals());

describe("fetchProjectsPage", () => {
  // Several agenda items per project, as on the real layer.
  const names = ["Alpha", "alpha", "Bravo", "Charlie", "Charlie", "Delta", "Echo", "Echo", "Echo", "Foxtrot", "Golf"];
  const rows = names.map((name, i) => row(100 - i, name));

  it("lists one card per project, newest first, and says when there's more", async () => {
    serveLayer(rows);
    const first = await fetchProjectsPage({ limit: 2, offset: 0, seen: new Set() });
    expect(first.projects.map((p) => p.title)).toEqual(["Alpha", "Bravo"]);
    expect(first.hasMore).toBe(true);
    // The next page starts at the first project not yet shown.
    expect(first.nextOffset).toBe(3);
  });

  it("pages through every matching project exactly once", async () => {
    serveLayer(rows);
    const { pages, shown } = await allPages(2);
    expect(shown).toEqual(["alpha", "bravo", "charlie", "delta", "echo", "foxtrot", "golf"]);
    expect(pages.map((p) => p.projects.length)).toEqual([2, 2, 2, 1]);
    expect(pages.at(-1)?.hasMore).toBe(false);
  });

  it("has no Show more when the last page ends exactly on the limit", async () => {
    serveLayer(rows.slice(0, 4)); // Alpha, alpha, Bravo, Charlie
    const { pages } = await allPages(3);
    expect(pages).toHaveLength(1);
    expect(pages[0].projects.map((p) => p.title)).toEqual(["Alpha", "Bravo", "Charlie"]);
    expect(pages[0].hasMore).toBe(false);
  });

  it("keeps reading when the server caps a batch below the request", async () => {
    serveLayer(rows, 4);
    const { shown } = await allPages(8);
    expect(shown).toEqual(["alpha", "bravo", "charlie", "delta", "echo", "foxtrot", "golf"]);
  });
});
