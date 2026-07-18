/**
 * B5 / R4 reference analytics ingest endpoint — "one dumb endpoint."
 * No auth, no PII, anonymous, rate-limited by IP. Batches
 * { agent_id, metric, ts } events from src/lib/analytics.ts into daily
 * per-agent/per-metric counters in KV.
 *
 * Deploy: `wrangler deploy` from this directory (see wrangler.toml).
 * Requires a KV namespace bound as ANALYTICS_KV — create one with
 * `wrangler kv namespace create ANALYTICS_KV` and paste the id into
 * wrangler.toml before deploying.
 */

export interface Env {
  ANALYTICS_KV: KVNamespace;
}

interface IncomingEvent {
  agent_id: string;
  metric: string;
  ts: number;
}

const RATE_LIMIT_PER_MINUTE = 60;
const ALLOWED_METRICS = new Set(["view", "pin", "unpin", "dialog_open", "thought_view"]);

function corsHeaders(): HeadersInit {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type"
  };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders() });
    }
    if (request.method !== "POST") {
      return new Response("Method Not Allowed", { status: 405, headers: corsHeaders() });
    }

    const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
    const rateKey = `rate:${ip}:${Math.floor(Date.now() / 60_000)}`;
    const count = parseInt((await env.ANALYTICS_KV.get(rateKey)) ?? "0", 10);
    if (count > RATE_LIMIT_PER_MINUTE) {
      return new Response("Too Many Requests", { status: 429, headers: corsHeaders() });
    }
    await env.ANALYTICS_KV.put(rateKey, String(count + 1), { expirationTtl: 120 });

    let body: { events?: IncomingEvent[] };
    try {
      body = (await request.json()) as { events?: IncomingEvent[] };
    } catch {
      return new Response("Bad Request", { status: 400, headers: corsHeaders() });
    }

    const events = Array.isArray(body.events) ? body.events : [];
    const window = new Date().toISOString().slice(0, 10); // daily window, coarse is fine

    for (const e of events) {
      if (!e || typeof e.agent_id !== "string" || !ALLOWED_METRICS.has(e.metric)) continue;
      const counterKey = `counter:${window}:${e.agent_id}:${e.metric}`;
      const current = parseInt((await env.ANALYTICS_KV.get(counterKey)) ?? "0", 10);
      await env.ANALYTICS_KV.put(counterKey, String(current + 1));
    }

    return new Response(null, { status: 204, headers: corsHeaders() });
  }
};
