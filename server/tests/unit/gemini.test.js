import { describe, expect, it, vi } from 'vitest';
import { createGemini } from '../../src/ai/gemini.js';

const request = { system: 's', input: 'i', schema: {}, timeoutMs: 3000 };
const answer = (data) => ({ ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(data) }] } }] }) });
const failure = (status, message = 'busy') => ({ ok: false, status, json: async () => ({ error: { message } }) });
const modelOf = (call) => call[0].match(/models\/(.+):/)[1];

// Google sometimes answers 503 "high demand". Commentary should not stop for that.
describe('Gemini when Google is busy', () => {
  it('tries the same model once more, then the fallback model', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(failure(503)).mockResolvedValueOnce(failure(503)).mockResolvedValueOnce(answer({ ok: 1 }));
    const ai = createGemini({ apiKey: 'k', model: 'main', fallbackModel: 'spare', fetch });
    await expect(ai.json(request)).resolves.toEqual({ data: { ok: 1 } });
    expect(fetch.mock.calls.map(modelOf)).toEqual(['main', 'main', 'spare']);
  });

  it('needs no fallback when the retry works', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(failure(429)).mockResolvedValueOnce(answer({ ok: 2 }));
    const ai = createGemini({ apiKey: 'k', model: 'main', fallbackModel: 'spare', fetch });
    await expect(ai.json(request)).resolves.toEqual({ data: { ok: 2 } });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('does not retry a wrong key or a bad request', async () => {
    const fetch = vi.fn().mockResolvedValue(failure(403, 'API key not valid'));
    const ai = createGemini({ apiKey: 'k', model: 'main', fallbackModel: 'spare', fetch });
    await expect(ai.json(request)).rejects.toThrow('Gemini main 403: API key not valid');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('gives up with the last error when every try is busy', async () => {
    const fetch = vi.fn().mockResolvedValue(failure(503, 'high demand'));
    const ai = createGemini({ apiKey: 'k', model: 'main', fallbackModel: 'spare', fetch });
    await expect(ai.json(request)).rejects.toThrow('Gemini spare 503: high demand');
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('keeps to the one time limit across all tries', async () => {
    const fetch = vi.fn().mockResolvedValue(failure(503));
    const ai = createGemini({ apiKey: 'k', model: 'main', fallbackModel: 'spare', fetch });
    const startedAt = Date.now();
    await expect(ai.json({ ...request, timeoutMs: 150 })).rejects.toThrow('Gemini main 503');
    expect(Date.now() - startedAt).toBeLessThan(400);
    expect(fetch).toHaveBeenCalledTimes(1); // the pause before the retry was cut short
  });
});
