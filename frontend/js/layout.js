// Aroma FoodLand — shared page shell. Every HTML page includes an empty
// <div id="app-header"></div> / <div id="app-footer"></div> and this script
// fills them in, so the nav/footer markup lives in exactly one place
// (per the "reusable frontend components" requirement for a no-framework build).

const NAV_LINKS = [
  { href: 'index.html', label: 'Home' },
  { href: 'menu.html', label: 'Menu' },
  { href: 'about.html', label: 'About Us' },
  {
    href: 'services.html',
    label: 'Services',
    children: [
      { href: 'reservations.html', label: 'Reservations', icon: 'calendar' },
      { href: 'catering.html', label: 'Catering & Events', icon: 'party' },
      { href: 'hotel.html', label: 'Hotel', icon: 'bed' },
      { href: 'offers.html', label: 'Offers', icon: 'tag' },
      { href: 'gallery.html', label: 'Gallery', icon: 'image' },
      { href: 'reviews.html', label: 'Reviews', icon: 'star' },
    ],
  },
  { href: 'contact.html', label: 'Contact' },
];

const TAB_LINKS = [
  { href: 'index.html', label: 'Home', icon: 'home' },
  { href: 'menu.html', label: 'Menu', icon: 'utensils' },
  { href: 'reservations.html', label: 'Reserve', icon: 'calendar' },
  { href: 'cart.html', label: 'Cart', icon: 'cart' },
  { href: 'account.html', label: 'Account', icon: 'user' },
];

const CART_BADGE = '<span class="count-badge" data-cart-count hidden>0</span>';

function currentPage() {
  return window.location.pathname.split('/').pop() || 'index.html';
}

// Locks page scroll behind the open mobile nav without the usual layout
// jump — pads back in whatever width the vertical scrollbar was taking up.
function lockBodyScroll() {
  const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
  if (scrollbarWidth > 0) document.body.style.paddingRight = `${scrollbarWidth}px`;
  document.body.classList.add('nav-open');
}
function unlockBodyScroll() {
  document.body.classList.remove('nav-open');
  document.body.style.paddingRight = '';
}

