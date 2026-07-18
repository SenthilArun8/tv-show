# Analytics ingest endpoint (B5)

The client (`src/lib/analytics.ts`) batches `{ agent_id, metric, ts }`
events and POSTs them as `{ "events": [...] }` JSON to
`VITE_ANALYTICS_ENDPOINT` every ~30s, and once more via
`navigator.sendBeacon` on `pagehide`. With the env var unset (the
default), it logs to the console and buffers into
`localStorage["analytics_dev_buffer"]` instead — safe for local dev,
no network calls.

Metrics: `view` (icon clicked), `pin`, `unpin`, `dialog_open`,
`thought_view`. Weighting for spotlight scoring (addendum §5):
pins ≫ scene_attendance > dialog_opens > views — pins are commitment,
views are noise.

## Reference endpoint (host anywhere — this is intentionally "one dumb endpoint")

No auth, no PII, anonymous, rate-limited by IP. Any of these work; pick
whatever matches Senthil's existing cloud account:

- **Cloudflare Worker + KV** — cheapest, closest to "dumb ingest."
- **Vercel/Netlify serverless function + a KV/Redis add-on.**
- **A single tiny Node process behind the existing static host**, writing
  to a flat append-only log or SQLite file, if the host isn't purely static.

Minimal reference implementation (Cloudflare Worker + KV counters —
adapt directly to any of the above, the logic is the same everywhere):

```ts
// worker.ts
export interface Env {
  ANALYTICS_KV: KVNamespace;
}

const RATE_LIMIT_PER_MINUTE = 60;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method !== "POST") return new Response("Method Not Allowed", { status: 405 });

    const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
    const rateKey = `rate:${ip}:${Math.floor(Date.now() / 60_000)}`;
    const count = parseInt((await env.ANALYTICS_KV.get(rateKey)) ?? "0", 10);
    if (count > RATE_LIMIT_PER_MINUTE) return new Response("Too Many Requests", { status: 429 });
    await env.ANALYTICS_KV.put(rateKey, String(count + 1), { expirationTtl: 120 });

    const body = (await request.json()) as { events?: { agent_id: string; metric: string; ts: number }[] };
    const events = Array.isArray(body.events) ? body.events : [];
    const window = new Date().toISOString().slice(0, 10); // daily window, coarse is fine

    for (const e of events) {
      if (!e.agent_id || !e.metric) continue;
      const counterKey = `counter:${window}:${e.agent_id}:${e.metric}`;
      const current = parseInt((await env.ANALYTICS_KV.get(counterKey)) ?? "0", 10);
      await env.ANALYTICS_KV.put(counterKey, String(current + 1));
    }

    return new Response(null, { status: 204 });
  }
};
```

## Aggregate read path (for the nightly generation job)

The director pass (M2+) reads yesterday's window by listing
`counter:<date>:*` keys and summing per `agent_id`/`metric` — one pass,
no query language needed at this scale. A simple table for Senthil
(agent × window × metric counts) is enough to start; promotion/spotlight
decisions stay human+director, per addendum §5.

## Wiring it up

Set `VITE_ANALYTICS_ENDPOINT=https://<worker-subdomain>.workers.dev` (or
equivalent) in the site's build environment. Leave it unset anywhere
that isn't production — the dev fallback is deliberate, not a bug.
