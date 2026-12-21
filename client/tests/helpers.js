import { nextDelivery } from '@engine/delivery.js';
import { applyBall, ballLabel, newMatch, scoreOf } from '@engine/scorecard.js';
import { TEAMS } from '@engine/teams.js';
import { vi } from 'vitest';

// Balls as the server sends them, with the match state after each one.
export function playBalls(outcomes, { runId = 1, seq = 0, match = newMatch(runId) } = {}) {
  const balls = [];
  let current = match;
  for (const outcome of outcomes) {
    const facts = nextDelivery(current, () => 0.3, outcome);
    current = applyBall(current, facts);
    const innings = current.innings[facts.innings - 1];
    balls.push({
      type: 'ball', matchId: 'demo', runId, seq: (seq += 1), ...facts,
      runs: facts.runsBat + facts.extras,
      battingTeam: TEAMS[innings.battingTeam].name,
      label: ballLabel(facts),
      score: scoreOf(innings),
      overComplete: innings.over.complete,
      inningsComplete: innings.complete,
      result: current.result,
      commentary: null,
    });
  }
  return { balls, match: current };
}

// Answers requests from a map of "METHOD /path" to a body, or to [status, body].
export function mockApi(routes) {
  const calls = [];
  vi.stubGlobal('fetch', vi.fn(async (url, options = {}) => {
    const path = url.replace('/api', '').split('?')[0];
    const key = `${options.method ?? 'GET'} ${path}`;
    calls.push({ key, url, body: options.body && JSON.parse(options.body), headers: options.headers });
    if (!(key in routes)) throw new TypeError('Failed to fetch');
    const reply = typeof routes[key] === 'function' ? routes[key]() : routes[key];
    const [status, body] = Array.isArray(reply) ? reply : [200, reply];
    return new Response(JSON.stringify(body), { status });
  }));
  return calls;
}
