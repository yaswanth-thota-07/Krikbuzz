import { afterEach, describe, expect, it, vi } from 'vitest';
import { isGroundedInFact, plainSummary, writeSummary } from '../../src/ai/summary.js';
import { scorecardOf } from '../../src/engine/scorecard.js';
import { inningsFacts } from '../../src/engine/summary.js';
import { Summaries } from '../../src/live/summaries.js';
import { createMemorySummaryStore } from '../helpers/memorySummaryStore.js';
import { randomMatch } from '../helpers/randomBalls.js';
import { checkSummaryStore } from '../helpers/summaryStoreRules.js';

afterEach(() => vi.restoreAllMocks());

const sum = (rows, value) => rows.reduce((total, row) => total + value(row), 0);

// Whole matches, as { card, balls } for each.
async function finishedMatches(count) {
  const { match, store } = await randomMatch(0, 77);
  const done = [];
  while (done.length < count) {
    const ball = await match.bowl();
    if (ball.result) done.push({ card: scorecardOf(match.match), balls: store.balls.filter((b) => b.runId === ball.runId) });
  }
  return done;
}

describe('memory summary store', () => checkSummaryStore(createMemorySummaryStore));

describe('facts of an innings', () => {
  it('agree with a separate count of the balls, in 150 matches', async () => {
    const seen = new Set();
    for (const { card, balls } of await finishedMatches(150)) {
      for (const number of [1, 2]) {
        const own = balls.filter((b) => b.innings === number);
        const { outcome, facts } = inningsFacts(card, balls, number);
        const fact = Object.fromEntries(facts.map((f) => [f.id, f]));
        facts.forEach((f) => seen.add(f.id));
        expect(facts.length).toBeGreaterThanOrEqual(3);

        const total = sum(own, (b) => b.runs);
        expect(outcome.text).toContain(`made ${total}/${own.filter((b) => b.wicket).length} in`);
        if (number === 1) expect(outcome.text).toContain(`need ${total + 1} runs to win`);
        else expect(outcome.text).toContain(card.result.text);

        const runs = {};
        for (const b of own) runs[b.batter] = (runs[b.batter] ?? 0) + b.runsBat;
        const most = Math.max(...Object.values(runs));
        expect(runs[fact.top_batter.players[0]]).toBe(most);
        expect(fact.top_batter.text).toContain(`${most} run`);
        expect(fact.top_batter.text.includes('half-century')).toBe(most >= 50 && most < 100);

        if (fact.best_bowler) {
          const wickets = {};
          for (const b of own) if (b.wicket && b.wicket.kind !== 'run out') wickets[b.bowler] = (wickets[b.bowler] ?? 0) + 1;
          expect(wickets[fact.best_bowler.players[0]]).toBe(Math.max(...Object.values(wickets)));
        }

        const overs = {};
        for (const b of own) overs[b.over] = (overs[b.over] ?? 0) + b.runs;
        expect(fact.biggest_over.text).toContain(`with ${Math.max(...Object.values(overs))} run`);

        const stands = [0];
        for (const b of own) {
          stands[stands.length - 1] += b.runs;
          if (b.wicket) stands.push(0);
        }
        const best = Math.max(...stands);
        if (best >= 20) expect(fact.partnership.text).toContain(`put on ${best} runs`);
        else expect(fact.partnership).toBeUndefined();

        expect(fact.boundaries.text).toContain(`${own.filter((b) => b.runsBat === 4).length} four`);
      }
    }
    expect(seen.size).toBe(7); // every kind of fact came up
  });

  it('pass their own check, so a plain summary is always safe', async () => {
    for (const { card, balls } of await finishedMatches(60)) {
      for (const number of [1, 2]) {
        const { outcome, facts } = inningsFacts(card, balls, number);
        expect(isGroundedInFact(outcome.text, outcome, 220), outcome.text).toBe(true);
        for (const fact of facts) {
          expect(isGroundedInFact(fact.text, fact), fact.text).toBe(true);
          expect(fact.text).not.toMatch(/undefined|null|NaN/);
        }
      }
    }
  });
});

