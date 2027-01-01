import type { RequestHandler } from 'express';

// The Windows preview server can briefly fail to open recently built media.
// Retry only before sending any bytes, through the same static-file handler
// (including its normal path, cache and Range checks).
export function withMediaOpenRetry(serve: RequestHandler): RequestHandler {
  return (req, res, next) => {
    if (req.method !== 'GET' || !/\.(?:webp|png|mp3|wav)$/i.test(req.path)) {
      return serve(req, res, next);
    }
    const delays = [25, 100, 250];
    let retries = 0;
    const read = () => {
      if (res.destroyed || res.writableEnded || req.aborted) return;
      serve(req, res, (err?: NodeJS.ErrnoException | string) => {
        const delay = delays[retries];
        if (typeof err === 'string' || err?.code !== 'EPERM' || err.syscall !== 'open' || res.headersSent || delay === undefined) {
          next(err);
          return;
        }
        retries++;
        setTimeout(read, delay);
      });
    };
    read();
  };
}
