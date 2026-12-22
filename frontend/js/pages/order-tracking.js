// The live delivery card inside Order Details. It keeps its own element, so the
// page can redraw around it without resetting the map.
window.AromaOrderTracking = (() => {
  const D = window.AromaDelivery;
  const { escapeHtml } = window.AromaRender;

  const MESSAGE = {
    assigned: 'Your order is ready and a rider has been asked to collect it.',
    accepted: 'Your rider has accepted the delivery and is coming to collect your order.',
    picked_up: 'Your rider has collected your order and will set off shortly.',
    out_for_delivery: 'Your order is on its way to you.',
    delivered: 'Your order has been delivered. Enjoy your meal!',
  };
  const STEPS = [['assigned_at', 'Rider assigned'], ['accepted_at', 'Accepted'], ['picked_up_at', 'Picked up'], ['started_at', 'On the way'], ['delivered_at', 'Delivered']];

  function create(orderId) {
    const el = document.createElement('section');
    el.className = 'aa-card dl-track';
    el.setAttribute('aria-label', 'Delivery');
    el.innerHTML = '<div data-info></div><div class="dl-map" data-map hidden></div><p class="dl-note" data-note hidden></p>';
    el.hidden = true;
    const info = el.querySelector('[data-info]');
    const mapEl = el.querySelector('[data-map]');
    const noteEl = el.querySelector('[data-note]');
    let delivery = null;
    let map = null;

    function noteFor() {
      if (delivery.status !== 'out_for_delivery') return '';
      if (!delivery.location) return "Your rider's live location isn't available at the moment. You can call them for an update.";
      if (!D.isFresh(delivery.location)) return "We haven't had a new location for a while, so the map shows where your rider was last seen.";
      if (!delivery.destination) return "The map shows your rider only, because this order has a written address without a map pin.";
      return D.eta(delivery) ? '' : "An arrival time isn't available for this delivery.";
    }

    function draw() {
      el.hidden = !delivery;
      if (!delivery) return;
      const { rider, location } = delivery;
      const eta = D.eta(delivery);
      const fact = (term, value) => (value ? `<div><dt>${term}</dt><dd>${value}</dd></div>` : '');
      info.innerHTML = `
        <div class="dl-head"><h2>Delivery</h2>${D.badge(delivery.status)}</div>
        <p class="dl-message">${MESSAGE[delivery.status] || ''}</p>
        ${rider ? `
          <div class="dl-rider">
            <span class="dl-avatar" aria-hidden="true">${AromaIcons.icon('truck', { size: 22 })}</span>
            <div><span>Your rider</span><strong>${escapeHtml(rider.name)}</strong></div>
            ${rider.phone ? `<a class="btn btn-outline" href="${escapeHtml(D.tel(rider.phone))}">${AromaIcons.icon('phone', { size: 18 })} Call</a>` : ''}
          </div>` : ''}
        <dl class="dl-facts">
          ${fact('Estimated arrival', eta && `${eta.at} <small>about ${eta.minutes} min</small>`)}
          ${fact('Distance left', eta && `${eta.km} km`)}
          ${fact('Location updated', location && D.ago(location.recorded_at))}
        </dl>
        <ol class="dl-steps">${STEPS.map(([key, text]) => `<li class="${delivery[key] ? 'is-done' : ''}"><span>${text}</span>${delivery[key] ? `<time datetime="${delivery[key]}">${D.time(delivery[key])}</time>` : ''}</li>`).join('')}</ol>`;
      const note = noteFor();
      noteEl.textContent = note;
      noteEl.hidden = !note;
      drawMap();
    }

    async function drawMap() {
      const { location, destination } = delivery;
      mapEl.hidden = !location;
      if (!location) return;
      try {
        map = map || D.createMap(mapEl);
        const view = await map;
        if (!delivery?.location) return;
        view.show([
          { id: 'rider', kind: 'rider', position: delivery.location, title: 'Your rider', stale: !D.isFresh(delivery.location) },
          ...(destination ? [{ id: 'destination', kind: 'destination', position: destination, title: 'Delivery address' }] : []),
        ], delivery.route?.path);
      } catch {
        map = null;
        mapEl.hidden = true;
        noteEl.hidden = false;
        noteEl.textContent = 'The map could not be loaded. Please check your connection.';
      }
    }

    async function load() {
      const res = await window.AromaApi.get(`/orders/${encodeURIComponent(orderId)}/tracking`);
      delivery = res.delivery;
      draw();
      return res;
    }

    function moveRider({ latitude, longitude, recorded_at: recordedAt }) {
      if (delivery?.status !== 'out_for_delivery') return;
      delivery.location = { ...delivery.location, latitude, longitude, recorded_at: recordedAt };
      draw();
    }

    setInterval(() => { if (delivery?.location && !document.hidden) draw(); }, 15000); // keeps "updated … ago" honest
    return { el, load, moveRider };
  }

  return { create };
})();
