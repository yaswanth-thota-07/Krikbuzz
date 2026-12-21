# To do

## Step 0
- [x] Project structure, docs, health check, first tests
- [ ] Deploy and check `/api/health` on the live link

## Step 1: M1 Auth and roles
- [x] User model with a unique email
- [x] Signup and login with bcrypt and JWT
- [x] `requireAuth` and `requireAdmin` middleware
- [x] Admin seed script
- [x] Contract tests: 401, 403, 409, and signup ignoring `role`
- [ ] Run the tests against real MongoDB (`npm test`)
- [ ] Set `MONGODB_URI` and `JWT_SECRET` on the host, and run `npm run seed:admin`

## Step 2: M2 Simulator and scorecard
- [x] Scorecard logic with unit tests
- [x] Simulator: one ball every 2.5 s, two innings, looping, resumes after a restart
- [x] Match and ball endpoints
- [x] Full ball data is kept for 24 hours (`BALL_RETENTION_HOURS`)
- [ ] Run the tests against real MongoDB (`npm test`)

## Step 3: M3 Realtime
- [x] WebSocket hub and heartbeat
- [x] Replay from `since` with no gaps or duplicates
- [x] 50-client load test script, passing locally
- [ ] Run the load test against the live link

## Step 4: M4 Predictions
- [x] Server lock, unique index, scoring, live leaderboard
- [ ] Run the tests against real MongoDB (`npm test`)

## Step 5: M7 Basic mobile UI
- [ ] Login, scoreboard, ball feed, connection status, reconnect
- [ ] Prediction buttons and leaderboard

## Step 6: M5 Chat
- [ ] Realtime chat, rate limit (429), moderation (422)

## Step 7: M6a Commentary
- [ ] Background queue, number check, template fallback

## Step 8: M6b Ask the match
- [ ] Question types, database answers, number check, refusals

## Step 9: M7 Polish
- [ ] Empty and error states, keyboard, screen reader, contrast

## Step 10: Testing
- [ ] Contract tests for every endpoint, live load test, restart test

## Step 11: Extras
- [ ] PWA offline scorecard
- [ ] Voice Ask the match
- [ ] G2 innings summary
- [ ] Push notifications for wickets
- [ ] G1 Redis across 2 instances (today a second instance follows the first up to 2.5 s late)
