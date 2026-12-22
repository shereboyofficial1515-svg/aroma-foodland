// Aroma FoodLand — services page. Content is managed at Admin -> Services.
document.addEventListener('DOMContentLoaded', async () => {
  const { serviceTileHtml } = window.AromaRender;
  const { emptyState, friendlyError } = window.AromaUI;
  const gridEl = document.getElementById('services-grid');

  gridEl.innerHTML = `<div class="skeleton" style="height:240px; border-radius:var(--radius-lg);"></div>`.repeat(6);
  try {
    const { services } = await window.AromaApi.get('/services');
    gridEl.innerHTML = services.length
      ? services.map(serviceTileHtml).join('')
      : emptyState({ icon: 'party', title: 'No services listed yet', message: 'Call us to ask about catering, events and hotel stays.' });
    window.AromaMotion?.initReveal(gridEl);
  } catch (err) {
    gridEl.innerHTML = emptyState({ icon: 'alertCircle', title: 'Could not load services', message: friendlyError(err) });
  }
});
