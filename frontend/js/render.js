// Aroma FoodLand — shared markup builders. Keeping these in one file means
// the meal card on the homepage, menu page, and search results all look
// and behave identically.

function formatNaira(amount) {
  return `₦${Number(amount).toLocaleString('en-NG')}`;
}

// Names, descriptions and reviews are typed by people — never trust them as HTML.
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function initialsOf(name) {
  return (name || '?').split(' ').filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
}

function starRow(rating, size = 14) {
  const full = Math.round(rating || 0);
  return Array.from({ length: 5 }, (_, i) =>
    `<span style="color:${i < full ? 'var(--accent-color)' : 'var(--border-color-strong)'}">${AromaIcons.icon('star', { size })}</span>`
  ).join('');
}

function mealImageHtml(meal, { eager = false } = {}) {
  return meal.primary_image_url
    ? `<img src="${escapeHtml(meal.primary_image_url)}" alt="${escapeHtml(meal.name)}" loading="${eager ? 'eager' : 'lazy'}" decoding="async" />`
    : `<div class="img-placeholder" role="img" aria-label="${escapeHtml(meal.name)}">${AromaIcons.icon('utensils', { size: 30 })}</div>`;
}

// A photo that fails to load is swapped for the same neutral tile used when
// there is no photo, instead of a broken-image icon. The failure is still
// logged so it can be traced. (Capture phase: image errors don't bubble.)
document.addEventListener('error', (e) => {
  const img = e.target;
  if (!(img instanceof HTMLImageElement) || !img.closest('.meal-card-media, .meal-hero, .gallery-grid, .admin-thumb, [data-photo]')) return;
  console.warn('[images] could not load', img.src);
  const tile = document.createElement('div');
  tile.className = 'img-placeholder';
  if (img.alt) { tile.setAttribute('role', 'img'); tile.setAttribute('aria-label', img.alt); }
  tile.innerHTML = AromaIcons.icon('utensils', { size: 30 });
  img.replaceWith(tile);
}, true);

function priceHtml(meal) {
  const hasDiscount = meal.discount_price && Number(meal.discount_price) < Number(meal.price);
  return `<span class="price">${hasDiscount ? `<span class="price-original">${formatNaira(meal.price)}</span>` : ''}${formatNaira(meal.discount_price || meal.price)}</span>`;
}

function mealCardHtml(meal) {
  const hasDiscount = meal.discount_price && Number(meal.discount_price) < Number(meal.price);
  const outOfStock = meal.availability !== false && meal.stock === 0;
  const unavailable = meal.availability === false || outOfStock;
  const name = escapeHtml(meal.name);
  const href = `meal-details.html?slug=${encodeURIComponent(meal.slug)}`;
  return `
    <article class="meal-card" data-meal-id="${meal.id}">
      <a href="${href}" class="meal-card-media" tabindex="-1" aria-hidden="true">
        ${mealImageHtml(meal)}
        <span class="badge-stack">
          ${meal.is_new ? `<span class="badge badge-success">New</span>` : ''}
          ${hasDiscount ? `<span class="badge badge-accent">Discount</span>` : ''}
          ${meal.availability === false ? `<span class="badge badge-error">Unavailable</span>` : outOfStock ? `<span class="badge badge-warning">Out of stock</span>` : ''}
        </span>
      </a>
      <div class="meal-card-body">
        <div class="meal-card-title"><h3><a href="${href}">${name}</a></h3></div>
        ${meal.rating_count ? `<span class="rating-inline">${AromaIcons.icon('star', { size: 14 })} ${Number(meal.rating_avg).toFixed(1)} (${meal.rating_count})</span>` : ''}
        <p class="meal-card-desc">${escapeHtml(meal.description)}</p>
        <div class="meal-card-footer">
          ${priceHtml(meal)}
          <button class="btn btn-primary btn-sm" data-add-to-cart="${meal.id}" aria-label="${unavailable ? `${name} is unavailable` : `Add ${name} to cart`}" ${unavailable ? 'disabled' : ''}>
            ${AromaIcons.icon('cart', { size: 16 })} ${unavailable ? 'Sold out' : 'Add to cart'}
          </button>
        </div>
      </div>
    </article>`;
}

