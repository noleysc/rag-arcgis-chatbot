import { describe, expect, it } from "vitest";
import { parseAnchor, parseHash, routeHref } from "./router";

describe("parseHash", () => {
  it("reads the route before a section anchor", () => {
    // Used to fall through to Home, since only "/" and "?" ended the slug.
    expect(parseHash("#/map#projects")).toBe("map");
    expect(parseHash("#/map?view=story#projects")).toBe("map");
  });

  it("still reads plain routes, queries, and unknown hashes", () => {
    expect(parseHash("#/map")).toBe("map");
    expect(parseHash("#/records?tab=decisions")).toBe("records");
    expect(parseHash("#/")).toBe("home");
    expect(parseHash("")).toBe("home");
    expect(parseHash("#/nowhere")).toBe("home");
    expect(parseHash("#projects")).toBe("home");
  });
});

describe("parseAnchor", () => {
  it("reads the section after the route", () => {
    expect(parseAnchor("#/map#projects")).toBe("projects");
    expect(parseAnchor("#/map?view=story#projects")).toBe("projects");
  });

  it("is empty without a section, or for one that isn't a plain id", () => {
    expect(parseAnchor("#/map")).toBe("");
    expect(parseAnchor("#/map#")).toBe("");
    expect(parseAnchor("#/map#a b")).toBe("");
    expect(parseAnchor("#/map#1st")).toBe("");
    expect(parseAnchor("#/map#x\"]")).toBe("");
  });
});

describe("routeHref", () => {
  it("builds links that parse back to the same route and section", () => {
    expect(routeHref("map")).toBe("#/map");
    expect(routeHref("map", "projects")).toBe("#/map#projects");
    expect(parseHash(routeHref("map", "projects"))).toBe("map");
    expect(parseAnchor(routeHref("map", "projects"))).toBe("projects");
    expect(routeHref("home")).toBe("#/");
  });
});
