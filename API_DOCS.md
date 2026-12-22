# API

All HTTP routes are under `/api` and return JSON.
Errors look like `{ "error": "message" }`.

## Available

### GET /api/health
No auth. Returns `200`:
```json
{ "status": "ok" }
```

### POST /api/auth/signup
No auth. Body: `{ "email", "password", "name" }`. The password needs at least 8 characters and at most 72 bytes.
A `role` in the body is ignored: every signup is a `fan`. An abusive name gets `400`.

Returns `201`:
```json
{ "token": "...", "user": { "id": "...", "name": "Asha", "email": "asha@example.com", "role": "fan" } }
```
Errors: `400` invalid field, `409` email already registered.

### POST /api/auth/login
No auth. Body: `{ "email", "password" }`. Returns `200` with the same shape as signup.
Errors: `400` missing field, `401` wrong email or password, `429` after 10 failed logins for one email from one address in 15 minutes.

### GET /api/auth/me
Needs a token. Returns `200` with `{ "user": {...} }`. Lets the client restore a session.

### GET /api/matches
No auth. Returns `200` with `{ "matches": [...] }`. Each match has `id`, `name`, `status`, `seq`, `runId`, `teams`, `innings`, `battingTeam`, `score` and `lastResult`.

### GET /api/matches/:id
No auth. Returns `200` with `{ "match": {...} }`: the fields above plus `scorecard`, which holds batting, bowling, extras, this over, target and required run rate for each innings. It also has `state`, the raw match state that the web client adds new balls to.

### GET /api/matches/:id/balls?since=<seq>
No auth. Returns every stored ball with a `seq` greater than `since`, oldest first. `since` defaults to 0. Balls are kept for 24 hours (`BALL_RETENTION_HOURS`).

```json
{ "balls": [{
  "type": "ball", "matchId": "demo", "seq": 34566, "runId": 145,
  "innings": 1, "over": 12, "ball": 4,
  "battingTeam": "Coastal Comets", "batter": "Nikhil Sorab", "nonStriker": "Rehan Qadri", "bowler": "Omkar Phadke",
  "runsBat": 0, "extras": 4, "extraType": "legbye", "runs": 4, "legal": true, "label": "4lb", "wicket": null,
  "score": { "runs": 111, "wickets": 2, "balls": 70, "overs": "11.4", "runRate": 9.51 },
  "detail": { "length": "full", "shot": null, "zone": null },
  "commentary": { "text": "...", "source": "ai" },
  "overComplete": false, "inningsComplete": false, "result": null, "at": "2026-12-21T07:56:54.077Z"
}] }
```
- `seq` increases by 1 per ball and never resets. `runId` increases each time the demo match starts again.
- `over` counts from 1. A wide or no-ball does not use up its `ball` number.
- `extraType` is `wide`, `noball`, `bye`, `legbye` or `null`.
- `detail` says how the ball was bowled and played. Any part can be `null`.
- `commentary` is `null` until it is written, a few seconds after the ball. `source` is `ai`, or `plain` for a line written by code.
- `wicket` is `null` or `{ "kind", "playerOut", "fielder" }`.

Errors: `400` if `since` is not a whole number of 0 or more, `404` unknown match.

### POST /api/matches/:id/simulate
Admin only. Bowls extra balls at once, for demos. The match never pauses.
Body, all optional: `{ "balls": 1-36, "outcome": "six" }`. Outcomes: `dot`, `one`, `two`, `three`, `four`, `six`, `wicket`, `wide`, `noball`, `bye`, `legbye`.
Returns `200` with `{ "balls": [...] }`.
Errors: `400` invalid body, `401` not logged in, `403` not an admin, `404` unknown match.

### POST /api/matches/:id/predictions
Needs a token. Body: `{ "innings": 1-2, "over": 1-20, "bucket": "0-5" | "6-10" | "11+" }`.

- Any over of the current match that has not started can be predicted. It locks on its first ball, even a wide.
- One prediction per fan per over. It cannot be changed.
- In the short gap between two matches, predictions are for the match about to start.

Returns `201`:
```json
{ "prediction": { "runId": 1, "innings": 1, "over": 3, "bucket": "6-10", "status": "pending", "runs": null, "points": 0 } }
```
Errors: `400` invalid body, `401` not logged in, `404` unknown match, `409` over already started or already predicted.

**Points:** 10 for the right bucket, 3 for a neighbouring bucket, 0 otherwise. Runs include extras. An over cut short by the end of an innings is scored on the runs it had. If an over never starts, its prediction becomes `void` with 0 points.

### GET /api/matches/:id/predictions
Needs a token. Returns `200` with the fan's own predictions for this match, and `next`, the over to predict now (`null` during the last over of a match):
```json
{ "runId": 1, "next": { "runId": 1, "innings": 1, "over": 4 }, "predictions": [...] }
```