const outcome = {
  text: 'Coastal Comets made 152/6 in 20.0 overs. Hilltop Hawks need 153 runs to win.',
  team: 'Coastal Comets, Hilltop Hawks',
  players: [],
};
const batter = { id: 'top_batter', team: 'Coastal Comets', players: ['Imran Lodhi'], text: 'Imran Lodhi top-scored with 49 runs off 43 balls, with 4 fours and 2 sixes.' };
const bowler = { id: 'best_bowler', team: 'Hilltop Hawks', players: ['Chetan Murmu'], text: 'Chetan Murmu took 3 wickets for 24 runs in 4.0 overs.' };
const stand = { id: 'partnership', team: 'Coastal Comets', players: ['Arjun Velan', 'Dev Marwah'], text: 'Arjun Velan and Dev Marwah put on 41 runs together from 30 balls.' };
const hits = { id: 'boundaries', team: 'Coastal Comets', players: [], text: 'Coastal Comets hit 11 fours and 5 sixes.' };
const facts = [batter, bowler, stand, hits];

describe('checking a line against its fact', () => {
  it.each([
    ['Imran Lodhi lit up the innings with 49 off 43 balls.', batter],
    ['Lodhi led the way for the Comets, smashing 2 sixes in his 49.', batter],
    ['Three wickets for just 24 runs: Chetan Murmu was superb.', bowler],
    ['Lodhi made 49, with 1 six and 16 fours.', { ...batter, text: 'Imran Lodhi made 49, with 16 fours and 1 six.' }],
    ['Velan and Marwah steadied things with a stand of 41.', stand],
  ])('accepts "%s"', (line, fact) => expect(isGroundedInFact(line, fact)).toBe(true));

  it.each([
    ['a wrong number', 'Imran Lodhi made 59 off 43 balls.', batter],
    ['a number in words', 'Imran Lodhi made fifty off 43 balls.', batter],
    ['a milestone that was not reached', 'Imran Lodhi hit a half-century: 49 off 43.', batter],
    ['a number from another fact', 'Lodhi made 49 out of 152.', batter],
    ['another player', 'Kabir Thind top-scored with 49 off 43 balls.', batter],
    ['nobody', 'A brilliant 49 off 43 balls.', batter],
    ['only one of two players', 'Velan put on 41 from 30 balls.', stand],
    ['the wrong team', 'Lodhi made 49 for the Hawks.', batter],
    ['a result that is not in the fact', 'Lodhi won it with 49 off 43 balls.', batter],
    ['invented shots', 'Lodhi made 49 with crisp drives.', batter],
    ['nothing', '', batter],
    ['something that is not text', undefined, batter],
  ])('rejects %s', (_label, line, fact) => expect(isGroundedInFact(line, fact)).toBe(false));

  it('rejects a headline that names a winner too early', () => {
    expect(isGroundedInFact('Comets made 152/6 and beat the Hawks.', outcome, 220)).toBe(false);
  });
});

describe('writing a summary', () => {
  const ai = (data) => ({ json: vi.fn(async () => ({ data })) });

  it("uses the AI's choice and words", async () => {
    const highlights = [
      { id: 'partnership', line: 'Velan and Marwah added 41 together.' },
      { id: 'best_bowler', line: 'Murmu struck 3 times for 24 runs.' },
      { id: 'boundaries', line: 'The Comets hit 11 fours and 5 sixes.' },
    ];
    const headline = 'Comets post 152/6. The Hawks need 153.';
    expect(await writeSummary(ai({ headline, highlights }), { outcome, facts })).toEqual({
      headline, highlights: highlights.map((h) => h.line), source: 'ai',
    });
  });

  it('replaces each bad line with its plain fact, and keeps the good ones', async () => {
    const summary = await writeSummary(
      ai({
        headline: 'Comets post 199/6!',
        highlights: [
          { id: 'top_batter', line: 'Lodhi blasted 94 off 43 balls.' },
          { id: 'best_bowler', line: 'Murmu took 3 wickets.' },
          { id: 'partnership', line: 'Velan and Marwah put on 41.' },
        ],
      }),
      { outcome, facts },
    );
    expect(summary).toEqual({
      headline: outcome.text,
      highlights: [batter.text, 'Murmu took 3 wickets.', 'Velan and Marwah put on 41.'],
      source: 'ai',
    });
  });

  it('always gives exactly 3 different highlights', async () => {
    const line = 'Murmu took 3 wickets.';
    const id = 'best_bowler';
    for (const highlights of [[], undefined, [{ id: 'invented', line }], [{ id, line }, { id, line }], facts.map((f) => ({ id: f.id, line: f.text }))]) {
      const summary = await writeSummary(ai({ headline: '', highlights }), { outcome, facts });
      expect(new Set(summary.highlights).size).toBe(3);
      expect(summary.highlights).toHaveLength(3);
    }
  });

  it('says "plain" when nothing from the AI was used', async () => {
    expect(await writeSummary(ai({ headline: 'x 999', highlights: [] }), { outcome, facts })).toEqual(plainSummary({ outcome, facts }));
  });
});

