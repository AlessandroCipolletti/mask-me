# Mask Me

Mask Me generates a consistent five-view fictional character with FAL Nano Banana 2, converts
those images into the MediaPipe canonical face UV layout, and applies the result to a local
realtime webcam feed with Three.js and Threlte.

Webcam frames and facial landmarks stay in the browser. Only text prompts and generated character
references use the server-side FAL integration.

## Local development

```bash
pnpm install
cp .env.example .env
# Add FAL_KEY and a random JOB_TOKEN_SECRET to .env
pnpm dev
```

Open `http://localhost:5173`, allow webcam access, and enter a character description. The default
black mask remains active while generation and processing run.

Useful checks:

```bash
pnpm check
pnpm lint
pnpm test
pnpm benchmark
pnpm exec playwright install chromium
pnpm test:e2e
```

## Deployment

`pnpm build` creates a static site in `build/`. Set `PUBLIC_API_BASE_URL` to the separately hosted
secure API origin, then upload `build/` to an HTTPS-capable host by FTP. The FAL key is never part
of this output.

`pnpm build:fullstack` creates the Cloudflare Worker build containing both the frontend and API:

```bash
wrangler secret put FAL_KEY
wrangler secret put JOB_TOKEN_SECRET
pnpm deploy
```

Before exposing generation publicly, also configure Turnstile, an origin allowlist, Cloudflare rate
limits, and FAL budget alerts. Use `CORS_ORIGIN=https://your-static-site.example` on a separate API
deployment. The included Worker rate-limit binding allows 10 generation submissions per client per
minute; use a different `namespace_id` if `1001` is already assigned in your Cloudflare account.

## Character compatibility

V1 is a 2.5D deformable face shell. It works best with human-topology characters that have two
visible eyes, a nose, and a mouth. Highly abstract faces, long snouts, extra eyes, and geometry
outside MediaPipe's face oval can fail automatic conversion. Failed conversion leaves the previous
mask active and asks the user to regenerate.

## License

MIT. See `LICENSE`.
