# Krikbuzz Live

A mobile-first live cricket match centre with ball-by-ball updates, predictions, fan chat and grounded AI.
**In progress:** see [PROJECT_STATUS.md](PROJECT_STATUS.md) for what works today.

**Stack:** MongoDB, Express, React (Vite), Node.js, Tailwind CSS

## Run it locally
Needs Node 22.12 or newer.

```bash
npm install
cp .env.example .env
npm run dev
```

Open http://localhost:5173. The database is optional until step 1.

## Test
```bash
npm test
```

## Deploy
Use an always-on Node host, because the simulator and WebSockets need a process that never sleeps.

| Setting | Value |
|---|---|
| Build command | `npm ci --include=dev && npm run build` |
| Start command | `npm start` |
| Health check path | `/api/health` |
| Environment | `NODE_ENV=production`, `MONGODB_URI` |

The host normally sets `PORT` itself.

## Docs
[Architecture](CLAUDE.md) · [API](API_DOCS.md) · [To do](TODO.md) · [Build notes](NOTES.md)
