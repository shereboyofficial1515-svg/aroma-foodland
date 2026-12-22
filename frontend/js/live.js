// Live updates. All watchers on a page share one server connection (see
// GET /stream), and each also polls: gently while the connection is up, more
// often when it isn't, and not at all while the page is hidden.
window.AromaLive = (() => {
  const POLL_CONNECTED = 60 * 1000;
  const POLL_FALLBACK = 15 * 1000;
  const SILENT_AFTER = 60 * 1000; // the server pings every 25 seconds

  const watchers = new Set();
  let source = null;
  let lastHeard = 0;
  let ticker = null;

  const connected = () => Boolean(source) && Date.now() - lastHeard < SILENT_AFTER;

  function connect() {
    source?.close();
    lastHeard = 0;
    source = new EventSource(`${window.AROMA_CONFIG.apiBaseUrl}/stream`, { withCredentials: true });
    const heard = () => { lastHeard = Date.now(); };
    source.addEventListener('ready', () => { heard(); refreshAll(); }); // catch up on anything missed
    source.addEventListener('ping', heard);
    ['delivery', 'location', 'order'].forEach((type) => source.addEventListener(type, (e) => {
      heard();
      const data = JSON.parse(e.data);
      watchers.forEach((w) => w.onEvent?.(type, data));
    }));
  }

  function refresh(watcher) {
    watcher.polledAt = Date.now();
    Promise.resolve(watcher.refresh()).catch(() => { /* the next poll tries again */ });
  }
  const refreshAll = () => watchers.forEach(refresh);

  function tick() {
    if (document.hidden) return;
    const every = connected() ? POLL_CONNECTED : POLL_FALLBACK;
    watchers.forEach((w) => { if (Date.now() - w.polledAt >= every) refresh(w); });
    // A closed connection means it was refused, usually an expired session. The
    // polling above renews the session, so trying again is worthwhile.
    if (!connected() && (source.readyState === EventSource.CLOSED || (lastHeard && Date.now() - lastHeard > SILENT_AFTER))) connect();
  }

  const wake = () => { if (watchers.size && !document.hidden) { refreshAll(); if (!connected()) connect(); } };
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('online', wake);

  // refresh() reloads the caller's data; onEvent(type, data) gets each push.
  // Returns a function that stops watching.
  function watch({ refresh: onRefresh, onEvent }) {
    const watcher = { refresh: onRefresh, onEvent, polledAt: Date.now() };
    watchers.add(watcher);
    if (!source) { connect(); ticker = setInterval(tick, 5000); }
    return () => {
      watchers.delete(watcher);
      if (!watchers.size && source) { source.close(); source = null; clearInterval(ticker); }
    };
  }

  return { watch };
})();
