// The rules of the prediction game. Pure functions: no clock and no database.
import { currentInnings } from './scorecard.js';
import { OVERS } from './teams.js';

export const BUCKETS = ['0-5', '6-10', '11+'];

export function bucketOf(runs) {
  if (runs <= 5) return BUCKETS[0];
  return runs <= 10 ? BUCKETS[1] : BUCKETS[2];
}

// 10 for the right bucket, 3 for a neighbour, 0 for the far one.
export function pointsFor(bucket, runs) {
  const distance = Math.abs(BUCKETS.indexOf(bucket) - BUCKETS.indexOf(bucketOf(runs)));
  return [10, 3, 0][distance];
}

// An over starts with its first ball, even if that ball is a wide.
// Returns the run the prediction belongs to, or null if the over is locked.
export function runForPrediction(match, { innings, over }) {
  // Between two matches, predictions are for the match about to start.
  if (match.result) return match.runId + 1;

  const current = currentInnings(match);
  if (innings !== current.number) return innings > current.number ? match.runId : null;
  if (current.complete) return null;
  return over > (current.over?.number ?? 0) ? match.runId : null;
}

// The over fans are asked about now. Null during the last over of a match.
export function nextOver(match) {
  if (match.result) return { runId: match.runId + 1, innings: 1, over: 1 };
  const { number, over, complete } = currentInnings(match);
  const started = over?.number ?? 0;
  if (!complete && started < OVERS) return { runId: match.runId, innings: number, over: started + 1 };
  return number === 1 ? { runId: match.runId, innings: 2, over: 1 } : null;
}

// What happened to an over, from a scorecard: its runs, "void" if it was never
// bowled, or "pending" if it is not over yet.
export function overOutcome(card, { innings, over }) {
  const played = card.innings.find((i) => i.innings === innings);
  const finished = played?.overHistory.find((o) => o.over === over);
  if (finished) return { status: 'scored', runs: finished.runs };
  return { status: played?.complete || card.result ? 'void' : 'pending' };
}
