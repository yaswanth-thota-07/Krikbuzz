// The only file that knows about Gemini. To use another provider, write one with the
// same `json` method.
const BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';

// Reasons that mean "this text is harmful", as opposed to a technical failure.
const HARMFUL = new Set(['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST']);
// Google is busy or briefly failing: another model, or a moment later, often works.
const BUSY = new Set([429, 500, 503]);
const RETRY_AFTER_MS = 400;

// `fallbackModel` is tried when `model` is busy. Every try shares the one time limit,
// so a busy Google never makes a fan wait longer than `timeoutMs`.
export function createGemini({ apiKey, model, fallbackModel = null, fetch = (...args) => globalThis.fetch(...args) }) {
  const tries = [model, model, fallbackModel].filter(Boolean);

  async function json(request) {
    const signal = AbortSignal.timeout(request.timeoutMs);
    let lastError;
    for (const [i, name] of tries.entries()) {
      // Out of time while waiting to retry: report why Google refused, not the timeout.
      if (i > 0 && !(await pause(i === 1 ? RETRY_AFTER_MS : 0, signal))) throw lastError;
      try {
        return await ask(name, request, signal);
      } catch (err) {
        if (!err.busy) throw err;
        lastError = err;
      }
    }
    throw lastError;
  }

  // Asks for an answer that fits `schema`. Returns { data }, or { refused: true } if
  // Gemini will not handle the input. Throws if it fails or takes too long.
  async function ask(name, { system, input, schema, maxTokens = 256 }, signal) {
    const res = await fetch(`${BASE_URL}/${name}:generateContent`, {
      method: 'POST',
      // The key goes in a header, because URLs end up in logs.
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: input }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: schema,
          maxOutputTokens: maxTokens,
        },
      }),
      signal,
    });

    const body = await res.json().catch(() => null);
    if (!res.ok) {
      const err = new Error(`Gemini ${name} ${res.status}: ${body?.error?.message ?? 'no details'}`);
      err.busy = BUSY.has(res.status);
      throw err;
    }

    const candidate = body?.candidates?.[0];
    const reason = body?.promptFeedback?.blockReason ?? candidate?.finishReason;
    if (HARMFUL.has(reason)) return { refused: true };

    const text = candidate?.content?.parts?.map((part) => part.text ?? '').join('');
    if (!text) throw new Error(`Gemini gave no answer (${reason ?? 'no reason'})`);
    return { data: JSON.parse(text) };
  }

  return { json };
}

// Resolves to false if the time limit ran out first.
function pause(ms, signal) {
  if (signal.aborted) return Promise.resolve(false);
  if (!ms) return Promise.resolve(true);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(true), ms);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      resolve(false);
    }, { once: true });
  });
}
