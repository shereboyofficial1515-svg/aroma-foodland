const { notify } = require('./notificationService');
const { sendEmail } = require('./emailService');
const templates = require('./emailTemplates');

const STATUS_NOTIFICATIONS = {
  confirmed: { type: 'order_confirmed', title: 'Order confirmed' },
  preparing: { type: 'order_preparing', title: 'Your order is being prepared' },
  ready: { type: 'order_ready', title: 'Your order is ready' },
  out_for_delivery: { type: 'order_ready', title: 'Your order is out for delivery' },
  completed: { type: 'order_completed', title: 'Order completed' },
  cancelled: { type: 'order_cancelled', title: 'Order cancelled' },
};

// Tells the customer their order moved on, whether staff or a rider moved it.
async function announceOrderStatus(order) {
  const info = STATUS_NOTIFICATIONS[order.status];
  if (info) {
    await notify({
      userId: order.user_id,
      type: info.type,
      title: info.title,
      message: `Order #${order.order_number} is now ${order.status.replaceAll('_', ' ')}.`,
      metadata: { order_id: order.id },
    });
  }
  await sendEmail({ userId: order.user_id, to: order.customer_email, subject: `Order Update — #${order.order_number}`, html: templates.orderStatusUpdate(order) });
}

module.exports = { announceOrderStatus };
