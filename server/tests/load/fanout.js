// Connects many fans to a running server and checks every ball reaches all of them.
//   npm run test:load -- --url https://your-live-link --clients 50 --seconds 60
// To test two servers, give both links with a comma: --url http://localhost:4000,http://localhost:4001
// Halfway through, a fifth of them drop out for 6 seconds and return with their last seq.
import { parseArgs } from 'node:util';
import { WebSocket } from 'ws';

const { values } = parseArgs({
  options: {
    url: { type: 'string', default: 'http://localhost:4000' },
    clients: { type: 'string', default: '50' },
    seconds: { type: 'string', default: '60' },
  },
});
const clients = Number(values.clients);
const seconds = Number(values.seconds);
const bases = values.url.split(',').map((url) => url.trim().replace(/\/$/, ''));
const [base] = bases;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const { matches } = await (await fetch(`${base}/api/matches`)).json();
const startSeq = matches.find((m) => m.id === 'demo').seq;

const fans = Array.from({ length: clients }, (_, i) => ({ seqs: [], leaving: false, server: i % bases.length }));
const arrivals = new Map(); // seq -> when each live fan received it
const problems = [];

function connect(fan) {
  return new Promise((resolve) => {
    fan.leaving = false;
    let live = false;
    const wsUrl = `${bases[fan.server].replace(/^http/, 'ws')}/ws?matchId=demo`;
    fan.ws = new WebSocket(`${wsUrl}&since=${fan.seqs.at(-1) ?? startSeq}`);
    fan.ws.on('error', (err) => problems.push(`connection error: ${err.message}`));
    fan.ws.on('close', (code) => {
      if (!fan.leaving) problems.push(`a fan was disconnected (code ${code})`);
      resolve();
    });
    fan.ws.on('message', (data) => {
      const message = JSON.parse(data);
      if (message.type === 'live') {
        live = true;
        resolve();
      }
      if (message.type !== 'ball') return;
      fan.seqs.push(message.seq);
      if (!live) return; // replayed balls are late by definition
      const arrival = arrivals.get(message.seq) ?? { sentAt: Date.parse(message.at), times: [] };
      arrival.times.push(Date.now());
      arrivals.set(message.seq, arrival);
    });
  });
}
const leave = (fan) => {
  fan.leaving = true;
  fan.ws.close();
};

console.log(`${clients} fans, ${seconds} s, ${bases.join(' and ')}`);
await Promise.all(fans.map(connect));
await pause((seconds * 1000) / 2);
const dropped = fans.slice(0, Math.ceil(clients / 5));
dropped.forEach((fan) => {
  leave(fan);
  fan.server = (fan.server + 1) % bases.length; // with two servers, come back on the other one
});
await pause(6000);
await Promise.all(dropped.map(connect));
await pause((seconds * 1000) / 2 - 6000);
fans.forEach(leave);

const lastSeq = Math.min(...fans.map((fan) => fan.seqs.at(-1) ?? startSeq));
for (const [i, fan] of fans.entries()) {
  const wrong = fan.seqs.findIndex((seq, n) => seq !== startSeq + 1 + n);
  if (wrong !== -1) problems.push(`fan ${i}: expected ball ${startSeq + 1 + wrong}, got ${fan.seqs[wrong]}`);
}
if (lastSeq === startSeq) problems.push('no balls arrived');

const all = [...arrivals.values()];
const max = (list) => (list.length ? Math.max(...list) : 0);
const spread = max(all.map((a) => max(a.times) - Math.min(...a.times)));
const delays = all.flatMap((a) => a.times.map((t) => t - a.sentAt)).sort((a, b) => a - b);
if (spread > 1000) problems.push(`first to last fan took ${spread} ms`);
if (max(delays) > 1000) problems.push(`slowest delivery took ${max(delays)} ms (check that both clocks agree)`);

console.log(`balls checked per fan:   ${lastSeq - startSeq}`);
console.log(`fans who reconnected:    ${dropped.length}`);
console.log(`bowled to received:      median ${delays[Math.floor(delays.length / 2)]} ms, slowest ${max(delays)} ms`);
console.log(`first fan to last fan:   slowest ${spread} ms`);
console.log(problems.length ? `FAILED\n- ${[...new Set(problems)].join('\n- ')}` : 'PASSED');
process.exit(problems.length ? 1 : 0);
