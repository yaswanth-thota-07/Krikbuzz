import { scorecardOf } from '@engine/scorecard.js';
import { Component, lazy, Suspense, useMemo, useState } from 'react';
import { openAudio } from './api/audio.js';
import { Announcer } from './components/Announcer.jsx';
import { Ask } from './components/Ask.jsx';
import { Board } from './components/Board.jsx';
import { Chat } from './components/Chat.jsx';
import { Feed } from './components/Feed.jsx';
import { Predict } from './components/Predict.jsx';
import { Scorecard } from './components/Scorecard.jsx';
import { TabList, TabPanel } from './components/Tabs.jsx';
import { WicketAlerts } from './components/WicketAlerts.jsx';
import { useAuth } from './hooks/useAuth.jsx';
import { useMatch } from './hooks/useMatch.js';
import { useMediaQuery } from './hooks/useMediaQuery.js';

// Big, so it is downloaded only when a fan asks for it.
const StadiumView = lazy(() => import('./stadium/StadiumView.jsx'));

const MATCH_ID = 'demo';
const TABS = [
  { id: 'live', label: 'Live' },
  { id: 'card', label: 'Scorecard' },
  { id: 'predict', label: 'Predict' },
  { id: 'chat', label: 'Chat' },
  { id: 'ask', label: 'Ask' },
];

function Header() {
  const { user, logOut, askToLogIn } = useAuth();
  return (
    <header className="on-board flex items-center justify-between gap-3 bg-board-deep px-4 text-white lg:px-6">
      <h1 className="py-2 text-lg font-bold">Krikbuzz Live</h1>
      {user ? (
        <div className="flex min-w-0 items-center gap-1">
          <span className="truncate">{user.name}</span>
          <button type="button" className="button-plain -mr-3 shrink-0" onClick={logOut}>
            Log out
          </button>
        </div>
      ) : (
        <button type="button" className="button-plain -mr-3" onClick={askToLogIn}>
          Log in
        </button>
      )}
    </header>
  );
}

const clock = (at) => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

function ConnectionNote({ connection, savedAt }) {
  return (
    <div role="status">
      {connection === 'reconnecting' && (
        <p className="bg-marigold px-4 py-1.5 leading-snug font-medium">
          Connection lost. Reconnecting, and you will get every ball you missed.
        </p>
      )}
      {connection === 'offline' && (
        <p className="bg-marigold px-4 py-1.5 leading-snug font-medium">
          No connection. This is the score from {clock(savedAt)}. It updates when you are back online.
        </p>
      )}
    </div>
  );
}

function LoadingMatch() {
  return (
    <main className="flex-1">
      <div className="bg-board px-4 pt-4 pb-6 text-white">
        <p role="status" className="text-xl font-bold">
          Loading the match…
        </p>
        <div aria-hidden="true" className="mt-3 flex gap-1 text-6xl">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="plate opacity-25" />
          ))}
        </div>
      </div>
    </main>
  );
}

function MatchFailed({ message, onRetry }) {
  return (
    <main className="grid flex-1 place-content-center gap-4 p-6 text-center">
      <h2 className="text-2xl font-bold">The match did not load</h2>
      <p role="alert">{message}</p>
      <button type="button" className="button mx-auto" onClick={onRetry}>
        Try again
      </button>
    </main>
  );
}

// The 3D view can fail to download, for example offline. The match must stay on screen.
class StadiumGuard extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="grid flex-1 place-content-center gap-3 p-6 text-center">
        <p>The 3D view did not load. Check your connection.</p>
        <button type="button" className="button mx-auto" onClick={this.props.onClose}>
          2D view
        </button>
      </div>
    );
  }
}

export function App() {
  const { state, store } = useMatch(MATCH_ID);
  return (
    <div className="flex h-dvh flex-col">
      <Header />
      {state.status === 'loading' && <LoadingMatch />}
      {state.status === 'error' && <MatchFailed message={state.error} onRetry={store.start} />}
      {state.status === 'ready' && <Match state={state} store={store} />}
    </div>
  );
}

