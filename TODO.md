# To do

## Step 0
- [x] Project structure, docs, health check, first tests
- [x] Deploy and check `/api/health` on the live link: https://krikbuzz-53vv.onrender.com

## Step 1: M1 Auth and roles
- [x] User model with a unique email
- [x] Signup and login with bcrypt and JWT
- [x] `requireAuth` and `requireAdmin` middleware
- [x] Admin seed script
- [x] Contract tests: 401, 403, 409, and signup ignoring `role`
- [x] Set `MONGODB_URI` and `JWT_SECRET` on the host (the live match is saved and loops)

## Step 2: M2 Simulator and scorecard
- [x] Scorecard logic with unit tests
- [x] Simulator: one ball every 2.5 s, two innings, looping, resumes after a restart
- [x] Match and ball endpoints
- [x] Full ball data is kept for 24 hours (`BALL_RETENTION_HOURS`)

## Step 3: M3 Realtime
- [x] WebSocket hub and heartbeat
- [x] Replay from `since` with no gaps or duplicates
- [x] 50-client load test script, passing locally

## Step 4: M4 Predictions
- [x] Server lock, unique index, scoring, live leaderboard

## Step 5: M5 Chat
- [x] Realtime chat, rate limit (429), moderation (422)

## Step 6: M6 AI
- [x] Commentary: background queue, checks against the ball data, template fallback
- [x] Ask the match: answers from stored data, refusals

## Step 7: M7 Mobile screen
- [x] Login, scoreboard, ball feed, connection status, reconnect
- [x] Predictions, leaderboard, chat, ask
- [x] Loading, empty and error states, keyboard, screen reader, contrast

## Step 8: Good to have
- [x] G1 Redis across 2 instances
- [x] G2 innings summary with 3 highlights

## Step 9: Testing
- [x] Contract tests for every endpoint (`server/tests/contract`)

## Step 10: Bonus
- [x] PWA offline scorecard
- [x] Voice Ask the match
- [x] Push notifications for wickets

## Step 11: Extra
- [x] 3D stadium that acts out every ball

## Step 12: A huge crowd at once
- [x] Stampede test: 3000 fans open the app at the same moment while 50 watch
- [x] Latest balls, chat and summaries kept in memory; few database reads at once
- [x] Replies built once per ball and shared, compressed once
- [x] Reconnects spread out when the server drops everyone; chat capped per match; AI requests capped

## Step 13: Gemini busy
- [x] Retry once, then use `GEMINI_FALLBACK_MODEL`, within the same time limit
- [x] `check:ai` reports failures instead of stopping

## Step 14: Commentary without the AI
- [x] Varied lines written by code for every kind of ball, picked by `seq`
- [x] Every phrase passes `isGrounded` on 100,000 lines from random matches

## Before submitting (checks I run myself)
- [ ] `npm test` on my laptop, with the temporary MongoDB
- [ ] `npm run seed:admin` with the live `MONGODB_URI`, then log in as admin on the live link
- [ ] `npm run check:ai` and `npm run check:moderation` with my `GEMINI_API_KEY`
- [ ] Live link in my own browser: balls arrive without reloading, and no "Connection lost" banner
- [ ] Live link on my phone: score, predict, chat, ask, and "Watch in 3D"
- [ ] `npm run test:load -- --url https://krikbuzz-53vv.onrender.com --clients 50 --seconds 60`
- [ ] `npm run test:stampede -- --url https://krikbuzz-53vv.onrender.com --fans 200`
- [ ] Restart the service on Render: the match carries on and `seq` keeps going up
- [ ] UptimeRobot checks `/api/health` every 5 minutes

## Skipped (optional, not needed for the brief)
- Two instances on the live host with `REDIS_URL` (tested locally with a real Redis instead)
- Wicket alerts on the live host (`npm run keys:push` and the `VAPID_*` values)
- Screen reader check with TalkBack or VoiceOver, and a test on a cheap phone