function renderHeader() {
  const mount = document.getElementById('app-header');
  if (!mount) return;
  const page = currentPage();

  const current = (href) => (href === page ? 'aria-current="page"' : '');
  const navItem = (link) => {
    if (!link.children) return `<a class="nav-link" href="${link.href}" ${current(link.href)}>${link.label}</a>`;
    const inSection = link.children.some((c) => c.href === page);
    return `
      <div class="nav-group" data-nav-group>
        <a class="nav-link ${inSection ? 'is-section' : ''}" href="${link.href}" ${current(link.href)}>${link.label}</a>
        <button class="nav-group-toggle" type="button" aria-expanded="false" aria-controls="nav-sub" aria-label="Show ${link.label.toLowerCase()} links">${AromaIcons.icon('chevronDown', { size: 16 })}</button>
        <div class="nav-sub" id="nav-sub">
          ${link.children.map((c) => `<a href="${c.href}" ${current(c.href)}>${AromaIcons.icon(c.icon, { size: 18 })} ${c.label}</a>`).join('')}
        </div>
      </div>`;
  };

  mount.innerHTML = `
    <header class="site-header">
      <div class="container">
        <a href="index.html" class="brand" aria-label="${window.AROMA_BRAND.name} home">
          ${window.renderBrandMark({ size: 44 })}
          <span class="brand-text">${window.AROMA_BRAND.name}</span>
        </a>
        <nav class="main-nav" id="main-nav" aria-label="Primary">
          ${NAV_LINKS.map(navItem).join('')}
          <div class="mobile-only">
            <a href="account.html" class="btn btn-primary" data-auth-slot><span data-auth-slot-text>Sign in</span></a>
            <a href="notifications.html" class="btn btn-outline" data-require-auth>${AromaIcons.icon('bell', { size: 18 })} Notifications</a>
          </div>
        </nav>
        <div class="header-actions">
          <form class="header-search" action="search.html" role="search">
            ${AromaIcons.icon('search', { size: 18 })}
            <input type="search" name="q" placeholder="Search dishes" aria-label="Search dishes" autocomplete="off" />
          </form>
          <a class="icon-btn" data-search-icon href="search.html" aria-label="Search">${AromaIcons.icon('search')}</a>
          <a class="icon-btn" data-desktop-only href="notifications.html" aria-label="Notifications" data-require-auth>${AromaIcons.icon('bell')}</a>
          <a class="icon-btn" data-desktop-only href="cart.html" aria-label="Cart">${AromaIcons.icon('cart')}${CART_BADGE}</a>
          <a class="account-pill" data-desktop-only href="account.html" data-auth-slot><span data-auth-slot-text>Sign in</span></a>
          <button class="mobile-nav-toggle icon-btn" type="button" aria-label="Menu" aria-expanded="false" aria-controls="main-nav" data-mobile-toggle>${AromaIcons.icon('menu', { size: 24 })}</button>
        </div>
      </div>
    </header>`;

  const tabBar = document.createElement('nav');
  tabBar.className = 'tab-bar';
  tabBar.setAttribute('aria-label', 'Quick links');
  tabBar.innerHTML = TAB_LINKS.map((l) => `
    <a href="${l.href}" ${current(l.href)} ${l.href === 'account.html' ? 'data-auth-icon' : ''}>${AromaIcons.icon(l.icon, { size: 22 })}${l.label}${l.href === 'cart.html' ? CART_BADGE : ''}</a>`).join('');
  document.body.appendChild(tabBar);

  const header = mount.querySelector('.site-header');
  const toggle = mount.querySelector('[data-mobile-toggle]');
  const nav = mount.querySelector('#main-nav');

  function openNav() {
    nav.classList.add('is-open');
    header.classList.add('nav-open');
    toggle.setAttribute('aria-expanded', 'true');
    toggle.innerHTML = AromaIcons.icon('close', { size: 24 });
    lockBodyScroll();
    // Move focus into the drawer so keyboard/AT users land on real content,
    // not a menu button that visually became a close button underneath them.
    nav.querySelector('a')?.focus();
  }

  function closeNav({ restoreFocus = false } = {}) {
    if (!nav.classList.contains('is-open')) return;
    nav.classList.remove('is-open');
    header.classList.remove('nav-open');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.innerHTML = AromaIcons.icon('menu', { size: 24 });
    unlockBodyScroll();
    if (restoreFocus) toggle.focus();
  }

  toggle.addEventListener('click', () => {
    nav.classList.contains('is-open') ? closeNav({ restoreFocus: true }) : openNav();
  });

  // On tablets the drawer is a side panel: tapping the dimmed page closes it.
  // (composedPath, because the toggle swaps its icon and detaches the target.)
  document.addEventListener('click', (e) => {
    if (nav.classList.contains('is-open') && !e.composedPath().includes(header)) closeNav();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && nav.classList.contains('is-open')) closeNav({ restoreFocus: true });
  });

  // Growing past the mobile breakpoint (e.g. rotating a tablet) must not
  // leave the page scroll-locked behind a drawer that no longer exists.
  window.matchMedia('(min-width: 1024px)').addEventListener('change', (e) => { if (e.matches) closeNav(); });

  const group = mount.querySelector('[data-nav-group]');
  const groupToggle = group.querySelector('.nav-group-toggle');
  function setGroup(open) {
    group.classList.toggle('is-open', open);
    groupToggle.setAttribute('aria-expanded', String(open));
  }
  groupToggle.addEventListener('click', () => setGroup(!group.classList.contains('is-open')));
  group.addEventListener('focusout', (e) => { if (!group.contains(e.relatedTarget)) setGroup(false); });
  group.addEventListener('keydown', (e) => { if (e.key === 'Escape') { setGroup(false); groupToggle.focus(); } });

  const onScroll = () => header.classList.toggle('is-scrolled', window.scrollY > 8);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
}

