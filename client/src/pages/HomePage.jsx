import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/http.js';

const MESSAGES = {
  loading: 'Connecting to the server…',
  ok: 'Server is up',
  error: "Can't reach the server",
};

export function HomePage() {
  const [status, setStatus] = useState('loading');

  const check = useCallback(async () => {
    setStatus('loading');
    try {
      const body = await api('/health');
      setStatus(body?.status === 'ok' ? 'ok' : 'error');
    } catch {
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    check();
  }, [check]);

  return (
    <>
      <header className="bg-pitch px-4 py-4 text-white">
        <h1 className="mx-auto max-w-xl text-xl font-bold">Krikbuzz Live</h1>
      </header>
      <main className="mx-auto max-w-xl px-4 py-8">
        <h2 className="text-2xl font-bold">The match centre is being built</h2>
        <p className="mt-2">The live scoreboard will appear here.</p>
        <p role="status" className="mt-6 font-medium">
          {MESSAGES[status]}
        </p>
        {status === 'error' && (
          <button
            type="button"
            onClick={check}
            className="mt-3 min-h-11 rounded-lg bg-pitch px-5 font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch"
          >
            Try again
          </button>
        )}
      </main>
    </>
  );
}
