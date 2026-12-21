import { BUCKETS, nextOver, overOutcome, pointsFor } from '@engine/predictions.js';
import { useEffect, useState } from 'react';
import { useAuth } from '../hooks/useAuth.jsx';

const sameOver = (a, b) => a.runId === b.runId && a.innings === b.innings && a.over === b.over;

// The points of a prediction, worked out with the server's own rules as each over ends.
function settle(prediction, card) {
  if (prediction.status !== 'pending' || prediction.runId !== card.runId) return prediction;
  const { status, runs } = overOutcome(card, prediction);
  return status === 'scored' ? { ...prediction, status, runs, points: pointsFor(prediction.bucket, runs) } : { ...prediction, status };
}

function outcomeText({ status, runs, points }) {
  if (status === 'pending') return 'Waiting for the over';
  if (status === 'void') return 'Over was not bowled';
  return `${runs} runs, ${points} points`;
}

export function Predict({ matchId, match, card, leaderboard, isLive, offline = false }) {
  const { user, call, askToLogIn } = useAuth();
  const [mine, setMine] = useState([]);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(null);

  // Load again after a reconnect, in case something was missed.
  useEffect(() => {
    setMine([]);
    setError(null);
  }, [user?.id]);
  useEffect(() => {
    if (!user || !isLive) return undefined;
    let current = true;
    call(`/matches/${matchId}/predictions`).then(
      ({ runId, predictions }) => {
        if (!current) return;
        const loaded = predictions.map((p) => ({ ...p, runId }));
        setMine((old) => [...loaded, ...old.filter((p) => !loaded.some((l) => sameOver(l, p)))]);
      },
      (err) => current && setError(err.message),
    );
    return () => {
      current = false;
    };
  }, [user, call, matchId, isLive]);

  const next = nextOver(match);
  const chosen = next && mine.find((p) => sameOver(p, next));
  const shown = mine
    .filter((p) => p.runId === match.runId || (next && p.runId === next.runId))
    .map((p) => settle(p, card))
    .sort((a, b) => b.innings - a.innings || b.over - a.over);
  const total = shown.reduce((sum, p) => sum + p.points, 0);

  async function predict(bucket) {
    if (!user) return askToLogIn();
    setSaving(bucket);
    setError(null);
    try {
      const { innings, over } = next;
      const { prediction } = await call(`/matches/${matchId}/predictions`, { method: 'POST', body: { innings, over, bucket } });
      setMine((old) => [...old, prediction]);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(null);
    }
    return undefined;
  }

  return (
    <div className="px-4 py-5">
      {offline && <p className="font-semibold">Predictions open again when you are back online.</p>}
      {!offline && next && (
        <section aria-labelledby="predict-title">
          <h2 id="predict-title" className="text-xl leading-tight font-bold">
            How many runs in over {next.over}
            {next.innings !== card.innings.length || next.runId !== card.runId ? (next.innings === 1 ? ' of the next match' : ' of innings 2') : ''}?
          </h2>
          <p className="mt-1 text-soft">
            {chosen ? 'Your prediction is in. Points come when the over ends.' : 'Closes on the first ball. You cannot change it.'}
          </p>
          <div className="mt-4 grid grid-cols-3 gap-2">
            {BUCKETS.map((bucket) => (
              <button
                key={bucket}
                type="button"
                disabled={Boolean(chosen || saving)}
                aria-pressed={chosen?.bucket === bucket}
                aria-label={`${bucket.replace('-', ' to ').replace('+', ' or more')} runs`}
                onClick={() => predict(bucket)}
                className="numbers min-h-20 rounded-md bg-board pt-1 text-3xl font-bold text-white disabled:bg-wash disabled:text-soft aria-pressed:bg-marigold aria-pressed:text-ink"
              >
                {bucket}
              </button>
            ))}
          </div>
        </section>
      )}
      {!offline && !next && (
        <p className="font-semibold">Last over of the match. Predictions open again when the next match starts.</p>
      )}
      {error && (
        <p role="alert" className="mt-3 font-medium text-sindoor">
          {error}
        </p>
      )}
      <p className="mt-3 text-sm text-soft">The right range earns 10 points. The one next to it earns 3.</p>

      <section aria-labelledby="mine-title" className="mt-8">
        <h2 id="mine-title" className="text-lg font-bold">
          Your predictions{shown.length > 0 && `: ${total} points`}
        </h2>
        {!user && (
          <p className="mt-1">
            <button type="button" className="button-plain -ml-3" onClick={askToLogIn}>
              Log in
            </button>
            to predict and join the leaderboard.
          </p>
        )}
        {user && shown.length === 0 && <p className="mt-1 text-soft">None yet in this match. Pick a range to start.</p>}
        {shown.length > 0 && (
          <ul className="numbers mt-2 divide-y divide-line border-y border-line">
            {shown.map((p) => (
              <li key={`${p.runId}-${p.innings}-${p.over}`} className="flex justify-between gap-3 py-2">
                <span>
                  Innings {p.innings}, over {p.over}: <b>{p.bucket}</b>
                </span>
                <span className={p.points ? 'font-bold' : 'text-soft'}>{outcomeText(p)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Leaderboard board={leaderboard} userId={user?.id} />
    </div>
  );
}

function Leaderboard({ board, userId }) {
  const rows = board?.leaderboard ?? [];
  return (
    <section aria-labelledby="board-title" className="mt-8">
      <h2 id="board-title" className="text-lg font-bold">
        {board?.final && rows.length ? 'Final leaderboard of the last match' : 'Leaderboard'}
      </h2>
      {rows.length === 0 ? (
        <p className="mt-1 text-soft">Nobody has scored yet. Points are added after each over.</p>
      ) : (
        <ol className="numbers mt-2 divide-y divide-line border-y border-line">
          {rows.map((row) => (
            <li key={row.userId} className={`flex gap-3 px-2 py-2 ${row.userId === userId ? 'bg-marigold/30 font-bold' : ''}`}>
              <span className="w-7 text-right">{row.rank}</span>
              <span className="min-w-0 flex-1 truncate">
                {row.name}
                {row.userId === userId && ' (you)'}
              </span>
              <span>{row.points} points</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
