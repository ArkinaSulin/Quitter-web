// src/packages/infra/lib/requestFailures.ts
// Session-scoped counter of non-2xx Supabase HTTP responses.
//
// The app never throws on a failed query: every caller logs and keeps its last
// state, so a broken table silently degrades play. This turns "the dashboard
// said most requests failed" into a number measured on the client, grouped by
// path. Installed once by `supabaseClient` before the client is created, and it
// never throws - a telemetry failure must not break a request.

export interface RequestFailureSummary {
  path: string;
  status: number;
  count: number;
  lastAt: number;
}

interface FailureEntry {
  status: number;
  count: number;
  lastAt: number;
}

const counts = new Map<string, FailureEntry>();
let installed = false;
let lastWarnAt = 0;
const WARN_INTERVAL_MS = 60_000;

/** Pathname used as the summary key; the raw string when the URL is relative. */
export function requestPath(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
}

/** True only for http(s) requests to the project's own origin. */
export function isCountableRequest(url: string, origin: string): boolean {
  try {
    const parsed = new URL(url);
    return /^https?:$/.test(parsed.protocol) && parsed.origin === origin;
  } catch {
    return false;
  }
}

function record(path: string, status: number): void {
  const entry = counts.get(path) ?? { status, count: 0, lastAt: 0 };
  entry.status = status;
  entry.count += 1;
  entry.lastAt = Date.now();
  counts.set(path, entry);
  const now = Date.now();
  if (now - lastWarnAt > WARN_INTERVAL_MS) {
    lastWarnAt = now;
    console.warn('[Requests] non-2xx responses this session:', requestFailureSummary());
  }
}

/** Non-2xx responses this session, most frequent first. */
export function requestFailureSummary(): RequestFailureSummary[] {
  return Array.from(counts.entries())
    .map(([path, entry]) => ({ path, status: entry.status, count: entry.count, lastAt: entry.lastAt }))
    .sort((a, b) => b.count - a.count);
}

/** Clears the session counter (called by the debug hook, and by tests). */
export function resetRequestFailures(): void {
  counts.clear();
  lastWarnAt = 0;
}

/**
 * Wrap `window.fetch` so every non-2xx response to the Supabase origin is counted
 * and a throttled console warning summarizes the session. Also exposes
 * `window.__quitterRequests = { summary(), reset() }` for the browser console.
 */
export function installRequestFailureCounter(baseUrl: string): void {
  if (installed || typeof window === 'undefined' || typeof window.fetch !== 'function') return;
  installed = true;
  let origin = '';
  try {
    origin = new URL(baseUrl).origin;
  } catch {
    return;
  }
  const original = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const response = await original(input, init);
    try {
      const url = typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : input instanceof Request
            ? input.url
            : '';
      if (response.status >= 400 && url && isCountableRequest(url, origin)) {
        record(requestPath(url), response.status);
      }
    } catch {
      // never break a request for telemetry
    }
    return response;
  };
  (window as unknown as { __quitterRequests?: unknown }).__quitterRequests = {
    summary: requestFailureSummary,
    reset: resetRequestFailures,
  };
}
