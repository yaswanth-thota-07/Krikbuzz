import { useEffect, useRef, useState } from 'react';
import { api } from '../api/http.js';

// The browser's own <dialog> keeps focus inside, closes on Escape and returns focus after.
export function AuthDialog({ onDone, onClose }) {
  const dialog = useRef(null);
  const [isNew, setIsNew] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
  }, []);

  async function submit(event) {
    event.preventDefault();
    const { name, email, password } = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError(null);
    try {
      onDone(
        isNew
          ? await api('/auth/signup', { method: 'POST', body: { name, email, password } })
          : await api('/auth/login', { method: 'POST', body: { email, password } }),
      );
      dialog.current.close();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  const title = isNew ? 'Create an account' : 'Log in';
  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby="auth-title"
      className="m-auto w-[min(24rem,calc(100vw-2rem))] rounded-lg p-6 text-ink backdrop:bg-board-deep/80"
    >
      <h2 id="auth-title" className="text-2xl font-bold">
        {title}
      </h2>
      <p className="mt-1 text-soft">You need an account to predict and chat.</p>
      <form onSubmit={submit} className="mt-5 grid gap-4">
        {isNew && (
          <label className="grid gap-1 font-medium">
            Name
            <input name="name" className="field" autoComplete="nickname" maxLength={50} required />
            <span className="text-sm font-normal text-soft">Other fans see this name.</span>
          </label>
        )}
        <label className="grid gap-1 font-medium">
          Email
          <input name="email" type="email" className="field" autoComplete="email" required />
        </label>
        <label className="grid gap-1 font-medium">
          Password
          <input
            name="password"
            type="password"
            className="field"
            autoComplete={isNew ? 'new-password' : 'current-password'}
            minLength={isNew ? 8 : undefined}
            required
          />
          {isNew && <span className="text-sm font-normal text-soft">At least 8 characters.</span>}
        </label>
        {error && (
          <p role="alert" className="font-medium text-sindoor">
            {error}
          </p>
        )}
        <button type="submit" className="button" disabled={busy}>
          {busy ? 'One moment…' : title}
        </button>
      </form>
      <div className="mt-3 flex justify-between">
        <button
          type="button"
          className="button-plain -ml-3"
          onClick={() => {
            setIsNew(!isNew);
            setError(null);
          }}
        >
          {isNew ? 'I have an account' : 'Create an account'}
        </button>
        <button type="button" className="button-plain -mr-3" onClick={() => dialog.current.close()}>
          Close
        </button>
      </div>
    </dialog>
  );
}