function reviewCardHtml(review) {
  const name = review.profiles?.full_name || 'Guest';
  const avatar = review.profiles?.avatar_url;
  return `
    <article class="review-card">
      <div class="review-head">
        ${avatar ? `<img class="avatar" src="${escapeHtml(avatar)}" alt="" loading="lazy" />` : `<div class="avatar" aria-hidden="true">${escapeHtml(initialsOf(name))}</div>`}
        <strong>${escapeHtml(name)}</strong>
        <div class="review-stars" role="img" aria-label="${review.rating} out of 5 stars">${starRow(review.rating, 16)}</div>
      </div>
      ${review.comment ? `<p>${escapeHtml(review.comment)}</p>` : ''}
    </article>`;
}

// Seed rows point at placeholder files that were never shipped.
function hasRealImage(image) {
  return Boolean(image.image_url) && !image.image_url.startsWith('/assets/placeholders');
}

function galleryItemHtml(image) {
  return `
    <figure>
      ${hasRealImage(image)
        ? `<img src="${escapeHtml(image.image_url)}" alt="${escapeHtml(image.caption || 'Aroma FoodLand')}" loading="lazy" style="width:100%;height:100%;object-fit:cover;" />`
        : `<div class="img-placeholder"><i data-icon="image" data-size="24"></i></div>`}
    </figure>`;
}

const SERVICE_META = {
  restaurant: ['utensils', 'menu.html', 'See the menu'],
  'food-ordering': ['cart', 'menu.html', 'Order now'],
  'indoor-catering': ['party', 'catering.html', 'Request catering'],
  'outdoor-catering': ['party', 'catering.html', 'Request catering'],
  catering: ['party', 'catering.html', 'Request catering'],
  'bar-lounge': ['wine', 'reservations.html', 'Reserve a table'],
  hotel: ['bed', 'hotel.html', 'Book a room'],
  events: ['party', 'catering.html', 'Plan an event'],
  meetings: ['orders', 'catering.html', 'Plan a meeting'],
  parking: ['parking', null, null],
  reservations: ['calendar', 'reservations.html', 'Reserve a table'],
};

function serviceTileHtml(service, i = 0) {
  const [iconName, href, cta] = SERVICE_META[service.slug] || ['info', 'contact.html', 'Ask about this'];
  return `
    <article class="service-tile reveal" style="--i:${i % 3}">
      ${service.image_url ? `<img class="service-photo" src="${escapeHtml(service.image_url)}" alt="" loading="lazy" />` : ''}
      <div class="service-icon">${AromaIcons.icon(iconName, { size: 26 })}</div>
      <h3>${escapeHtml(service.name)}</h3>
      <p>${escapeHtml(service.description)}</p>
      ${service.price ? `<p class="service-price">From ${formatNaira(service.price)}</p>` : ''}
      ${href ? `<a class="text-link" href="${href}">${cta} ${AromaIcons.icon('arrowRight', { size: 16, className: 'icon-nudge' })}</a>` : ''}
    </article>`;
}

function offerCardHtml(promo, i = 0) {
  const ends = promo.ends_at ? new Date(promo.ends_at).toLocaleDateString('en-NG', { day: 'numeric', month: 'long' }) : null;
  return `
    <article class="offer-card reveal" style="--i:${i % 3}">
      <h3>${escapeHtml(promo.title)}</h3>
      <p>${escapeHtml(promo.message)}</p>
      <div class="offer-foot"><span>${ends ? `Ends ${ends}` : 'Available now'}</span><a class="btn btn-white btn-sm" href="menu.html">Order now</a></div>
    </article>`;
}

// Delegated "Add to cart" handler — attach once per container that renders
// meal cards, rather than re-binding a listener per card.
function bindAddToCartDelegation(container) {
  container.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-add-to-cart]');
    if (!btn) return;
    const mealId = btn.getAttribute('data-add-to-cart');
    const run = window.AromaUI.withButtonLoading(btn, () => window.AromaCart.addItem(mealId));
    try {
      await run();
    } catch (err) {
      window.AromaUI.toast(window.AromaUI.friendlyError(err), 'error');
    }
  });
}

window.AromaRender = { escapeHtml, serviceTileHtml, offerCardHtml, mealImageHtml, priceHtml, hasRealImage, formatNaira, initialsOf, starRow, mealCardHtml, reviewCardHtml, galleryItemHtml, bindAddToCartDelegation };
