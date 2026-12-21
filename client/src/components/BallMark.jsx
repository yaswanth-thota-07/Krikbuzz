const LOOK = {
  wicket: 'bg-sindoor text-white',
  six: 'bg-leaf text-white',
  four: 'bg-marigold text-ink',
  other: 'bg-white text-ink ring-2 ring-inset ring-line',
};

const kindOf = (label) => {
  if (label.endsWith('W')) return 'wicket';
  if (label === '6') return 'six';
  return label === '4' ? 'four' : 'other';
};

// Read out in words, because "1lb" and "W" mean nothing to a screen reader.
export function spokenLabel(label) {
  const [, runs, suffix] = label.match(/^(\d*)(\D*)$/);
  if (suffix === 'W') return runs ? `${runs} run and a wicket` : 'wicket';
  const names = { wd: 'wide', nb: 'no-ball', b: 'bye', lb: 'leg bye' };
  if (suffix) return `${names[suffix]}, ${runs}`;
  return runs === '0' ? 'no run' : `${runs} run${runs === '1' ? '' : 's'}`;
}

export function BallMark({ label, className = 'size-9' }) {
  const text = label.length > 2 ? 'text-xs' : 'text-lg';
  return (
    <span
      className={`numbers inline-grid shrink-0 place-items-center rounded-full pt-[0.06em] leading-none font-bold ${text} ${LOOK[kindOf(label)]} ${className}`}
    >
      <span aria-hidden="true">{label === '0' ? '•' : label}</span>
      <span className="sr-only">{spokenLabel(label)}</span>
    </span>
  );
}
