# Lavino customer menu

Run the web frontend:

```bash
npm ci
npm run dev
```

Open the URL printed by Vite to view the menu at `/`. Start FastAPI using the
[repository instructions](../README.md). Vite forwards `/api` and `/uploads`
to FastAPI on `127.0.0.1:4000`.

Production builds use the site's `/api` path by default. Configure the
production reverse proxy to forward it to FastAPI. Set `VITE_API_URL` when
building for a separately hosted API.
