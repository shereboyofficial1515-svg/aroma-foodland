// Aroma FoodLand — motion layer. Everything here is decorative: if this file
// fails to load, or the visitor prefers reduced motion, the page is simply
// static and fully visible (CSS only hides .reveal under html.motion-ok).
//
//   .reveal                      fades/slides in once when scrolled into view
//   [data-parallax="0.12"]       drifts at a fraction of scroll speed
//   [data-pointer="18"]          follows the cursor by up to N px (fine pointers)
//
// No animation library: this is a no-build vanilla site, and IntersectionObserver
// plus CSS transitions covers it without shipping one.

const AromaMotion = (() => {
  const allowed = 'IntersectionObserver' in window
    && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (allowed) document.documentElement.classList.add('motion-ok');

  let observer = null;

  // Safe to call repeatedly — run it again after injecting API-driven markup.
  function initReveal(root = document) {
    if (!allowed) return;
    observer = observer || new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    root.querySelectorAll('.reveal:not(.is-visible)').forEach((el) => observer.observe(el));
  }

  function initParallax() {
    if (!allowed) return;
    const items = [...document.querySelectorAll('[data-parallax], [data-pointer]')].map((el) => ({
      el,
      scroll: Number(el.dataset.parallax) || 0,
      pointer: Number(el.dataset.pointer) || 0,
      near: true,
    }));
    if (!items.length) return;

    // Only touch elements that are on (or near) screen.
    const visibility = new IntersectionObserver((entries) => {
      entries.forEach((e) => { items.find((i) => i.el === e.target).near = e.isIntersecting; });
      schedule();
    }, { rootMargin: '25% 0px' });

    let mx = 0;
    let my = 0;
    let queued = false;

    function paint() {
      queued = false;
      const mid = window.innerHeight / 2;
      const visible = items.filter((i) => i.near);
      // Measure the (untransformed) parent first, then write, to avoid layout thrash.
      const offsets = visible.map((i) => {
        const box = i.el.parentElement.getBoundingClientRect();
        return box.top + box.height / 2 - mid;
      });
      visible.forEach((i, n) => {
        const x = mx * i.pointer;
        const y = offsets[n] * -i.scroll + my * i.pointer;
        i.el.style.setProperty('--px', `${x.toFixed(1)}px`);
        i.el.style.setProperty('--py', `${y.toFixed(1)}px`);
      });
    }
    function schedule() {
      if (queued) return;
      queued = true;
      requestAnimationFrame(paint);
    }

    items.forEach((i) => visibility.observe(i.el));
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    if (window.matchMedia('(pointer: fine)').matches) {
      window.addEventListener('pointermove', (e) => {
        mx = (e.clientX / window.innerWidth - 0.5) * 2;
        my = (e.clientY / window.innerHeight - 0.5) * 2;
        schedule();
      }, { passive: true });
    }
  }

  return { allowed, initReveal, initParallax };
})();

window.AromaMotion = AromaMotion;
