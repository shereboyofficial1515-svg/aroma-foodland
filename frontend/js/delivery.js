// Shared by the rider dashboard, admin and customer tracking: delivery wording,
// and the map (Leaflet with OpenStreetMap, loaded only when a map is shown).
window.AromaDelivery = (() => {
  const STATUS = {
    assigned: ['Assigned to rider', 'pending'],
    accepted: ['Accepted by rider', 'active'],
    picked_up: ['Picked up', 'active'],
    out_for_delivery: ['Out for delivery', 'active'],
    delivered: ['Delivered', 'done'],
    rejected: ['Rejected', 'stopped'],
    cancelled: ['Cancelled', 'stopped'],
  };
  const FRESH_MS = 2 * 60 * 1000;

  const label = (status) => STATUS[status]?.[0] || status;
  const badge = (status) => `<span class="dl-status is-${STATUS[status]?.[1] || 'pending'}">${label(status)}</span>`;
  const tel = (phone) => `tel:${String(phone || '').replace(/[^\d+]/g, '')}`;
  const time = (iso) => new Date(iso).toLocaleTimeString('en-NG', { hour: 'numeric', minute: '2-digit', hour12: true });
  const dateTime = (iso) => new Date(iso).toLocaleString('en-NG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });

  function ago(iso) {
    const s = Math.max(0, Math.round((Date.now() - new Date(iso)) / 1000));
    if (s < 10) return 'just now';
    if (s < 60) return `${s} seconds ago`;
    const m = Math.round(s / 60);
    return m < 60 ? `${m} minute${m === 1 ? '' : 's'} ago` : dateTime(iso);
  }
  const isFresh = (location) => Boolean(location) && Date.now() - new Date(location.recorded_at) < FRESH_MS;

  // Arrival time only ever comes from a road route worked out for a recent
  // position. Otherwise there isn't one, and callers say so.
  function eta(delivery) {
    if (!delivery.route || !isFresh(delivery.location)) return null;
    return {
      at: time(new Date(delivery.route.computed_at).getTime() + delivery.route.duration_s * 1000),
      minutes: Math.max(1, Math.round(delivery.route.duration_s / 60)),
      km: (delivery.route.distance_m / 1000).toFixed(1),
    };
  }

  // --- Map -------------------------------------------------------------------
  let loading = null;
  function loadLeaflet() {
    loading = loading || new Promise((resolve, reject) => {
      const css = document.createElement('link');
      css.rel = 'stylesheet';
      css.href = 'assets/vendor/leaflet/leaflet.css';
      const js = document.createElement('script');
      js.src = 'assets/vendor/leaflet/leaflet.js';
      js.onload = resolve;
      js.onerror = () => { loading = null; reject(new Error('The map could not be loaded.')); };
      document.head.append(css, js);
    });
    return loading;
  }

  const latLng = (p) => [p.latitude, p.longitude];

  async function createMap(el) {
    await loadLeaflet();
    const { L } = window;
    const map = L.map(el, { scrollWheelZoom: false, zoomControl: true });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);
    map.attributionControl.setPrefix('');
    const pin = (icon, cls) => L.divIcon({ className: `dl-pin ${cls}`, html: AromaIcons.icon(icon, { size: 20 }), iconSize: [40, 40], iconAnchor: [20, 20] });

    const markers = new Map();
    let line = null;
    let framed = '';

    // Glide between real positions rather than jumping.
    function move(marker, to) {
      cancelAnimationFrame(marker.glide);
      const from = marker.getLatLng();
      if (matchMedia('(prefers-reduced-motion: reduce)').matches || document.hidden) { marker.setLatLng(to); return; }
      const start = performance.now();
      const step = (now) => {
        const t = Math.min(1, (now - start) / 900);
        marker.setLatLng([from.lat + (to[0] - from.lat) * t, from.lng + (to[1] - from.lng) * t]);
        if (t < 1) marker.glide = requestAnimationFrame(step);
      };
      marker.glide = requestAnimationFrame(step);
    }

    // points: [{ id, kind: 'rider' | 'destination', position, title, stale }]
    // Reframes only when the set of points changes, so it never fights someone
    // who is panning around.
    function show(points, path) {
      const keep = new Set(points.map((p) => p.id));
      markers.forEach((marker, id) => { if (!keep.has(id)) { marker.remove(); markers.delete(id); } });
      points.forEach((p) => {
        const to = latLng(p.position);
        let marker = markers.get(p.id);
        if (marker) move(marker, to);
        else {
          marker = L.marker(to, { icon: pin(p.kind === 'rider' ? 'truck' : 'mapPin', `is-${p.kind}`), alt: p.title, title: p.title, zIndexOffset: p.kind === 'rider' ? 500 : 0 }).addTo(map);
          markers.set(p.id, marker);
        }
        marker.getElement()?.classList.toggle('is-stale', Boolean(p.stale));
      });

      if (line) line.remove();
      line = path ? L.polyline(path, { color: '#F4510B', weight: 5, opacity: 0.8 }).addTo(map) : null;

      const key = [...keep].sort().join();
      if (points.length && key !== framed) {
        framed = key;
        if (points.length === 1) map.setView(latLng(points[0].position), 15);
        else map.fitBounds(points.map((p) => latLng(p.position)), { padding: [48, 48], maxZoom: 16 });
      }
    }
    new ResizeObserver(() => map.invalidateSize()).observe(el);
    return { show };
  }

  return { label, badge, tel, time, dateTime, ago, isFresh, eta, createMap };
})();