function renderFooter() {
  const mount = document.getElementById('app-footer');
  if (!mount) return;
  const year = new Date().getFullYear();

  const social = Object.entries(window.AROMA_BRAND.social || {}).filter(([, url]) => url);

  mount.innerHTML = `
    <footer class="site-footer">
      <div class="container">
        <div class="footer-grid">
          <div class="footer-brand">
            <div class="brand">${window.renderBrandMark({ size: 44 })} <span class="brand-text">${window.AROMA_BRAND.name}</span></div>
            <p>Restaurant, bar &amp; lounge, hotel, catering and events in Sapele, Delta State.</p>
            <a href="menu.html" class="btn btn-primary" style="color:#fff;">Order now</a>
            ${social.length ? `<div class="social-row">${social.map(([name, url]) => `<a href="${url}" target="_blank" rel="noopener" aria-label="${window.AROMA_BRAND.name} on ${name}">${AromaIcons.icon(name, { size: 18 })}</a>`).join('')}</div>` : ''}
          </div>
          <div>
            <h4>Explore</h4>
            <ul>
              <li><a href="menu.html">Menu</a></li>
              <li><a href="reservations.html">Reservations</a></li>
              <li><a href="catering.html">Catering &amp; Events</a></li>
              <li><a href="hotel.html">Hotel</a></li>
              <li><a href="gallery.html">Gallery</a></li>
            </ul>
          </div>
          <div>
            <h4>Company</h4>
            <ul>
              <li><a href="about.html">About Us</a></li>
              <li><a href="services.html">Services</a></li>
              <li><a href="reviews.html">Reviews</a></li>
              <li><a href="offers.html">Offers</a></li>
              <li><a href="contact.html">Contact</a></li>
            </ul>
          </div>
          <div class="footer-contact">
            <h4>Visit or call</h4>
            <ul>
              <li>${AromaIcons.icon('mapPin', { size: 18 })}<address>74 Okpe Road, beside Foodland, Sapele, Delta State</address></li>
              <li>${AromaIcons.icon('phone', { size: 18 })}<a href="tel:+2348103980362">+234 810 398 0362</a></li>
              <li>${AromaIcons.icon('clock', { size: 18 })}<span>7:00 AM – 9:30 PM, daily</span></li>
            </ul>
          </div>
        </div>
        <div class="footer-bottom">
          <span>© ${year} Aroma FoodLand. All rights reserved.</span>
          <div class="flex gap-4">
            <a href="privacy-policy.html">Privacy Policy</a>
            <a href="terms.html">Terms</a>
            <a href="refund-policy.html">Refund Policy</a>
            <a href="credits.html">Photo credits</a>
          </div>
        </div>
      </div>
    </footer>`;
}

// --- Newsletter band ---
// There is no dedicated newsletter table/endpoint, so a sign-up is sent
// through the existing contact endpoint with a recognisable subject. It
// lands in Admin → Messages (and the restaurant's inbox) as a real record.
function renderNewsletter() {
  const mount = document.getElementById('app-newsletter');
  if (!mount) return;
  mount.innerHTML = `
    <section class="newsletter" aria-labelledby="newsletter-title">
      <div class="newsletter-rings" aria-hidden="true"></div>
      <div class="container">
        <div class="newsletter-band">
          <img class="newsletter-dish is-left" src="assets/images/plate-soup.webp" alt="" width="900" height="900" loading="lazy" />
          <img class="newsletter-dish is-right" src="assets/images/plate-swallow.webp" alt="" width="900" height="900" loading="lazy" />
          <div class="newsletter-inner reveal">
            <h2 id="newsletter-title">Get Aroma’s deals &amp; treats first</h2>
            <p>New dishes and special offers, straight to your inbox.</p>
            <form data-newsletter-form>
              <div class="newsletter-form">
                <input type="email" name="email" placeholder="Email address" aria-label="Your email address" autocomplete="email" required />
                <button class="btn btn-primary" type="submit">Subscribe</button>
              </div>
              <label class="newsletter-consent"><input type="checkbox" name="consent" required /> I agree to receive emails about deals and updates</label>
            </form>
          </div>
        </div>
      </div>
    </section>`;

  const form = mount.querySelector('[data-newsletter-form]');
  const button = form.querySelector('button');
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    window.AromaUI.withButtonLoading(button, async () => {
      try {
        await window.AromaApi.post('/contact', {
          name: 'Newsletter subscriber',
          email: form.email.value.trim(),
          subject: 'Newsletter subscription',
          message: 'Please add this email address to the Aroma FoodLand newsletter. The subscriber ticked the consent box on the website.',
        });
        window.AromaUI.toast('You’re on the list — thank you!', 'success');
        form.reset();
      } catch (err) {
        window.AromaUI.toast(window.AromaUI.friendlyError(err), 'error');
      }
    })();
  });
}

