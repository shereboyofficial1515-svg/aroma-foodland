document.addEventListener('DOMContentLoaded', async () => {
  const { toast, friendlyError, confirmModal, formModal, withButtonLoading, emptyState } = window.AromaUI;
  const { escapeHtml } = window.AromaRender;
  const D = window.AromaDelivery;
  const Location = window.AromaRiderLocation;
  const icon = (name, size = 18) => AromaIcons.icon(name, { size });
  const $ = (id) => document.getElementById(id);

  $('rider-brand').innerHTML = `${window.renderBrandMark({ size: 38 })}<span>Rider</span>`;
  AromaIcons.hydrateIcons();
  $('rider-logout').addEventListener('click', async () => {
    Location.stop();
    await window.AromaAuth.logout();
    window.location.href = 'login.html';
  });

  await window.AromaAuth.init();
  if (!window.AromaAuth.requireLogin()) return;
  const { user } = window.AromaAuth;
  if (user.role !== 'rider') {
    $('rider-guard').innerHTML = '<h1>This page is for riders</h1><p>Your account isn\'t a rider account.</p><a href="index.html" class="btn btn-primary">Back to site</a>';
    return;
  }
  $('rider-guard').hidden = true;
  $('rider-app').hidden = false;
  $('rider-name').textContent = `Hi, ${user.full_name.split(' ')[0]}`;

  // The next step for each status, and the button that takes it.
  const NEXT = {
    assigned: ['accepted', 'Accept delivery', 'check'],
    accepted: ['picked_up', 'Confirm pickup', 'package'],
    picked_up: ['out_for_delivery', 'Start delivery', 'truck'],
    out_for_delivery: ['delivered', 'Mark as delivered', 'check'],
  };
  const DONE = { accepted: 'Delivery accepted.', picked_up: 'Pickup confirmed.', out_for_delivery: 'Delivery started.', delivered: 'Delivered. Well done!', rejected: 'Delivery rejected. The restaurant has been told.' };

  let tab = 'open';
  let open = [];
  let known = null; // ids already seen, to announce only new ones
  const expanded = new Set();
  const wanted = new URLSearchParams(window.location.search).get('delivery'); // from the email link

  // --- Drawing ---------------------------------------------------------------
  function cardHtml(d) {
    const c = d.customer;
    const items = d.items.map((it) => `${it.quantity}× ${escapeHtml(it.meal_name)}`);
    const next = NEXT[d.status];
    return `
      <article class="rd-card ${d.status === 'assigned' ? 'is-new' : ''}" id="d-${d.id}" data-id="${d.id}">
        <header>
          <div><h2>#${escapeHtml(d.order_number)}</h2><time datetime="${d.assigned_at}">Assigned ${D.dateTime(d.assigned_at)}</time></div>
          ${D.badge(d.status)}
        </header>
        ${c ? `
          <div class="rd-where">
            <p class="rd-name">${escapeHtml(c.name)}</p>
            <p class="rd-address">${icon('mapPin')}<span>${escapeHtml(c.address || 'No address given. Please call the customer.')}</span></p>
            ${c.instructions ? `<p class="rd-address">${icon('chat')}<span>${escapeHtml(c.instructions)}</span></p>` : ''}
          </div>
          <div class="rd-links">
            <a class="btn btn-outline" href="${escapeHtml(D.tel(c.phone))}">${icon('phone')} Call</a>
            <a class="btn btn-outline" href="${escapeHtml(c.map_url)}" target="_blank" rel="noopener">${icon('mapPin')} Directions</a>
          </div>` : ''}
        <details data-details ${expanded.has(d.id) ? 'open' : ''}>
          <summary>${d.items.reduce((n, it) => n + it.quantity, 0)} items <span>View details</span></summary>
          <ul>${d.items.map((it, i) => `<li>${items[i]}${it.special_instructions ? `<small>${escapeHtml(it.special_instructions)}</small>` : ''}</li>`).join('')}</ul>
          ${c ? `<p>Phone: ${escapeHtml(c.phone)}</p>` : ''}
        </details>
        ${d.closed_reason ? `<p class="rd-reason">${escapeHtml(d.closed_reason)}</p>` : ''}
        ${d.delivered_at ? `<p class="rd-reason">Delivered ${D.dateTime(d.delivered_at)}</p>` : ''}
        ${next ? `
          <div class="rd-actions">
            <button type="button" class="btn btn-primary btn-lg" data-step="${next[0]}">${icon(next[2], 20)} ${next[1]}</button>
            ${['assigned', 'accepted'].includes(d.status) ? '<button type="button" class="btn btn-ghost" data-step="rejected">Can\'t deliver this</button>' : ''}
          </div>` : ''}
      </article>`;
  }

  function drawList(deliveries) {
    $('rider-list').innerHTML = deliveries.map(cardHtml).join('')
      || emptyState(tab === 'open'
        ? { icon: 'truck', title: 'No deliveries right now', message: 'New deliveries appear here as soon as the restaurant sends them.' }
        : { icon: 'orders', title: 'No past deliveries', message: 'Finished deliveries will be listed here.' });
  }

  function drawOverview({ availability, stats }) {
    $('rider-available').checked = availability === 'available';
    $('rider-available-text').textContent = availability === 'available' ? 'Available' : 'Not available';
    $('rider-stats').innerHTML = [['Waiting', stats.pending], ['Active', stats.active], ['Completed', stats.completed], ['Total', stats.total]]
      .map(([label, n]) => `<div><dd>${n}</dd><dt>${label}</dt></div>`).join('');
  }

  // --- Loading ---------------------------------------------------------------
  let request = 0;
  async function refresh() {
    const mine = ++request;
    const data = await window.AromaApi.get('/rider/overview');
    if (mine !== request) return; // a newer refresh is on its way
    open = data.deliveries;
    drawOverview(data);
    if (tab === 'open') drawList(open);

    const fresh = known && open.filter((d) => d.status === 'assigned' && !known.has(d.id));
    if (fresh?.length) {
      toast(`New delivery: #${escapeHtml(fresh[0].order_number)}`, 'success', 8000);
      navigator.vibrate?.([200, 100, 200]);
    }
    known = new Set(open.map((d) => d.id));

    // Follows the deliveries themselves, so it resumes after a page reload and
    // stops however a delivery ends.
    if (open.some((d) => d.status === 'out_for_delivery')) { if (Location.state === 'off') Location.start(); }
    else Location.stop();
  }

  async function showHistory() {
    $('rider-list').innerHTML = '<div class="skeleton rd-skeleton"></div>'.repeat(3);
    try {
      const { deliveries } = await window.AromaApi.get('/rider/history');
      if (tab === 'history') drawList(deliveries);
    } catch (err) {
      if (tab === 'history') $('rider-list').innerHTML = emptyState({ icon: 'alertCircle', title: 'Could not load your history', message: escapeHtml(friendlyError(err)) });
    }
  }

  // --- Actions ---------------------------------------------------------------
  async function beforeStart() {
    const result = await Location.ask();
    if (result === 'ok') return true;
    return confirmModal({
      title: result === 'denied' ? 'Location is blocked' : 'Location not found',
      message: result === 'denied'
        ? "To share your live location, allow it for this site in your browser settings. You can start without it, but the customer won't see you on the map."
        : "Your phone couldn't find its position. Check that location is switched on. You can start without it, and sharing begins once GPS works.",
      confirmLabel: 'Start anyway',
      cancelLabel: 'Not yet',
    });
  }

  async function step(delivery, status, button) {
    let reason = null;
    if (status === 'rejected') {
      const data = await formModal({
        title: `Can't deliver #${escapeHtml(delivery.order_number)}?`,
        fieldsHtml: '<div class="field"><label for="reject-reason">Tell the restaurant why</label><textarea id="reject-reason" name="reason" minlength="3" maxlength="300" required></textarea></div>',
        submitLabel: 'Reject delivery',
      });
      if (!data) return;
      reason = data.reason;
    }
    if (status === 'delivered' && !(await confirmModal({ title: 'Mark as delivered?', message: 'Only confirm once the customer has the order. This ends live tracking.', confirmLabel: 'Yes, delivered' }))) return;

    await withButtonLoading(button, async () => {
      if (status === 'out_for_delivery' && !(await beforeStart())) return;
      try {
        await window.AromaApi.post(`/rider/deliveries/${delivery.id}/status`, { status, reason });
        toast(DONE[status], 'success');
      } catch (err) {
        toast(err instanceof ApiError ? escapeHtml(err.message) : 'No connection. Please try again.', 'error');
      }
      await refresh().catch(() => {});
    })();
  }

  $('rider-list').addEventListener('click', (e) => {
    const button = e.target.closest('[data-step]');
    if (!button) return;
    const delivery = open.find((d) => d.id === button.closest('[data-id]').dataset.id);
    if (delivery) step(delivery, button.dataset.step, button);
  });
  $('rider-list').addEventListener('toggle', (e) => {
    if (!e.target.matches('[data-details]')) return;
    const { id } = e.target.closest('[data-id]').dataset;
    if (e.target.open) expanded.add(id); else expanded.delete(id);
  }, true);

  document.querySelectorAll('[data-tab]').forEach((button) => button.addEventListener('click', () => {
    tab = button.dataset.tab;
    document.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
    if (tab === 'open') drawList(open); else showHistory();
  }));

  $('rider-available').addEventListener('change', async (e) => {
    const available = e.target.checked;
    e.target.disabled = true;
    try {
      await window.AromaApi.patch('/rider/availability', { availability: available ? 'available' : 'unavailable' });
      $('rider-available-text').textContent = available ? 'Available' : 'Not available';
    } catch (err) {
      e.target.checked = !available;
      toast(escapeHtml(friendlyError(err)), 'error');
    }
    e.target.disabled = false;
  });

  // --- Location sharing notice -------------------------------------------------
  const SHARE = {
    finding: ['Finding your location…', 'Keep this page open.'],
    on: ['Sharing your live location', 'Keep this page open. Sharing pauses if your phone locks or you switch apps.'],
    denied: ['Location is blocked', "Allow location for this site in your browser settings, then try again. The customer can't see you on the map."],
    unavailable: ['No GPS signal', 'Check that location is switched on. We keep trying.'],
    offline: ['No connection', "Your location will be sent when you're back online."],
  };
  Location.listen(({ state, sentAt }) => {
    const bar = $('rider-share');
    bar.hidden = state === 'off';
    if (state === 'off') { bar.textContent = ''; return; }
    const [title, text] = SHARE[state];
    const html = `${icon('mapPin', 22)}<div><strong>${title}</strong><p>${text}</p>${sentAt ? `<p>Last sent ${D.ago(sentAt)}.</p>` : ''}</div>${state === 'denied' ? '<button type="button" class="btn btn-outline btn-sm" data-retry>Try again</button>' : ''}`;
    if (bar.dataset.html === html) return;
    bar.dataset.html = html;
    bar.className = `rd-share is-${state}`;
    bar.innerHTML = html;
    bar.querySelector('[data-retry]')?.addEventListener('click', () => Location.start());
  }, () => refresh().catch(() => {}));

  // --- Go ----------------------------------------------------------------------
  $('rider-list').innerHTML = '<div class="skeleton rd-skeleton"></div>'.repeat(2);
  try {
    await refresh();
    if (wanted) document.getElementById(`d-${wanted}`)?.scrollIntoView({ block: 'center' });
  } catch (err) {
    $('rider-list').innerHTML = emptyState({ icon: 'alertCircle', title: 'Could not load your deliveries', message: escapeHtml(friendlyError(err)) });
  }
  window.AromaLive.watch({ refresh, onEvent: (type) => { if (type !== 'location') refresh().catch(() => {}); } });
});
