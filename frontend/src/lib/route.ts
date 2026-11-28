// Page switching with the URL hash (#/insights). Four pages don't need a router library:
// the browser fires "hashchange" when the hash changes, and back/forward just work.

import { useEffect, useState } from "react";

export const PAGES = [
  { path: "/", label: "Start here" },
  { path: "/map", label: "Map" },
  { path: "/hyderabad", label: "Hyderabad" },
  { path: "/insights", label: "Insights" },
  { path: "/how-it-works", label: "How it works" },
] as const;

export type PagePath = (typeof PAGES)[number]["path"];

function current(): PagePath {
  const path = window.location.hash.replace(/^#/, "") || "/";
  return PAGES.some((p) => p.path === path) ? (path as PagePath) : "/";
}

export function useRoute(): PagePath {
  const [path, setPath] = useState(current);
  useEffect(() => {
    const onChange = () => setPath(current());
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return path;
}
