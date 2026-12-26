# Architecture

Krikbuzz Live is one Node.js process that runs a cricket match and streams it to fans. It serves the API, the WebSocket feed and the built React app on one port. MongoDB keeps everything; Redis is only needed when there is more than one server.

```mermaid
flowchart LR
  sim[Simulator<br>a ball every 2.5 s] --> save[(MongoDB<br>ball with next seq)]
  save --> hub[WebSocket hub]
  hub --> fans[Every fan]
  save --> card[Scorecard<br>rebuilt from balls]
  save --> pred[Predictions<br>lock and score]
  save --> ai[Commentary queue]
  ai -. a few seconds later .-> hub
  hub <-. other servers .-> redis[(Redis pub/sub<br>optional)]
```

## The parts

| Part | Where | What it does |
|---|---|---|
| Engine | `server/src/engine` | Pure logic with no database or network: the simulator, the scorecard, prediction rules, answers to questions and facts for summaries. The browser imports the same folder, so server and browser score a ball with the same code. |
| Live match | `server/src/live/liveMatch.js` | Bowls a ball, saves it, then emits it. Keeps the latest 300 balls and the current match in memory. |
| Hub | `server/src/realtime/hub.js` | Holds the WebSocket connections, replays missed balls and sends each new ball to everyone. |
| Bus | `server/src/realtime/bus.js` | Passes balls, chat and commentary between servers through Redis. |
| Features | `server/src/live/` | Predictions, chat, commentary, "Ask the match", innings summaries and wicket alerts. Each has its database access in a separate `*Store.js`. |
| AI | `server/src/ai/` | The only code that talks to Gemini (`gemini.js`), plus the prompts and the checks on what the AI writes. |
| HTTP | `server/src/routes/` | The REST API. See [API_DOCS.md](API_DOCS.md). |
| Client | `client/src/` | React app: live score, feed, predictions, chat, ask, scorecard, offline copy, and the 3D stadium, which loads only when a fan opens it. |

`matchCentre.js` joins the parts of one match. `index.js` gives it MongoDB, Gemini and Redis, and starts it. `app.js` builds the Express app without opening a port, so tests can use it.

## Data

| Collection | Holds |
|---|---|
| `balls` | Every ball: `matchId`, `seq`, `runId`, innings, over, ball, players, runs, extras, wicket, shot details and commentary. `(matchId, seq)` is unique. |
| `matches`, `matchruns` | The match, and each loop of the demo match with its `runId`. |
| `predictions` | One per fan, over and run: bucket (`0-5`, `6-10`, `11+`), status and points. |
| `chatmessages` | Messages that passed moderation. |
| `inningssummaries` | The summary of each innings. |
| `users`, `pushdevices` | Accounts with roles (`fan`, `admin`), and browsers signed up for wicket alerts. |

Three numbers keep the data consistent:
- **`seq`** counts every ball of a match and only goes up, even when the demo match starts again. It is how a fan says "I have everything up to here".
- **`runId`** marks each loop of the demo match. Stats, predictions, leaderboards and alerts belong to one run.
- **Overs are stored as legal balls**, an integer. `4.3` is only for display.

## The life of a ball

1. The simulator picks what happens, from the current scorecard.
2. The ball is saved with the next `seq`. MongoDB refuses a second ball with the same `seq`, so two servers can never both bowl it.
3. Only then is it sent to fans. Nothing slow runs before this, the AI least of all.
4. Every part reacts to the same ball: the scorecard is rebuilt, predictions for the over lock, and when the over ends they are scored.
5. The commentary queue writes a line a few seconds later and sends it as its own message.

The browser scores each ball itself with the same engine. If a ball does not fit what the browser has (a gap in `seq`, or a different run), it reloads the match instead of showing a score it is not sure of.

## A fan who reconnects

The client remembers the last `seq` it saw and connects to `/ws?matchId=demo&since=<seq>`.

1. The server adds the fan to the match's room **first**, and holds any new balls for them.
2. It replays everything after `since`: from memory if the ball is among the latest 300, otherwise from MongoDB in batches.
3. It sends the held balls, then `{"type":"live"}`.

