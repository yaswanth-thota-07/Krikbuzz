# Project status

Last updated: 21 Dec 2026

| Step | Feature | Status |
|---|---|---|
| 0 | Project structure, docs, health check | Code done, deployment pending |
| 1 | M1 Auth and roles | Code done; run `npm test` against real MongoDB |
| 2 | M2 Simulator and scorecard | Not started |
| 3 | M3 Realtime and replay | Not started |
| 4 | M7 Basic mobile UI | Not started |
| 5 | M4 Predictions and leaderboard | Not started |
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
- `POST /api/matches/:id/simulate` is admin only (returns 501 until step 2)
- JSON errors for unknown API routes and malformed JSON
- Placeholder home page showing server status, with loading and error states
- One server for both the API and the built client

## Live link
Not deployed yet.
