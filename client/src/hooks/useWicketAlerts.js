import { useEffect, useState } from 'react';
import { api } from '../api/http.js';
import { useAuth } from './useAuth.jsx';

const KEY = 'krikbuzz-alerts';

// Which match this browser asked for. The server forgets a device when its match ends.
function readRun(userId) {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    return saved?.userId === userId ? saved.runId : null;
  } catch {
    return null;
  }
}
function saveRun(value) {
  try {
    if (value) localStorage.setItem(KEY, JSON.stringify(value));
    else localStorage.removeItem(KEY);
  } catch {
    // The switch may show "off" after a reload, but the alerts still arrive.
  }
}

const canPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

function toBytes(base64url) {
  const text = atob(base64url.replaceAll('-', '+').replaceAll('_', '/'));
  return Uint8Array.from(text, (char) => char.charCodeAt(0));
}

async function subscribe(publicKey) {
  const { pushManager } = await navigator.serviceWorker.ready;
  const options = { userVisibleOnly: true, applicationServerKey: toBytes(publicKey) };
  try {
    return await pushManager.subscribe(options);
  } catch (err) {
    // The browser still has a subscription made with other keys. Replace it.
    const old = await pushManager.getSubscription();
    if (!old) throw err;
    await old.unsubscribe();
    return pushManager.subscribe(options);
  }
}

// `status` is "hidden", "off", "on", "busy" or "blocked".
export function useWicketAlerts(matchId, runId) {
  const { user, call, askToLogIn } = useAuth();
  const [publicKey, setPublicKey] = useState(null);
  const [wantedRun, setWantedRun] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    let current = true;
    async function load() {
      if (!canPush() || !(await navigator.serviceWorker.getRegistration())) return;
      const { publicKey: key } = await api(`/matches/${matchId}/alerts`);
      if (current) setPublicKey(key);
    }
    load().catch(() => {}); // without the key the switch stays hidden
    return () => {
      current = false;
    };
  }, [matchId]);

  useEffect(() => setWantedRun(user ? readRun(user.id) : null), [user]);

  async function attempt(work) {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (err) {
      setError(err.status === undefined ? 'Your browser could not turn on notifications.' : err.message);
    } finally {
      setBusy(false);
    }
  }

  const turnOn = () =>
    attempt(async () => {
      if ((await Notification.requestPermission()) !== 'granted') return;
      const { endpoint, keys } = (await subscribe(publicKey)).toJSON();
      const saved = await call(`/matches/${matchId}/alerts`, { method: 'POST', body: { endpoint, keys } });
      saveRun({ userId: user.id, runId: saved.runId });
      setWantedRun(saved.runId);
    });

  const turnOff = () =>
    attempt(async () => {
      const subscription = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
      if (subscription) {
        await call(`/matches/${matchId}/alerts`, { method: 'DELETE', body: { endpoint: subscription.endpoint } });
      }
      saveRun(null);
      setWantedRun(null);
    });

  let status = 'hidden';
  if (publicKey) {
    if (busy) status = 'busy';
    else if (Notification.permission === 'denied') status = 'blocked';
    else status = wantedRun !== null && wantedRun >= runId ? 'on' : 'off';
  }
  return { status, error, turnOff, turnOn: user ? turnOn : askToLogIn };
}
