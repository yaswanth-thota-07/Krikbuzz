# Project status

Last updated: 21 Dec 2026

| Step | Feature | Status |
|---|---|---|
| 0 | Project structure, docs, health check | Code done, deployment pending |
| 1 | M1 Auth and roles | Merged; not yet run against real MongoDB |
| 2 | M2 Simulator and scorecard | Merged; not yet run against real MongoDB |
| 3 | M3 Realtime and replay | Merged; run the load test on the live link after deploying |
| 4 | M4 Predictions and leaderboard | Server done, screen comes in step 5; run `npm test` against real MongoDB |
| 5 | M7 Basic mobile UI | Not started |
| 6 | M5 Fan chat | Not started |
| 7 | M6a AI commentary | Not started |
| 8 | M6b Ask the match | Not started |
| 9 | M7 Polish and accessibility | Not started |
| 10 | Full testing on the live link | Not started |
| 11 | Bonus, G1, G2 | Not started |

## Working now
- `GET /api/health`
- Signup, login and `GET /api/auth/me`, with bcrypt passwords and 7-day tokens
- Roles `fan` and `admin`, checked on the server; admins come only from `npm run seed:admin`
- `POST /api/matches/:id/simulate` is admin only
- JSON errors for unknown API routes and malformed JSON
- Placeholder home page showing server status, with loading and error states
- One server for both the API and the built client
- Demo match: one ball every 2.5 s, two 20-over innings, looping, resumes after a restart
- `GET /api/matches`, `GET /api/matches/:id`, `GET /api/matches/:id/balls?since=`
- WebSocket feed at `/ws`: live balls, and replay of missed balls after a reconnect
- Browser client that reconnects by itself (`client/src/api/matchSocket.js`), not yet used by a page
- Predictions: locked by the first ball of the over, one per fan per over, scored after it
- Leaderboard over HTTP, and sent to every fan after each over

## Live link
Not deployed yet.
