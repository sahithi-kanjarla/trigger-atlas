// A tiny data-loading hook used by every page: runs `fetcher` when `deps` change and
// cancels the old request if they change again before it finishes.

import { useEffect, useState } from "react";

/** null = still loading; otherwise either data or an error message. */
export type Load<T> = { data?: T; error?: string };

export function useLoad<T>(fetcher: (signal: AbortSignal) => Promise<T>, deps: unknown[]): Load<T> | null {
  const [state, setState] = useState<Load<T> | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    setState(null);
    fetcher(controller.signal)
      .then((data) => setState({ data }))
      .catch((e) => { if (e.name !== "AbortError") setState({ error: e.message }); });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return state;
}