### GET /api/matches/:id/leaderboard
No auth. Returns `200` with the top 50. Fans level on points and correct answers share a rank.
```json
{ "runId": 1, "final": false, "leaderboard": [{ "rank": 1, "userId": "...", "name": "Asha", "points": 10, "correct": 1, "predictions": 1 }] }
```
The table covers one match. When a new match starts, the last final table stays, with `"final": true`, until someone scores.

### POST /api/matches/:id/chat
Needs a token. Body: `{ "text" }`, 1 to 300 characters.

Returns `201`, and every connected fan gets the same object over the WebSocket:
```json
{ "message": { "type": "chat", "matchId": "demo", "id": "...", "userId": "...", "name": "Asha", "text": "What a shot!", "at": "2026-12-21T08:53:41.376Z" } }
```
Errors: `400` empty or too long, `401` not logged in, `404` unknown match, `422` blocked as abuse, `429` more than 5 messages in 10 seconds, or more than 20 messages a second across the whole match (both with a `Retry-After` header). Blocked messages count towards the limit.

### GET /api/matches/:id/chat
No auth. Returns `200` with `{ "messages": [...] }`: the last 50, oldest first. After a reconnect, call this again, because the WebSocket replays balls but not chat.

### POST /api/matches/:id/ask
No auth. Body: `{ "question" }`, up to 200 characters, in any language. Answers are in English.

Returns `200`:
```json
{ "answer": "Rehan Qadri is the top scorer in this match with 6 runs off 4 balls.", "answered": true }
```
If the stored data cannot answer, `answered` is `false` and `answer` says so.
Errors: `400` empty or too long, `404` unknown match, `429` more than 20 questions a minute.

### GET /api/matches/:id/summaries
No auth. Returns `200` with the summaries of the last 4 innings, newest first:
```json
{ "summaries": [{
  "type": "summary", "matchId": "demo", "runId": 1, "innings": 1, "battingTeam": "Coastal Comets",
  "headline": "Coastal Comets made 142/5 in 20.0 overs. Hilltop Hawks need 143 runs to win.",
  "highlights": ["...", "...", "..."], "source": "ai"
}] }
```
There are always 3 highlights. `source` is `plain` if no line was written by the AI. Errors: `404` unknown match.

### GET /api/matches/:id/alerts
No auth. Returns `200` with `{ "publicKey": "..." }`, which a browser needs to subscribe. It is `null` if notifications are not set up.

### POST /api/matches/:id/alerts
Needs a token. Body: a browser push subscription, `{ "endpoint", "keys": { "p256dh", "auth" } }`.
Returns `201` with `{ "runId" }`, the match that the alerts are for. They stop when it ends.
Errors: `400` if the endpoint is not a known push service, `401`, `409` if alerts are on for 5 other devices, `503` if notifications are not set up.

### DELETE /api/matches/:id/alerts
Needs a token. Body: `{ "endpoint" }`. Returns `204`.

### WebSocket /ws?matchId=<id>&since=<seq>
No auth. `since` is the `seq` of the last ball you have.

1. The server sends every ball after `since`, in order. Each is the same JSON object as in `GET /balls`.
2. It sends `{ "type": "live", "matchId": "demo", "seq": 120 }`: you are up to date.
3. It sends each new ball as it is bowled.

Commentary follows its ball as `{ "type": "commentary", "matchId", "seq", "text", "source" }`. During a replay it can arrive before its ball. A few seconds after an innings ends, its summary arrives as `{ "type": "summary", ... }`, as in `GET /summaries`. Chat messages arrive as `{ "type": "chat", ... }`. After each over it also sends `{ "type": "leaderboard", ... }` with the same fields as `GET /leaderboard`.

Without `since` there is no replay: you get `live`, then new balls. To reconnect, open a new socket with the last `seq` you received. Ignore message types that you do not know, because later steps add more.

If `since` is older than the 24 hours of stored balls, the replay starts at the oldest ball there is.

A bad request is refused before the socket opens: `400` for a bad `since`, `404` for an unknown match.

| Close code | Meaning (reconnect with your last `seq` in every case) |
|---|---|
| 1001 | The server is restarting |
| 1006 | The connection dropped, or the client was too slow or stopped answering pings |
| 1011 | The replay failed |
| 1012 | The server itself missed a ball |

### Sending the token
`Authorization: Bearer <token>`. Tokens last 7 days.

### Common errors
| Status | When |
|---|---|
| 400 | The JSON body is malformed |
| 401 | The token is missing, invalid or expired |
| 404 | No such API route |
| 500 | Unexpected error. Details are logged, not returned |
