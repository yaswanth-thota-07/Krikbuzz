import { BallMark } from './BallMark.jsx';

// The score on number plates. Only a plate whose digit changed is replaced.
function Plates({ text, label, className }) {
  return (
    <p className={`numbers flex items-end gap-[0.06em] leading-none font-bold ${className}`}>
      <span className="sr-only">{label}</span>
      {[...text].map((char, i) =>
        /\d/.test(char) ? (
          <span key={`${text.length - i}-${char}`} aria-hidden="true" className="plate">
            {char}
          </span>
        ) : (
          <span key={`${text.length - i}-${char}`} aria-hidden="true" className="px-[0.04em] pb-[0.03em]">
            {char}
          </span>
        ),
      )}
    </p>
  );
}

function situation(innings, result) {
  if (result) return result.text;
  if (innings.target === null) return innings.complete ? 'Innings over. The chase starts next.' : 'Batting first';
  return `Need ${innings.runsNeeded} from ${innings.ballsLeft} balls, ${innings.requiredRunRate} an over`;
}

function Batter({ innings, name, onStrike }) {
  const row = innings.batting.find((b) => b.name === name);
  if (!row) return null;
  return (
    <li className="flex justify-between gap-3">
      <span className={onStrike ? 'font-bold' : ''}>
        {name}
        {onStrike && (
          <>
            <span aria-hidden="true" className="ml-1.5 inline-block size-2 rounded-full bg-marigold align-middle" />
            <span className="sr-only"> on strike</span>
          </>
        )}
      </span>
      <span className="numbers whitespace-nowrap">
        <b>{row.runs}</b> ({row.balls})
      </span>
    </li>
  );
}

// `compact` leaves out the players, so that chat and the other tabs get more room.
export function Board({ card, compact }) {
  const innings = card.innings.at(-1);
  const first = card.innings.length === 2 ? card.innings[0] : null;
  const bowler = innings.bowling.find((b) => b.name === innings.thisOver?.bowler);
  const { runs, wickets, overs, runRate, thisOver } = innings;

  return (
    <section aria-label="Scoreboard" className="on-board bg-board px-4 pt-3 pb-4 text-white lg:rounded-lg lg:px-6 lg:pb-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className={`leading-tight font-bold ${compact ? 'text-lg' : 'text-2xl'}`}>{innings.battingTeam}</h2>
        {first && (
          <p className="numbers text-right text-sm leading-tight">
            {first.battingTeam} {first.runs}/{first.wickets}
          </p>
        )}
      </div>

      <div className={`flex items-end justify-between gap-3 ${compact ? 'mt-1' : 'mt-2'}`}>
        <Plates
          text={`${runs}/${wickets}`}
          label={`${runs} runs for ${wickets} ${wickets === 1 ? 'wicket' : 'wickets'}`}
          className={compact ? 'text-4xl' : 'text-[clamp(2.75rem,14.5vw,4.5rem)]'}
        />
        <dl className="numbers flex gap-3 text-right sm:gap-5 leading-none">
          <div>
            <dt className="text-sm">Overs</dt>
            <dd className={`mt-1 font-bold ${compact ? 'text-xl' : 'text-2xl sm:text-3xl'}`}>{overs}</dd>
          </div>
          <div>
            <dt className="text-sm whitespace-nowrap">Run rate</dt>
            <dd className={`mt-1 font-bold ${compact ? 'text-xl' : 'text-2xl sm:text-3xl'}`}>{runRate.toFixed(2)}</dd>
          </div>
        </dl>
      </div>

      <p className={`leading-snug font-semibold text-marigold ${compact ? 'mt-1' : 'mt-3 text-lg'}`}>
        {situation(innings, card.result)}
      </p>

      {!compact && (
        <>
          <ul className="mt-3 grid gap-1 border-t-2 border-white/25 pt-3 leading-snug">
            <Batter innings={innings} name={innings.striker} onStrike />
            <Batter innings={innings} name={innings.nonStriker} />
            {bowler && (
              <li className="flex justify-between gap-3">
                <span>{bowler.name}, bowling</span>
                <span className="numbers whitespace-nowrap">
                  <b>
                    {bowler.wickets}/{bowler.runs}
                  </b>{' '}
                  ({bowler.overs})
                </span>
              </li>
            )}
          </ul>
          <div className="mt-3 flex min-h-8 items-center gap-2 overflow-x-auto">
            <h3 className="shrink-0 text-sm">{thisOver ? `Over ${thisOver.over}` : 'First over next'}</h3>
            {thisOver && (
              <ol className="flex gap-1.5">
                {thisOver.balls.map((label, i) => (
                  <li key={i} className="flex">
                    <BallMark label={label} className="size-8" />
                  </li>
                ))}
              </ol>
            )}
          </div>
        </>
      )}
    </section>
  );
}