function Match({ state, store }) {
  const { match, balls, lines, summaries, connection, lastResult, leaderboard, chat, chatError } = state;
  const [chosen, setChosen] = useState('live');
  const card = useMemo(() => scorecardOf(match), [match]);
  // Set while the 3D view is open. Always closed at first.
  const [stadium, setStadium] = useState(null);
  // In 3D the scoreboard waits until the ball has been played, so that it does not give
  // away a six while the bowler is still running in.
  const [revealed, setRevealed] = useState(match);
  const revealedCard = useMemo(() => scorecardOf(revealed), [revealed]);
  // Wide screens show the feed all the time, with the other tabs beside it.
  const wide = useMediaQuery('(min-width: 64rem)');
  const short = useMediaQuery('(max-height: 34rem)');
  const tabs = wide ? TABS.slice(1) : TABS;
  const active = wide && chosen === 'live' ? 'predict' : chosen;

  const inStadium = stadium !== null && (wide || active === 'live');
  const board = (
    <Board card={inStadium ? revealedCard : card} compact={!wide && (active !== 'live' || short || inStadium)} />
  );
  const feed = (
    <>
      <div className="border-b border-line px-4 py-2">
        <button
          type="button"
          className="button w-full"
          onClick={() => {
            setRevealed(match);
            setStadium({ audio: openAudio() }); // sound may start only inside a tap
          }}
        >
          Watch in 3D
        </button>
      </div>
      <WicketAlerts matchId={MATCH_ID} match={match} />
      <Feed balls={balls} lines={lines} summaries={summaries} lastResult={lastResult} runId={match.runId} />
    </>
  );
  const stadiumView = stadium && (
    <StadiumGuard onClose={() => setStadium(null)}>
      <Suspense
        fallback={
          <p role="status" className="grid flex-1 place-content-center bg-board-deep text-lg text-white">
            Opening the stadium…
          </p>
        }
      >
        <StadiumView
          match={match}
          ball={balls[0]}
          lines={lines}
          visible={wide || active === 'live'}
          audio={stadium.audio}
          onReveal={setRevealed}
          onClose={() => setStadium(null)}
        />
      </Suspense>
    </StadiumGuard>
  );
  const panels = (
    <>
      <TabPanel id="card" active={active === 'card'} scrolls>
        <Scorecard card={card} summaries={summaries} />
      </TabPanel>
      <TabPanel id="predict" active={active === 'predict'}>
        <Predict matchId={MATCH_ID} match={match} card={card} leaderboard={leaderboard} isLive={connection === 'live'} offline={connection === 'offline'} />
      </TabPanel>
      <TabPanel id="chat" active={active === 'chat'}>
        <Chat
          matchId={MATCH_ID}
          messages={chat}
          loadError={chatError}
          onRetry={store.reloadChat}
          onSent={store.addChat}
          visible={active === 'chat'}
        />
      </TabPanel>
      <TabPanel id="ask" active={active === 'ask'}>
        <Ask matchId={MATCH_ID} />
      </TabPanel>
    </>
  );

  return (
    <>
      <ConnectionNote connection={connection} savedAt={state.savedAt} />
      <Announcer balls={balls} />
      {wide ? (
        <main className="mx-auto grid min-h-0 w-full max-w-6xl flex-1 grid-cols-[1.15fr_1fr] gap-6 p-6">
          <div className="flex min-h-0 flex-col gap-4">
            {board}
            {stadiumView ? (
              <div className="flex min-h-0 flex-1 overflow-hidden rounded-lg">{stadiumView}</div>
            ) : (
              <section aria-label="Ball by ball" tabIndex={0} className="min-h-0 flex-1 overflow-y-auto rounded-lg border-2 border-line">
                {feed}
              </section>
            )}
          </div>
          <div className="flex min-h-0 flex-col overflow-hidden rounded-lg border-2 border-line">
            <TabList tabs={tabs} active={active} onChange={setChosen} className="border-b-2 border-line" />
            {panels}
          </div>
        </main>
      ) : (
        <main className="flex min-h-0 flex-1 flex-col">
          {/* On a phone held sideways the stadium needs all the room, and its screen has the score. */}
          <div className={short && inStadium ? 'sr-only' : undefined}>{board}</div>
          <TabPanel id="live" active={active === 'live'} scrolls={!stadium} fills={Boolean(stadium)}>
            {stadiumView ?? feed}
          </TabPanel>
          {panels}
          <TabList
            tabs={tabs}
            active={active}
            onChange={setChosen}
            className="border-t-2 border-line bg-white pb-[env(safe-area-inset-bottom)]"
          />
        </main>
      )}
    </>
  );
}
