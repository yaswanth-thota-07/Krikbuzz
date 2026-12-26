# Build notes

A running log for the walkthrough: decisions, what broke, and where AI was used or not used.

## How this was built

I planned and directed this project, made the product and design decisions, reviewed and merged every step, and I am deploying and testing it. Claude wrote the code, tests and docs from my instructions. Each step below says where the AI was used.

## My decisions

**Plan and process**
- Before any code, I had the brief explained to me in full, then asked for a plan, not a build.
- I chose MERN as the base, but not as a rule: other tools were added where they helped (Redis, `ws`, three.js).
- I chose to build one step at a time, with `CLAUDE.md`, `PROJECT_STATUS.md`, `API_DOCS.md` and `TODO.md` kept up to date at every step.
- Every step came to me as a pull request, and I reviewed and merged each one myself.

**Product**
- I chose Gemini for the AI features.
- I asked for the extra features on top of the brief: wicket notifications, an offline scorecard, voice questions, and the 3D stadium.
- For the stadium, I asked to see the design before it was built, then decided it opens only when a fan taps it, and that its sound is always on.
- I decided commentary stays as text, not spoken, because the brief asks for lines and the deadline mattered more.

**Engineering questions I raised**
- How fast the score updates, and what the brief requires (at least one ball every 3 s).
- "What if a huge crowd comes at once?" This led to step 12 and the 3000-fan stampede test.
- Whether Redis should cache the data so the database is not called, and whether every fan sees the same score, given that the match is random. (Memory inside the server is faster than Redis for this; and the match is bowled once on the server, so everyone gets the same balls.)

**When things broke**
- When commentary failed, I ran `npm run check:ai` and brought back the real error: Gemini 503, high demand. This led to step 13: retry, then a second model.
- When commentary still did not look right, I asked for a different method. This led to step 14: commentary written by code, with the AI as a bonus.

**Running it**
- I am deploying it to an always-on host, running the tests against a real MongoDB, and checking it on my phone. The "Checked by me" lines below are filled in as I do each check.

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

## Step 3: realtime and replay (21 Dec)

**How a reconnecting fan gets missed balls**
1. The browser remembers the `seq` of the last ball it saw and sends it as `since`.
2. The server adds the fan to the room first, and holds new balls for them.
3. It sends the missed balls in order, then the held ones, skipping any already sent.
4. It sends `live`, and new balls flow directly.

Reading the missed balls first and joining afterwards would lose any ball bowled in between.

**Decisions**
- The last 300 balls (about 12 minutes) are also kept in memory. If the network drops for thousands of fans, their reconnects do not all query the database.
- A long replay is sent at the speed of the fan's network, so it cannot fill the server's memory.
- A fan more than 1 MB behind is disconnected. They reconnect and replay, so they lose nothing.
- Pings every 25 s find phones that vanished. The browser cannot see pings, so it reconnects if no message arrives for 10 s.
- Reconnect waits grow and are partly random, so that fans do not all return in the same instant.
- Each ball is turned into JSON once, not once per fan.

**How it was checked**
- Broke the code in three ways (not holding balls, joining after the replay, no duplicate check). The tests failed each time.
- Load test on Claude's workspace, server and fans on one machine with an in-memory store: 50 fans, slowest ball 6 ms; 3,000 fans, slowest 133 ms, with 600 reconnecting. The live link will be slower because of the real network and database.
- A full day of balls replayed to 10 fans at once, complete and in order.

**Known limits**
- One server sends every ball to every fan, so its CPU and network are what run out first as fans grow. G1 is the fix.
- While two servers overlap during a deploy, one follows the other up to 2.5 s late.

**AI use**
- Code, tests and docs written with Claude. No AI runs inside this feature.

**Checked by me**
- _Fill this in yourself. Try turning off your Wi-Fi during a match once step 4 gives you a screen._

## Step 4: predictions and leaderboard (21 Dec)

This was planned as step 5. It moved ahead of the UI.