Joining before the replay is what stops a ball from falling between the two. If the replay fails, or the server itself missed balls, it closes the connection with a code that tells the client to reconnect. The client reconnects with growing, random waits; after a server restart it spreads its first try over 5 seconds, so a crowd does not all return in the same instant.

## Predictions

A fan picks a bucket for the runs of a coming over. The server decides everything: an over locks when its first ball is bowled, and late predictions are refused. When the over ends, each prediction gets 10 points for the right bucket, 3 for the next one and 0 otherwise. Points are **set, never added**, and only on predictions that are still pending, so scoring the same over twice is harmless. The leaderboard is per run and kept in memory.

## Chat

A message is checked, saved, and only then shown to anyone. The check is a word list first, then Gemini, which gets the message as data, never inside its instructions. Limits: 5 messages per fan in 10 seconds, and 20 messages a second for the whole match, because every message goes to every fan. With Redis, the limits are shared by all servers.

## How the AI is kept honest

The rule: **code calculates, the AI only chooses words.** Every AI feature still works, in a simpler form, without the AI.

| Feature | What the AI does | What stops it inventing |
|---|---|---|
| Commentary | Phrases the facts of up to 3 balls at a time | `isGrounded` checks each line against its ball: only known players and numbers, no shot or wicket the ball did not have, no history. A rejected line is replaced by one written by code, which passes the same check. |
| Ask the match | Sorts the question into a topic, such as "score" or "top scorer" | The AI never sees the score. `engine/answers.js` computes every number. |
| Innings summary | Chooses 3 facts and phrases them | `engine/summary.js` finds the facts. Each line is checked against its own fact. |
| Moderation | Says allow or block | The word list runs first, and the server alone decides what is saved. |

When Google is busy (429, 500, 503), the server retries once and then tries a second model, all within the same time limit. At most 8 requests wait on the AI at once; in a rush, the rest use the simple form straight away.

## A crowd arriving at once

Opening the app costs no database query: the latest balls, chat, summaries and leaderboard are in memory. Each reply is built and compressed once per ball and the same bytes are sent to everyone. Database reads of old balls are limited to 8 at once.

Measured with `npm run test:stampede`, 3000 fans opening the app at once, on a 2-core machine with a slowed database:

| | Before | After |
|---|---|---|
| Fans who got in | up to 103 failed | all 3000 |
| Slowest fan to go live | 19 to 21 s | 7.4 to 9.7 s |
| Database queries per 5 s | over 4000 | about 10 |

## More than one server

With `REDIS_URL` set, servers share balls, chat, commentary and rate limits through Redis pub/sub. Only one server can save each `seq`, so only one bowls each ball; the others receive it through Redis and send it to their fans. Redis is a shortcut, never the source of truth: if it goes down, each server still works, and MongoDB still decides who bowled each ball.

## What breaks first at 100,000 fans

1. **Connections per server.** One Node process holds a few thousand WebSockets comfortably, so 100,000 fans need about 20 to 30 servers behind a load balancer. The Redis bus already supports that.
2. **Redis.** One channel carries every ball and chat message to every server. Balls are fine at one every 2.5 s; chat would need its own channels or sampling.
3. **HTTP replies.** A CDN caching `GET /api/matches/demo` for a second would take most of that traffic.
4. **The database** is not on the list: opening the app reads nothing from it.

## Offline, alerts and the 3D stadium

- **Offline:** the service worker caches the app but never answers for `/api`. Offline, the app shows its own saved copy of the match and says how old it is.
- **Wicket alerts:** web push to browsers that sign up, only through the browser makers' push services. Alerts belong to one run and end with it.
- **3D stadium:** three.js, loaded only when a fan taps "Watch in 3D", and paused when it cannot be seen. It invents nothing: who, where and what come from the ball. While it is open, the scoreboard waits until the ball has played out, so it does not give the result away.

## Tests

| Kind | Where | Covers |
|---|---|---|
| Unit | `server/tests/unit` | Engine, scorecard, prediction rules, AI checks, Gemini retries, crowd limits |
| Contract | `server/tests/contract` | Every endpoint in the brief, the WebSocket replay, and the MongoDB stores against a temporary MongoDB |
| Client | `client/tests` | The match store, the connection and the components |
| Load | `server/tests/load` | `test:load` (fans dropping out and returning) and `test:stampede` (a crowd at once), against a running server |
