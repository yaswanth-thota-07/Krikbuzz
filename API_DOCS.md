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
A `role` in the body is ignored: every signup is a `fan`.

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
No auth. Returns `200` with `{ "match": {...} }`: the fields above plus `scorecard`, which holds batting, bowling, extras, this over, target and required run rate for each innings.

### GET /api/matches/:id/balls?since=<seq>
No auth. Returns every stored ball with a `seq` greater than `since`, oldest first. `since` defaults to 0. Balls are kept for 24 hours (`BALL_RETENTION_HOURS`).

```json
{ "balls": [{
  "type": "ball", "matchId": "demo", "seq": 34566, "runId": 145,
  "innings": 1, "over": 12, "ball": 4,
  "battingTeam": "Coastal Comets", "batter": "Nikhil Sorab", "nonStriker": "Rehan Qadri", "bowler": "Omkar Phadke",
  "runsBat": 0, "extras": 4, "extraType": "legbye", "runs": 4, "legal": true, "label": "4lb", "wicket": null,
  "score": { "runs": 111, "wickets": 2, "balls": 70, "overs": "11.4", "runRate": 9.51 },
  "overComplete": false, "inningsComplete": false, "result": null, "at": "2026-12-21T07:56:54.077Z"
}] }
```
- `seq` increases by 1 per ball and never resets. `runId` increases each time the demo match starts again.
- `over` counts from 1. A wide or no-ball does not use up its `ball` number.
- `extraType` is `wide`, `noball`, `bye`, `legbye` or `null`.
- `wicket` is `null` or `{ "kind", "playerOut", "fielder" }`.

Errors: `400` if `since` is not a whole number of 0 or more, `404` unknown match.

### POST /api/matches/:id/simulate
Admin only. Bowls extra balls at once, for demos. The match never pauses.
Body, all optional: `{ "balls": 1-36, "outcome": "six" }`. Outcomes: `dot`, `one`, `two`, `three`, `four`, `six`, `wicket`, `wide`, `noball`, `bye`, `legbye`.
Returns `200` with `{ "balls": [...] }`.
Errors: `400` invalid body, `401` not logged in, `403` not an admin, `404` unknown match.

### WebSocket /ws?matchId=<id>&since=<seq>
No auth. `since` is the `seq` of the last ball you have.

1. The server sends every ball after `since`, in order. Each is the same JSON object as in `GET /balls`.
2. It sends `{ "type": "live", "matchId": "demo", "seq": 120 }`: you are up to date.
3. It sends each new ball as it is bowled.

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

## Planned (from the brief, not built yet)

| Method | Path | Body | Access | Step |
|---|---|---|---|---|
| POST | `/api/matches/:id/predictions` | `{innings, over, bucket}` | Fan | 5 |
| GET | `/api/matches/:id/leaderboard` | | Public | 5 |
| POST | `/api/matches/:id/chat` | `{text}` | Fan | 6 |
| POST | `/api/matches/:id/ask` | `{question}` | To be decided | 8 |
