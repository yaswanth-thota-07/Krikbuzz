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

### POST /api/matches/:id/simulate
Admin only. Errors: `401` not logged in, `403` not an admin, `501` until step 2 builds the simulator.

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
| GET | `/api/matches` | | Public | 2 |
| GET | `/api/matches/:id/balls?since=<seq>` | | Public | 2 |
| POST | `/api/matches/:id/simulate` | To be decided | Admin | 2 |
| WS | `/ws?matchId=<id>&since=<seq>` | | Public | 3 |
| POST | `/api/matches/:id/predictions` | `{innings, over, bucket}` | Fan | 5 |
| GET | `/api/matches/:id/leaderboard` | | Public | 5 |
| POST | `/api/matches/:id/chat` | `{text}` | Fan | 6 |
| POST | `/api/matches/:id/ask` | `{question}` | To be decided | 8 |