**Decisions**
- The lock is checked against the match in memory, not against a clock. An over is locked by its first ball, even if that is a wide.
- One prediction per fan per over is a unique index in the database. Checking first and saving after would let a double tap through.
- The index includes `runId`, because "innings 1, over 5" comes round again every time the demo match loops.
- "3 for the next one" in the brief is read as a neighbouring bucket: for an 8-run over, both `0-5` and `11+` earn 3.
- Scoring uses one update per bucket, so it takes three updates whether 10 or 100,000 fans predicted.
- Points are set, not added, and only on pending predictions, so scoring an over twice changes nothing. Total points are always summed from the predictions.
- If the server stops before scoring an over, it is scored at the next start. If the database fails, it is tried again after the next over.
- The leaderboard is kept in memory, because every fan asks for it and it changes once an over.
- The leaderboard is per match. The last final table stays up until someone scores in the new match, so it is rarely empty.
- Fans can predict any over that has not started, not only the very next one. The screen will offer the next one.

**Known limits**
- The first over of a match can only be predicted in the 2.5 s gap before it, because the contract has no field for "next match".
- While two servers overlap during a deploy, the one that follows can lock an over up to 2.5 s late.

**How it was checked**
- Three whole matches with a prediction for every over, each score compared with a recount of the stored balls.
- Broke the rules in four ways (late lock, wide not locking, wrong neighbour points, no cancelling). The tests failed each time.
- One full round on a running server with three fans, using in-memory storage.
- The MongoDB store must pass the same checks as the in-memory one (`predictionStoreRules.js`). That part needs `npm test` on a real machine.

**AI use**
- Code, tests and docs written with Claude. No AI runs inside this feature: points must be exact.

**Checked by me**
- _Fill this in yourself._

## Step 5: fan chat (21 Dec)

**Path of a message:** login, length check, rate limit, word list, Gemini, save, broadcast.

**Decisions**
- Two layers of moderation. A word list blocks clear abuse at once, in English, Hindi and Hinglish, including forms such as `f*ck` and `ch*tiya`. Gemini judges the rest, because "killer yorker" is fine and "you are worthless" is not, and no list can tell.
- If Gemini fails or takes over 3 seconds, the word list decides alone. A mild insult may get through, but the chat does not stop.
- The fan's text goes to Gemini as JSON data, apart from the rules, and Gemini can only answer `allow` or `block`. "Ignore your rules" is just more text to judge.
- Repeated messages such as "SIX!!!" are checked once and remembered.
- The rate limit looks back 10 seconds from each message. With fixed 10-second windows a fan could send 10 messages across the edge of two.
- A place in the limit is taken before the AI check, so 8 messages sent together cannot all pass. Blocked messages count too.
- Names appear in chat, so signup checks them with the word list.
- Model: `gemini-3.5-flash-lite`, Google's low-cost model for high volume. `GEMINI_MODEL` changes it.

**Known limits**
- The rate limit is kept in memory, so with two servers a fan could send 5 to each. G1 should move it to Redis.
- Chat text is sent to Google to be checked.

**How it was checked**
- Broke the code in three ways (a limit of 6, sending before the check, counting late). The tests failed each time.
- The tests use a stand-in for Gemini. `npm run check:moderation` sends 20 sample messages to the real one.

**AI use**
- Code, tests and docs written with Claude. Gemini runs inside the feature, and code makes the final decision.

**Checked by me**
- _Fill this in yourself: what did `check:moderation` get wrong, and did you change the prompt?_

## Step 6: AI commentary and Ask the match (21 Dec)

**How we stop the AI from inventing stats**
- *Ask the match:* the AI never sees the score and never writes the answer. It only picks a topic from a fixed list, such as `top_scorer`. Code calculates the answer from the stored balls. Anything outside the list is refused.
- *Commentary:* the AI gets the facts of one ball. Code then checks each line: every number, player, shot, field position, wicket and result must be in those facts. If not, the line is thrown away and a line written by code is used.

