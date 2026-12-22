window.AdminSections = window.AdminSections || {};
window.AdminSections.orders = {
  async render(panel) {
    const { formatNaira, escapeHtml } = window.AromaRender;
    const { toast, friendlyError } = window.AromaUI;
    const D = window.AromaDelivery;
    const STATUSES = ['pending', 'confirmed', 'preparing', 'ready', 'out_for_delivery', 'completed', 'cancelled', 'refunded'];
    const words = (s) => s.replaceAll('_', ' ');
    let filter = '';

    function deliveryHtml(o) {
      if (o.order_type !== 'delivery') return '<span class="text-muted">—</span>';
      const d = o.delivery;
      if (d && !['rejected', 'cancelled'].includes(d.status)) {
        return `<div class="dl-cell">${D.badge(d.status)}<span>${escapeHtml(d.rider_name)}</span>${d.email_status === 'failed' ? '<span class="dl-email is-failed">Email not sent</span>' : ''}</div>`;
      }
      const before = d?.status === 'rejected' ? `<span class="text-muted">${escapeHtml(d.rider_name)} rejected it: ${escapeHtml(d.closed_reason)}</span>` : '';
      if (o.status === 'ready') return `<div class="dl-cell"><button class="btn btn-primary btn-sm" data-send="${o.id}">SEND TO RIDER</button>${before}</div>`;
      return `<span class="text-muted">${['pending', 'confirmed', 'preparing'].includes(o.status) ? 'When ready' : '—'}</span>`;
    }

    let request = 0;
    async function load() {
      const mine = ++request;
      const { orders } = await window.AromaApi.get(`/orders${filter ? `?status=${filter}` : ''}`);
      if (mine !== request) return;
      panel.innerHTML = `
        <div class="admin-toolbar">
          <select id="status-filter" aria-label="Filter by status">
            <option value="">All statuses</option>
            ${STATUSES.map((s) => `<option value="${s}" ${s === filter ? 'selected' : ''}>${words(s)}</option>`).join('')}
          </select>
        </div>
        <table class="admin-table">
          <thead><tr><th>Order</th><th>Customer</th><th>Type</th><th>Total</th><th>Status</th><th>Delivery</th><th>Update</th></tr></thead>
          <tbody>${orders.map((o) => `
            <tr>
              <td>#${escapeHtml(o.order_number)}</td>
              <td>${escapeHtml(o.customer_name)}</td>
              <td>${words(o.order_type)}</td>
              <td>${formatNaira(o.total)}</td>
              <td><span class="badge badge-accent">${words(o.status)}</span></td>
              <td>${deliveryHtml(o)}</td>
              <td>
                <select data-status-select="${o.id}" aria-label="Change status of ${escapeHtml(o.order_number)}">${STATUSES.map((s) => `<option value="${s}" ${s === o.status ? 'selected' : ''}>${words(s)}</option>`).join('')}</select>
              </td>
            </tr>`).join('') || '<tr><td colspan="7">No orders found</td></tr>'}</tbody>
        </table>`;

      document.getElementById('status-filter').addEventListener('change', (e) => { filter = e.target.value; load(); });
      panel.querySelectorAll('[data-status-select]').forEach((sel) => {
        sel.addEventListener('change', async () => {
          sel.disabled = true; // also lets the live refresh below redraw
          try { await window.AromaApi.patch(`/orders/${sel.getAttribute('data-status-select')}/status`, { status: sel.value }); toast('Order status updated.', 'success'); }
          catch (err) { toast(escapeHtml(friendlyError(err)), 'error', 6000); }
          load();
        });
      });
      panel.querySelectorAll('[data-send]').forEach((btn) => btn.addEventListener('click', async () => {
        btn.disabled = true;
        const sent = await window.AromaSendToRider({ orderId: btn.dataset.send });
        if (sent) load(); else btn.disabled = false;
      }));
    }

    // Don't redraw a menu someone has open; the next update catches up.
    const refresh = async () => { if (!panel.contains(document.activeElement) || document.activeElement.tagName !== 'SELECT') await load(); };
    this.leave = window.AromaLive.watch({ refresh, onEvent: (type) => { if (type !== 'location') refresh().catch(() => {}); } });

    await load();
  },
};
