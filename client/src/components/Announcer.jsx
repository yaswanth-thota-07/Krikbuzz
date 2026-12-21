// Tells screen reader users about the moments that matter. Reading out every ball,
// one each 2.5 seconds, would leave no time to use the page.
export function announcementFor(ball) {
  if (!ball) return '';
  const { runs, wickets } = ball.score;
  const score = `${ball.battingTeam} ${runs} for ${wickets}`;
  if (ball.result) return `${ball.result.text}.`;
  if (ball.inningsComplete) return `End of innings. ${score}.`;
  if (ball.wicket) return `Wicket. ${ball.wicket.playerOut} is out. ${score}.`;
  if (ball.overComplete) return `End of over ${ball.over}. ${score}.`;
  return '';
}

export function Announcer({ balls }) {
  // The latest one worth saying, so that the text stays until the next.
  const ball = balls.find((b) => announcementFor(b));
  return (
    <p role="status" className="sr-only">
      {announcementFor(ball)}
    </p>
  );
}