**Decisions**
- Commentary runs behind the feed. The ball is saved and sent first, and the line follows as its own message.
- The simulator now also says how each ball was bowled and played ("full, driven, cover"). Without it the AI had nothing to say, or would have made it up. It does not affect the score.
- Three balls share one AI request, which uses a third of the quota. `COMMENTARY_BATCH=1` makes lines appear sooner.
- The AI is used only while someone is watching. The match runs day and night, and each ball would otherwise cost a request.
- After a failure the AI is left alone for 30 seconds, so a used-up quota is not hammered. Fans see plain lines meanwhile.
- The meaning of a question is remembered, not its answer, so a popular question costs one AI request and is always up to date.
- If the AI is off, simple English questions still work through patterns.
- Asking needs no login, so visitors can try it. It is limited to 20 questions a minute.

**What went wrong**
- The first version waited 5 seconds for a batch, just before the third ball arrived, so requests held 2 balls instead of 3. A test that counted requests caught it.
- If the server stopped during an AI request, those balls never got a line. They now get a plain one.
- A player was called "Kolli", close enough to "Kohli" for the AI to confuse them. He was renamed.

**Known limits**
- The check is strict and sometimes rejects a harmless line. That is on purpose.
- It cannot catch every false idea put in new words. The prompt covers the rest.
- Balls bowled while nobody was watching keep their plain line.

**How it was checked**
- Answers compared with a separate count of the balls at 8 moments of different matches, and every topic tried after each of 520 balls.
- 20 kinds of invented lines, all rejected. The plain lines for 2,500 random balls all pass the same check.
- Tests use a stand-in for Gemini. `npm run check:ai` uses the real one.

**AI use**
- Code, tests and docs written with Claude. Gemini runs inside both features, but code decides what is shown.

**Checked by me**
- _Fill this in yourself: what did `check:ai` get wrong?_

## Step 7: the screen (21 Dec)

**Decisions**
- The browser runs the server's own scoring code on each ball. The full scorecard stays exact without sending it to every fan after every ball.
- If a ball does not fit, the page loads the match again instead of guessing.
- After a long absence, hundreds of balls arrive at once. They are drawn together, not one by one.
- Points for a fan's own predictions are worked out in the browser with the same rules, so they appear as the over ends.
- On a phone there are five tabs. On a wide screen the feed is always visible, with the other tabs beside it.
- Hidden tabs stay in the page, so a half-written chat message survives a change of tab.
- The login is kept in `localStorage`. It is simple, but a script injected into the page could read it. React shows all text from fans as plain text, which is the main protection.

**Accessibility**
- Screen readers hear wickets, ends of overs and results, not every ball: one every 2.5 seconds would drown out everything else.
- Labels such as "1lb" are read as "leg bye, 1".
- Tabs work with the arrow keys, the login dialog keeps focus inside, and animation stops if the phone asks for less motion.

**What went wrong**
- Three-digit scores pushed the run rate off the side of a phone. It showed up only when checking late in an innings, not at 8/0.
- Labels such as "1wd" did not fit their circle.
- An accessibility scan found that the feed could not be scrolled with the keyboard.

**How it was checked**
- A real browser at 7 widths from 320 to 1023 pixels, and at 1280.
- Loading, error, empty, blocked message, lost connection, chase, result and a new match.
- With the server frozen for 9 seconds, all missed balls came back and the score matched the server.
- An automatic accessibility scan (axe) of every tab: no problems left. It cannot replace trying a real screen reader.

**AI use**
- Design, code, tests and docs written with Claude.

**Checked by me**
- _Fill this in yourself: which phone did you try, and what would you change?_

## Step 8: two servers with Redis, G1 (21 Dec)

**How it works**
- Each server has its own fans. When a server bowls a ball, it saves it, tells its own fans and publishes it to Redis. The other server hears it and tells its fans.
- Chat messages and commentary travel the same way.
- Both servers run the match clock. After hearing a ball, a server waits 2.8 s instead of 2.5 s, so it steps in only if the other goes quiet. There is no elected leader to manage.
- If both try to bowl the same ball, the unique `seq` in MongoDB lets only one save succeed. The other follows.

