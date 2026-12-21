import { useLayoutEffect, useRef, useState } from 'react';
import { useAuth } from '../hooks/useAuth.jsx';

const time = (at) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export function Chat({ matchId, messages, loadError, onRetry, onSent, visible }) {
  const { user, call, askToLogIn } = useAuth();
  const [text, setText] = useState('');
  const [error, setError] = useState(null);
  const [sending, setSending] = useState(false);
  const list = useRef(null);
  const atBottom = useRef(true);

  // Follow new messages, unless the fan has scrolled up to read.
  useLayoutEffect(() => {
    if (visible && atBottom.current) list.current.scrollTop = list.current.scrollHeight;
  }, [messages, visible]);

  async function send(event) {
    event.preventDefault();
    if (!text.trim() || sending) return;
    setSending(true);
    setError(null);
    try {
      const { message } = await call(`/matches/${matchId}/chat`, { method: 'POST', body: { text } });
      atBottom.current = true;
      onSent(message);
      setText('');
    } catch (err) {
      setError(err.message); // the text stays, so that it can be changed and sent again
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex h-full flex-col">
      <div
        ref={list}
        role="log"
        aria-label="Fan chat"
        tabIndex={0}
        onScroll={({ currentTarget: el }) => {
          atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3 focus-visible:-outline-offset-4"
      >
        {!messages && !loadError && <p className="py-8 text-center text-soft">Loading the chat…</p>}
        {!messages && loadError && (
          <div className="py-8 text-center">
            <p>The chat did not load.</p>
            <button type="button" className="button-plain" onClick={onRetry}>
              Try again
            </button>
          </div>
        )}
        {messages?.length === 0 && <p className="py-8 text-center text-soft">No messages yet. Say something about the last ball.</p>}
        <ul className="grid gap-3">
          {messages?.map((message) => (
            <li key={message.id} className="leading-snug">
              <span className="flex items-baseline gap-2">
                <b className={message.userId === user?.id ? 'text-board' : ''}>{message.userId === user?.id ? 'You' : message.name}</b>
                <time dateTime={message.at} className="numbers text-sm text-soft">
                  {time(message.at)}
                </time>
              </span>
              <span className="break-words">{message.text}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="border-t-2 border-line px-4 py-3">
        {error && (
          <p role="alert" className="mb-2 leading-snug font-medium text-sindoor">
            {error}
          </p>
        )}
        {user ? (
          <form onSubmit={send} className="flex gap-2">
            <input
              className="field"
              aria-label="Message"
              placeholder="Message other fans"
              value={text}
              maxLength={300}
              autoComplete="off"
              enterKeyHint="send"
              onChange={(event) => setText(event.target.value)}
            />
            <button type="submit" className="button" aria-disabled={sending}>
              {sending ? 'Sending…' : 'Send'}
            </button>
          </form>
        ) : (
          <button type="button" className="button w-full" onClick={askToLogIn}>
            Log in to chat
          </button>
        )}
      </div>
    </div>
  );
}
