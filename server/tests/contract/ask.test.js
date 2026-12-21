import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { Ask } from '../../src/live/ask.js';
import { randomMatch } from '../helpers/randomBalls.js';

let app;
const ask = (body, id = 'demo') => request(app).post(`/api/matches/${id}/ask`).send(body);

beforeEach(async () => {
  const { match } = await randomMatch(80);
  app = createApp({ matches: new Map([['demo', match]]), asks: new Map([['demo', new Ask({ match, ai: null })]]) });
});

describe('POST /api/matches/:id/ask', () => {
  it('returns an answer in words', async () => {
    const res = await ask({ question: 'who is the top scorer?' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ answer: expect.stringMatching(/top scorer.*\d+ run/), answered: true });
  });

  it('refuses a question about something else, with 200 and no number', async () => {
    const res = await ask({ question: 'Who won the 2011 World Cup?' });
    expect(res.status).toBe(200);
    expect(res.body.answered).toBe(false);
    expect(res.body.answer).not.toMatch(/\d/);
  });

  it('returns 400 and 404 where due', async () => {
    expect((await ask({})).status).toBe(400);
    expect((await ask({ question: '  ' })).status).toBe(400);
    expect((await ask({ question: 'x'.repeat(201) })).status).toBe(400);
    expect((await ask({ question: 'score?' }, 'nope')).status).toBe(404);
  });

  it('returns 429 after 20 questions in a minute', async () => {
    for (let i = 0; i < 20; i++) expect((await ask({ question: 'score?' })).status).toBe(200);
    expect((await ask({ question: 'score?' })).status).toBe(429);
  });
});
