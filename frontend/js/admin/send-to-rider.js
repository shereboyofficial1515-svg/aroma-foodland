// "Send to rider": check the order, pick an available rider, confirm. Used from
// Orders and from Deliveries (to reassign). Resolves true if it was sent.
window.AromaSendToRider = async function sendToRider({ orderId, replaces = null, avoid = [] }) {
  const { toast, friendlyError, formModal, confirmModal } = window.AromaUI;
  const { escapeHtml } = window.AromaRender;
  try {
    const [{ order }, { riders }] = await Promise.all([window.AromaApi.get(`/orders/${orderId}`), window.AromaApi.get('/riders')]);
    const free = riders.filter((r) => r.is_active && r.availability === 'available' && !avoid.includes(r.id));
    if (!free.length) {
      await confirmModal({ title: 'No rider available', message: riders.length ? 'Every other rider is set to not available or disabled. Check the Riders section.' : 'Add a rider in the Riders section first.', confirmLabel: 'OK' });
      return false;
    }

    const saved = order.addresses;
    const address = order.delivery_address_text || (saved ? [saved.street, saved.city, saved.state, saved.landmark].filter(Boolean).join(', ') : '');
    const paid = [].concat(order.payments || []).some((p) => p.payment_status === 'paid');
    const data = await formModal({
      title: `${replaces ? 'Give' : 'Send'} #${escapeHtml(order.order_number)} to ${replaces ? 'another' : 'a'} rider`,
      fieldsHtml: `
        <dl class="dl-confirm">
          <div><dt>Customer</dt><dd>${escapeHtml(order.customer_name)}, ${escapeHtml(order.customer_phone)}</dd></div>
          <div><dt>Address</dt><dd>${escapeHtml(address || 'None given')}${order.delivery_lat == null ? '' : ' <span class="badge badge-success">Map pin</span>'}</dd></div>
          <div><dt>Items</dt><dd>${(order.order_items || []).map((it) => `${it.quantity}× ${escapeHtml(it.meal_name)}`).join('<br>')}</dd></div>
          ${order.special_instructions ? `<div><dt>Instructions</dt><dd>${escapeHtml(order.special_instructions)}</dd></div>` : ''}
          <div><dt>Payment</dt><dd>${paid ? 'Paid' : '<span class="badge badge-warning">Not paid</span>'}</dd></div>
        </dl>
        <div class="field"><label for="send-rider">Rider</label>
          <select id="send-rider" name="rider_id" required>
            <option value="">Choose a rider</option>
            ${free.map((r) => `<option value="${r.id}">${escapeHtml(r.full_name)} (${r.active_deliveries ? `${r.active_deliveries} active` : 'free'})</option>`).join('')}
          </select>
        </div>`,
      submitLabel: replaces ? 'Reassign' : 'Send to rider',
    });
    if (!data) return false;

    const { delivery } = await window.AromaApi.post(`/orders/${orderId}/delivery`, { rider_id: data.rider_id, replaces });
    toast(`Sent to ${escapeHtml(delivery.rider.name)}. It's on their dashboard now.`, 'success');
    return true;
  } catch (err) {
    toast(escapeHtml(friendlyError(err)), 'error', 6000);
    return true; // something changed underneath us, so the caller should reload
  }
};
