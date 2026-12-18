import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import Sidebar from "./components/Sidebar/Sidebar";
import TopBar from "./components/TopBar/TopBar";
import ReportDialog, { type ReportPrefill } from "./components/ReportDialog/ReportDialog";
import DisclaimerModal from "./components/DisclaimerModal/DisclaimerModal";
import HomePage from "./pages/HomePage";
import AskPage from "./pages/AskPage";
import RecordsPage from "./pages/RecordsPage";
import MeetingsPage from "./pages/MeetingsPage";
import PulsePage from "./pages/PulsePage";
import { useAnchorScroll } from "./hooks/useAnchorScroll";
import { useChat } from "./hooks/useChat";
import { useMeetings } from "./hooks/useMeetings";
import { useMediaQuery } from "./hooks/useMediaQuery";
import { ROUTE_LABELS, navigate, parseAnchor, useAnchor, useRoute, type Route } from "./lib/router";
import "./App.css";
import "./pages/pages.css";
import "./theme-dark.css";

// The map page pulls in the ArcGIS SDK; load it only when the map is opened.
const MapPage = lazy(() => import("./pages/MapPage"));

const BASE_TITLE = "Engage Estero — Planning & Zoning Records";

export default function App() {
  const route = useRoute();
  const anchor = useAnchor();
  const { messages, send, newChat } = useChat();
  const { hasUpcomingWithinWeek } = useMeetings(3);
  const drawer = useMediaQuery("(max-width: 900px)");
  const [navOpen, setNavOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportPrefill, setReportPrefill] = useState<ReportPrefill | null>(null);
  const mainRef = useRef<HTMLElement | null>(null);

  // The map iframe is mounted on first visit and then only hidden, never
  // unmounted — reloading the Esri app is slow and loses the visitor's
  // pan/zoom (same reason the old Map/Pulse tabs kept it mounted).
  const [mapVisited, setMapVisited] = useState(route === "map");
  if (route === "map" && !mapVisited) setMapVisited(true);

  // Dismissing the drawer returns focus to the menu button — after the
  // re-render, since #app-body is inert until the drawer is closed.
  const closeNav = useCallback(() => {
    if (!navOpen) return;
    setNavOpen(false);
    requestAnimationFrame(() => document.getElementById("nav-toggle")?.focus());
  }, [navOpen]);
  const navigateFromNav = useCallback(() => setNavOpen(false), []);

  // Page change: retitle, start at the top, and move focus to the new page
  // so screen readers announce it (skipped on first load).
  const firstRouteRef = useRef(true);
  useEffect(() => {
    document.title = route === "home" ? BASE_TITLE : `${ROUTE_LABELS[route]} · Engage Estero`;
    if (firstRouteRef.current) {
      firstRouteRef.current = false;
      return;
    }
    mainRef.current?.scrollTo(0, 0);
    // A link to a section (#/map#projects) hands focus to that section's
    // heading instead.
    if (!parseAnchor(window.location.hash)) mainRef.current?.focus({ preventScroll: true });
  }, [route]);
  // Declared after the effect above, so it runs after the scroll to the top.
  useAnchorScroll(anchor, route, mainRef);

  /** Send a question from anywhere (Home quick search, record rows, …) and
   * take the visitor to the conversation. */
  const ask = useCallback(
    (text: string) => {
      navigate("ask");
      void send(text);
    },
    [send],
  );

  const openReport = useCallback((prefill?: ReportPrefill) => {
    setReportPrefill(prefill || null);
    setReportOpen(true);
  }, []);

  const busy = messages.some((m) => m.role === "bot" && m.streaming);

  const renderPage = (r: Exclude<Route, "map">) => {
    switch (r) {
      case "home":
        return <HomePage onAsk={ask} />;
      case "ask":
        return <AskPage messages={messages} onSend={send} busy={busy} onReport={openReport} onNewChat={newChat} />;
      case "records":
        return <RecordsPage onAsk={ask} />;
      case "meetings":
        return <MeetingsPage />;
      case "pulse":
        return <PulsePage onAsk={ask} />;
    }
  };

  return (
    <>
      <DisclaimerModal onFeedback={() => openReport({ kind: "other" })} />
      <button type="button" className="skip-link" onClick={() => mainRef.current?.focus()}>
        Skip to content
      </button>
      <div id="app-shell">
        <Sidebar
          route={route}
          drawer={drawer}
          open={navOpen}
          onClose={closeNav}
          onNavigate={navigateFromNav}
          meetingThisWeek={hasUpcomingWithinWeek}
        />
        {/* inert while the drawer is open, so focus can't wander behind it */}
        <div id="app-body" inert={drawer && navOpen}>
          <TopBar
            onOpenNav={drawer ? () => setNavOpen(true) : undefined}
            navOpen={navOpen}
            onAsk={route === "ask" ? undefined : ask}
          />
          <main id="main" ref={mainRef} tabIndex={-1} className={`app-main app-main-${route}`}>
            {mapVisited && (
              <div className="page page-map" hidden={route !== "map"}>
                <Suspense fallback={null}>
                  <MapPage onAsk={ask} />
                </Suspense>
              </div>
            )}
            {route !== "map" && <div className={`page page-${route}`}>{renderPage(route)}</div>}
          </main>
        </div>
      </div>
      <ReportDialog open={reportOpen} onClose={() => setReportOpen(false)} prefill={reportPrefill} />
    </>
  );
}
