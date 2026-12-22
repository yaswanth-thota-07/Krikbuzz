import { gzipSync } from 'node:zlib';

const WORTH_ZIPPING = 1024;

// Builds a reply once and sends the same bytes to every fan who asks, until it changes.
// When a crowd arrives, thousands ask for the same match within one ball, and building
// and compressing the reply for each of them is what slows the server down.
export class JsonCache {
  #entries = new Map();
  #max;

  constructor(max = 32) {
    this.#max = max;
  }

  // `key` must change whenever the reply would. Fans who ask while it is being built wait
  // for that one build. `build` may be async.
  get(key, build) {
    let entry = this.#entries.get(key);
    if (!entry) {
      entry = Promise.resolve()
        .then(build)
        .then((value) => ({ body: Buffer.from(JSON.stringify(value)), zipped: null }));
      entry.catch(() => this.#entries.delete(key));
      if (this.#entries.size >= this.#max) this.#entries.delete(this.#entries.keys().next().value);
      this.#entries.set(key, entry);
    }
    return entry;
  }
}

// Sends a cached reply, compressed once if the browser accepts it.
export async function sendCached(req, res, entry) {
  const reply = await entry;
  let body = reply.body;
  res.set('Content-Type', 'application/json; charset=utf-8');
  res.vary('Accept-Encoding');
  if (body.length > WORTH_ZIPPING && req.acceptsEncodings('gzip') === 'gzip') {
    reply.zipped ??= gzipSync(body);
    body = reply.zipped;
    res.set('Content-Encoding', 'gzip'); // the compression middleware leaves it alone
  }
  res.set('Content-Length', String(body.length)).end(body);
}
