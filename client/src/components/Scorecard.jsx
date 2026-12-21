import { useState } from 'react';
import { InningsSummary } from './InningsSummary.jsx';

const cell = 'px-2 py-2 text-right first:pl-4 first:text-left last:pr-4';

function Table({ caption, heads, rows }) {
  return (
    <table className="w-full border-collapse">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr className="bg-wash">
          {heads.map(({ short, full }) => (
            <th key={full} scope="col" className={`${cell} font-semibold`}>
              <abbr title={full} className="no-underline" aria-label={full}>
                {short}
              </abbr>
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-line">{rows}</tbody>
    </table>
  );
}

const head = (short, full = short) => ({ short, full });
const BATTING = [head('Batting'), head('R', 'Runs'), head('B', 'Balls'), head('4s', 'Fours'), head('6s', 'Sixes'), head('SR', 'Strike rate')];
const BOWLING = [head('Bowling'), head('O', 'Overs'), head('M', 'Maidens'), head('R', 'Runs'), head('W', 'Wickets'), head('Econ', 'Economy')];

export function Scorecard({ card, summaries = [] }) {
  const [chosen, setChosen] = useState(null); // null follows the current innings
  const innings = card.innings[(chosen ?? card.innings.length) - 1] ?? card.innings.at(-1);
  const waiting = innings.batting.filter((b) => b.status === 'yet to bat').map((b) => b.name);
  const { extras } = innings;
  const summary = summaries.find((s) => s.runId === card.runId && s.innings === innings.innings);

  return (
    <div className="pb-6">
      {card.innings.length > 1 && (
        <div role="group" aria-label="Innings" className="flex gap-2 px-4 pt-4">
          {card.innings.map((i) => (
            <button
              key={i.innings}
              type="button"
              aria-pressed={i === innings}
              onClick={() => setChosen(i.innings)}
              className="min-h-11 flex-1 rounded-md px-3 leading-tight font-semibold ring-2 ring-line ring-inset aria-pressed:bg-board aria-pressed:text-white aria-pressed:ring-board"
            >
              {i.battingTeam}
            </button>
          ))}
        </div>
      )}
      <h2 className="numbers px-4 pt-4 pb-3 text-xl leading-tight font-bold">
        {innings.battingTeam} {innings.runs}/{innings.wickets}
        <span className="font-normal text-soft"> in {innings.overs} overs</span>
      </h2>
      {summary && (
        <div className="px-4 pb-5">
          <InningsSummary summary={summary} />
        </div>
      )}

      <Table
        caption={`${innings.battingTeam} batting`}
        heads={BATTING}
        rows={innings.batting
          .filter((b) => b.status !== 'yet to bat')
          .map((b) => (
            <tr key={b.name}>
              <th scope="row" className={`${cell} leading-snug font-normal`}>
                <span className="font-semibold">{b.name}</span>
                <span className="block text-sm text-soft">{b.howOut ?? 'not out'}</span>
              </th>
              <td className={`${cell} font-bold`}>{b.runs}</td>
              <td className={cell}>{b.balls}</td>
              <td className={cell}>{b.fours}</td>
              <td className={cell}>{b.sixes}</td>
              <td className={cell}>{b.strikeRate.toFixed(0)}</td>
            </tr>
          ))}
      />
      <p className="numbers border-t border-line px-4 py-2">
        <b>Extras {extras.total}</b>{' '}
        <span className="text-soft">
          (wides {extras.wides}, no-balls {extras.noBalls}, byes {extras.byes}, leg byes {extras.legByes})
        </span>
      </p>
      {waiting.length > 0 && (
        <p className="border-t border-line px-4 py-2">
          <b>{innings.complete ? 'Did not bat' : 'Yet to bat'}</b> <span className="text-soft">{waiting.join(', ')}</span>
        </p>
      )}

      <div className="h-5" />
      {innings.bowling.length === 0 ? (
        <p className="px-4 text-soft">Bowling figures appear after the first ball.</p>
      ) : (
        <Table
          caption={`${innings.bowlingTeam} bowling`}
          heads={BOWLING}
          rows={innings.bowling.map((b) => (
            <tr key={b.name}>
              <th scope="row" className={`${cell} font-semibold`}>
                {b.name}
              </th>
              <td className={cell}>{b.overs}</td>
              <td className={cell}>{b.maidens}</td>
              <td className={cell}>{b.runs}</td>
              <td className={`${cell} font-bold`}>{b.wickets}</td>
              <td className={cell}>{b.economy.toFixed(1)}</td>
            </tr>
          ))}
        />
      )}
    </div>
  );
}
