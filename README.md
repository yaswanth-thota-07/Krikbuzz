# Krikbuzz Live

A mobile-first live cricket match centre with ball-by-ball updates, predictions, fan chat and grounded AI.
![Live score, predictions and scorecard on a phone](docs/screens.png)

**Live:** https://krikbuzz-53vv.onrender.com · Solo entry for the India AI Open Challenge, Round 2

**Stack:** MongoDB, Express, React (Vite), Node.js, Tailwind CSS, WebSockets (`ws`), Redis (optional), Gemini, three.js

## What it does
- **Live score:** a simulated match bowls a ball every 2.5 s, forever. Every fan gets the same ball at the same moment over a WebSocket, and a fan who reconnects gets every ball they missed, in order.
- **Predictions:** guess the runs of the next over (`0-5`, `6-10`, `11+`). Overs lock on their first ball, points are worked out by code, and there is a leaderboard for each match.
- **Fan chat:** every message is checked by a word list and Gemini before anyone sees it, with limits per fan and per match.
- **Grounded AI:** commentary on every ball, "Ask the match" questions, and an innings summary. Code calculates every number; the AI only chooses the words, and each line is checked against the facts. Without the AI, every feature still works in a simpler form.
- **Built for a crowd:** opening the app costs no database query, and more servers can share one match through Redis.

How it works, and why: [ARCHITECTURE.md](ARCHITECTURE.md).

## Run it locally
Needs Node 22.12 or newer.

```bash
npm install
cp .env.example .env
```

Fill in `MONGODB_URI` and `JWT_SECRET` in `.env`; the file explains each value. Then:

```bash
npm run dev
```

Open http://localhost:5173.

For the AI features, add a `GEMINI_API_KEY`. The app also runs without one: commentary, questions, summaries and chat moderation then use their simpler forms. When Google is busy, the server tries `GEMINI_FALLBACK_MODEL`.

To create an admin, set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `.env` and run `npm run seed:admin`.

## Extras
![A ball, a six and a wicket in the 3D stadium](docs/stadium.png)

- **3D stadium:** tap "Watch in 3D" on the Live tab. Drag, or use the arrow keys, to look around.
- **Wicket notifications:** run `npm run keys:push`, and copy the two keys and your address into the `VAPID_*` values in `.env`.
- **Offline and notifications** work only in the built app: `npm run build`, then `npm start`, then http://localhost:4000. On a phone they need HTTPS. On an iPhone, add the app to the Home Screen first.
- **Voice questions** appear in browsers with speech recognition, such as Chrome.

## Test
```bash
npm test
```
Tests use a temporary MongoDB, never the one in `.env`. The first run downloads it, so it takes longer.

To check a running server with 50 fans, some of whom drop out and return:
```bash
npm run test:load -- --url http://localhost:4000 --clients 50 --seconds 60
```

To check that a crowd opening the app at the same moment does not slow down the fans who are already watching:
```bash
npm run test:stampede -- --url http://localhost:4000 --fans 1000
```

## Run two servers
Needs Redis, for example `docker run -p 6379:6379 redis`. Set `REDIS_URL=redis://localhost:6379` in `.env`, then build once and start each in its own terminal:

```bash
npm run build
PORT=4000 npm start
PORT=4001 npm start
```

Open http://localhost:4000 and http://localhost:4001 side by side. To test both at once:

```bash
npm run test:load -- --url http://localhost:4000,http://localhost:4001 --clients 50 --seconds 60
```

`TEST_REDIS_URL=redis://localhost:6379 npm test` also runs the tests that need Redis.

## Deploy
Use an always-on Node host, because the simulator and WebSockets need a process that never sleeps.

| Setting | Value |
|---|---|
| Build command | `npm ci --include=dev && npm run build` |
| Start command | `npm start` |
| Health check path | `/api/health` |
| Environment | `NODE_ENV=production`, `MONGODB_URI`, `JWT_SECRET`, `GEMINI_API_KEY`; the three `VAPID_*` values for notifications; `REDIS_URL` only for more than one server |

On a free plan that sleeps when idle (such as Render's), point an uptime monitor at `/api/health` every 5 minutes, so the match keeps running.

The host normally sets `PORT` itself.

## Docs
- [ARCHITECTURE.md](ARCHITECTURE.md): how it works, and what breaks first at 100,000 fans
- [API_DOCS.md](API_DOCS.md): every endpoint and WebSocket message
- [NOTES.md](NOTES.md): build notes, step by step: what broke, and where the AI helped
- [PROJECT_STATUS.md](PROJECT_STATUS.md) and [TODO.md](TODO.md): what is done and what is left
- [CLAUDE.md](CLAUDE.md): the rules the code must keep
