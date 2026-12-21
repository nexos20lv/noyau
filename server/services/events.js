const clients = new Set();
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Register a Server-Sent Events response stream. The returned function removes it.
 */
export function subscribeEvents(res) {
  clients.add(res);
  return () => {
    clients.delete(res);
  };
}

/**
 * Notify every connected UI session that data changed. Payloads never include
 * business data: the client simply refetches through the authenticated API.
 */
export function broadcastChange(payload = {}) {
  if (!clients.size) return;
  const message = `event: change\ndata: ${JSON.stringify({
    type: 'change',
    at: new Date().toISOString(),
    ...payload,
  })}\n\n`;
  for (const res of clients) {
    try {
      res.write(message);
    } catch {
      clients.delete(res);
    }
  }
}

/**
 * Express middleware: broadcast a change after every successful mutation made
 * through the UI API or the agent API.
 */
export function changeEvents(req, res, next) {
  if (!SAFE_METHODS.has(req.method)) {
    res.on('finish', () => {
      if (res.statusCode >= 200 && res.statusCode < 300) {
        broadcastChange({
          method: req.method,
          path: String(req.originalUrl || '').split('?')[0],
        });
      }
    });
  }
  next();
}

/** Close every open SSE stream so the HTTP server can shut down cleanly. */
export function closeEventStreams() {
  for (const res of clients) {
    try {
      res.end();
    } catch {
      // ignore
    }
  }
  clients.clear();
}

export function eventSubscriberCount() {
  return clients.size;
}
