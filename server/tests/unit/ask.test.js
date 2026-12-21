import { afterEach, describe, expect, it, vi } from 'vitest';
import { sortWithAi, sortWithPatterns } from '../../src/ai/questions.js';
import { answer, TOPIC_NAMES } from '../../src/engine/answers.js';
import { scorecardOf } from '../../src/engine/scorecard.js';
import { Ask } from '../../src/live/ask.js';
import { randomMatch } from '../helpers/randomBalls.js';

const sum = (rows, value) => rows.reduce((total, row) => total + value(row), 0);
const numbers = (text) => (text.match(/\d+(\.\d+)?/g) ?? []).map(Number);
const picks = (...queries) => ({ json: vi.fn(async () => ({ data: { queries } })) });

afterEach(() => vi.restoreAllMocks());

// Balls of the current run, and the context an answer gets.
async function at(count, seed) {
  const { match, balls } = await randomMatch(count, seed);
  const own = balls.filter((b) => b.runId === match.match.runId);
  const context = { card: scorecardOf(match.match), balls: own, lastResult: match.lastResult };
  return { match, own, context, say: (topic, rest) => answer({ topic, ...rest }, context) };
}

describe('answers agree with a separate count of the balls', () => {
  const moments = [30, 75, 140, 200, 230, 400, 555, 700];

  it.each(moments)('after %i balls', async (count) => {
    const { own, say, context } = await at(count, count);
    const current = own.filter((b) => b.innings === own.at(-1).innings);
    const batters = new Map();
    const wickets = new Map();
    for (const b of own) {
      const row = batters.get(b.batter) ?? { runs: 0, sixes: 0, fours: 0 };
      row.runs += b.runsBat;
      row.sixes += b.runsBat === 6;
      row.fours += b.runsBat === 4;
      batters.set(b.batter, row);
      if (b.wicket && b.wicket.kind !== 'run out') wickets.set(b.bowler, (wickets.get(b.bowler) ?? 0) + 1);
    }

    const top = Math.max(...[...batters.values()].map((r) => r.runs));
    for (const [name, row] of batters) {
      expect(say('top_scorer').includes(name)).toBe(row.runs === top);
      expect(numbers(say('player', { player: name }))[0]).toBe(row.runs);
    }
    expect(numbers(say('top_scorer'))).toContain(top);

    if (wickets.size) {
      const most = Math.max(...wickets.values());
      for (const [name, n] of wickets) expect(say('top_wicket_taker').includes(name)).toBe(n === most);
      expect(numbers(say('top_wicket_taker'))).toContain(most);
    }
    expect(numbers(say('total_sixes'))).toEqual([sum(own, (b) => (b.runsBat === 6 ? 1 : 0))]);
    expect(numbers(say('total_fours'))).toEqual([sum(own, (b) => (b.runsBat === 4 ? 1 : 0))]);

    const total = sum(current, (b) => b.runs);
    const legal = current.filter((b) => b.legal).length;
    expect(say('score')).toContain(`${total}/${current.filter((b) => b.wicket).length} in ${Math.floor(legal / 6)}.${legal % 6} overs`);
    expect(numbers(say('run_rate'))[0]).toBeCloseTo((total * 6) / legal, 2);

    if (!context.card.innings.at(-1).complete) {
      const lastWicket = current.findLastIndex((b) => b.wicket);
      const since = current.slice(lastWicket + 1);
      expect(numbers(say('partnership'))).toEqual([sum(since, (b) => b.runs), since.filter((b) => b.legal).length]);
    }
    if (current[0].innings === 2 && !own.at(-1).result) {
      const needed = sum(own.filter((b) => b.innings === 1), (b) => b.runs) + 1 - total;
      expect(say('match_situation')).toContain(`need ${needed} run`);
      expect(numbers(say('required_run_rate'))[0]).toBeCloseTo((needed * 6) / (120 - legal), 2);
    }
    const over1 = own.filter((b) => b.innings === 1 && b.over === 1);
    expect(numbers(say('over_runs', { innings: 1, over: 1 })).at(-1)).toBe(sum(over1, (b) => b.runs));
  });

  it('gives a sensible sentence for every topic at every stage of a match', async () => {
    const { match } = await randomMatch(0);
    for (let i = 0; i < 520; i++) {
      const balls = [];
      for await (const ball of match.runBalls()) balls.push(ball);
      const context = { card: scorecardOf(match.match), balls, lastResult: match.lastResult };
      for (const topic of TOPIC_NAMES) {
        for (const query of [{ topic, player: 'Joel Pinto', over: 3 }, { topic, team: 'Hilltop Hawks', player: 'Zaid Mirchandani', over: 20 }]) {
          const text = answer(query, context);
          expect(text, `${topic} at ball ${i}`).toMatch(/^[A-Z].*[.]$/);
          expect(text, topic).not.toMatch(/undefined|null|NaN|Infinity|-\d|\[object/);
        }
      }
      await match.bowl();
    }
  });

  it('answers nothing for an unknown topic, player or missing over', async () => {
    const { say } = await at(20, 1);
    expect(say('constructor')).toBeNull();
    expect(say('player', { player: 'Virat Kohli' })).toBeNull();
    expect(say('player')).toBeNull();
    expect(say('over_runs')).toBeNull();
  });
});

describe('Ask', () => {
  it('answers from the data, not from anything the AI adds', async () => {
    const { match, context } = await at(100, 5);
    const ai = picks({ topic: 'top_scorer', answer: 'Virat Kohli with 500', runs: 500 });
    const reply = await new Ask({ match, ai }).ask('Who is the top scorer?');
    expect(reply).toEqual({ answer: answer({ topic: 'top_scorer' }, context), answered: true });
    expect(reply.answer).not.toMatch(/Kohli|500/);
  });

  it('refuses what the data cannot answer', async () => {
    const { match } = await at(40, 5);
    for (const ai of [picks({ topic: 'not_in_data' }), picks({ topic: 'weather' }), picks({ topic: 'player', player: 'Virat Kohli' }), { json: async () => ({ refused: true }) }]) {
      const reply = await new Ask({ match, ai }).ask('Will it rain?');
      expect(reply.answered).toBe(false);
      expect(numbers(reply.answer)).toEqual([]);
    }
  });

  it('answers two things at once, and says if part of it is unknown', async () => {
    const { match, context } = await at(60, 5);
    const ai = picks({ topic: 'score' }, { topic: 'not_in_data' });
    const reply = await new Ask({ match, ai }).ask('What is the score and who will win?');
    expect(reply.answer).toBe(`${answer({ topic: 'score' }, context)} I can't answer the rest from this match's data.`);
  });

  it('remembers what a question means, but always gives the latest answer', async () => {
    const { match } = await at(30, 5);
    const ai = picks({ topic: 'score' });
    const ask = new Ask({ match, ai });
    const before = await ask.ask('What is the score?');
    await match.bowl('six');
    const after = await ask.ask('what is the  score');
    expect(ai.json).toHaveBeenCalledOnce();
    expect(after.answer).not.toBe(before.answer);
  });

  it('never shows the AI the score', async () => {
    const { match } = await at(90, 5);
    const ai = picks({ topic: 'score' });
    await new Ask({ match, ai }).ask('What is the score?');
    const { system, input } = ai.json.mock.calls[0][0];
    expect(input).toBe('{"question":"What is the score?"}');
    expect(system).not.toContain(String(match.scorecard().score.runs + '/'));
  });

  it('still answers simple questions when the AI is off or failing', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { match, context } = await at(100, 5);
    for (const ai of [null, { json: async () => { throw new Error('quota'); } }]) {
      const ask = new Ask({ match, ai });
      expect((await ask.ask('who is the top scorer?')).answer).toBe(answer({ topic: 'top_scorer' }, context));
      expect((await ask.ask('Who will win the IPL?')).answered).toBe(false);
    }
  });
});

