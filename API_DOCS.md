# API

All HTTP routes are under `/api` and return JSON.
Errors look like `{ "error": "message" }`.

## Available

### GET /api/health
No auth. Returns `200`:
```json
{ "status": "ok" }
```

### Common errors
| Status | When |
|---|---|
| 400 | The JSON body is malformed |
| 404 | No such API route |
| 500 | Unexpected error. Details are logged, not returned |

## Planned (from the brief, not built yet)

| Method | Path | Body | Access | Step |
|---|---|---|---|---|
| POST | `/api/auth/signup` | `{email, password, name}` | Public | 1 |
| POST | `/api/auth/login` | `{email, password}` | Public | 1 |
| GET | `/api/matches` | | Public | 2 |
| GET | `/api/matches/:id/balls?since=<seq>` | | Public | 2 |
| POST | `/api/matches/:id/simulate` | To be decided | Admin | 2 |
| WS | `/ws?matchId=<id>&since=<seq>` | | Public | 3 |
| POST | `/api/matches/:id/predictions` | `{innings, over, bucket}` | Fan | 5 |
| GET | `/api/matches/:id/leaderboard` | | Public | 5 |
| POST | `/api/matches/:id/chat` | `{text}` | Fan | 6 |
| POST | `/api/matches/:id/ask` | `{question}` | To be decided | 8 |
