# Build & Deployment Guide

## Production Build
```bash
bun install        # or npm install
bun run typecheck  # strict TypeScript validation
bun run test       # run all 10 retail QA scenarios
bun run build      # outputs optimized PWA bundle to dist/
```

The production output in `dist/` includes:
- Minified React/TypeScript assets
- `manifest.webmanifest`
- `sw.js` + Workbox runtime cache
- PWA icons (`192x192`, `512x512`, `maskable`, `apple-touch-icon`)

## Local Production Preview
```bash
bun run preview
```

## Hosting Options
Because the app is a static HTTPS-ready SPA + PWA, you can deploy `dist/` to:
- **Firebase Hosting** (`firebase deploy --only hosting`)
- **Google Cloud Run** (serving `dist/` via Node/Nginx)
- **Vercel / Netlify / Cloudflare Pages**

Ensure SPA fallback rewrites (`/* → /index.html`) are enabled and that HTTPS is forced so Android PWA installation and offline Service Workers activate properly.
