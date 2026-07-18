/**
 * B5 (addendum §5): attention analytics — the site's first backend
 * component. Client batches events and flushes periodically / on
 * pagehide via `navigator.sendBeacon`. No auth, no PII, anonymous.
 *
 * Endpoint is configurable via VITE_ANALYTICS_ENDPOINT; unset in dev,
 * so it falls back to logging + a localStorage ring buffer instead of
 * failing requests against nothing. See docs/analytics-endpoint.md for
 * the reference server implementation and the aggregate read path.
 */

export type AnalyticsMetric = "view" | "pin" | "unpin" | "dialog_open" | "thought_view";

export interface AnalyticsEvent {
  agent_id: string;
  metric: AnalyticsMetric;
  ts: number;
}

const FLUSH_INTERVAL_MS = 30_000;
const DEV_BUFFER_KEY = "analytics_dev_buffer";
const DEV_BUFFER_MAX = 200;

const ENDPOINT: string | undefined = import.meta.env.VITE_ANALYTICS_ENDPOINT as string | undefined;

let queue: AnalyticsEvent[] = [];
let timer: ReturnType<typeof setInterval> | undefined;

export function track(agent_id: string, metric: AnalyticsMetric): void {
  queue.push({ agent_id, metric, ts: Date.now() });
}

function flush(useBeacon: boolean): void {
  if (queue.length === 0) return;
  const batch = queue;
  queue = [];

  if (!ENDPOINT) {
    console.debug(`[analytics] dev fallback — ${batch.length} event(s)`, batch);
    try {
      const raw = localStorage.getItem(DEV_BUFFER_KEY);
      const existing: AnalyticsEvent[] = raw ? JSON.parse(raw) : [];
      const combined = [...existing, ...batch].slice(-DEV_BUFFER_MAX);
      localStorage.setItem(DEV_BUFFER_KEY, JSON.stringify(combined));
    } catch {
      /* localStorage unavailable — the console.debug above is enough for dev. */
    }
    return;
  }

  const payload = JSON.stringify({ events: batch });
  if (useBeacon && navigator.sendBeacon) {
    const ok = navigator.sendBeacon(ENDPOINT, new Blob([payload], { type: "application/json" }));
    if (ok) return;
  }
  // Fallback for the periodic timer path (sendBeacon is required on
  // pagehide, but a normal fetch is fine — and more debuggable — on a timer).
  fetch(ENDPOINT, { method: "POST", body: payload, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(
    (err) => console.warn("[analytics] flush failed", err)
  );
}

export function initAnalytics(): void {
  if (timer) return;
  timer = setInterval(() => flush(false), FLUSH_INTERVAL_MS);
  window.addEventListener("pagehide", () => flush(true));
}
