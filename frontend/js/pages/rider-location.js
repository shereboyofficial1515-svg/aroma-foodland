// Sends the rider's position while a delivery is on the road. Only real GPS
// readings are ever sent, and only the latest: after a lost connection there is
// no backlog. A web page can't read GPS while the phone is locked or another
// app is in front, so it keeps the screen on and tells the rider.
window.AromaRiderLocation = (() => {
  const SEND_EVERY = 10 * 1000;
  const STILL_EVERY = 30 * 1000; // when barely moving, to save data
  const MIN_MOVE_M = 15;
  const OPTIONS = { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 };

  let onChange = () => {};
  let onFinished = () => {};
  let watchId = null;
  let ticker = null;
  let wakeLock = null;
  let latest = null;
  let sent = null; // { at, position }
  let sending = false;
  let state = 'off'; // off | finding | on | denied | unavailable | offline

  function setState(next) { state = next; onChange({ state, sentAt: sent?.at || null }); }

  function metresBetween(a, b) {
    const rad = Math.PI / 180;
    const x = (b.longitude - a.longitude) * rad * Math.cos(((a.latitude + b.latitude) / 2) * rad);
    const y = (b.latitude - a.latitude) * rad;
    return Math.hypot(x, y) * 6371000;
  }

  function received(position) {
    latest = position;
    if (state !== 'on') setState(sent && state === 'offline' ? 'offline' : 'finding');
    send();
  }
  function failed(err) {
    if (err.code === err.PERMISSION_DENIED) { stopWatching(); setState('denied'); }
    else if (!latest || Date.now() - latest.timestamp > 60000) setState('unavailable');
  }

  async function send() {
    if (sending || !latest || watchId === null) return;
    const { coords, timestamp } = latest;
    const now = Date.now();
    if (sent) {
      const waited = now - sent.at;
      if (waited < SEND_EVERY || timestamp <= sent.timestamp) return;
      if (waited < STILL_EVERY && metresBetween(sent.position, coords) < MIN_MOVE_M) return;
    }
    const age = Math.max(0, now - timestamp);
    if (age > 4 * 60 * 1000) return;

    sending = true;
    try {
      const { tracking } = await window.AromaApi.post('/rider/location', {
        latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy, heading: Number.isFinite(coords.heading) ? coords.heading : null, speed: coords.speed, age_ms: age,
      });
      if (watchId === null) return; // stopped while this was in flight
      if (!tracking) { stop(); onFinished(); return; }
      sent = { at: Date.now(), position: coords, timestamp };
      setState('on');
    } catch {
      if (watchId !== null) setState('offline'); // tried again on the next tick
    } finally {
      sending = false;
    }
  }

  function tick() {
    // Phones stop reporting when they aren't moving, so ask for a new reading.
    if (!latest || Date.now() - latest.timestamp > 20000) navigator.geolocation.getCurrentPosition(received, failed, { ...OPTIONS, maximumAge: 0 });
    send();
    onChange({ state, sentAt: sent?.at || null });
  }

  async function keepScreenOn() {
    if (watchId === null || document.hidden || !navigator.wakeLock) return;
    wakeLock = await navigator.wakeLock.request('screen').catch(() => null);
  }
  document.addEventListener('visibilitychange', keepScreenOn);

  function stopWatching() {
    if (watchId !== null) navigator.geolocation.clearWatch(watchId);
    watchId = null;
    clearInterval(ticker);
    wakeLock?.release().catch(() => {});
    wakeLock = null;
  }

  function start() {
    if (watchId !== null) return;
    if (!navigator.geolocation || !window.isSecureContext) { setState('unavailable'); return; }
    setState('finding');
    watchId = navigator.geolocation.watchPosition(received, failed, OPTIONS);
    ticker = setInterval(tick, 5000);
    keepScreenOn();
  }
  function stop() {
    stopWatching();
    latest = null;
    sent = null;
    if (state !== 'off') setState('off');
  }

  // Asks for permission from a tap. Resolves 'ok', 'denied' or 'unavailable'.
  function ask() {
    return new Promise((resolve) => {
      if (!navigator.geolocation || !window.isSecureContext) { resolve('unavailable'); return; }
      navigator.geolocation.getCurrentPosition(
        (position) => { latest = position; resolve('ok'); },
        (err) => resolve(err.code === err.PERMISSION_DENIED ? 'denied' : 'unavailable'),
        { ...OPTIONS, timeout: 12000 },
      );
    });
  }

  return { start, stop, ask, get state() { return state; }, listen(change, finished) { onChange = change; onFinished = finished; } };
})();
