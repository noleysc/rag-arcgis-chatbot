import { useEffect, useRef, type RefObject } from "react";
import type { Route } from "../lib/router";

/** Give up waiting for a section that never renders. */
const FIND_TIMEOUT_MS = 10_000;
/** Keep the section in place this long while the page above it loads. */
const SETTLE_MS = 8_000;

function isShown(el: HTMLElement): boolean {
  return el.getClientRects().length > 0;
}

/** Put `target` at the top of `scroller` (less its scroll-margin-top).
 * Only the scroller moves: scrollIntoView would also scroll the document
 * whenever anything makes it taller than the window, shifting the whole
 * app shell up under the sidebar and header. */
function scrollToTarget(scroller: HTMLElement, target: HTMLElement, smooth: boolean): void {
  const margin = parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
  const offset = target.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
  scroller.scrollTo({ top: scroller.scrollTop + offset - margin, behavior: smooth ? "smooth" : "auto" });
}

/**
 * Scroll to the section a hash names (#/map#projects → id="projects") inside
 * `scroller`, and move focus to its heading.
 *
 * Covers a first load, a lazily loaded page whose section only appears once
 * its chunk arrives, arriving from another page, and the hash changing while
 * the page is already open. App skips its usual scroll-to-top when the hash
 * has a section, so this is the only scroll.
 *
 * Content above the section can still grow after the jump (on narrow screens
 * the map legend loads in above the projects list), so the section is held
 * at the top until the page settles or the visitor scrolls on their own.
 */
export function useAnchorScroll(anchor: string, route: Route, scroller: RefObject<HTMLElement | null>): void {
  const lastRoute = useRef<Route | null>(null);

  useEffect(() => {
    // Smooth only when the visitor is already on the page, so the movement
    // shows where they went; a new page or a first load jumps.
    const samePage = lastRoute.current === route;
    lastRoute.current = route;
    const main = scroller.current;
    if (!anchor || !main) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const cleanups: Array<() => void> = [];

    const hold = (target: HTMLElement) => {
      let pinning = true;
      const stopPinning = () => {
        pinning = false;
      };
      // Re-align only when something actually changed height; the observer's
      // first call just reports the sizes it started with.
      const heights = new Map<Element, number>();
      const resize = new ResizeObserver((entries) => {
        let grew = false;
        for (const entry of entries) {
          const height = entry.contentRect.height;
          const before = heights.get(entry.target);
          heights.set(entry.target, height);
          if (before !== undefined && before !== height) grew = true;
        }
        if (grew && pinning) scrollToTarget(main, target, false);
      });
      for (const child of Array.from(main.children)) resize.observe(child);
      const settle = window.setTimeout(stopPinning, SETTLE_MS);
      // Any scroll the visitor starts is theirs to keep.
      const intents = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
      for (const type of intents) main.addEventListener(type, stopPinning, { passive: true });
      cleanups.push(() => {
        resize.disconnect();
        window.clearTimeout(settle);
        for (const type of intents) main.removeEventListener(type, stopPinning);
      });
    };

    const go = (target: HTMLElement) => {
      scrollToTarget(main, target, samePage && !reduceMotion);
      const heading = target.querySelector<HTMLElement>("h1, h2, h3") ?? target;
      if (!heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
      heading.focus({ preventScroll: true });
      hold(target);
    };

    const find = () => {
      const el = document.getElementById(anchor);
      return el && main.contains(el) && isShown(el) ? el : null;
    };

    const found = find();
    if (found) {
      go(found);
    } else {
      // The page (or its lazy chunk) hasn't rendered the section yet.
      let watch: MutationObserver | null = null;
      let timeout = 0;
      const stopWatching = () => {
        watch?.disconnect();
        window.clearTimeout(timeout);
      };
      watch = new MutationObserver(() => {
        const el = find();
        if (!el) return;
        stopWatching();
        go(el);
      });
      watch.observe(main, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
      timeout = window.setTimeout(stopWatching, FIND_TIMEOUT_MS);
      cleanups.push(stopWatching);
    }

    return () => {
      for (const cleanup of cleanups) cleanup();
    };
  }, [anchor, route, scroller]);
}
