import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import ImageryCredit from "../components/ImageryCredit/ImageryCredit";
import LocationThumb from "../components/LocationThumb/LocationThumb";
import MapPanel, { type MapPanelView } from "../components/MapPanel/MapPanel";
import PageHeader from "../components/PageHeader/PageHeader";
import { SkeletonRows } from "../components/Dashboard/Skeleton";
import { ArrowRightIcon, ChevronRightIcon, MapPinIcon, SearchIcon } from "../components/Icons/Icons";
import { useParcelOutlines } from "../hooks/useParcelOutlines";
import { fetchProjectsPage, projectKey, type MappedRecord } from "../lib/boardRecords";
import { formatShortDate } from "../lib/dates";
import { isVillageWide } from "../lib/locationFrame";
import { fetchLegend, shortCategory, type LegendEntry } from "../lib/mapLegend";
import { routeHref } from "../lib/router";

/** Development Projects shown at first, and added by each "Show more". */
const PROJECT_LIMIT = 8;

/** "Shadow Wood, Estero, FL" → "Shadow Wood": every place here is in Estero. */
function placeLabel(name: string): string {
  return name.replace(/,\s*Estero,?\s*FL\b.*$/i, "").trim();
}

interface MapPageProps {
  onAsk: (question: string) => void;
}

