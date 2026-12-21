import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chatSchema } from '../../src/lib/schemas.js';
import { createRateLimiter } from '../../src/lib/rateLimiter.js';
import { Chat } from '../../src/live/chat.js';
import { checkChatStore } from '../helpers/chatStoreRules.js';
import { createMemoryChatStore } from '../helpers/memoryChatStore.js';

const asha = { id: 'a', name: 'Asha' };
const setup = (moderator = async () => true) => {
  const sent = [];
  const store = createMemoryChatStore();
  const chat = new Chat({ matchId: 'demo', store, moderator, broadcast: (m) => sent.push(m) });
  return { chat, store, sent };
};
const statuses = async (posts) =>
  (await Promise.allSettled(posts)).map((r) => (r.status === 'fulfilled' ? 201 : r.reason.status));

describe('memory chat store', () => checkChatStore(createMemoryChatStore));

describe('rate limiter', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('allows 5 in any 10 seconds, with no double burst at the edge', () => {
    const take = createRateLimiter({ limit: 5, windowMs: 10_000 });
    vi.advanceTimersByTime(9000);
    for (let i = 0; i < 5; i++) expect(take('a')).toBe(0);
    expect(take('a')).toBe(10_000);
    vi.advanceTimersByTime(2000); // a fixed 10 s clock window would have reset here
    expect(take('a')).toBe(8000);
    vi.advanceTimersByTime(8000);
    expect(take('a')).toBe(0);
  });

  it('does not extend the wait for refused attempts, and keeps fans apart', () => {
    const take = createRateLimiter({ limit: 1, windowMs: 1000 });
    take('a');
    vi.advanceTimersByTime(900);
    expect(take('a')).toBe(100);
    expect(take('b')).toBe(0);
    vi.advanceTimersByTime(100);
    expect(take('a')).toBe(0);
  });
});

describe('Chat', () => {
  it('saves a message, then sends it to everyone', async () => {
    const { chat, store, sent } = setup();
    const message = await chat.post(asha, 'What a shot!');
    expect(message).toMatchObject({ type: 'chat', matchId: 'demo', id: '1', userId: 'a', name: 'Asha', text: 'What a shot!' });
    expect(sent).toEqual([message]);
    expect(store.rows).toHaveLength(1);
    expect(await chat.recent()).toEqual([message]);
  });

  it('neither saves nor sends a blocked message', async () => {
    const { chat, store, sent } = setup(async () => false);
    await expect(chat.post(asha, 'abuse')).rejects.toMatchObject({ status: 422 });
    expect(store.rows).toEqual([]);
    expect(sent).toEqual([]);
  });

  it('shows nothing while the check is still running', async () => {
    let decide;
    const { chat, sent } = setup(() => new Promise((resolve) => (decide = resolve)));
    const posting = chat.post(asha, 'hello');
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(sent).toEqual([]);
    decide(true);
    await posting;
    expect(sent).toHaveLength(1);
  });

  it('holds the limit when 8 messages arrive at the same moment', async () => {
    const { chat, sent } = setup(() => new Promise((resolve) => setTimeout(() => resolve(true), 5)));
    const result = await statuses(Array.from({ length: 8 }, (_, i) => chat.post(asha, `m${i}`)));
    expect(result).toEqual([201, 201, 201, 201, 201, 429, 429, 429]);
    expect(sent).toHaveLength(5);
  });

  it('counts blocked messages, and does not check messages over the limit', async () => {
    const moderator = vi.fn(async () => false);
    const { chat } = setup(moderator);
    expect(await statuses(Array.from({ length: 7 }, () => chat.post(asha, 'x')))).toEqual([422, 422, 422, 422, 422, 429, 429]);
    expect(moderator).toHaveBeenCalledTimes(5);
  });
});

describe('chat text', () => {
  const clean = (text) => chatSchema.safeParse({ text });
  it('trims, and removes control and direction characters', () => {
    expect(clean('  hi\u202Ethere\n ').data.text).toBe('hi there');
    expect(clean('क्‍या शॉट 🏏').data.text).toBe('क्‍या शॉट 🏏');
  });
  it('refuses empty, invisible and very long text', () => {
    for (const text of ['', '   ', '\u200B\u200B', 'x'.repeat(301)]) expect(clean(text).success).toBe(false);
  });
});
