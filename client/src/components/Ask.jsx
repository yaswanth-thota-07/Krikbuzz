import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../hooks/useAuth.jsx';
import { speak, stopSpeaking, useVoice } from '../hooks/useVoice.js';

const IDEAS = [
  'Who is the top scorer?',
  'Who has the most wickets?',
  'How did the last wicket fall?',
  'What do they need to win?',
];

const LANGUAGES = [
  { code: 'en-IN', label: 'English' },
  { code: 'hi-IN', label: 'हिन्दी' },
];

export function Ask({ matchId }) {
  const { call } = useAuth();
  const [text, setText] = useState('');
  const [asked, setAsked] = useState([]); // { id, question, answer, error }
  const [language, setLanguage] = useState('en-IN');
  const end = useRef(null);
  // A spoken question is asked as soon as the fan stops talking, and its answer is read out.
  const voice = useVoice({ onText: setText, onDone: (question) => ask(question, { aloud: true }) });
  const waiting = asked.some((item) => !item.answer && !item.error);

  useEffect(() => {
    if (asked.length) end.current?.scrollIntoView({ block: 'nearest' });
  }, [asked]);

  async function ask(question, { aloud = false } = {}) {
    if (!question.trim() || waiting) return;
    const id = crypto.randomUUID?.() ?? String(Math.random());
    setAsked((old) => [...old, { id, question }]);
    setText('');
    stopSpeaking();
    let reply;
    try {
      reply = {
        answer: (await call(`/matches/${matchId}/ask`, { method: 'POST', body: { question } })).answer,
      };
    } catch (err) {
      reply = { error: err.message };
    }
    setAsked((old) => old.map((item) => (item.id === id ? { ...item, ...reply } : item)));
    if (aloud) speak(reply.answer ?? reply.error);
  }

  return (
    <div className="flex h-full flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">
        {asked.length === 0 && (
          <>
            <h2 className="text-xl font-bold">Ask about this match</h2>
            <p className="mt-1 text-soft">
              Answers come from the live scorecard. You can ask in English, Hindi or Hinglish.
            </p>
          </>
        )}
        <div role="log" aria-label="Answers">
          <ul className="grid gap-5">
            {asked.map((item) => (
              <li key={item.id} className="leading-snug">
                <p className="text-soft">{item.question}</p>
                {item.answer && <p className="mt-1 text-lg font-semibold">{item.answer}</p>}
                {item.error && <p className="mt-1 font-medium text-sindoor">{item.error}</p>}
                {!item.answer && !item.error && <p className="mt-1 text-soft">Checking the scorecard…</p>}
              </li>
            ))}
          </ul>
        </div>
        <ul className="mt-4 flex flex-wrap gap-2" aria-label="Ideas">
          {IDEAS.map((idea) => (
            <li key={idea}>
              <button
                type="button"
                onClick={() => ask(idea)}
                className="min-h-11 rounded-md bg-wash px-3 text-left leading-tight font-medium"
              >
                {idea}
              </button>
            </li>
          ))}
        </ul>
        <div ref={end} />
      </div>
      <div className="border-t-2 border-line px-4 py-3">
        {voice.supported && (
          <div className="mb-2 flex min-h-8 items-center justify-between gap-3">
            <p role="status" className="leading-snug font-medium">
              {voice.listening && 'Listening. Ask your question.'}
            </p>
            <div role="group" aria-label="Voice language" className="flex shrink-0 gap-1">
              {LANGUAGES.map(({ code, label }) => (
                <button
                  key={code}
                  type="button"
                  lang={code}
                  aria-pressed={language === code}
                  disabled={voice.listening}
                  onClick={() => setLanguage(code)}
                  className="min-h-8 rounded-md px-2 text-sm font-medium text-soft aria-pressed:bg-wash aria-pressed:text-board"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
        {voice.error && (
          <p role="alert" className="mb-2 leading-snug font-medium text-sindoor">
            {voice.error}
          </p>
        )}
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            ask(text);
          }}
        >
          <input
            className="field"
            aria-label="Question"
            placeholder={voice.supported ? 'Type or speak' : 'Ask a question'}
            value={text}
            maxLength={200}
            autoComplete="off"
            enterKeyHint="go"
            onChange={(event) => setText(event.target.value)}
          />
          {voice.supported && (
            <button
              type="button"
              aria-pressed={voice.listening}
              aria-label={voice.listening ? 'Stop listening' : 'Ask by voice'}
              onClick={() => (voice.listening ? voice.stop() : voice.listen(language))}
              className="grid size-11 shrink-0 place-items-center rounded-md bg-wash text-board aria-pressed:bg-sindoor aria-pressed:text-white"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6 fill-none stroke-current stroke-2">
                <rect x="9" y="3" width="6" height="11" rx="3" className="fill-current" />
                <path d="M5 11a7 7 0 0 0 14 0M12 18v3" strokeLinecap="round" />
              </svg>
            </button>
          )}
          <button type="submit" className="button" aria-disabled={waiting}>
            Ask
          </button>
        </form>
      </div>
    </div>
  );
}
