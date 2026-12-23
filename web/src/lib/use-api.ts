"use client";

import { useCallback, useEffect, useState } from "react";
import { api, ApiError, WRITE_EVENT } from "@/lib/api";

type Result<T> = { path: string; key: string; data?: T; error?: ApiError };

/**
 * Loads a GET endpoint. `loading` is true until the current path has answered, and `reload` asks again.
 * During a reload `data` is still the last answer for the same path, so a count doesn't blink.
 * Pass null to skip the request.
 */
export function useApi<T>(path: string | null) {
  const [tick, setTick] = useState(0);
  const [result, setResult] = useState<Result<T> | null>(null);
  const key = `${path}#${tick}`;

  useEffect(() => {
    if (path === null) return;
    const ctrl = new AbortController();
    api<T>(path, { signal: ctrl.signal })
      .then((data) => setResult({ path, key, data }))
      .catch((e) => { if (!ctrl.signal.aborted) setResult({ path, key, error: e instanceof ApiError ? e : new ApiError(0) }); });
    return () => ctrl.abort();
  }, [path, key]);

  const current = result?.key === key ? result : null;
  const reload = useCallback(() => setTick((t) => t + 1), []);
  const data = current ? current.data : result?.path === path ? result?.data : undefined;
  return { data, error: current?.error, loading: path !== null && !current, reload };
}

/** Keeps a count that stays on screen across pages up to date: reloads after any write here, and every 30 seconds. */
export function useLive<T extends { reload: () => void }>(result: T): T {
  const { reload } = result;
  useEffect(() => {
    const t = setInterval(reload, 30_000);
    window.addEventListener(WRITE_EVENT, reload);
    return () => { clearInterval(t); window.removeEventListener(WRITE_EVENT, reload); };
  }, [reload]);
  return result;
}
