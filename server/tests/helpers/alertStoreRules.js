import { expect, it } from 'vitest';

const keys = { p256dh: 'p'.repeat(20), auth: 'a'.repeat(20) };
const device = (name, runId = 1, userId = 'u1') => ({ endpoint: `https://push/${name}`, keys, userId, runId });
const names = async (store, runId, size = 100) => {
  const batches = [];
  for await (const batch of store.batches(runId, size)) batches.push(batch.map((d) => d.endpoint.split('/').at(-1)).sort());
  return batches;
};

export function checkAlertStore(create) {
  it('keeps one entry per device, for the latest run', async () => {
    const store = create();
    await store.save(device('a', 1));
    await store.save(device('a', 2));
    expect(await names(store, 1)).toEqual([]);
    expect(await names(store, 2)).toEqual([['a']]);
    expect(await store.countOthers('u1', 'https://push/a')).toBe(0);
    expect(await store.countOthers('u1', 'https://push/b')).toBe(1);
  });

  it('returns what is needed to send, in batches', async () => {
    const store = create();
    for (const name of ['a', 'b', 'c']) await store.save(device(name));
    expect((await names(store, 1, 2)).map((b) => b.length)).toEqual([2, 1]);
    for await (const [first] of store.batches(1, 1)) expect(Object.keys(first).sort()).toEqual(['endpoint', 'keys']);
  });

  it('removes a device for its owner only, a list of devices, and finished runs', async () => {
    const store = create();
    for (const [name, runId] of [['a', 1], ['b', 1], ['c', 2], ['d', 3]]) await store.save(device(name, runId));
    await store.remove('https://push/a', 'someone else');
    expect(await names(store, 1)).toEqual([['a', 'b']]);
    await store.remove('https://push/a', 'u1');
    expect(await names(store, 1)).toEqual([['b']]);
    await store.removeAll(['https://push/c']);
    await store.clearUpTo(2);
    expect([await names(store, 1), await names(store, 2), await names(store, 3)]).toEqual([[], [], [['d']]]);
  });
}
