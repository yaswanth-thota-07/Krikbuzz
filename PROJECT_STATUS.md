# Project status

Last updated: 26 Dec 2026

| Step | Feature | Status |
|---|---|---|
| 0 | Project structure, docs, health check | Code done, deployment pending |
| 1 | M1 Auth and roles | Merged; not yet run against real MongoDB |
| 2 | M2 Simulator and scorecard | Merged; not yet run against real MongoDB |
| 3 | M3 Realtime and replay | Merged; run the load test on the live link after deploying |
| 4 | M4 Predictions and leaderboard | Merged; not yet run against real MongoDB |
| 5 | M5 Fan chat | Merged; run `npm test` and `npm run check:moderation` |
| 6 | M6 AI commentary and Ask the match | Merged; run `npm test` and `npm run check:ai` |
| 7 | M7 Mobile screen for every feature | Merged; try it on a real phone |
| 8 | G1 Two servers with Redis | Code done, tested with a real Redis |
| 8 | G2 Innings summary | Code done; run `npm test` and `npm run check:ai` |
| 9 | Full testing on the live link | Not started |
| 10 | Bonus: wicket alerts, offline scorecard, voice questions | Code done; try each on a real phone over HTTPS |
| 11 | Extra: 3D stadium | Code done; try it on a real phone |
| 12 | A huge crowd arriving at once | Code done; run `npm run test:stampede` on the live link |
| 13 | Gemini busy: retry, then a second model | Code done; run `npm run check:ai` |
| 14 | Lively commentary written by code when the AI is not used | Code done |

## Working now
- `GET /api/health`
- Signup, login and `GET /api/auth/me`, with bcrypt passwords and 7-day tokens
- Roles `fan` and `admin`, checked on the server; admins come only from `npm run seed:admin`
- `POST /api/matches/:id/simulate` is admin only
- JSON errors for unknown API routes and malformed JSON
- One server for both the API and the built client
- Demo match: one ball every 2.5 s, two 20-over innings, looping, resumes after a restart
- `GET /api/matches`, `GET /api/matches/:id`, `GET /api/matches/:id/balls?since=`
- WebSocket feed at `/ws`: live balls, and replay of missed balls after a reconnect
- Browser client that reconnects by itself (`client/src/api/matchSocket.js`)
- Predictions: locked by the first ball of the over, one per fan per over, scored after it
- Leaderboard over HTTP, and sent to every fan after each over
- Chat: 5 messages per 10 seconds, checked by a word list and then Gemini, sent to every fan
- AI commentary for every ball, checked against the ball, with a plain line as backup
- Ask the match: AI finds the topic, code calculates the answer, anything else is refused
- Mobile-first screen for all of it: scoreboard, feed, scorecard, predictions, leaderboard, chat, ask and login
- Runs on one server, or on several joined by Redis (`REDIS_URL`)
- AI innings summary with 3 highlights, in the feed and the scorecard
- Wicket notifications for one match at a time (needs VAPID keys)
- Installable app that opens the scorecard without a network
- Voice questions in English and Hindi, with the answer read out
- 3D stadium that acts out every ball, opened from the Live tab
- A crowd opening the app at once is served from memory: the latest 300 balls, chat and summaries, with each reply built once per ball and shared

## Live link
Not deployed yet.
