// Turns balls into one line each. The AI may only phrase the facts it is given, and
// every line is checked against them. If a line fails, a line written by code is used.
import { hasOnlyKnownNumbers, hasOnlyKnownPlayers, isOneLine } from './grounding.js';

const MAX_LENGTH = 160;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const EXTRA_NAME = { wide: 'wide', noball: 'no-ball', bye: 'bye', legbye: 'leg bye' };

function wicketText({ kind, playerOut, fielder }) {
  if (kind === 'caught') return `${playerOut} is caught by ${fielder}`;
  if (kind === 'stumped') return `${playerOut} is stumped by ${fielder}`;
  if (kind === 'run out') return `${playerOut} is run out by ${fielder}`;
  return `${playerOut} is out ${kind}`;
}

function resultText(ball) {
  if (ball.wicket) return ball.runsBat ? `${plural(ball.runsBat, 'run')}, then a wicket` : 'wicket';
  if (ball.extraType === 'wide' || ball.extraType === 'noball') {
    const bat = ball.runsBat ? `, and ${plural(ball.runsBat, 'run')} off the bat` : '';
    return `${EXTRA_NAME[ball.extraType]}, ${plural(ball.runs, 'run')} in all${bat}`;
  }
  if (ball.extraType) return plural(ball.extras, EXTRA_NAME[ball.extraType]);
  return ball.runsBat ? plural(ball.runsBat, 'run') : 'no run';
}

// Everything the AI is told about a ball. Empty facts are left out.
export function factsOf(ball) {
  const { length, shot, zone } = ball.detail ?? {};
  const facts = {
    over: `${ball.over - 1}.${ball.ball}`,
    bowler: ball.bowler,
    batter: ball.batter,
    result: resultText(ball),
    wicket: ball.wicket && wicketText(ball.wicket),
    length,
    shot,
    zone,
    score: `${ball.battingTeam} ${ball.score.runs}/${ball.score.wickets}`,
    match_result: ball.result?.text,
  };
  return Object.fromEntries(Object.entries(facts).filter(([, value]) => value));
}

// The line used when there is no AI line, written by code from the same facts. The
// phrases only describe the result, never a shot, a number or a player that is not in
// the facts, so every line passes the same check as the AI's. The ball's seq picks the
// phrase, so every fan and every server shows the same line, and lines do not repeat.
const surname = (name) => name.split(' ').at(-1);
const capital = (text) => text[0].toUpperCase() + text.slice(1);

const PHRASES = {
  six: [
    (b) => `SIX! ${b.bat} sends it into the stands`,
    (b) => `Huge hit from ${b.bat}, and that is SIX`,
    (b) => `${b.bowl} is dispatched for SIX by ${b.bat}`,
    (b) => `Up, up and away! ${b.bat} clears the rope for SIX`,
    (b) => `What a strike! SIX for ${b.bat}`,
  ],
  four: [
    (b) => `FOUR! ${b.bat} finds the gap`,
    (b) => `${b.bat} middles it, FOUR`,
    (b) => `Races away to the fence, FOUR for ${b.bat}`,
    (b) => `Cracking shot from ${b.bat}, that is FOUR`,
    (b) => `${b.bowl} pays the price, FOUR to ${b.bat}`,
  ],
  dot: [
    (b) => `${b.bowl} to ${b.bat}, no run`,
    (b) => `Tight from ${b.bowl}, ${b.bat} cannot get it away. No run`,
    (b) => `Dot ball. ${b.bat} is kept quiet by ${b.bowl}`,
    (b) => `${b.bat} finds a fielder, no run`,
    (b) => `${b.bowl} has the better of that one, no run for ${b.bat}`,
  ],
  runs: [
    (b) => `${b.bat} picks up ${b.result}`,
    (b) => `${b.bowl} to ${b.bat}, ${b.result}`,
    (b) => `${b.bat} keeps the scoreboard moving, ${b.result}`,
    (b) => `Good running from ${b.bat}, ${b.result}`,
    (b) => `${b.result} taken by ${b.bat}`,
  ],
  extra: [
    (b) => `${b.bowl} gives one away: ${b.result}`,
    (b) => `Extras! ${b.result}`,
    (b) => `${b.bowl} to ${b.bat}, ${b.result}`,
    (b) => `Free runs for the batting side, ${b.result}`,
  ],
  wicket: [
    (b) => `WICKET! ${b.how}`,
    (b) => `Got him! ${b.how}`,
    (b) => `OUT! ${b.how}`,
    (b) => `Breakthrough for ${b.bowl}! ${b.how}`,
    (b) => `${b.bowl} strikes! ${b.how}`,
  ],
};

function eventOf(ball) {
  if (ball.wicket) return 'wicket';
  if (ball.runsBat === 6) return 'six';
  if (ball.runsBat === 4) return 'four';
  if (ball.extraType) return 'extra';
  return ball.runsBat ? 'runs' : 'dot';
}

