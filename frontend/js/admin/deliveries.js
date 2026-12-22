window.AdminSections = window.AdminSections || {};
window.AdminSections.deliveries = {
  async render(panel) {
    const { toast, friendlyError, formModal } = window.AromaUI;
    const { escapeHtml } = window.AromaRender;
    const D = window.AromaDelivery;
    const icon = (name, size = 16) => AromaIcons.icon(name, { size });
    const EMAIL = { sent: 'Rider emailed', pending: 'Emailing rider…', failed: 'Email not sent', not_configured: 'Email not set up' };

    let scope = 'active';
    let deliveries = [];
    let selected = null; // delivery id
    let route = null; // { id, tracking } for the selected delivery
    let map = null;

    panel.innerHTML = `
      <div class="admin-toolbar">
        <select data-scope aria-label="Show"><option value="active">Active deliveries</option><option value="closed">Past deliveries</option></select>
      </div>
      <div class="dl-board">
        <div class="dl-cards" data-cards></div>
        <aside class="dl-side" data-side><div class="dl-map" data-map></div><p class="dl-note" data-note></p></aside>
      </div>`;
    const cardsEl = panel.querySelector('[data-cards]');
    const sideEl = panel.querySelector('[data-side]');
    const noteEl = panel.querySelector('[data-note]');

    function cardHtml(d) {
      const open = scope === 'active';
      const eta = d.id === route?.id ? D.eta({ ...route.tracking, location: d.location }) : null;
      const fact = (term, value) => (value ? `<div><dt>${term}</dt><dd>${value}</dd></div>` : '');
      return `
        <article class="dl-card ${d.id === selected ? 'is-selected' : ''}" data-id="${d.id}">
          <header><h3>#${escapeHtml(d.order_number)}</h3>${D.badge(d.status)}</header>
          <dl>
            ${fact('Rider', `${escapeHtml(d.rider.name)}${open && !d.rider.is_active ? ' <span class="badge badge-error">Disabled</span>' : ''}`)}
            ${fact('Deliver to', `${escapeHtml(d.customer_name)}<br>${escapeHtml(d.address)}`)}
            ${fact('Assigned', D.dateTime(d.assigned_at))}
            ${fact('Delivered', d.delivered_at && D.dateTime(d.delivered_at))}
            ${fact('Reason', d.closed_reason && escapeHtml(d.closed_reason))}
            ${d.status === 'out_for_delivery' ? fact('Location', d.location ? `${D.isFresh(d.location) ? 'Updated' : 'Last seen'} ${D.ago(d.location.recorded_at)}` : 'Not being shared') : ''}
            ${fact('Arrival', eta && `${eta.at}, ${eta.km} km left`)}
          </dl>
          ${open ? `
            <p class="dl-email is-${d.email.status}">${icon('mail')} ${EMAIL[d.email.status]}</p>
            <div class="dl-actions">
              ${d.location ? '<button class="btn btn-primary btn-sm" data-act="track">Track</button>' : ''}
              <a class="btn btn-ghost btn-sm" href="${escapeHtml(D.tel(d.rider.phone))}">${icon('phone')} Call rider</a>
              <button class="btn btn-ghost btn-sm" data-act="reassign">Reassign</button>
              <button class="btn btn-ghost btn-sm" data-act="withdraw">Withdraw</button>
              ${d.email.status === 'sent' ? '' : '<button class="btn btn-ghost btn-sm" data-act="email">Resend email</button>'}
            </div>` : ''}
        </article>`;
    }

    function draw() {
      cardsEl.innerHTML = deliveries.map(cardHtml).join('')
        || `<div class="empty-state">${icon('truck', 40)}<h3>${scope === 'active' ? 'No active deliveries' : 'No past deliveries'}</h3><p>${scope === 'active' ? 'When an order is ready, use “Send to rider” in Orders.' : 'Finished deliveries will be listed here.'}</p></div>`;
      drawMap();
    }

    async function drawMap() {
      const located = deliveries.filter((d) => d.location);
      sideEl.hidden = scope !== 'active' || !located.length;
      if (sideEl.hidden) return;
      const current = located.find((d) => d.id === selected);
      // Everyone on the road, or the chosen delivery and where it's going.
      const shown = current ? [current] : located;
      noteEl.textContent = current
        ? (current.destination ? '' : 'This order has a written address without a map pin, so only the rider is shown.')
        : 'Choose “Track” to follow one delivery.';
      try {
        map = map || D.createMap(panel.querySelector('[data-map]'));
        (await map).show([
          ...shown.map((d) => ({ id: d.id, kind: 'rider', position: d.location, title: d.rider.name, stale: !D.isFresh(d.location) })),
          ...(current?.destination ? [{ id: 'destination', kind: 'destination', position: current.destination, title: 'Delivery address' }] : []),
        ], current && route?.id === current.id ? route.tracking.route?.path : null);
      } catch { map = null; noteEl.textContent = 'The map could not be loaded. Please check your connection.'; }
    }

    async function loadRoute() {
      const d = deliveries.find((x) => x.id === selected);
      if (!d) { route = null; return; }
      const { delivery } = await window.AromaApi.get(`/orders/${d.order_id}/tracking`);
      route = delivery?.id === d.id ? { id: d.id, tracking: delivery } : null;
    }

    let request = 0;
    async function load() {
      const mine = ++request;
      const res = await window.AromaApi.get(`/deliveries?scope=${scope}`);
      if (mine !== request) return;
      deliveries = res.deliveries;
      if (!deliveries.some((d) => d.id === selected)) { selected = null; route = null; }
      draw();
      if (selected) { await loadRoute().catch(() => {}); if (mine === request) draw(); }
    }
    const reload = () => load().catch((err) => toast(escapeHtml(friendlyError(err)), 'error'));

    panel.querySelector('[data-scope]').addEventListener('change', (e) => { scope = e.target.value; deliveries = []; reload(); });
    cardsEl.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-act]');
      if (!btn) return;
      const d = deliveries.find((x) => x.id === btn.closest('[data-id]').dataset.id);
      if (!d) return;
      const act = btn.dataset.act;
      if (act === 'track') {
        selected = selected === d.id ? null : d.id;
        draw();
        sideEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        await loadRoute().catch(() => {});
        draw();
      } else if (act === 'reassign') {
        if (await window.AromaSendToRider({ orderId: d.order_id, replaces: d.id, avoid: [d.rider.id] })) reload();
      } else if (act === 'withdraw') {
        const data = await formModal({ title: `Withdraw #${escapeHtml(d.order_number)} from ${escapeHtml(d.rider.name)}?`, fieldsHtml: '<div class="field"><label for="withdraw-reason">Reason (the rider sees this)</label><textarea id="withdraw-reason" name="reason" minlength="3" maxlength="300" required></textarea></div>', submitLabel: 'Withdraw' });
        if (!data) return;
        try { await window.AromaApi.post(`/deliveries/${d.id}/withdraw`, data); toast('Withdrawn. The order can be sent to another rider.', 'success'); }
        catch (err) { toast(escapeHtml(friendlyError(err)), 'error'); }
        reload();
      } else {
        btn.disabled = true;
        try { await window.AromaApi.post(`/deliveries/${d.id}/resend-email`); toast('Email sent.', 'success'); }
        catch (err) { toast(escapeHtml(friendlyError(err)), 'error', 6000); }
        reload();
      }
    });

    const stop = window.AromaLive.watch({
      refresh: load,
      onEvent: (type, data) => {
        if (type !== 'location') { reload(); return; }
        const d = deliveries.find((x) => x.id === data.delivery_id);
        if (d) { d.location = data; draw(); }
      },
    });
    const clock = setInterval(() => { if (!document.hidden && deliveries.some((d) => d.location)) draw(); }, 15000);
    this.leave = () => { stop(); clearInterval(clock); };

    await load();
  },
};
