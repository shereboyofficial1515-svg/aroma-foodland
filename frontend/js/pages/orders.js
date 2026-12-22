const ORDERS_PER_PAGE = 50; // the most the API returns at once
const ORDER_TABS = {
  all: { label: 'All' },
  pending: { label: 'Pending', empty: 'No pending orders', message: 'Orders we are working on will show up here.' },
  completed: { label: 'Completed', empty: 'No completed orders', message: 'Orders you have received will show up here.' },
  cancelled: { label: 'Cancelled', empty: 'No cancelled orders', message: 'Cancelled and refunded orders will show up here.' },
};

document.addEventListener('DOMContentLoaded', async () => {
  const { formatNaira, escapeHtml } = window.AromaRender;
  const { emptyState, friendlyError, withButtonLoading, toast } = window.AromaUI;
  const Status = window.AromaOrderStatus;
  const listEl = document.getElementById('orders-list');
  const tabsEl = document.getElementById('order-tabs');
  const moreEl = document.getElementById('orders-more');

  listEl.innerHTML = `<div class="order-list" aria-hidden="true">${'<div class="aa-card order-card"><div class="order-head"><div class="skeleton" style="width:46px;height:46px;border-radius:15px;"></div><div class="skeleton" style="height:36px;flex:1;"></div></div><div class="skeleton" style="height:48px;"></div><div class="skeleton" style="height:44px;"></div></div>'.repeat(4)}</div>`;

  await window.AromaAuth.init();
  if (!window.AromaAuth.requireLogin()) return;

  let orders = [];
  let page = 1;
  let hasMore = false;
  let active = new URLSearchParams(window.location.search).get('status');
  if (!Object.hasOwn(ORDER_TABS, active || '')) active = 'all';

  async function fetchPage(number) {
    const res = await window.AromaApi.get(`/orders?limit=${ORDERS_PER_PAGE}&page=${number}`);
    // A new order placed meanwhile shifts the pages, so skip any repeats.
    const known = new Set(orders.map((o) => o.id));
    orders = orders.concat(res.orders.filter((o) => !known.has(o.id)));
    page = number;
    hasMore = (res.pagination?.pages || 1) > number;
  }

  const matching = (tab) => (tab === 'all' ? orders : orders.filter((o) => Status.group(o.status) === tab));

  function cardHtml(o, i) {
    const date = new Date(o.created_at);
    return `
      <article class="aa-card order-card" style="--i:${Math.min(i, 8)}">
        <div class="order-head">
          <span class="aa-icon">${AromaIcons.icon('orders', { size: 22 })}</span>
          <div class="order-id">
            <h2>#${escapeHtml(o.order_number)}</h2>
            <time datetime="${escapeHtml(o.created_at)}">${date.toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' })}, ${date.toLocaleTimeString('en-NG', { hour: 'numeric', minute: '2-digit', hour12: true })}</time>
          </div>
        </div>
        <dl class="order-facts">
          <div><dt>Type</dt><dd>${escapeHtml(Status.type(o.order_type))}</dd></div>
          <div><dt>Payment</dt><dd>${escapeHtml(Status.payment(o).label)}</dd></div>
          <div><dt>Total</dt><dd>${formatNaira(o.total)}</dd></div>
        </dl>
        <div class="order-foot">
          ${Status.statusBadge(o.status)}
          <a href="order-details.html?id=${encodeURIComponent(o.id)}" class="btn order-view" aria-label="View details of order ${escapeHtml(o.order_number)}">View Details ${AromaIcons.icon('arrowRight', { size: 16 })}</a>
        </div>
      </article>`;
  }

  function movePill() {
    const btn = tabsEl.querySelector('[aria-pressed="true"]');
    const pill = tabsEl.querySelector('.order-tabs-pill');
    if (!btn || !pill) return;
    pill.style.width = `${btn.offsetWidth}px`;
    pill.style.transform = `translateX(${btn.offsetLeft}px)`;
  }

  function renderTabs() {
    // Counts are only shown once every order is loaded, so they are never wrong.
    tabsEl.innerHTML = `<span class="order-tabs-pill"></span>${Object.entries(ORDER_TABS).map(([key, tab]) => `
      <button type="button" data-status="${key}" aria-pressed="${key === active}">${tab.label}${hasMore ? '' : `<span class="order-count">${matching(key).length}</span>`}</button>`).join('')}`;
    tabsEl.hidden = false;
    movePill();
  }

  function renderList() {
    const shown = matching(active);
    const tab = ORDER_TABS[active];
    listEl.innerHTML = shown.length
      ? `<div class="order-list is-entering">${shown.map(cardHtml).join('')}</div>`
      : `<div class="aa-card aa-empty">${emptyState({ icon: 'orders', title: tab.empty, message: hasMore ? 'None among your most recent orders.' : tab.message })}</div>`;
    moreEl.hidden = !hasMore;
  }

  tabsEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-status]');
    if (!btn || btn.dataset.status === active) return;
    active = btn.dataset.status;
    tabsEl.querySelectorAll('[data-status]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    tabsEl.classList.add('is-ready');
    movePill();
    renderList();
    // Keeps the chosen tab when coming back from an order.
    window.history.replaceState(null, '', active === 'all' ? window.location.pathname : `?status=${active}`);
  });
  new ResizeObserver(movePill).observe(tabsEl);

  const moreBtn = moreEl.querySelector('button');
  moreBtn.addEventListener('click', withButtonLoading(moreBtn, async () => {
    try { await fetchPage(page + 1); renderTabs(); renderList(); }
    catch (err) { toast(friendlyError(err), 'error'); }
  }));

  try {
    await fetchPage(1);
    if (!orders.length) {
      listEl.innerHTML = `<div class="aa-card aa-empty">${emptyState({ icon: 'orders', title: 'No orders yet', message: 'When you place an order, it will show up here.' })}<a href="menu.html" class="btn btn-primary">Browse the menu</a></div>`;
      return;
    }
    renderTabs();
    renderList();
  } catch (err) {
    listEl.innerHTML = `<div class="aa-card aa-empty">${emptyState({ icon: 'alertCircle', title: 'Could not load your orders', message: escapeHtml(friendlyError(err)) })}</div>`;
  }
});