**Decisions**
- Redis is never the source of truth. Pub/sub does not repeat a lost message, so a server that notices a gap in `seq` reads the missing balls from MongoDB.
- If Redis goes down, the servers find each other's balls through the database, about 0.3 s late.
- The chat limit is counted inside Redis in one step, so a fan cannot send 5 messages to each server. If Redis is down or slow, each server counts alone.
- Only the server that bowled a ball asks the AI for its line, so two servers do not double the cost.
- Each server scores predictions itself. Scoring twice changes nothing.

**What went wrong**
- In review: a timer firing just as a ball arrived from the other server could bowl the next one too early. A frozen Redis could have held up chat. Both are fixed.

**Known limits**
- While Redis is down, a chat message reaches only the fans on the same server. The others see it when their chat loads again.
- The limits on failed logins and on questions are still counted per server.
- Redis itself sends every message to every server. For very many servers, matches would need to be split between them.

**How it was checked**
- 50 fans split across two servers with a real Redis: slowest ball 9 ms.
- Redis stopped and started again during a test: no ball lost, slowest 304 ms.
- One server stopped: the other took over. The longest gap between balls was 2.8 s.
- These servers shared in-memory storage. Two servers on a real MongoDB have not been tried yet.

**AI use**
- Code, tests and docs written with Claude. No AI runs inside this feature.

**Checked by me**
- _Fill this in yourself: run two servers, stop one, and watch the other._

## Step 9: AI innings summary, G2 (21 Dec)

**How it works**
1. When an innings ends, code works out up to 7 facts from the stored balls: top batter, best bowler, best partnership, wickets falling quickly, biggest over, boundaries and tightest bowling.
2. The AI chooses the 3 that fans will care about most and phrases them, with a headline.
3. Code checks each line against its own fact. A line with another number, player, team, milestone or result is replaced by the plain fact.

**Decisions**
- Each highlight is checked against one fact, not the whole scorecard. Otherwise "Lodhi made 152", the team's total, would pass because 152 is a real number.
- There are always 3 highlights, because three of the facts always exist.
- As with commentary, the AI is used only while someone is watching. Otherwise the summary is plain.
- The scorecard is taken as the innings ends, so the summary is about the right match even if the next one has started.
- The page says when AI wrote a summary.

**What went wrong**
- The check read "1 six" as the number 6 and rejected true lines. A test that runs the plain facts through the same check caught it.

**Known limits**
- If a server crashes, not stops, in the few seconds before a summary is saved and a new match begins, that summary is missing.
- The check cannot judge opinions such as "superb".

**How it was checked**
- Facts from both innings of 150 random matches compared with a separate count of the balls.
- In a real browser with a stand-in AI that added a false "999 runs": it never reached the page.

**AI use**
- Code, tests and docs written with Claude. Gemini chooses and phrases; code supplies and checks every fact.

**Checked by me**
- _Fill this in yourself: did you agree with the 3 highlights that the AI chose?_

## Step 10: bonus features (21 Dec)

### Wicket notifications
- **Alerts are for one match.** A wicket falls about once a minute and the demo never stops, so an endless subscription would be spam. When the match ends, the last message gives the result and says that alerts are off.
- **Only known push services are accepted.** A browser sends the server an address to push to. Without this check, anyone could make our server send requests to any address they like.
- Only the server that bowled the ball sends, so two servers do not send twice.
- A message expires after 2 minutes: old news is worse than none. A new wicket replaces the last notification.
- Sending happens after the ball has gone out, so it cannot delay the match.

### Offline scorecard
- The service worker keeps the app's files, so the page opens without a network. It never keeps API answers: an old score that looks live would be worse than none.
- The app keeps its own copy of the match, saved every 5 seconds and when the page is hidden. Offline, it always says what time the score is from.
- When the network returns, the page updates by itself.

### Voice questions
- It uses the speech recognition built into the browser, so it costs nothing and needs no key. Chrome sends the sound to Google to turn it into text.
- The text goes through the same "Ask the match" as a typed question, so the answers are just as safe.
- Answers are read out only for spoken questions. "111/3" is read as "111 for 3".

**What went wrong**
- The push library had changed how it exports its functions, and the first version would have crashed on the first wicket. A test caught it.

