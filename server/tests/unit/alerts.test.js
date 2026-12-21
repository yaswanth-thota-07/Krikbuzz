import { createECDH, randomBytes } from 'node:crypto';
import { generateVAPIDKeys } from 'web-push';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPushSender } from '../../src/lib/webPush.js';
import { alertOnSchema } from '../../src/lib/schemas.js';
import { Alerts } from '../../src/live/alerts.js';
import { checkAlertStore } from '../helpers/alertStoreRules.js';
import { createMemoryAlertStore } from '../helpers/memoryAlertStore.js';
import { randomMatch } from '../helpers/randomBalls.js';

const keys = { p256dh: 'p'.repeat(20), auth: 'a'.repeat(20) };
const phone = (name) => ({ endpoint: `https://fcm.googleapis.com/${name}`, keys });
const asha = { id: 'a' };

afterEach(() => vi.restoreAllMocks());

async function setup(respond = async () => true) {
  const { match } = await randomMatch(0, 9);
  const sent = [];
  const send = vi.fn(async (device, message) => {
    sent.push({ to: device.endpoint.split('/').at(-1), ...message });
    return respond(device);
  });
  const store = createMemoryAlertStore();
  const alerts = new Alerts({ match, store, send, publicKey: 'key' });
  alerts.start();
  const bowl = async (outcome) => {
    const ball = await match.bowl(outcome);
    await alerts.idle();
    return ball;
  };
  return { match, alerts, sent, send, store, bowl };
}

describe('memory alert store', () => checkAlertStore(createMemoryAlertStore));

describe('Alerts', () => {
  it('sends one message per wicket, and nothing for other balls', async () => {
    const { alerts, sent, bowl } = await setup();
    await alerts.turnOn(asha, phone('p1'));
    await bowl('four');
    expect(sent).toEqual([]);
    const { wicket } = await bowl('wicket');
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: 'p1', title: `Wicket! ${wicket.playerOut} is out`, matchId: 'demo' });
    expect(sent[0].body).toMatch(/^(b|c|lbw|st|run out) .+\. Coastal Comets are \d+\/1 after 0\.2 overs\.$/);
  });

  it('ends with the result, then stays silent in the next match', async () => {
    const { match, alerts, sent, bowl } = await setup();
    await alerts.turnOn(asha, phone('p1'));
    while (!match.match.result) await bowl('wicket');
    expect(sent.at(-1).title).toBe(match.match.result.text);
    const count = sent.length;
    for (let i = 0; i < 4; i++) await bowl('wicket');
    expect(sent).toHaveLength(count);
  });

  it('between matches, turns on for the next one', async () => {
    const { match, alerts, sent, bowl } = await setup();
    while (!match.match.result) await bowl('wicket');
    expect(await alerts.turnOn(asha, phone('p1'))).toEqual({ runId: 2 });
    await bowl('wicket');
    expect(sent).toHaveLength(1);
  });

  it('forgets a device that has unsubscribed, and keeps one that failed for now', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { alerts, sent, bowl } = await setup(async ({ endpoint }) => {
      if (endpoint.endsWith('gone')) return false;
      if (endpoint.endsWith('broken')) throw new Error('busy');
      return true;
    });
    for (const name of ['gone', 'broken', 'fine']) await alerts.turnOn(asha, phone(name));
    await bowl('wicket');
    await bowl('wicket');
    expect(sent.map((s) => s.to)).toEqual(['gone', 'broken', 'fine', 'broken', 'fine']);
    expect(log).toHaveBeenCalledWith('Alerts: 1 could not be sent');
  });

  it('never holds up a ball', async () => {
    const { match, alerts } = await setup(() => new Promise(() => {}));
    await alerts.turnOn(asha, phone('p1'));
    for (let i = 0; i < 5; i++) await match.bowl('wicket');
    expect(match.seq).toBe(5);
  });

  it('can be turned off, and allows 5 devices', async () => {
    const { alerts, sent, bowl } = await setup();
    for (const n of [1, 2, 3, 4, 5]) await alerts.turnOn(asha, phone(`p${n}`));
    await alerts.turnOn(asha, phone('p5'));
    await expect(alerts.turnOn(asha, phone('p6'))).rejects.toMatchObject({ status: 409 });
    await alerts.turnOff(asha, phone('p1').endpoint);
    await bowl('wicket');
    expect(sent.map((s) => s.to)).toEqual(['p2', 'p3', 'p4', 'p5']);
  });

  it('leaves the sending to the server that bowled the ball', async () => {
    const { match, alerts, send } = await setup();
    await alerts.turnOn(asha, phone('p1'));
    match.emit('ball', { wicket: {}, runId: 1 }, { remote: true });
    await alerts.idle();
    expect(send).not.toHaveBeenCalled();
  });
});

describe('push address', () => {
  it.each(['https://fcm.googleapis.com/fcm/send/x', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://web.push.apple.com/x', 'https://wns2-by3p.notify.windows.com/w/?t=x'])(
    'accepts %s',
    (endpoint) => expect(alertOnSchema.safeParse({ endpoint, keys }).success).toBe(true),
  );

  // The server would send requests to these.
  it.each([
    'https://evil.example/x', 'http://fcm.googleapis.com/x', 'https://localhost/x', 'https://169.254.169.254/latest',
    'https://fcm.googleapis.com.evil.example/x', 'https://evil-fcm.googleapis.com/x', 'https://fcm.googleapis.com:8443/x',
    'https://fcm.googleapis.com@evil.example/x', 'https://notpush.apple.com/x', 'not a url', '',
  ])('refuses "%s"', (endpoint) => expect(alertOnSchema.safeParse({ endpoint, keys }).success).toBe(false));
});

describe('push sender', () => {
  const vapid = { ...generateVAPIDKeys(), subject: 'mailto:test@example.com' };

  it('reports a device that is gone, and throws for other problems', async () => {
    const deliver = vi.fn();
    const send = createPushSender(vapid, deliver);
    deliver.mockResolvedValueOnce({});
    expect(await send(phone('a'), { title: 'x' })).toBe(true);
    for (const statusCode of [404, 410]) {
      deliver.mockRejectedValueOnce(Object.assign(new Error('gone'), { statusCode }));
      expect(await send(phone('a'), { title: 'x' })).toBe(false);
    }
    deliver.mockRejectedValueOnce(Object.assign(new Error('busy'), { statusCode: 503 }));
    await expect(send(phone('a'), { title: 'x' })).rejects.toThrow('busy');
  });

  it('makes a real request with the library', async () => {
    const ecdh = createECDH('prime256v1');
    const keysOfPhone = { p256dh: ecdh.generateKeys('base64url'), auth: randomBytes(16).toString('base64url') };
    // Nothing listens there, so reaching the network at all proves the settings and
    // encryption were accepted.
    const nowhere = { endpoint: 'https://127.0.0.1:1/push', keys: keysOfPhone };
    await expect(createPushSender(vapid)(nowhere, { title: 'x' })).rejects.toThrow(/ECONNREFUSED/);
  });
});