export default function MapPage({ onAsk }: MapPageProps) {
  const [view, setView] = useState<MapPanelView>("map");
  const [legend, setLegend] = useState<LegendEntry[] | null>(null);
  const [legendError, setLegendError] = useState(false);
  const [category, setCategory] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [projects, setProjects] = useState<MappedRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // Paging: where the next page starts in the layer, and whether one exists.
  const [nextOffset, setNextOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState(false);
  // Bumped on every new search/filter, so a late "Show more" can't land in it.
  const listVersion = useRef(0);
  const projectList = useRef<HTMLUListElement | null>(null);
  // Index of the first card a "Show more" added, to move focus to it.
  const focusFrom = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchLegend()
      .then((entries) => !cancelled && setLegend(entries))
      .catch(() => !cancelled && setLegendError(true));
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const version = ++listVersion.current;
    setLoading(true);
    setError(false);
    setLoadingMore(false);
    setMoreError(false);
    fetchProjectsPage({ category, search, limit: PROJECT_LIMIT, offset: 0, seen: new Set() })
      .then((page) => {
        if (cancelled || version !== listVersion.current) return;
        setProjects(page.projects);
        setNextOffset(page.nextOffset);
        setHasMore(page.hasMore);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled || version !== listVersion.current) return;
        setError(true);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [category, search, attempt]);

  const showMore = () => {
    if (loadingMore) return;
    const version = listVersion.current;
    setLoadingMore(true);
    setMoreError(false);
    fetchProjectsPage({
      category,
      search,
      limit: PROJECT_LIMIT,
      offset: nextOffset,
      seen: new Set(projects.map(projectKey)),
    })
      .then((page) => {
        if (version !== listVersion.current) return;
        // Nothing new (the data changed underneath): stay on the last card,
        // since the button goes away.
        focusFrom.current = page.projects.length ? projects.length : projects.length - 1;
        setProjects((shown) => [...shown, ...page.projects]);
        setNextOffset(page.nextOffset);
        setHasMore(page.hasMore);
        setLoadingMore(false);
      })
      .catch(() => {
        if (version !== listVersion.current) return;
        setMoreError(true);
        setLoadingMore(false);
      });
  };

  // After "Show more", continue from the first new card.
  useEffect(() => {
    const from = focusFrom.current;
    if (from === null) return;
    focusFrom.current = null;
    projectList.current?.children[from]?.querySelector<HTMLElement>("button")?.focus();
  }, [projects]);

  const parcelIds = useMemo(
    () => projects.flatMap((p) => (p.location?.parcelId ? [p.location.parcelId] : [])),
    [projects],
  );
  const outlines = useParcelOutlines(parcelIds);

  const iconFor = useMemo(() => {
    const icons = new Map((legend || []).map((e) => [e.category, e.icon]));
    return (cat: string) => icons.get(cat) || null;
  }, [legend]);

  const submitSearch = (e: FormEvent) => {
    e.preventDefault();
    setSearch(searchInput.trim());
  };

  const reset = () => {
    setCategory("");
    setSearchInput("");
    setSearch("");
  };

  const filtered = !!(category || search);

  return (
    <>
      <PageHeader
        title="Explore Map"
        subtitle="View project locations, board decisions, and related records across the Village."
      />

      <div className={`map-layout${view === "story" ? " map-layout-story" : ""}`}>
        <div className="card map-card">
          <MapPanel onViewChange={setView} />
        </div>
        {view === "map" && (
          <aside className="card card-pad map-legend" aria-labelledby="map-legend-title">
            <h2 id="map-legend-title">Legend</h2>
            {legend ? (
              <ul className="legend-list">
                {legend.map((entry) => (
                  <li key={entry.category} className={category === entry.category ? "legend-active" : undefined}>
                    {entry.icon ? (
                      <img src={entry.icon} alt="" className="legend-icon" />
                    ) : (
                      <MapPinIcon size={18} className="legend-icon" />
                    )}
                    <span>{entry.label}</span>
                  </li>
                ))}
              </ul>
            ) : legendError ? (
              <p className="empty-note">Legend unavailable — open the map's own layer list.</p>
            ) : (
              <SkeletonRows count={4} />
            )}
            <p className="legend-note">Each point is a board agenda item with a mapped location.</p>
          </aside>
        )}
      </div>

      {/* #/map#projects links here (useAnchorScroll moves focus to the heading). */}
      <section id="projects" className="card card-pad map-projects" aria-labelledby="development-projects-title">
        <div className="card-head">
          <div>
            <h2 id="development-projects-title" tabIndex={-1}>
              Development Projects
            </h2>
            <p className="card-sub">
              Projects with a mapped location in Village board records, newest first. Search and filters cover the
              whole list.
            </p>
          </div>
          <a className="card-link" href={routeHref("records")}>
            View all records <ArrowRightIcon size={14} />
          </a>
        </div>

        <div className="project-filters">
          <form className="search-field project-search" role="search" onSubmit={submitSearch}>
            <label htmlFor="project-search-input" className="sr-only">
              Search projects by name
            </label>
            <input
              id="project-search-input"
              type="search"
              placeholder="Search projects…"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
            <button type="submit" className="search-field-btn" aria-label="Search projects">
              <SearchIcon size={18} />
            </button>
          </form>
          <div className="filter-chips" role="group" aria-label="Filter projects by category">
            <button type="button" className="chip" aria-pressed={!category} onClick={() => setCategory("")}>
              All
            </button>
            {(legend || []).map((entry) => (
              <button
                key={entry.category}
                type="button"
                className="chip"
                aria-pressed={category === entry.category}
                onClick={() => setCategory(entry.category)}
              >
                {shortCategory(entry.category)}
              </button>
            ))}
            <button type="button" className="btn-text" onClick={reset} disabled={!filtered}>
              Reset
            </button>
          </div>
        </div>

        {loading && <SkeletonRows count={2} />}

        {!loading && error && (
          <p className="empty-note">
            Couldn't load projects from the map layer.{" "}
            <button type="button" className="pulse-retry" onClick={() => setAttempt((a) => a + 1)}>
              Retry
            </button>
          </p>
        )}

        {!loading && !error && projects.length === 0 && (
          <p className="empty-note">
            No mapped projects match{search ? ` "${search}"` : ""}
            {category ? ` in ${shortCategory(category)}` : ""}.{" "}
            <button type="button" className="btn-text" onClick={reset}>
              Clear filters
            </button>
          </p>
        )}

        {!loading && !error && projects.length > 0 && (
          <>
            <ul className="project-grid" ref={projectList}>
              {projects.map((p) => {
                const icon = iconFor(p.category);
                const place = p.location && !isVillageWide(p.title) ? placeLabel(p.location.name) : "";
                return (
                  <li key={p.id}>
                    <button type="button" className="project-card" onClick={() => onAsk(`Tell me about ${p.title}`)}>
                      <LocationThumb
                        title={p.title}
                        category={p.category}
                        location={p.location}
                        outline={p.location?.parcelId ? outlines?.get(p.location.parcelId) : null}
                      />
                      {p.category && (
                        <span className="tag project-tag">
                          {icon && <img src={icon} alt="" />}
                          {shortCategory(p.category)}
                        </span>
                      )}
                      <span className="project-title">
                        <span className="sr-only">Ask about </span>
                        {p.title}
                      </span>
                      {place && (
                        <span className="project-place">
                          <MapPinIcon size={13} />
                          <span>
                            <span className="sr-only">Mapped at </span>
                            {place}
                          </span>
                        </span>
                      )}
                      <span className="project-foot">
                        <span className="project-meta">
                          {[formatShortDate(p.date), p.board].filter(Boolean).join(" · ")}
                        </span>
                        <ChevronRightIcon size={18} className="project-chevron" />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="project-more">
              {hasMore && (
                <button
                  type="button"
                  className="map-btn"
                  onClick={showMore}
                  // Not `disabled`: that would drop keyboard focus mid-load.
                  aria-disabled={loadingMore}
                >
                  {loadingMore ? "Loading…" : "Show more"}
                </button>
              )}
              {moreError && (
                <span className="empty-note">
                  Couldn't load more projects.{" "}
                  <button type="button" className="pulse-retry" onClick={showMore}>
                    Retry
                  </button>
                </span>
              )}
              <p className="sr-only" role="status">
                {loadingMore
                  ? "Loading more projects…"
                  : `Showing ${projects.length} ${projects.length === 1 ? "project" : "projects"}${
                      hasMore ? "" : ", all that match"
                    }.`}
              </p>
            </div>
            <div className="project-imagery-note">
              <p>
                Thumbnails show where each agenda item is mapped, in recent aerial imagery. They aren't renderings
                of what was proposed, and don't mean it has been built.
              </p>
              <ImageryCredit />
            </div>
          </>
        )}
      </section>
    </>
  );
}
