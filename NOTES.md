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
