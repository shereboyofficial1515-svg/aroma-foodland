// Aroma FoodLand — cart helpers shared across pages. The cart itself is
// server-side (per-user, in the `cart_items` table) so this module is just
// a thin, reusable wrapper: add an item, refresh the header badge count.

const AromaCart = (() => {
  async function refreshBadge() {
    // Two badges exist: desktop header and mobile tab bar.
    const badges = document.querySelectorAll('[data-cart-count]');
    if (!badges.length) return;
    const show = (count) => badges.forEach((badge) => {
      const text = count > 99 ? '99+' : String(count);
      const changed = count > 0 && badge.textContent !== text;
      badge.textContent = text;
      badge.hidden = count === 0;
      if (changed) {
        badge.classList.remove('is-bumped');
        void badge.offsetWidth; // restart the animation
        badge.classList.add('is-bumped');
      }
    });
    if (!window.AromaAuth.user) { show(0); return; }
    try {
      const { cart } = await window.AromaApi.get('/cart');
      show(cart.reduce((sum, item) => sum + item.quantity, 0));
    } catch {
      show(0);
    }
  }

  async function addItem(mealId, quantity = 1, specialInstructions = null) {
    if (!window.AromaAuth.user) {
      window.AromaUI.toast('Please sign in to add items to your cart.', 'error');
      window.AromaAuth.requireLogin();
      return null;
    }
    const result = await window.AromaApi.post('/cart', { meal_id: mealId, quantity, special_instructions: specialInstructions });
    window.AromaUI.toast('Added to cart.', 'success');
    refreshBadge();
    return result;
  }

  return { refreshBadge, addItem };
})();

window.AromaCart = AromaCart;
