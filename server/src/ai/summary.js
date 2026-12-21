// Turns the facts of an innings into a headline and three highlights. The AI picks and
// phrases; each line is checked against its own fact, and a failed line is replaced by
// the plain sentence of that fact.
import { hasOnlyKnownNumbers, hasOnlyKnownPlayers, isOneLine } from './grounding.js';
import { TEAMS } from '../engine/teams.js';

const HIGHLIGHTS = 3;
const TEAM_WORDS = TEAMS.map((team) => team.name.split(' ').at(-1));

// Each is allowed only if the fact itself says so.
const CLAIMS = [
  'century', 'centuries', 'half-century', 'fifty', 'hat-?trick', 'maiden', 'record', 'fastest', 'slowest', 'highest',
  'career', 'powerplay', 'death overs?', 'last over', 'final over', 'collapse', 'unbeaten', 'not out', 'duck',
  'yorkers?', 'bouncers?', 'swing', 'seam', 'spin', 'pace', 'pitch', 'crowd', 'drives?', 'pulls?', 'sweeps?',
  'wins?', 'won', 'victory', 'lost', 'loses', 'beat', 'defeat', 'tied?',
].map((word) => new RegExp(`\\b${word}\\b`, 'i'));

export function isGroundedInFact(line, fact, maxLength = 140) {
  if (!isOneLine(line, maxLength)) return false;
  const known = `${fact.text} | ${fact.team}`;
  if (!hasOnlyKnownNumbers(line, known) || !hasOnlyKnownPlayers(line, known)) return false;
  if (TEAM_WORDS.some((word) => line.includes(word) && !known.includes(word))) return false;
  if (CLAIMS.some((claim) => claim.test(line) && !claim.test(known))) return false;
  // Someone in the fact must be named, or a number could seem to be about anyone.
  return fact.players.every((name) => name.split(' ').some((part) => line.includes(part)));
}

// The summary used when there is no AI, built from the most interesting facts.
export function plainSummary({ outcome, facts }) {
  return {
    headline: outcome.text,
    highlights: facts.slice(0, HIGHLIGHTS).map((fact) => fact.text),
    source: 'plain',
  };
}

export const SUMMARY_PROMPT = `You write the summary of a cricket innings for fans. You get JSON with the outcome of the innings and a list of facts.

Write:
- "headline": one or two short sentences, at most 30 words, about the outcome. Use only the outcome.
- "highlights": choose the 3 facts that fans will care about most, and rewrite each as one lively sentence of at most 20 words, with the id of its fact.

Rules:
- Each highlight may use only its own fact. Do not mix facts.
- Do not add numbers, and do not work out new ones. Copy them as digits.
- Keep the names of the players in the fact.
- Do not add anything that the fact does not say: no shots, no conditions, no records, no reasons.`;

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    headline: { type: 'STRING' },
    highlights: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { id: { type: 'STRING' }, line: { type: 'STRING' } },
        required: ['id', 'line'],
      },
    },
  },
  required: ['headline', 'highlights'],
};

export async function writeSummary(ai, { outcome, facts }, timeoutMs = 10_000) {
  const { data } = await ai.json({
    system: SUMMARY_PROMPT,
    input: JSON.stringify({
      outcome: outcome.text,
      facts: facts.map(({ id, team, text }) => ({ id, team, fact: text })),
    }),
    schema: SCHEMA,
    timeoutMs,
    maxTokens: 600,
  });

  const picked = new Map(); // fact -> the AI's line, or null if it failed the check
  for (const { id, line } of Array.isArray(data?.highlights) ? data.highlights : []) {
    const fact = facts.find((f) => f.id === id);
    if (fact && !picked.has(fact) && picked.size < HIGHLIGHTS) {
      picked.set(fact, isGroundedInFact(line, fact) ? line.trim() : null);
    }
  }
  // If the AI chose fewer than three, add the most interesting ones it left out.
  for (const fact of facts) if (picked.size < HIGHLIGHTS && !picked.has(fact)) picked.set(fact, null);

  const goodHeadline = isGroundedInFact(data?.headline, outcome, 220);
  const usedAi = goodHeadline || [...picked.values()].some(Boolean);
  return {
    headline: goodHeadline ? data.headline.trim() : outcome.text,
    highlights: [...picked].map(([fact, line]) => line ?? fact.text),
    source: usedAi ? 'ai' : 'plain',
  };
}
