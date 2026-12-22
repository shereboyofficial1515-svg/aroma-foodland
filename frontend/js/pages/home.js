// Aroma FoodLand — homepage.
document.addEventListener('DOMContentLoaded', () => {
  const { icon } = window.AromaIcons;
  const { escapeHtml, mealImageHtml, priceHtml, hasRealImage, mealCardHtml, reviewCardHtml, galleryItemHtml, serviceTileHtml, offerCardHtml, bindAddToCartDelegation } = window.AromaRender;
  const { skeletonCard, emptyState, friendlyError } = window.AromaUI;
  const reveal = (root) => window.AromaMotion?.initReveal(root);

  const mealsEl = document.getElementById('popular-meals');
  const categoriesEl = document.getElementById('home-categories');
  const menuLink = document.getElementById('home-menu-link');
  const MEALS_SHOWN = 6;
  let requestId = 0; // latest menu request; older responses are ignored

  bindAddToCartDelegation(document.getElementById('main'));
  document.querySelector('[data-open-assistant]').addEventListener('click', () => document.querySelector('[data-ai-toggle]')?.click());

  initHero();

  // Sections load independently, so one slow or failing request never holds
  // up the rest of the page.
  loadMeals('');
  loadCategories();
  loadFeatured();
  loadOffers();
  loadServices();
  loadReviews();
  loadGallery();

  // --- Menu: popular dishes first, then live filtering by category ---
  async function loadMeals(category) {
    const id = ++requestId;
    if (!mealsEl.querySelector('[data-meal-id]')) mealsEl.innerHTML = Array.from({ length: MEALS_SHOWN }, skeletonCard).join('');
    mealsEl.setAttribute('aria-busy', 'true');
    try {
      let { meals } = await window.AromaApi.get(category
        ? `/meals?category=${encodeURIComponent(category)}&limit=${MEALS_SHOWN}`
        : `/meals?popular=true&limit=${MEALS_SHOWN}`);
      // Nothing flagged popular yet: show the newest dishes instead.
      if (!meals.length && !category) ({ meals } = await window.AromaApi.get(`/meals?limit=${MEALS_SHOWN}`));
      if (id !== requestId) return; // a later tap won
      mealsEl.innerHTML = meals.length
        ? meals.map(mealCardHtml).join('')
        : emptyState({ icon: 'utensils', title: 'Nothing here just yet', message: 'Try another category, or browse the full menu.' });
      if (!category) fillPhone(meals);
    } catch (err) {
      if (id !== requestId) return;
      mealsEl.innerHTML = emptyState({ icon: 'alertCircle', title: 'Could not load meals', message: friendlyError(err) });
    } finally {
      if (id === requestId) mealsEl.removeAttribute('aria-busy');
    }
  }

  async function loadCategories() {
    try {
      const { categories } = await window.AromaApi.get('/categories');
      categoriesEl.innerHTML = [{ slug: '', name: 'Popular' }, ...categories]
        .map((c, i) => `<button type="button" class="category-chip" aria-pressed="${i === 0}" data-cat="${escapeHtml(c.slug)}">${escapeHtml(c.name)}</button>`).join('');
      categoriesEl.addEventListener('click', (e) => {
        const chip = e.target.closest('[data-cat]');
        if (!chip) return;
        categoriesEl.querySelectorAll('[data-cat]').forEach((c) => c.setAttribute('aria-pressed', String(c === chip)));
        const slug = chip.dataset.cat;
        menuLink.href = slug ? `menu.html?category=${encodeURIComponent(slug)}` : 'menu.html';
        loadMeals(slug);
      });
    } catch { categoriesEl.innerHTML = ''; }
  }

  // The phone mock-up shows the real menu, not sample text.
  function fillPhone(meals) {
    document.getElementById('phone-meals').innerHTML = meals.slice(0, 5).map((m) => `
      <div class="phone-item">${mealImageHtml(m)}<div><b>${escapeHtml(m.name)}</b>${priceHtml(m)}</div></div>`).join('');
  }

  async function loadFeatured() {
    try {
      const { meals } = await window.AromaApi.get('/meals?featured=true&limit=3');
      if (!meals.length) return;
      const el = document.getElementById('featured-meals');
      el.innerHTML = meals.map((m, i) => {
        const href = `meal-details.html?slug=${encodeURIComponent(m.slug)}`;
        const soldOut = m.stock === 0;
        return `
          <article class="featured-dish reveal reveal-zoom" style="--i:${i}">
            <a class="featured-dish-media" href="${href}" tabindex="-1" aria-hidden="true">${mealImageHtml(m)}</a>
            <h3><a href="${href}">${escapeHtml(m.name)}</a></h3>
            <p>${escapeHtml(m.description)}</p>
            ${priceHtml(m)}
            <button class="btn btn-primary" data-add-to-cart="${m.id}" ${soldOut ? 'disabled' : ''}>${icon('cart', { size: 18 })} ${soldOut ? 'Sold out' : 'Add to cart'}</button>
          </article>`;
      }).join('');
      document.getElementById('home-featured').hidden = false;
      reveal();
    } catch { /* optional section — stays hidden */ }
  }

  async function loadOffers() {
    try {
      const { promotions } = await window.AromaApi.get('/promotions');
      if (!promotions.length) return;
      document.getElementById('offers-list').innerHTML = promotions.slice(0, 3).map(offerCardHtml).join('');
      document.getElementById('home-offers').hidden = false;
      reveal();
    } catch { /* optional section — stays hidden */ }
  }

  // --- Services (live from the database — managed at Admin -> Services) ---
  async function loadServices() {
    const el = document.getElementById('home-services');
    try {
      const { services } = await window.AromaApi.get('/services');
      el.innerHTML = services.length
        ? services.slice(0, 6).map(serviceTileHtml).join('')
        : emptyState({ icon: 'party', title: 'No services listed yet', message: 'Call us to ask about catering, events and hotel stays.' });
      reveal(el);
    } catch (err) {
      el.innerHTML = emptyState({ icon: 'alertCircle', title: 'Could not load services', message: friendlyError(err) });
    }
  }

  async function loadReviews() {
    const el = document.getElementById('home-reviews');
    try {
      const { reviews } = await window.AromaApi.get('/reviews?limit=6');
      el.innerHTML = reviews.length
        ? reviews.slice(0, 6).map(reviewCardHtml).join('')
        : emptyState({ icon: 'star', title: 'No reviews yet', message: 'Be the first to share your experience.' });
    } catch {
      el.innerHTML = emptyState({ icon: 'star', title: 'Could not load reviews', message: 'Please try again in a moment.' });
    }
  }

  async function loadGallery() {
    try {
      const { images } = await window.AromaApi.get('/gallery?featured=true');
      const real = images.filter(hasRealImage).slice(0, 4);
      if (!real.length) return;
      document.getElementById('home-gallery').innerHTML = real.map(galleryItemHtml).join('');
      document.getElementById('home-gallery-section').hidden = false;
      reveal();
    } catch { /* optional section — stays hidden */ }
  }

  // --- Hero plate carousel ---
  function initHero() {
    const stage = document.querySelector('.hero-stage');
    const plates = [...document.querySelectorAll('.hero-plate')];
    const pauseBtn = document.querySelector('[data-hero-pause]');
    let index = 0;
    let timer = null;

    function show(next) {
      const target = (next + plates.length) % plates.length;
      if (target === index) return;
      plates.forEach((p, i) => {
        p.classList.toggle('is-leaving', i === index);
        p.classList.toggle('is-active', i === target);
        p.toggleAttribute('aria-hidden', false);
        if (i !== target) p.setAttribute('aria-hidden', 'true');
      });
      const old = plates[index];
      setTimeout(() => { if (!old.classList.contains('is-active')) old.classList.remove('is-leaving'); }, 1150);
      index = target;
    }

    function setPlaying(playing) {
      clearInterval(timer);
      timer = playing ? setInterval(() => { if (!document.hidden) show(index + 1); }, 5500) : null;
      pauseBtn.innerHTML = icon(playing ? 'pause' : 'play', { size: 18 });
      pauseBtn.setAttribute('aria-label', playing ? 'Pause slideshow' : 'Play slideshow');
    }

    // Choosing a plate by hand stops the slideshow from moving it on again.
    const step = (by) => { setPlaying(false); show(index + by); };
    document.querySelector('[data-hero-prev]').addEventListener('click', () => step(-1));
    document.querySelector('[data-hero-next]').addEventListener('click', () => step(1));
    pauseBtn.addEventListener('click', () => setPlaying(!timer));

    let startX = null;
    stage.addEventListener('touchstart', (e) => { startX = e.touches[0].clientX; }, { passive: true });
    stage.addEventListener('touchend', (e) => {
      const dx = e.changedTouches[0].clientX - startX;
      if (Math.abs(dx) > 45) step(dx < 0 ? 1 : -1);
    }, { passive: true });

    setPlaying(Boolean(window.AromaMotion?.allowed));
  }
});
