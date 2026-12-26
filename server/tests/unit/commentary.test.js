import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { factsOf, isGrounded, plainLine, writeLines } from '../../src/ai/commentary.js';
import { Commentary } from '../../src/live/commentary.js';
import { randomMatch } from '../helpers/randomBalls.js';

const base = {
  seq: 7, over: 12, ball: 4, battingTeam: 'Coastal Comets', batter: 'Nikhil Sorab', nonStriker: 'Rehan Qadri',
  bowler: 'Omkar Phadke', runsBat: 0, extras: 0, extraType: null, runs: 0, wicket: null, result: null,
  detail: { length: 'full', shot: 'driven', zone: 'cover' }, score: { runs: 111, wickets: 2 },
};
const four = { ...base, runsBat: 4, runs: 4 };
const six = { ...base, runsBat: 6, runs: 6, detail: { length: 'short', shot: 'pulled', zone: 'midwicket' } };
const out = {
  ...base,
  detail: { length: 'full', shot: 'lofted', zone: null },
  wicket: { kind: 'caught', playerOut: 'Nikhil Sorab', fielder: 'Ishaan Deol' },
  score: { runs: 111, wickets: 3 },
};

describe('checking a line against its ball', () => {
  it.each([
    ['Sorab drives the full ball through cover for FOUR! Comets are 111/2.', four],
    ['Omkar Phadke goes full and Nikhil Sorab finds the cover boundary.', four],
    ['That is huge! Sorab pulls the short ball over midwicket for six.', six],
    ['Got him! Sorab lofts it and Ishaan Deol takes the catch.', out],
    ['Phadke keeps it full, and Sorab gets no run at 11.4.', base],
  ])('accepts "%s"', (line, ball) => expect(isGrounded(line, ball)).toBe(true));

  it.each([
    ['a wrong score', 'FOUR! Comets move to 115/2.', four],
    ['an invented speed', 'Phadke at 142 kph, and Sorab drives for four.', four],
    ['an invented total for the batter', 'Sorab drives for four and moves to 47.', four],
    ['a number in words', 'Sorab has thirty now after that four.', four],
    ['six for a four', 'Sorab hits it for six!', four],
    ['four for a six', 'Sorab pulls it for four.', six],
    ['a boundary that was not', 'Sorab finds the boundary.', base],
    ['the wrong shot', 'Sorab sweeps it for four.', four],
    ['the wrong place', 'Sorab drives through midwicket for four.', four],
    ['an invented delivery', 'A slower ball, and Sorab drives it for four.', four],
    ['a player who was not involved', 'Kabir Thind drives it for four.', four],
    ['a wicket that was not', 'Phadke takes a wicket!', base],
    ['a wicket without the player', 'Phadke strikes, a big wicket!', out],
    ['a milestone', 'Sorab drives for four to bring up his fifty.', four],
    ['earlier balls', 'Another four for Sorab!', four],
    ['a win that has not happened', 'Sorab drives for four and the Comets win!', four],
    ['a line that is too long', `Sorab drives ${'beautifully '.repeat(20)}for four.`, four],
    ['more than one line', 'Sorab drives.\nFour!', four],
    ['nothing', '  ', four],
    ['something that is not text', { text: 'four' }, four],
  ])('rejects %s', (_label, line, ball) => expect(isGrounded(line, ball)).toBe(false));

  it('accepts its own plain line for every ball of several matches', async () => {
    const { balls } = await randomMatch(2500);
    expect(balls.some((b) => b.result)).toBe(true);
    for (const ball of balls) {
      const line = plainLine(ball);
      expect(line, JSON.stringify(ball)).toSatisfy((text) => isGrounded(text, ball));
      expect(line).not.toMatch(/undefined|null/);
    }
  });

  it('works for a ball stored before shot details existed', () => {
    expect(plainLine({ ...four, detail: undefined })).toBe('Races away to the fence, FOUR for Sorab.');
  });

  it('varies the words from ball to ball, but every fan gets the same line', () => {
    const lines = [1, 2, 3, 4, 5].map((seq) => plainLine({ ...four, seq }));
    expect(new Set(lines).size).toBe(5);
    expect(plainLine({ ...four, seq: 3 })).toBe(lines[2]);
    expect(lines.every((line) => line.includes('FOUR'))).toBe(true);
  });

  it('names the event, how it was played and who is out', () => {
    expect(plainLine({ ...out, seq: 5 })).toBe('WICKET! Nikhil Sorab is caught by Ishaan Deol. Full ball, lofted.');
    expect(plainLine({ ...six, seq: 5 })).toBe('SIX! Sorab sends it into the stands. Short ball, pulled towards midwicket.');
    expect(plainLine({ ...base, seq: 7 })).toBe('Dot ball. Sorab is kept quiet by Phadke. Full ball, driven towards cover.');
  });
});

