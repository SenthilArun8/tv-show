# The Stage — analytics ingest Worker

Reference implementation of the B5 "one dumb endpoint" (see
`../docs/analytics-endpoint.md` for the full design). This directory
is ready to deploy as-is; it was **not** deployed by Claude Code —
doing so requires Senthil's own Cloudflare account and `wrangler`
login, which aren't available in this environment.

## Deploy (Senthil, one-time)

```
cd analytics-worker
npm install
npx wrangler login                                  # opens a browser, authorizes your Cloudflare account
npx wrangler kv namespace create ANALYTICS_KV        # prints an id
# paste that id into wrangler.toml's [[kv_namespaces]] id field
npx wrangler deploy
```

`wrangler deploy` prints the Worker's URL
(`https://the-stage-analytics.<your-subdomain>.workers.dev`).

## Point the client at it

Set `VITE_ANALYTICS_ENDPOINT` to that URL in the site's build
environment (e.g. `.env.production`, or your host's env var settings)
and rebuild. With it unset (the default), the client logs to the
console and buffers into `localStorage` instead of making network
calls — safe for local dev, so don't set this anywhere except a real
deploy.

## Verify it's working

```
curl -i -X POST https://the-stage-analytics.<subdomain>.workers.dev \
  -H "Content-Type: application/json" \
  -d '{"events":[{"agent_id":"agent_0347","metric":"view","ts":1234567890}]}'
```

Expect `204 No Content`. Then check the counter landed:

```
npx wrangler kv key list --namespace-id <your-namespace-id> --prefix "counter:"
```
