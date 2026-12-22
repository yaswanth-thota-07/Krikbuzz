import { sortWithAi, sortWithPatterns } from '../ai/questions.js';
import { answer } from '../engine/answers.js';
import { scorecardOf } from '../engine/scorecard.js';

const REMEMBERED = 500;
const CANNOT_ANSWER =
  "I can't answer that from this match's data. Try the score, the top scorer, a player, the last wicket or the required run rate.";
const REST = "I can't answer the rest from this match's data.";

// "Ask the match": AI finds the topic, code calculates the answer.
export class Ask {
  #match;
  #ai;
  #known = new Map();

  constructor({ match, ai }) {
    this.#match = match;
    this.#ai = ai;
  }

  // `answered` is false when the data cannot answer the question.
  async ask(question) {
    const queries = await this.#sort(question);
    const balls = [];
    if (queries?.length) for await (const ball of this.#match.runBalls()) balls.push(ball);

    const context = { card: scorecardOf(this.#match.match), balls, lastResult: this.#match.lastResult };
    const answers = (queries ?? []).map((query) => answer(query, context));
    const found = [...new Set(answers.filter(Boolean))];
    if (!found.length) return { answer: CANNOT_ANSWER, answered: false };
    if (found.length && answers.includes(null)) found.push(REST);
    return { answer: found.join(' '), answered: true };
  }

  async #sort(question) {
    // Only the topic is remembered, never the answer, because the score moves on.
    const key = question.toLowerCase().replace(/[?!.\s]+/g, ' ').trim();
    if (this.#known.has(key)) return this.#known.get(key);
    // In a rush, simple questions are still answered at once.
    if (!this.#ai || this.#ai.busy?.()) return sortWithPatterns(question);
    try {
      const queries = await sortWithAi(this.#ai, question);
      if (this.#known.size >= REMEMBERED) this.#known.delete(this.#known.keys().next().value);
      this.#known.set(key, queries);
      return queries;
    } catch (err) {
      console.error(`AI could not sort a question, using patterns: ${err.message}`);
      return sortWithPatterns(question);
    }
  }
}
