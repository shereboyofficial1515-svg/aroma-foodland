const TIMELINE_STEPS = ['pending', 'confirmed', 'preparing', 'ready', 'completed'];
const TIMELINE_LABELS = { pending: 'Placed', confirmed: 'Confirmed', preparing: 'Preparing', ready: 'Ready', completed: 'Completed' };

document.addEventListener('DOMContentLoaded', async () => {
  const { formatNaira, escapeHtml } = window.AromaRender;
  const { emptyState, friendlyError } = window.AromaUI;
  const Status = window.AromaOrderStatus;
  const contentEl = document.getElementById('order-content');
  const icon = (name, size = 20) => AromaIcons.icon(name, { size });
  const problem = (title, message) => {
    contentEl.innerHTML = `<div class="aa-card aa-empty">${emptyState({ icon: 'alertCircle', title, message: escapeHtml(message) })}</div>`;
  };

  // Return to whichever tab of My Orders the customer came from.
  try {
    const from = new URL(document.referrer);
    if (from.origin === window.location.origin && from.pathname.endsWith('/orders.html')) document.querySelector('.aa-back').href = `orders.html${from.search}`;
  } catch { /* opened directly: the plain link is right */ }

  await window.AromaAuth.init();
  if (!window.AromaAuth.requireLogin()) return;

  const id = new URLSearchParams(window.location.search).get('id');
  if (!id) { problem('Order not found', 'Open an order from My Orders to see its details.'); return; }

  function progressHtml(status) {
    if (Status.group(status) === 'cancelled') {
      return `<div class="aa-card od-closed">${icon('alertCircle', 22)}<span>This order was ${escapeHtml(status)}.</span></div>`;
    }
    const onTheWay = status === 'out_for_delivery';
    const current = TIMELINE_STEPS.indexOf(onTheWay ? 'ready' : status);
    const label = (step) => (step === 'ready' && onTheWay ? 'On the way' : TIMELINE_LABELS[step]);
    return `
      <section class="aa-card" aria-label="Order progress">
        <ol class="od-track">${TIMELINE_STEPS.map((step, i) => {
          const done = i < current || status === 'completed';
          return `<li class="${done ? 'is-done' : i === current ? 'is-current' : ''}" ${i === current ? 'aria-current="step"' : ''}><span class="od-dot">${i <= current ? icon('check', 17) : ''}</span><span>${label(step)}</span></li>`;
        }).join('')}</ol>
        <p class="od-step" aria-hidden="true"><strong>${label(TIMELINE_STEPS[current]) || ''}</strong><span>Step ${current + 1} of ${TIMELINE_STEPS.length}</span></p>
      </section>`;
  }

  const info = (iconName, term, html) => (html ? `<div>${icon(iconName)}<dt>${term}</dt><dd>${html}</dd></div>` : '');
  const sum = (term, value, cls = '') => `<div class="${cls}"><dt>${term}</dt><dd>${value}</dd></div>`;

  // Live delivery progress, for delivery orders that are still open.
  const tracking = window.AromaOrderTracking.create(id);
  let shownStatus = null;
  let watching = false;

  async function load() {
    const { order } = await window.AromaApi.get(`/orders/${encodeURIComponent(id)}`);
    render(order);
    if (order.order_type !== 'delivery') return;
    await tracking.load().catch(() => { /* the order itself still shows */ });
    if (watching || Status.group(order.status) !== 'pending') return;
    watching = true;
    const refresh = async () => {
      const { order_status: status } = await tracking.load();
      if (status !== shownStatus) await load();
    };
    window.AromaLive.watch({
      refresh,
      onEvent: (type, data) => {
        if (data.order_id !== id) return;
        if (type === 'location') tracking.moveRider(data);
        else refresh().catch(() => {});
      },
    });
  }

  function render(order) {
    shownStatus = order.status;
    const pay = Status.payment(order);
    const items = order.order_items || [];
    const count = items.reduce((n, it) => n + it.quantity, 0);
    const saved = order.addresses;
    const address = order.delivery_address_text
      || (saved ? `${[saved.street, saved.city, saved.state].filter(Boolean).join(', ')}${saved.landmark ? ` (${saved.landmark})` : ''}` : '');
    const phone = String(order.customer_phone || '');

    document.title = `Order #${order.order_number} — Aroma FoodLand`;
    contentEl.innerHTML = `
      <div class="od">
        <header class="od-head">
          <div>
            <h1>Order <span class="aa-nowrap">#${escapeHtml(order.order_number)}</span></h1>
            <p class="aa-sub">Placed ${new Date(order.created_at).toLocaleString('en-NG', { day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true })}</p>
          </div>
          ${Status.statusBadge(order.status)}
        </header>

        ${progressHtml(order.status)}

        <section class="aa-card od-main">
          <h2>Items (${count})</h2>
          <ul class="od-items">${items.map((it) => `
            <li>
              <span class="od-qty">${it.quantity}×</span>
              <div>
                <p class="od-name">${escapeHtml(it.meal_name)}</p>
                <p class="od-each">${formatNaira(it.unit_price ?? it.line_total / it.quantity)} each</p>
                ${it.special_instructions ? `<p class="od-each">Note: ${escapeHtml(it.special_instructions)}</p>` : ''}
              </div>
              <span class="od-line">${formatNaira(it.line_total)}</span>
            </li>`).join('')}</ul>
        </section>

        <section class="aa-card od-summary">
          <h2>Payment summary</h2>
          <dl class="od-sum">
            ${sum('Subtotal', formatNaira(order.subtotal))}
            ${sum('Delivery fee', formatNaira(order.delivery_fee))}
            ${Number(order.discount_amount) > 0 ? sum('Discount', `−${formatNaira(order.discount_amount)}`, 'is-discount') : ''}
            ${sum('Total', formatNaira(order.total), 'is-total')}
          </dl>
          ${order.status === 'completed' ? `<a href="reviews.html?order_id=${encodeURIComponent(order.id)}" class="btn btn-primary">${icon('star', 18)} Leave a review</a>` : ''}
        </section>

        <section class="aa-card od-details">
          <h2>Order details</h2>
          <dl class="od-info">
            ${info(order.order_type === 'delivery' ? 'truck' : order.order_type === 'pickup' ? 'package' : 'utensils', 'Order type', escapeHtml(Status.type(order.order_type)))}
            ${info('mapPin', 'Delivery address', escapeHtml(address))}
            ${info('user', 'Contact', `${escapeHtml(order.customer_name)}${phone ? `<br><a href="tel:${escapeHtml(phone.replace(/[^\d+]/g, ''))}">${escapeHtml(phone)}</a>` : ''}`)}
            ${info('card', 'Payment', Status.badge(pay.label, pay.tone))}
            ${info('chat', 'Notes', escapeHtml(order.special_instructions || ''))}
          </dl>
        </section>
      </div>`;
    contentEl.querySelector('.od-main').before(tracking.el);
  }

  try {
    await load();
  } catch (err) {
    problem('Could not load this order', friendlyError(err));
  }
});
