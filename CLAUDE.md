# Krikbuzz Live: project instructions

A real-time cricket match centre: live score, predictions, chat and AI, driven by a match simulator.
Solo entry for the India AI Open Challenge, Round 2.

## Commands
- `npm install` installs the server and client together (npm workspaces)
- `npm run dev` runs the API on :4000 and the web client on :5173
- `npm test` runs the server and client tests
- `npm run test:load -- --url <url> --clients 50 --seconds 60` checks a running server
- `npm run test:stampede -- --url <url> --fans 1000` checks a crowd arriving at once
- `npm run check:moderation` tests the chat rules against the real Gemini (needs `GEMINI_API_KEY`)
- `npm run check:ai` tests commentary, question sorting and an innings summary against the real Gemini
- `npm run keys:push` makes the VAPID keys for wicket notifications
- `npm run seed:admin` creates the admin from the `ADMIN_*` values in `.env`
- `npm run build` builds the client; `npm start` serves the API and client on one port

## Architecture
The arrows show what happens to each ball. 
```
simulator -> save ball with next seq -> WebSocket hub -> every fan
                      |-> scorecard
                      |-> lock and score predictions
                      '-> AI commentary queue, sent later as its own message
```

| Folder | Holds |
|---|---|
| `server/src/config` | environment and database |
| `server/src/models` | Mongoose models |
| `server/src/routes` | HTTP endpoints |
| `server/src/middleware` | auth, roles, errors |
| `server/src/lib` | passwords, tokens, input schemas, shared replies (`jsonCache.js`), limits |
| `server/src/scripts` | one-off commands such as the admin seed |
| `server/src/engine` | simulator, scorecard, prediction rules, answers about the match and facts for summaries: pure logic, no database or network |
| `server/src/live` | `liveMatch.js` runs the match and emits `ball`; `mongoStore.js` holds its database access; `predictions.js` and `predictionStore.js` do the same for predictions, `chat.js` and `chatStore.js` for chat; `commentary.js`, `ask.js` and `summaries.js` run the AI features; `alerts.js` and `alertStore.js` send wicket notifications |
| `server/src/realtime` | `hub.js`: WebSocket fan-out and replay; `bus.js`: messages between servers through Redis |
| `server/src/ai` | LLM provider, commentary, ask, moderation |
| `server/tests` | `unit`, `contract`, `load`; `helpers/memory*.js` replace MongoDB in most match tests |
| `client/src` | `App.jsx` lays out the page; `components`, `hooks`; `api/matchStore.js` holds the live match, `api/matchSocket.js` the connection, `api/savedMatch.js` the offline copy; `sw.js` is the service worker, which `vite.config.js` adds to the build |
| `client/src/stadium` | the 3D view: `director.js` turns a ball into a scene (no 3D code), `stadium.js` runs it, and the rest draws and makes sound |
| `client/tests` | store, connection and component tests |

`app.js` builds the Express app without opening a port, so tests can import it. `matchCentre.js` joins all the parts of one match. `index.js` gives it MongoDB, Gemini and Redis, and starts it.

## Rules that must not break
1. Paths, field names and status codes in the brief's contract match exactly. External tests call them.
2. `seq` only increases for a match. It never resets, even when the demo match loops.
3. Each loop of the demo match has its own `runId`. Stats and predictions are scoped to it.
4. A ball is saved, then broadcast. Nothing slow, AI above all, runs before the broadcast.
5. Scores, points and stats are calculated by code, never by an LLM.
6. Roles, prediction locks and rate limits are enforced on the server.
7. Overs count legal balls only. Store balls as an integer; format as `4.3` only for display.
8. Secrets live in `.env` only.
9. The scorecard is always rebuilt from balls. Change the rules only in `engine/scorecard.js`, with a test.
10. A fan joins the room before their replay starts, and live balls are held until it ends. Changing that order loses balls.
11. Prediction points are set, never added to, and only on `pending` predictions, so scoring twice is harmless.
12. A chat message is checked and saved before anyone sees it. Text from fans goes to the AI as data, never inside the instructions.
13. Only `ai/gemini.js` knows about Gemini. Every AI feature must still work, in a simpler form, when the AI fails. When Google is busy (429/500/503), `gemini.js` retries once and then tries `GEMINI_FALLBACK_MODEL`, all within the request's time limit.
14. AI commentary is shown only if `isGrounded` accepts it. Otherwise the ball gets `plainLine`, written by code from varied phrases picked by `seq`. Its phrases must pass `isGrounded` too: they describe the result and never add a shot, number or player.
15. "Ask the match": the AI picks a topic and never sees the score. Every number comes from `engine/answers.js`.
16. The browser imports `server/src/engine` as `@engine` and scores each ball itself. Keep that folder free of Node-only code.
17. A ball that does not fit the browser's match makes it reload. It never shows a score it is unsure of.
18. Redis is a shortcut, never the source of truth. With Redis missing or down, one server still works and two servers still agree, because the unique `seq` in MongoDB decides who bowled a ball.
19. Innings summary: `engine/summary.js` finds the facts. The AI chooses and phrases them, and each line is checked against its own fact.
20. The service worker never answers for `/api`. Offline, the app shows its own saved copy and always says how old it is.
21. The server sends push messages only to the browser makers' services listed in `lib/schemas.js`. Accepting any address would let someone aim our server at others.
22. Wicket alerts belong to one run of the match and end with it.
23. The 3D stadium is loaded only when a fan opens it, and stops all work when it cannot be seen. It invents nothing: who, where and what come from the ball.
24. While the stadium is on screen, the scoreboard waits for `onReveal`, so that it does not give away the ball.
25. A fan opening the app must not cost a database query. Recent balls, chat and summaries are kept in memory, and each reply is built once per change (`lib/jsonCache.js`) and keyed by a `version` that changes with it.
26. Things that grow with the crowd are capped: database reads of old balls (8 at once), requests waiting on the AI (8 at once), chat messages per match (20 a second).

## Design
A hand-painted ground scoreboard: signboard blue, marigold, sindoor red, whitewash, digits on tin plates. The type is Anek, with its Devanagari version for Hindi. Colours are in `client/src/index.css`. Colour never carries meaning alone: every ball also has its label.

## Conventions
- Plain JavaScript, ES modules, Zod for input validation
- Errors are `{ "error": "message" }`; throw `HttpError(status, message)` in routes
- Work one step at a time from `TODO.md`. Add tests with the feature.
- After each step update `PROJECT_STATUS.md`, `TODO.md`, `API_DOCS.md` and `NOTES.md`, then commit in small pieces