export function plainLine(ball) {
  const { length, shot, zone } = ball.detail ?? {};
  const how = [length && `${length === 'yorker' ? 'a yorker' : `${length} ball`}`, shot && `${shot}${zone ? ` towards ${zone}` : ''}`];
  const played = how.filter(Boolean).join(', ');
  const phrases = PHRASES[eventOf(ball)];
  const words = {
    bat: surname(ball.batter),
    bowl: surname(ball.bowler),
    result: resultText(ball),
    how: ball.wicket && wicketText(ball.wicket),
  };
  const parts = [capital(phrases[Math.abs(ball.seq ?? 0) % phrases.length](words))];
  // Runs taken before a run out, for example.
  if (ball.wicket && ball.runsBat) parts.push(capital(resultText(ball)));
  if (played) parts.push(capital(played));
  if (ball.result) parts.push(ball.result.text);
  return `${parts.join('. ')}.`.replace(/!\./g, '!');
}

// Cricket words that claim something. Each is allowed only if the ball's facts have it.
const CLAIMS = [
  'yorker', 'bouncer', 'full toss', 'googly', 'slower', 'swing', 'swinging', 'seam', 'spin', 'turn', 'length', 'short',
  'driv', 'drove', 'pull', 'cut', 'flick', 'swe[ep]', 'loft', 'hook', 'glanc', 'defend', 'edge', 'scoop', 'dug',
  'cover', 'point', 'mid-?wicket', 'mid-on', 'mid-off', 'long-on', 'long-off', 'fine leg', 'square leg', 'third man', 'slip',
].map((stem) => new RegExp(`\\b${stem}`, 'i'));
const DRIVE = /\bdr[io]v/i;
// These need the history of the match, which a single ball does not have.
const HISTORY = /\b(century|centuries|half-century|fifties|milestone|maiden|hat-?trick|record|consecutive|in a row|back-to-back|another|again|partnership|first|second|third|last)\b/i;

// Does the line say only what the facts say?
export function isGrounded(line, ball) {
  if (!isOneLine(line, MAX_LENGTH)) return false;
  const text = line.trim();
  const facts = Object.values(factsOf(ball)).join(' | ');
  if (!hasOnlyKnownNumbers(text, facts) || !hasOnlyKnownPlayers(text, facts)) return false;

  const lower = text.toLowerCase();
  // "Four" and "six" are results here. The score or the over having a 6 is not enough.
  if (/\bsix\b|\bmaximum\b/.test(lower) && ball.runsBat !== 6) return false;
  if (/\bfour\b/.test(lower) && ball.runsBat !== 4 && ball.extras !== 4) return false;
  if (/\bboundary\b/.test(lower) && ball.runsBat < 4 && ball.extras < 4) return false;

  const claimsWicket = /\bwicket\b(?!-)|\bdismiss|\bdeparts\b|\bis out\b|\bgone\b|\bbowled him\b/.test(lower);
  if (claimsWicket && !ball.wicket) return false;
  if (ball.wicket && !text.includes(ball.wicket.playerOut.split(' ').at(-1))) return false;
  if (/\bwins?\b|\bwon\b|\bvictory\b/.test(lower) && !ball.result) return false;
  if (HISTORY.test(text)) return false;

  const has = (claim) => claim.test(facts) || (DRIVE.test(claim.source.slice(2)) && DRIVE.test(facts));
  return !CLAIMS.some((claim) => claim.test(text) && !has(claim));
}

export const COMMENTARY_PROMPT = `You write live cricket commentary. You get JSON with a list of balls. For each ball write one lively line in English, at most 20 words.

Use only the facts given for that ball:
- Do not add how the ball moved, its speed, a different shot, or where it went, unless the facts say so.
- Do not mention any number that is not in that ball's facts, and do not work out new ones.
- Do not refer to earlier balls, milestones, records or what might happen next.
- Name the batter or the bowler. If there is a wicket, name the player who is out.
- You do not have to use every fact. The score is optional.

Return one line for every ball, with its id.`;

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    lines: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { id: { type: 'INTEGER' }, line: { type: 'STRING' } },
        required: ['id', 'line'],
      },
    },
  },
  required: ['lines'],
};

// Returns a Map of seq to a checked AI line. Balls whose line failed are left out.
export async function writeLines(ai, balls, timeoutMs = 8000) {
  const { data } = await ai.json({
    system: COMMENTARY_PROMPT,
    input: JSON.stringify({ balls: balls.map((ball, id) => ({ id, ...factsOf(ball) })) }),
    schema: SCHEMA,
    timeoutMs,
    maxTokens: 200 + 100 * balls.length,
  });
  const lines = new Map();
  for (const { id, line } of data?.lines ?? []) {
    const ball = balls[id];
    if (ball && isGrounded(line, ball)) lines.set(ball.seq, line.trim());
  }
  return lines;
}
