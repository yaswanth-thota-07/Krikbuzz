import { useId } from 'react';

export function InningsSummary({ summary }) {
  const title = useId();
  return (
    <section aria-labelledby={title} className="rounded-md border-2 border-board px-4 pt-3 pb-4">
      <h3 id={title} className="font-semibold text-board">
        {summary.battingTeam} innings summary
      </h3>
      <p className="mt-1 text-lg leading-snug font-bold">{summary.headline}</p>
      <ul className="mt-3 grid gap-2">
        {summary.highlights.map((highlight) => (
          <li key={highlight} className="grid grid-cols-[0.75rem_1fr] gap-2 leading-snug">
            <span aria-hidden="true" className="mt-[0.4em] h-2 w-3 bg-marigold" />
            {highlight}
          </li>
        ))}
      </ul>
      {summary.source === 'ai' && (
        <p className="mt-3 text-sm text-soft">Written by AI and checked against the scorecard.</p>
      )}
    </section>
  );
}
