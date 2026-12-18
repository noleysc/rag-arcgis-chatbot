import { useSyncExternalStore } from "react";

// Hash routes (#/map) rather than real paths: production serves the built SPA
// through FastAPI's StaticFiles (backend/app.py), which has no index.html
// fallback, so a refresh on /map would 404. Hash routes need no server help.
// A second "#" names a section on the page: #/map#projects.
export type Route = "home" | "map" | "ask" | "records" | "meetings" | "pulse";

const SLUGS: Record<Route, string> = {
  home: "",
  map: "map",
  ask: "ask",
  records: "records",
  meetings: "meetings",
  pulse: "pulse",
};

export const ROUTE_LABELS: Record<Route, string> = {
  home: "Home",
  map: "Explore Map",
  ask: "Ask a Question",
  records: "Board Records",
  meetings: "Meetings",
  pulse: "Community Pulse",
};

/** `#/map`, or `#/map#projects` with a section id. */
export function routeHref(route: Route, anchor?: string): string {
  return `#/${SLUGS[route]}${anchor ? `#${anchor}` : ""}`;
}

/** The page a location hash names: "#/map", "#/map?x=1" and "#/map#projects"
 * are all the map. Anything unknown is Home. */
export function parseHash(hash: string): Route {
  const slug = hash.replace(/^#\/?/, "").split(/[/?#]/)[0];
  return (Object.keys(SLUGS) as Route[]).find((r) => SLUGS[r] === slug) ?? "home";
}

/** The section id after the route: "#/map#projects" → "projects", else "".
 * Only plain ids, so it can go straight to getElementById. */
export function parseAnchor(hash: string): string {
  const rest = hash.replace(/^#/, "");
  const at = rest.indexOf("#");
  if (at < 0) return "";
  const anchor = rest.slice(at + 1);
  return /^[A-Za-z][\w-]*$/.test(anchor) ? anchor : "";
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

export function useRoute(): Route {
  return useSyncExternalStore(subscribe, () => parseHash(window.location.hash));
}

/** The section the hash points at on the current page, or "". */
export function useAnchor(): string {
  return useSyncExternalStore(subscribe, () => parseAnchor(window.location.hash));
}

export function navigate(route: Route): void {
  window.location.hash = `/${SLUGS[route]}`;
}