describe('writing lines', () => {
  it('sends only the facts of the ball', async () => {
    const ai = { json: vi.fn(async () => ({ data: { lines: [] } })) };
    await writeLines(ai, [four]);
    const { balls } = JSON.parse(ai.json.mock.calls[0][0].input);
    expect(balls).toEqual([{ id: 0, ...factsOf(four) }]);
    expect(factsOf(four)).toEqual({
      over: '11.4', bowler: 'Omkar Phadke', batter: 'Nikhil Sorab', result: '4 runs',
      length: 'full', shot: 'driven', zone: 'cover', score: 'Coastal Comets 111/2',
    });
  });

  it('keeps good lines and drops bad ones, unknown ids and duplicates of nothing', async () => {
    const lines = [
      { id: 0, line: ' Sorab drives for four. ' },
      { id: 1, line: 'Sorab pulls it for six, now on 88!' },
      { id: 9, line: 'Who is this?' },
    ];
    const result = await writeLines({ json: async () => ({ data: { lines } }) }, [four, { ...six, seq: 8 }]);
    expect([...result]).toEqual([[7, 'Sorab drives for four.']]);
  });
});

describe('Commentary', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const goodAi = (delay = 0) => ({
    json: vi.fn(async ({ input }) => {
      await new Promise((resolve) => setTimeout(resolve, delay));
      const lines = JSON.parse(input).balls.map(({ id, bowler, wicket }) => ({ id, line: `${wicket ?? bowler}. What a contest!` }));
      return { data: { lines } };
    }),
  });
  async function setup(options) {
    const { match, store } = await randomMatch(0);
    const shown = [];
    const commentary = new Commentary({ match, publish: (seq, c) => shown.push({ seq, ...c }), ...options });
    commentary.start();
    const bowl = async (count) => {
      for (let i = 0; i < count; i++) {
        await match.bowl();
        await vi.advanceTimersByTimeAsync(2500);
      }
    };
    return { match, store, shown, commentary, bowl };
  }

  it('gives every ball one line, and saves what it showed', async () => {
    const { store, shown, bowl } = await setup({ ai: goodAi(800) });
    await bowl(30);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(shown.map((c) => c.seq)).toEqual(store.balls.map((b) => b.seq));
    for (const { seq, ...commentary } of shown) {
      expect(store.balls[seq - 1].commentary).toEqual(commentary);
      expect(commentary.source).toBe('ai');
    }
  });

  it('never delays a ball, even if the AI hangs', async () => {
    const { match, bowl } = await setup({ ai: { json: () => new Promise(() => {}) } });
    const heard = [];
    match.on('ball', (ball) => heard.push(ball.seq));
    await bowl(20);
    expect(heard).toHaveLength(20);
  });

  it('shares one request between balls', async () => {
    const ai = goodAi();
    const { bowl } = await setup({ ai, batch: 3 });
    await bowl(12);
    expect(ai.json).toHaveBeenCalledTimes(4);
  });

  it('uses plain lines, and leaves the AI alone for a while, after it fails', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const ai = { json: vi.fn(async () => { throw new Error('quota'); }) };
    const { shown, bowl } = await setup({ ai });
    await bowl(12); // 30 seconds
    expect(ai.json).toHaveBeenCalledTimes(1);
    expect(shown.length).toBeGreaterThanOrEqual(12);
    expect(shown.every((c) => c.source === 'plain')).toBe(true);
    await bowl(8);
    expect(ai.json).toHaveBeenCalledTimes(2);
    log.mockRestore();
  });

  it('does not use the AI when nobody is watching', async () => {
    const ai = goodAi();
    const { shown, bowl } = await setup({ ai, hasAudience: () => false });
    await bowl(5);
    expect(ai.json).not.toHaveBeenCalled();
    expect(shown).toHaveLength(5);
  });

  it('drops to plain lines instead of falling behind a slow AI', async () => {
    const { shown, bowl } = await setup({ ai: goodAi(60_000) });
    await bowl(24);
    expect(shown.length).toBeGreaterThanOrEqual(8);
    expect(shown[0]).toMatchObject({ seq: 4, source: 'plain' });
  });

  it('gives each waiting ball one plain line when the server stops', async () => {
    const { store, shown, commentary, bowl } = await setup({ ai: goodAi(4000) });
    await bowl(4);
    await commentary.stop();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(shown.map((c) => c.seq).sort()).toEqual([1, 2, 3, 4]);
    expect(store.balls.every((b) => b.commentary)).toBe(true);
  });
});
