"use client";

import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";

type Result<T> = { key: string; data?: T; error?: ApiError };

/**
 * Loads a GET endpoint. `loading` is true until the current path has answered, and `reload` asks again.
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
      .then((data) => setResult({ key, data }))
      .catch((e) => { if (!ctrl.signal.aborted) setResult({ key, error: e instanceof ApiError ? e : new ApiError(0) }); });
    return () => ctrl.abort();
  }, [path, key]);

  const current = result?.key === key ? result : null;
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data: current?.data, error: current?.error, loading: path !== null && !current, reload };
}