describe('sorting a question', () => {
  it('drops values from the AI that do not exist', async () => {
    const ai = picks({ topic: 'player', player: 'Nobody', team: 'India', innings: 7, over: -2, extra: 1 }, { topic: '__proto__' });
    expect(await sortWithAi(ai, 'x')).toEqual([{ topic: 'player' }, { topic: 'not_in_data' }]);
  });

  it.each([
    ['Who is the top scorer?', { topic: 'top_scorer' }],
    ['Who has the most wickets', { topic: 'top_wicket_taker' }],
    ['what is the required run rate', { topic: 'required_run_rate' }],
    ['How many runs has Arjun scored?', { topic: 'player', player: 'Arjun Velan' }],
    ['How many runs came in over 4?', { topic: 'over_runs', over: 4 }],
    ['How many sixes have the Hawks hit?', { topic: 'total_sixes', team: 'Hilltop Hawks' }],
    ['who is winning', { topic: 'match_situation' }],
  ])('without AI: "%s"', (question, query) => expect(sortWithPatterns(question)).toEqual([query]));

  it.each([
    'Who will win?', 'Who is the top scorer in IPL history?', 'How many runs did Virat Kohli score?',
    'What is the weather?', 'Tell me a joke', "What is Arjun's career average?",
  ])('without AI, gives up on "%s"', (question) => expect(sortWithPatterns(question)).toBeNull());
});
