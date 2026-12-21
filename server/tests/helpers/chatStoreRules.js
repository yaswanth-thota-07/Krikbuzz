import { expect, it } from 'vitest';

// The behaviour every chat store must have.
export function checkChatStore(create) {
  it('returns the latest messages, oldest first', async () => {
    const store = create();
    const at = new Date('2026-12-21T10:00:00Z'); // all at the same moment
    const ids = [];
    for (const text of ['one', 'two', 'three', 'four']) {
      ids.push(await store.add({ userId: 'a', name: 'Asha', text, at }));
    }
    expect(new Set(ids).size).toBe(4);
    expect(await store.recent(3)).toEqual(
      ['two', 'three', 'four'].map((text, i) => ({ id: ids[i + 1], userId: 'a', name: 'Asha', text, at })),
    );
  });
}
