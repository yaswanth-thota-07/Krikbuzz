// Many fans open the app at the same moment, as when a big match starts or a link goes
// round. Each one does what the browser does: loads the match, the latest balls, the
// leaderboard, the summaries and the chat, then connects. Meanwhile 50 fans who were
// already watching check that their balls still arrive within a second. They run in a
// thread of their own, so that a busy test machine does not make the server look slow.
//   npm run test:stampede -- --url https://your-live-link --fans 2000
import { parseArgs } from 'node:util';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { WebSocket } from 'ws';

const { values } = isMainThread ? parseArgs({
  options: {
    url: { type: 'string', default: 'http://localhost:4000' },
    fans: { type: 'string', default: '1000' },
    watchers: { type: 'string', default: '50' },
  },
}) : { values: workerData };
const base = values.url.replace(/\/$/, '');
const api = `${base}/api/matches/demo`;
const wsUrl = `${base.replace(/^http/, 'ws')}/ws?matchId=demo`;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const problems = new Map();
const problem = (text) => problems.set(text, (problems.get(text) ?? 0) + 1);
const sockets = [];

function connect(since, onBall) {
  return new Promise((resolve) => {
    const ws = new WebSocket(`${wsUrl}&since=${since}`);
    sockets.push(ws);
    ws.on('error', (err) => problem(`connection error: ${err.message}`));
    ws.on('close', () => resolve(false));
    ws.on('message', (data) => {
      const message = JSON.parse(data);
      if (message.type === 'live') resolve(true);
      if (message.type === 'ball') onBall?.(message);
    });
  });
}

async function get(path) {
  const res = await fetch(`${api}${path}`);
  if (!res.ok) throw new Error(`${path || '/'} gave ${res.status}`);
  return res.json();
}

// One fan opening the page. Returns how long until the fan was live.
async function openPage() {
  const startedAt = Date.now();
  try {
    const { match } = await get('');
    await Promise.all([`/balls?since=${Math.max(0, match.seq - 36)}`, '/leaderboard', '/summaries', '/chat'].map(get));
    return (await connect(match.seq)) ? Date.now() - startedAt : null;
  } catch (err) {
    problem(err.message);
    return null;
  }
}

// The watchers' thread: reports the delay of every ball.
if (!isMainThread) {
  const { match } = await get('');
  await Promise.all(Array.from({ length: Number(values.watchers) }, () =>
    connect(match.seq, (ball) => parentPort.postMessage(Date.now() - Date.parse(ball.at))),
  ));
  parentPort.postMessage('ready');
  await new Promise(() => {}); // until the main thread ends it
}

const late = [];
const watched = [];
const watchers = new Worker(new URL(import.meta.url), { workerData: values });
await new Promise((resolve, reject) => {
  watchers.on('error', reject);
  watchers.on('message', (delay) => {
    if (delay === 'ready') return resolve();
    watched.push(delay);
    if (delay > 1000) late.push(delay);
  });
});
console.log(`${values.watchers} fans watching. Now ${values.fans} more open the app at once.`);

const times = (await Promise.all(Array.from({ length: Number(values.fans) }, openPage))).filter((t) => t !== null);
await pause(10_000); // watch for a while after the rush
sockets.forEach((ws) => ws.terminate());
await watchers.terminate();

times.sort((a, b) => a - b);
const at = (share) => times[Math.min(times.length - 1, Math.floor(times.length * share))] ?? 'none';
console.log(`opened:                  ${times.length} of ${values.fans}`);
console.log(`time to live:            median ${at(0.5)} ms, 95% within ${at(0.95)} ms, slowest ${times.at(-1)} ms`);
console.log(`watchers' balls:         ${watched.length} received, slowest ${Math.max(0, ...watched)} ms`);
for (const [text, count] of problems) console.log(`problem (${count}x):       ${text}`);
const passed = !problems.size && !late.length && times.length === Number(values.fans);
console.log(passed ? 'PASSED' : `FAILED${late.length ? `: ${late.length} balls took over 1 s` : ''}`);
process.exit(passed ? 0 : 1);
