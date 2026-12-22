const { env } = require('../config/env');

// Road route and travel time from OpenRouteService. Optional: without a key
// there is no route and no ETA, and the pages say so rather than guessing.
const REFRESH_MS = 60 * 1000;
const cache = new Map(); // delivery id -> { at, promise }

async function requestRoute(from, to) {
  try {
    const res = await fetch('https://api.openrouteservice.org/v2/directions/driving-car/geojson', {
      method: 'POST',
      headers: { Authorization: env.routing.apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ coordinates: [[from.longitude, from.latitude], [to.longitude, to.latitude]] }),
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const feature = (await res.json()).features[0];
    return {
      path: feature.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
      distance_m: Math.round(feature.properties.summary.distance),
      duration_s: Math.round(feature.properties.summary.duration),
      computed_at: new Date().toISOString(),
    };
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[route] could not get a route:', err.message);
    return null;
  }
}

// At most one request a minute per delivery, however many people are watching.
function getRoute(deliveryId, from, to) {
  if (!env.routing.enabled || !from || !to) return null;
  const now = Date.now();
  cache.forEach((entry, id) => { if (now - entry.at > 10 * REFRESH_MS) cache.delete(id); });
  const hit = cache.get(deliveryId);
  if (hit && now - hit.at < REFRESH_MS) return hit.promise;
  const promise = requestRoute(from, to);
  cache.set(deliveryId, { at: now, promise });
  return promise;
}

module.exports = { getRoute };