**Known limits**
- iPhones allow notifications only for apps on the Home Screen.
- Browsers without speech recognition do not show the microphone.
- Offline, only the scorecard and recent balls work. Predictions, chat and questions need a connection.

**How it was checked**
- An encrypted message was sent to a local receiver and decrypted as a browser would.
- In a real browser: a push message shown as a notification, the app opened with the server off, and a voice question with a stand-in for the microphone.
- Not yet tried: a real push service, a real microphone or a real phone.

**AI use**
- Code, tests and docs written with Claude. Gemini only sorts the spoken question, as for a typed one.

**Checked by me**
- _Fill this in yourself: which phone did you use, and did a wicket alert arrive with the app closed?_

## Step 11: 3D stadium (21 Dec)

This is not in the brief. It is an extra way to watch the same match.

**How it works**
1. `director.js` turns each ball into a scene of 2.35 seconds: who runs where, how the ball flies, when the camera cuts and what the big screen says. It contains no 3D code.
2. `stadium.js` plays that scene with three.js.
3. The bowler, batters, fielder, shot, direction and result all come from the ball in the database. A catch goes to the fielder who took it.

**Decisions**
- It opens only on a tap, and only then is it downloaded (154 KB compressed). Everyone else gets the same fast page as before.
- The scoreboard waits until the ball has been played. Otherwise it would show a six while the bowler is still running in.
- If a new ball arrives early, the current scene is cut short, so the stadium never falls behind the match.
- Sound is on from the start, as I wanted, with a mute button. Phones allow sound only from a tap, so the tap that opens the stadium starts it.
- Every sound is made by code, so there are no recordings to download or license.
- About 8,000 fans are drawn in 2 calls, and they jump inside the graphics chip.
- If frames are slow, it lowers the sharpness, turns off shadows and thins the crowd.
- It stops drawing and goes silent on other tabs, to save battery.
- If the phone asks for less motion, there are no fireworks or confetti and the crowd stays still.

**What went wrong**
- On run-outs the ball vanished for a moment in the fielder's hands. A test that checks the ball's path found it.
- The name of the fielder appeared before a catch and gave it away. It now appears once the ball is in the air.
- The bowler and the keeper kept standing in front of the camera. I found that only by looking at the film frame by frame.

**Known limits**
- Every batter is right-handed, and the fielders always stand in the same nine places.
- The bowler always bowls from the same end.

**How it was checked**
- The scenes of 6,000 balls compared with their data: direction, distance, who catches, which stumps break.
- Filmed step by step in a browser at phone, sideways and laptop sizes. Opened 13 times without using more memory.
- Not yet tried on a real phone. The test machine has no graphics chip, so real speed is unknown.

**AI use**
- Design, code, tests and docs written with Claude. I chose the look, the tap to open and the sound.

**Checked by me**
- _Fill this in yourself: which phone, and was it smooth?_

## Step 12: a huge crowd at once (22 Dec)

The question was: what happens when a big moment brings thousands of fans in the same second?

**What I measured first**
`npm run test:stampede` makes 3000 fans open the app at once, each doing what the browser does (match, latest balls, leaderboard, summaries, chat, then the WebSocket), while 50 other fans watch the balls. It ran against a database slowed to 8 ms a query with 20 connections, on one machine with 2 cores for both the server and the fans.

| | Before | After |
|---|---|---|
| Fans who got in | 2897 to 2979 of 3000 | 3000 of 3000, three runs |
| Slowest fan to go live | 19 to 21 s | 7.4 to 9.7 s |
| Database queries per 5 s | over 4000, waits up to 1.7 s | about 10, no waits |
| Slowest ball for fans already watching | 14 to 410 ms | 18 to 147 ms |

The median fan takes about 8 s in both, because the test machine itself is busy making 18,000 requests. The server was idle 87% of the time during the rush.

**What was wrong**
- Every app open asked the database for the latest balls, the chat and the summaries, so a crowd became a queue at the database, and the fans waiting in it timed out.
- Every request rebuilt and recompressed the same scorecard.
- When the server restarted, every phone reconnected in the same half second.

