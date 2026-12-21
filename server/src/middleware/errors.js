// Throw this anywhere in a route to send a specific status and message.
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function notFound(req, _res, next) {
  next(new HttpError(404, `No route for ${req.method} ${req.baseUrl}${req.path}`));
}

// Express recognises an error handler by its four arguments.
export function errorHandler(err, _req, res, next) {
  if (res.headersSent) return next(err);

  const status = err.status ?? 500;
  if (status >= 500) console.error(err);

  // Never send internal details of an unexpected error to the client.
  const message = status >= 500 ? 'Something went wrong' : err.message;
  res.status(status).json({ error: message });
}
