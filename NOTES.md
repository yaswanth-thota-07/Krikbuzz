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
