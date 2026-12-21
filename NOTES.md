# Build notes

A running log for the walkthrough: decisions, what broke, and where AI was used or not used.

## Step 0 (21 Dec)

**Decisions**
- Express serves the React build, so there is one server, one live link and no CORS setup.
- `ws` instead of Socket.IO for step 3: the contract needs a plain WebSocket at `/ws`, and Socket.IO has its own protocol.
- `app.js` is separate from `index.js` so tests run without opening a port.
- `/api/health` only says that the server is up. It does not check the database.

**AI use**
- The plan, code and docs in this step were written with Claude.

**Checked by me**
- _Fill this in yourself after reviewing the step._

## Step 1: auth and roles (21 Dec)

**Decisions**
- The token holds only the user id. The role is read from the database on every request, so removing an admin works at once. The cost is one extra query per request.
- Admins come only from the seed script. Signup drops any `role` it is sent.
- Duplicate emails are blocked by a unique index, not by checking first, because two signups could both pass a check.
- `bcrypt` instead of `bcryptjs`: it hashes outside the main thread, so logins do not hold up the live feed.
- A wrong password and an unknown email give the same message and do the same work, so neither reveals who has an account.
- The failed-login limit is kept in memory. With two server instances (G1) it would need Redis.

**What went wrong**
- Claude's workspace could not download MongoDB, so it checked the logic with a stand-in for the user collection. The unique index and the seed script still had to be run against real MongoDB.

**AI use**
- Code, tests and docs written with Claude.

**Checked by me**
- _Fill this in yourself: did `npm test` pass on your computer, and what did you try by hand?_

## Step 2: live feed and scorecard (21 Dec)

**Decisions**
- The scoring rules are pure functions: match + ball = new match. The same balls always give the same scorecard, so a restart rebuilds the match by replaying its stored balls.
- The simulator decides what happened; the scorecard decides what it is worth. They are separate files, so the scoring can be tested without randomness.
- Overs are stored as a count of legal balls. `4.3` is only text: dividing runs by 4.3 gives the wrong run rate.
- A ball is saved before it is announced, so a fan never sees a ball that replay cannot return.
- `(matchId, seq)` is a unique index. If two servers run at once, as during a deploy, one save fails and that server follows the other's balls.
- One ball every 2.5 s leaves half a second of margin under the 3 s limit.
- Full balls are kept for 24 hours, then MongoDB deletes them. At 434 bytes a ball, keeping them until 31 January would be about 600 MB, more than a 512 MB free database. Final scorecards are kept. This is a trade-off against "every delivery stored".

**What went wrong**
- On the winning ball the simulator could still run extra runs or lose a wicket. The match is over the moment the target is reached, so that was fixed and tested.
- The queries and indexes in `mongoStore.js` could not be run in Claude's workspace, which cannot download MongoDB. `mongoStore.test.js` covers them and must be run on a real machine.

**How it was checked**
- 300 random matches, each scorecard compared with a separate recount of its balls.
- A day of balls (34,560) through the API, complete and in order.

**AI use**
- Code, tests and docs written with Claude. No AI runs inside this feature: scores must be exact.

**Checked by me**
- _Fill this in yourself._
