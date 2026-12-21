import { BallMark } from './BallMark.jsx';
import { InningsSummary } from './InningsSummary.jsx';

const headline = (ball) => {
  if (ball.wicket) return `Wicket: ${ball.wicket.playerOut}`;
  if (ball.runsBat === 6) return 'Six';
  return ball.runsBat === 4 ? 'Four' : null;
};

function OverEnd({ ball }) {
  const { runs, wickets } = ball.score;
  return (
    <li className="numbers flex justify-between gap-3 bg-wash px-4 py-2 font-semibold">
      <span>{ball.inningsComplete ? `End of innings ${ball.innings}` : `End of over ${ball.over}`}</span>
      <span>
        {ball.battingTeam} {runs}/{wickets}
      </span>
    </li>
  );
}

export function Feed({ balls, lines, summaries = [], lastResult, runId }) {
  const previous = lastResult && lastResult.runId < runId ? lastResult : null;
  return (
    <div>
      {previous && <p className="bg-wash px-4 py-2 text-soft">Last match: {previous.text}</p>}
      {balls.length === 0 ? (
        <p className="px-4 py-10 text-center text-soft">The first ball is about to be bowled.</p>
      ) : (
        <ol className="divide-y divide-line">
          {balls.map((ball) => (
            <FeedBall
              key={ball.seq}
              ball={ball}
              line={lines[ball.seq] ?? ball.commentary}
              summary={ball.inningsComplete && summaries.find((s) => s.runId === ball.runId && s.innings === ball.innings)}
            />
          ))}
        </ol>
      )}
    </div>
  );
}

function FeedBall({ ball, line, summary }) {
  const title = headline(ball);
  return (
    <>
      {ball.result && (
        <li className="bg-marigold px-4 py-3 text-lg font-bold">{ball.result.text}</li>
      )}
      {summary && (
        <li className="px-4 py-4">
          <InningsSummary summary={summary} />
        </li>
      )}
      {(ball.overComplete || ball.inningsComplete) && <OverEnd ball={ball} />}
      <li className="grid grid-cols-[2.75rem_2.25rem_1fr] items-start gap-x-2 px-4 py-3">
        <span className="numbers pt-1.5 text-soft">
          {ball.over - 1}.{ball.ball}
        </span>
        <BallMark label={ball.label} />
        <div className="min-w-0 pt-1 leading-snug">
          {/* The commentary takes this place when it arrives. A plain line already names the event. */}
          {title && line?.source !== 'plain' && <b>{title}. </b>}
          {line?.text ?? `${ball.bowler} to ${ball.batter}`}
        </div>
      </li>
    </>
  );
}
