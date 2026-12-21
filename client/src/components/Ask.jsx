import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../hooks/useAuth.jsx';

const IDEAS = [
  'Who is the top scorer?',
  'Who has the most wickets?',
  'How did the last wicket fall?',
  'What do they need to win?',
];

export function Ask({ matchId }) {
  const { call } = useAuth();
  const [text, setText] = useState('');
  const [asked, setAsked] = useState([]); // { id, question, answer, error }
  const end = useRef(null);
  const waiting = asked.some((item) => !item.answer && !item.error);

  useEffect(() => {
    if (asked.length) end.current?.scrollIntoView({ block: 'nearest' });
  }, [asked]);

  async function ask(question) {
    if (!question.trim() || waiting) return;
    const id = crypto.randomUUID?.() ?? String(Math.random());
    setAsked((old) => [...old, { id, question }]);
    setText('');
    let reply;
    try {
      reply = {
        answer: (await call(`/matches/${matchId}/ask`, { method: 'POST', body: { question } })).answer,
      };
    } catch (err) {
      reply = { error: err.message };
    }
    setAsked((old) => old.map((item) => (item.id === id ? { ...item, ...reply } : item)));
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
      <form
        className="flex gap-2 border-t-2 border-line px-4 py-3"
        onSubmit={(event) => {
          event.preventDefault();
          ask(text);
        }}
      >
        <input
          className="field"
          aria-label="Question"
          placeholder="Ask a question"
          value={text}
          maxLength={200}
          autoComplete="off"
          enterKeyHint="go"
          onChange={(event) => setText(event.target.value)}
        />
        <button type="submit" className="button" aria-disabled={waiting}>
          Ask
        </button>
      </form>
    </div>
  );
}
