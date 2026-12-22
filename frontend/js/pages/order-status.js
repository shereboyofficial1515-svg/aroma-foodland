// Shared by My Orders and Order Details: how a status is grouped, worded and
// coloured. Everything still moving through the kitchen counts as pending.
window.AromaOrderStatus = (() => {
  const LABELS = {
    pending: 'Pending', confirmed: 'Confirmed', preparing: 'Preparing', ready: 'Ready',
    out_for_delivery: 'Out for delivery', completed: 'Completed', cancelled: 'Cancelled', refunded: 'Refunded',
  };
  const TYPES = { delivery: 'Delivery', pickup: 'Pickup', dine_in: 'Dine-in' };
  const PAYMENTS = { paid: ['Paid', 'completed'], pending: ['Awaiting payment', 'pending'], failed: ['Payment failed', 'cancelled'], refunded: ['Refunded', 'cancelled'] };

  const readable = (value) => String(value || '').replace(/_/g, ' ');

  function group(status) {
    if (status === 'completed') return 'completed';
    return status === 'cancelled' || status === 'refunded' ? 'cancelled' : 'pending';
  }

  // An order can have several payment attempts; the successful one counts.
  function payment(order) {
    const all = [].concat(order.payments || []);
    const record = all.find((p) => p.payment_status === 'paid') || all.find((p) => p.payment_status === 'refunded') || all[0] || null;
    const [label, tone] = record ? PAYMENTS[record.payment_status] || [readable(record.payment_status), 'pending'] : ['Not yet paid', 'pending'];
    return { record, label, tone };
  }

  const badge = (label, tone) => `<span class="aa-status is-${tone}">${window.AromaRender.escapeHtml(label)}</span>`;

  return {
    group,
    payment,
    badge,
    label: (status) => LABELS[status] || readable(status),
    type: (type) => TYPES[type] || readable(type),
    statusBadge: (status) => badge(LABELS[status] || readable(status), group(status)),
  };
})();