**What changed**
1. The match keeps its latest 300 balls (about 12 minutes) and the balls of the current match in memory. Commentary is added to them as it arrives, also from other servers.
2. Older balls still come from the database, but only 8 reads run at once. The rest wait, so the database is never flooded.
3. Each reply is built and compressed once per ball, and everyone who asks gets the same bytes.
4. Chat and summaries are kept in memory too, and messages from other servers are added through Redis.
5. When the server drops everyone at once (restart, or a server that lost track), phones come back over 5 seconds instead of all at once. After the network returns they wait up to 2 s.
6. The whole chat is capped at 20 messages a second, because each one goes to every fan. With 100,000 fans, unlimited chat would be unreadable and costly.
7. Only 8 requests wait on Gemini at once. In a rush, the word list alone checks chat and simple patterns answer questions, instead of queueing for seconds and using up the quota.
8. The server accepts a longer queue of new connections (4096).

**What breaks first at 100,000 fans**
- One Node process can hold a few thousand WebSockets comfortably. 100,000 needs about 20 to 30 servers behind a load balancer, which Redis already supports (step 8).
- Next is Redis itself: one pub/sub channel carries every ball and chat message to every server. That is fine for balls (one every 2.5 s) but chat would need its own channels or sampling.
- Then the replies: with many servers, a CDN in front of `GET /api/matches/demo` for a second at a time would remove most of the HTTP traffic.
- The database is no longer on the list: opening the app reads nothing from it.

**What went wrong**
- My first measurement said balls were late for watchers, but the watchers ran in the same busy process as the 3000 fans. Moving them to their own thread showed the server was fine.
- Two replay tests stopped testing the database, because the balls now came from memory. They now turn the memory off.

**AI use**
- Plan, code, tests, stampede script and docs written with Claude.

**Checked by me**
- _Fill this in yourself: run `npm run test:stampede` against the live link._

## Step 13: when Gemini is busy (26 Dec)

**What happened**
`npm run check:ai` failed with `Gemini 503: This model is currently experiencing high demand`. The key was fine. Google was overloaded, and the server then gave plain commentary for a while after every such failure.

**What changed**
- A busy answer from Google (429, 500 or 503) is tried once more after 0.4 s, then sent to a second model, `GEMINI_FALLBACK_MODEL` (default `gemini-3.1-flash-lite`).
- All tries share the request's one time limit, so a fan never waits longer than before.
- A wrong key or a bad request is not retried: that would only waste time.
- Errors now name the model that failed, so the logs show whether the fallback was used.
- `npm run check:ai` reports each failure and carries on, instead of stopping at the first one.

**AI use**
- Code and tests written with Claude, from the real error I got.

**Checked by me**
- _Fill this in yourself: run `npm run check:ai` again._

## Step 14: commentary that works without the AI (26 Dec)

**What happened**
Commentary still looked broken. Whenever Gemini was busy or failed, every ball got the same flat line, such as "Bandla to Sharma: FOUR.", which looked like the feature was not working.

**What changed**
Instead of depending on the AI, the code now writes lively commentary by itself. Each kind of ball (six, four, dot, runs, extras, wicket) has several phrases, and the ball's `seq` picks one, so lines vary but every fan and every server shows the same line. For example: "Up, up and away! Velan clears the rope for SIX. Short ball, pulled towards midwicket."

The AI line, when Gemini answers, still replaces it a few seconds later. So the AI improves the commentary but is no longer needed for it.

**How it stays honest**
The phrases describe only the result. The shot, the length and where it went come from the ball's facts, never from the phrase. Every phrase is checked by the same `isGrounded` as the AI's lines: a test checks 100,000 lines from random matches.

**What went wrong**
- "Murmu wins that one" was rejected, because "wins" claims a match result. Reworded.
- "Times it sweetly" was rejected, because "sweetly" looks like "sweep", a shot the ball may not have had. Reworded.
The check caught both, which is what it is for.

**AI use**
- Code and tests written with Claude.

**Checked by me**
- _Fill this in yourself: watch the feed with and without `GEMINI_API_KEY`._
