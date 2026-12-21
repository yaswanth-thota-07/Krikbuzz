import { useEffect, useRef, useState } from 'react';
import { BallMark } from '../components/BallMark.jsx';
import { Stadium } from './stadium.js';

const control = 'min-h-11 rounded-md bg-white px-3 font-semibold text-ink shadow-md';

// The 3D ground, with its controls and the line about the latest ball.
//   audio             from openAudio, or null
//   onReveal(match)   the result of a ball may now be shown, for example on the scoreboard
export default function StadiumView({ match, ball, lines, visible, audio, onReveal, onClose }) {
  const canvas = useRef(null);
  const labels = useRef(null);
  const stadium = useRef(null);
  const latest = useRef(null);
  const [told, setTold] = useState(null); // the ball whose result has been shown
  const [muted, setMuted] = useState(false);
  const [failed, setFailed] = useState(false);
  latest.current = { match, ball, onReveal };

  useEffect(() => {
    try {
      stadium.current = new Stadium({
        canvas: canvas.current,
        labels: labels.current,
        audio,
        calm: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        onReveal: (shownMatch, shownBall) => {
          latest.current.onReveal(shownMatch);
          setTold(shownBall ?? null);
        },
        onLost: () => setFailed(true),
      });
    } catch {
      setFailed(true); // no WebGL
      return undefined;
    }
    return () => {
      stadium.current.dispose();
      stadium.current = null;
    };
  }, [audio]);

  // Work only while somebody can see it. Coming back shows the match as it is now.
  const [pageShown, setPageShown] = useState(!document.hidden);
  useEffect(() => {
    const onChange = () => setPageShown(!document.hidden);
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, []);
  const active = visible && pageShown;
  const seen = useRef(null);
  useEffect(() => {
    if (!stadium.current) return;
    if (active) {
      seen.current = latest.current.ball?.seq ?? null;
      stadium.current.show(latest.current.match, latest.current.ball);
    }
    stadium.current.setActive(active);
  }, [active, audio]);

  useEffect(() => {
    if (!stadium.current || !active || !ball || ball.seq === seen.current) return;
    seen.current = ball.seq;
    stadium.current.play(ball, match);
  }, [ball, match, active]);

  const line = told && (lines[told.seq] ?? told.commentary);
  return (
    <section aria-label="3D stadium" className="relative min-h-0 flex-1 overflow-hidden bg-board-deep">
      <canvas
        ref={canvas}
        tabIndex={0}
        role="img"
        aria-label="The match in 3D. Use the left and right arrow keys to look around."
        className="absolute inset-0 size-full touch-none focus-visible:-outline-offset-4"
      />
      <div ref={labels} aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden" />
      <div className="absolute inset-x-3 top-3 flex justify-between gap-3">
        <button type="button" autoFocus onClick={onClose} className={control}>
          2D view
        </button>
        {audio && !failed && (
          <button
            type="button"
            onClick={() => {
              setMuted(!muted);
              stadium.current?.setMuted(!muted);
            }}
            className={control}
          >
            {muted ? 'Unmute' : 'Mute'}
          </button>
        )}
      </div>
      {failed && (
        <div role="alert" className="absolute inset-0 -z-0 grid place-content-center p-6 text-center text-lg text-white">
          This device could not show the 3D view. The 2D view has everything.
        </div>
      )}
      {told && !failed && (
        <div className="absolute inset-x-3 bottom-3 mx-auto flex max-w-lg [@media(max-height:34rem)]:hidden items-center gap-3 rounded-md bg-white px-3 py-2.5 leading-snug shadow-md">
          <BallMark label={told.label} />
          <p>{line?.text ?? `${told.bowler} to ${told.batter}`}</p>
        </div>
      )}
    </section>
  );
}
