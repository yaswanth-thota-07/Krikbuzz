import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { Summaries } from '../../src/live/summaries.js';
import { createMemorySummaryStore } from '../helpers/memorySummaryStore.js';
import { randomMatch } from '../helpers/randomBalls.js';

describe('GET /api/matches/:id/summaries', () => {
  it('returns a summary with 3 highlights for a finished innings', async () => {
    const { match } = await randomMatch(0);
    const summaries = new Summaries({ match, store: createMemorySummaryStore(), ai: null });
    await summaries.start();
    const app = createApp({ summaries: new Map([['demo', summaries]]) });
    expect((await request(app).get('/api/matches/demo/summaries')).body).toEqual({ summaries: [] });

    while (!match.match.innings[0].complete) await match.bowl();
    await summaries.stop();
    const res = await request(app).get('/api/matches/demo/summaries');
    expect(res.status).toBe(200);
    expect(res.body.summaries).toHaveLength(1);
    expect(res.body.summaries[0]).toMatchObject({ type: 'summary', matchId: 'demo', runId: 1, innings: 1, battingTeam: 'Coastal Comets' });
    expect(res.body.summaries[0].highlights).toHaveLength(3);
    expect((await request(app).get('/api/matches/nope/summaries')).status).toBe(404);
  });
});