describe('Summaries', () => {
  // Answers with each fact as given, so that every line passes.
  const echo = (delay = 0) => ({
    json: vi.fn(async ({ input }) => {
      await new Promise((resolve) => setTimeout(resolve, delay));
      const { outcome: headline, facts: given } = JSON.parse(input);
      return { data: { headline, highlights: given.slice(-3).map(({ id, fact }) => ({ id, line: fact })) } };
    }),
  });
  async function setup(options = {}) {
    const { match, store: matchStore } = await randomMatch(0, 5);
    const store = createMemorySummaryStore();
    const sent = [];
    const summaries = new Summaries({ match, store, broadcast: (m) => sent.push(m), ...options });
    await summaries.start();
    const finishInnings = async (n) => {
      while (!match.match.innings[n - 1]?.complete) await match.bowl();
    };
    return { match, matchStore, store, sent, summaries, finishInnings };
  }

  it('sends one summary per innings, after the innings ends', async () => {
    const { match, sent, store, finishInnings } = await setup({ ai: echo() });
    await finishInnings(1);
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    await finishInnings(2);
    await vi.waitFor(() => expect(sent).toHaveLength(2));
    expect(sent.map((s) => [s.type, s.runId, s.innings, s.source])).toEqual([['summary', 1, 1, 'ai'], ['summary', 1, 2, 'ai']]);
    expect(sent[1].headline).toContain(match.match.result.text);
    expect(await store.recent(4)).toHaveLength(2);
  });

  it('is about the right match, even if the next one starts before the AI answers', async () => {
    const { match, sent, finishInnings } = await setup({ ai: echo(60) });
    await finishInnings(2);
    const { text } = match.match.result;
    for (let i = 0; i < 20; i++) await match.bowl('six');
    await vi.waitFor(() => expect(sent).toHaveLength(2));
    expect(sent.find((s) => s.innings === 2)).toMatchObject({ runId: 1, headline: expect.stringContaining(text) });
  });

  it('never holds up a ball', async () => {
    const { match, finishInnings, sent } = await setup({ ai: { json: () => new Promise(() => {}) } });
    await finishInnings(1);
    await match.bowl();
    expect(match.match.innings).toHaveLength(2);
    expect(sent).toHaveLength(0);
  });

  it.each([
    ['the AI fails', { ai: { json: async () => { throw new Error('quota'); } } }],
    ['there is no AI', { ai: null }],
    ['nobody is watching', { ai: echo(), hasAudience: () => false }],
  ])('still gives 3 highlights when %s', async (_label, options) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { sent, finishInnings } = await setup(options);
    await finishInnings(1);
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ source: 'plain' });
    expect(sent[0].highlights).toHaveLength(3);
  });

  it('saves a plain summary if the server stops while the AI is working', async () => {
    const { store, summaries, finishInnings } = await setup({ ai: echo(5000) });
    await finishInnings(1);
    await new Promise((resolve) => setTimeout(resolve, 20));
    await summaries.stop();
    expect(await store.recent(4)).toMatchObject([{ innings: 1, source: 'plain' }]);
  });

  it('adds a summary that was missed because of a restart, once', async () => {
    const { match, store, finishInnings } = await setup({ ai: null });
    await finishInnings(1);
    const fresh = createMemorySummaryStore();
    for (let i = 0; i < 2; i++) {
      const again = new Summaries({ match, store: fresh, ai: null });
      await again.start();
      await again.stop();
    }
    expect(await fresh.recent(4)).toEqual(await store.recent(4));
  });

  it('leaves the summary to the server that bowled the last ball', async () => {
    const { match, sent, summaries } = await setup({ ai: null });
    match.emit('ball', { inningsComplete: true, innings: 1 }, { remote: true });
    await summaries.stop();
    expect(sent).toHaveLength(0);
  });
});