function applyAuthUI(user) {
  const home = user?.role === 'rider' ? 'rider.html' : 'account.html';
  document.querySelectorAll('[data-auth-slot]').forEach((el) => {
    el.href = user ? home : 'login.html';
    const textEl = el.querySelector('[data-auth-slot-text]');
    const label = user ? `Hi, ${user.full_name?.split(' ')[0] || 'there'}` : 'Sign in';
    if (textEl) textEl.textContent = label;
    else el.textContent = label; // fallback for any slot without the inner span
  });
  document.querySelectorAll('[data-auth-icon]').forEach((el) => { el.href = user ? home : 'login.html'; });
  document.querySelectorAll('[data-require-auth]').forEach((el) => { el.href = user ? el.href : 'login.html'; });
  document.querySelectorAll('[data-staff-only]').forEach((el) => {
    const staff = user && ['staff', 'manager', 'admin', 'super_admin'].includes(user.role);
    el.style.display = staff ? '' : 'none';
  });
  window.AromaCart?.refreshBadge();
}

// --- AI chat widget ---
function getAiSessionId() {
  let id = sessionStorage.getItem('aroma_ai_session');
  if (!id) {
    id = `sess_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    sessionStorage.setItem('aroma_ai_session', id);
  }
  return id;
}

async function initAiWidget() {
  const mount = document.getElementById('app-ai-widget');
  if (!mount) return;

  mount.innerHTML = `
    <button class="ai-launcher" aria-label="Chat with Aroma FoodLand assistant" data-ai-toggle>${AromaIcons.icon('chat', { size: 24 })}</button>
    <div class="ai-panel" role="dialog" aria-label="Aroma FoodLand assistant">
      <div class="ai-panel-header">
        <strong>Aroma Assistant</strong>
        <button class="icon-btn" style="color:inherit" aria-label="Close chat" data-ai-close>${AromaIcons.icon('close', { size: 18 })}</button>
      </div>
      <div class="ai-messages" data-ai-messages></div>
      <form class="ai-input-row" data-ai-form>
        <input type="text" placeholder="Ask about our menu, hours…" aria-label="Message" data-ai-input maxlength="1000" required />
        <button class="btn btn-primary btn-icon" type="submit" aria-label="Send">${AromaIcons.icon('arrowRight', { size: 18 })}</button>
      </form>
    </div>`;

  const panel = mount.querySelector('.ai-panel');
  const messagesEl = mount.querySelector('[data-ai-messages]');
  const form = mount.querySelector('[data-ai-form]');
  const input = mount.querySelector('[data-ai-input]');
  let welcomed = false;

  function addMessage(role, text) {
    const div = document.createElement('div');
    div.className = `ai-msg ai-msg-${role}`;
    div.textContent = text;
    messagesEl.appendChild(div);
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  async function openPanel() {
    panel.classList.add('is-open');
    if (!welcomed) {
      welcomed = true;
      try {
        const { welcome_message } = await window.AromaApi.get('/ai/welcome');
        addMessage('assistant', welcome_message);
      } catch {
        addMessage('assistant', "Hi! I'm the Aroma FoodLand assistant.");
      }
    }
  }

  mount.querySelector('[data-ai-toggle]').addEventListener('click', () => {
    panel.classList.contains('is-open') ? panel.classList.remove('is-open') : openPanel();
  });
  mount.querySelector('[data-ai-close]').addEventListener('click', () => panel.classList.remove('is-open'));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const message = input.value.trim();
    if (!message) return;
    addMessage('user', message);
    input.value = '';
    input.disabled = true;

    const typing = document.createElement('div');
    typing.className = 'ai-typing';
    typing.innerHTML = '<span></span><span></span><span></span>';
    messagesEl.appendChild(typing);
    messagesEl.scrollTop = messagesEl.scrollHeight;

    try {
      const { reply } = await window.AromaApi.post('/ai/chat', { session_id: getAiSessionId(), message });
      typing.remove();
      addMessage('assistant', reply);
    } catch (err) {
      typing.remove();
      addMessage('assistant', window.AromaUI.friendlyError(err));
    } finally {
      input.disabled = false;
      input.focus();
    }
  });
}

document.addEventListener('DOMContentLoaded', async () => {
  renderHeader();
  renderFooter();
  renderNewsletter();
  AromaIcons.hydrateIcons();
  // Must not wait for the auth call below: on a cold API start that can take
  // many seconds, and revealed content would stay hidden for all of it.
  window.AromaMotion?.initReveal();
  window.AromaMotion?.initParallax();

  const aiMount = document.createElement('div');
  aiMount.id = 'app-ai-widget';
  document.body.appendChild(aiMount);
  initAiWidget();

  document.addEventListener('aroma:auth-changed', (e) => applyAuthUI(e.detail.user));
  await window.AromaAuth.init();
});
