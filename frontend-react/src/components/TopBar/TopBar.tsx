import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Moon, Sun } from "lucide-react";
import { useLayerData } from "../../hooks/useLayerData";
import { useTheme } from "../../hooks/useTheme";
import { formatShortDate } from "../../lib/dates";
import { fetchRecordsSummary } from "../../lib/recordsApi";
import { ArrowRightIcon, MenuIcon, SearchIcon } from "../Icons/Icons";

const ADMIN_TOKEN_KEY = "ee_admin_token";

function hasAdminToken(): boolean {
  try {
    return !!localStorage.getItem(ADMIN_TOKEN_KEY);
  } catch {
    return false;
  }
}

interface TopBarProps {
  /** Hamburger for the off-canvas sidebar; omitted on wide screens. */
  onOpenNav?: () => void;
  navOpen: boolean;
  /** Ask the assistant from the header search. Omitted on the Ask page,
   * where the chat composer is the input. */
  onAsk?: (question: string) => void;
}

export default function TopBar({ onOpenNav, navOpen, onAsk }: TopBarProps) {
  const [isAdmin, setIsAdmin] = useState(hasAdminToken);
  const [query, setQuery] = useState("");
  // When the board records the site and chatbot serve last changed.
  const records = useLayerData(fetchRecordsSummary);
  const newestMeeting = records?.latestMeeting
    ? `Newest meeting on file: ${formatShortDate(records.latestMeeting)}`
    : undefined;
  const [theme, toggleTheme] = useTheme();
  const dark = theme === "dark";

  useEffect(() => {
    // admin.html runs in its own tab/bundle and writes this key on login —
    // the storage event only fires in *other* tabs, which is exactly the
    // case we want (this chat tab picking up a login that just happened
    // elsewhere without needing a reload).
    const onStorage = (e: StorageEvent) => {
      if (e.key === ADMIN_TOKEN_KEY || e.key === null) setIsAdmin(hasAdminToken());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const q = query.trim();
    if (!q || !onAsk) return;
    onAsk(q);
    setQuery("");
  };

  return (
    <header id="topbar">
      <div id="topbar-left">
        {onOpenNav && (
          <button
            type="button"
            id="nav-toggle"
            onClick={onOpenNav}
            aria-label="Open menu"
            aria-controls="sidebar"
            aria-expanded={navOpen}
          >
            <MenuIcon size={22} />
          </button>
        )}
        {onAsk && (
          <form className="topbar-search" role="search" onSubmit={submit}>
            <SearchIcon size={18} />
            <label htmlFor="topbar-search-input" className="sr-only">
              Ask about a project, meeting, or place in Estero
            </label>
            <input
              id="topbar-search-input"
              type="search"
              placeholder="Ask about a project, meeting, or place in Estero…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button type="submit" className="topbar-search-btn" aria-label="Ask" disabled={!query.trim()}>
              <ArrowRightIcon size={16} />
            </button>
          </form>
        )}
      </div>
      <div id="topbar-right">
        {/* No stamp, no label: the meeting date never stands in for it. */}
        {records?.updatedOn && (
          <p className="topbar-updated" title={newestMeeting}>
            <span className="topbar-updated-dot" aria-hidden="true" />
            <span>
              Updated On
              <strong>{formatShortDate(records.updatedOn)}</strong>
              {/* The tooltip isn't reachable by keyboard or screen reader. */}
              {newestMeeting && <span className="sr-only">{`. ${newestMeeting}`}</span>}
            </span>
          </p>
        )}
        {isAdmin && (
          <a
            className="topbar-btn"
            href={`${import.meta.env.BASE_URL}admin.html`}
            title="Administrator console"
          >
            Admin
          </a>
        )}
        <button
          type="button"
          className="theme-toggle"
          onClick={toggleTheme}
          aria-pressed={dark}
          title={dark ? "Switch to light mode" : "Switch to dark mode"}
        >
          {dark ? <Sun size={18} strokeWidth={1.8} /> : <Moon size={18} strokeWidth={1.8} />}
          <span className="sr-only">Dark mode</span>
        </button>
      </div>
    </header>
  );
}
