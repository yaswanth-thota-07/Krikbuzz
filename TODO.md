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

## Step 5: M5 Chat
- [x] Realtime chat, rate limit (429), moderation (422)
- [ ] Run the tests against real MongoDB (`npm test`)
- [ ] Set `GEMINI_API_KEY`, then run `npm run check:moderation`

## Step 6: M6 AI
- [x] Commentary: background queue, checks against the ball data, template fallback
- [x] Ask the match: answers from stored data, refusals
- [ ] Run the tests against real MongoDB (`npm test`)
- [ ] Set `GEMINI_API_KEY`, then run `npm run check:ai`

## Step 7: M7 Mobile screen
- [x] Login, scoreboard, ball feed, connection status, reconnect
- [x] Predictions, leaderboard, chat, ask
- [x] Loading, empty and error states, keyboard, screen reader, contrast
- [ ] Try it on a real phone, and with TalkBack or VoiceOver

## Step 8: Good to have
- [x] G1 Redis across 2 instances
- [ ] Optional: run 2 instances on the live host with `REDIS_URL`
- [x] G2 innings summary with 3 highlights

## Step 9: Testing
- [ ] Contract tests for every endpoint, live load test, restart test

## Step 10: Bonus
- [x] PWA offline scorecard
- [x] Voice Ask the match
- [x] Push notifications for wickets
- [ ] Run `npm run keys:push` and set the VAPID values locally and on the host
- [ ] On a real phone: get an alert with the app closed, open it in flight mode, and ask by voice

## Step 11: Extra
- [x] 3D stadium that acts out every ball
- [ ] Try it on a cheap phone: is it smooth, does it get hot, is the sound right?

## Step 12: A huge crowd at once
- [x] Stampede test: 3000 fans open the app at the same moment while 50 watch
- [x] Latest balls, chat and summaries kept in memory; few database reads at once
- [x] Replies built once per ball and shared, compressed once
- [x] Reconnects spread out when the server drops everyone; chat capped per match; AI requests capped
- [ ] Run `npm run test:stampede -- --url <live link> --fans 1000` after deploying

## Step 13: Gemini busy
- [x] Retry once, then use `GEMINI_FALLBACK_MODEL`, within the same time limit
- [x] `check:ai` reports failures instead of stopping
- [ ] Run `npm run check:ai` again

## Step 14: Commentary without the AI
- [x] Varied lines written by code for every kind of ball, picked by `seq`
- [x] Every phrase passes `isGrounded` on 100,000 lines from random matches
