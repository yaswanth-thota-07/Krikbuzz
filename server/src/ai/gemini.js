// The only file that knows about Gemini. To use another provider, write one with the
// same `json` method.
const BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';

// Reasons that mean "this text is harmful", as opposed to a technical failure.
const HARMFUL = new Set(['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST']);

export function createGemini({ apiKey, model }) {
  return {
    // Asks for an answer that fits `schema`. Returns { data }, or { refused: true } if
    // Gemini will not handle the input. Throws if it fails or takes too long.
    async json({ system, input, schema, timeoutMs, maxTokens = 256 }) {
      const res = await fetch(`${BASE_URL}/${model}:generateContent`, {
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
        signal: AbortSignal.timeout(timeoutMs),
      });

      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(`Gemini ${res.status}: ${body?.error?.message ?? 'no details'}`);

      const candidate = body?.candidates?.[0];
      const reason = body?.promptFeedback?.blockReason ?? candidate?.finishReason;
      if (HARMFUL.has(reason)) return { refused: true };

      const text = candidate?.content?.parts?.map((part) => part.text ?? '').join('');
      if (!text) throw new Error(`Gemini gave no answer (${reason ?? 'no reason'})`);
      return { data: JSON.parse(text) };
    },
  };
}
