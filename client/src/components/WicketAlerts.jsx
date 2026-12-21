import { useWicketAlerts } from '../hooks/useWicketAlerts.js';

// iPhones offer notifications only to apps on the Home Screen.
const needsHomeScreen = () => /iPhone|iPad/.test(navigator.userAgent) && !('PushManager' in window);

export function WicketAlerts({ matchId, match }) {
  const { status, error, turnOn, turnOff } = useWicketAlerts(matchId, match.runId);
  if (needsHomeScreen()) {
    return (
      <p className="border-b border-line px-4 py-2 leading-snug text-soft">
        For wicket alerts, tap Share, then Add to Home Screen, and open the app from there.
      </p>
    );
  }
  if (status === 'hidden') return null;
  const on = status === 'on';
  return (
    <div className="border-b border-line px-4 py-2">
      <div className="flex items-center justify-between gap-3">
        <p id="alerts-label" className="leading-snug">
          <b>Wicket alerts</b>{' '}
          <span className="text-soft">
            {status === 'blocked' ? 'are blocked. Allow notifications in your browser settings.' : on ? 'until this match ends' : 'for this match'}
          </span>
        </p>
        {status !== 'blocked' && (
          <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-labelledby="alerts-label"
            aria-disabled={status === 'busy'}
            onClick={() => status !== 'busy' && (on ? turnOff() : turnOn())}
            className="group grid min-h-11 shrink-0 place-items-center"
          >
            <span className="flex h-7 w-12 items-center rounded-full bg-soft px-1 group-aria-checked:bg-leaf">
              <span className="size-5 rounded-full bg-white transition-transform group-aria-checked:translate-x-5" />
            </span>
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="leading-snug font-medium text-sindoor">
          {error}
        </p>
      )}
    </div>
  );
}
