window.AdminSections = window.AdminSections || {};
window.AdminSections.riders = {
  async render(panel) {
    const { toast, friendlyError, confirmModal, formModal } = window.AromaUI;
    const { escapeHtml } = window.AromaRender;
    const canManage = ['admin', 'super_admin'].includes(window.AromaAuth.user.role);

    const fields = (r, editing) => `
      <div class="field"><label for="rider-full_name">Full name</label><input id="rider-full_name" name="full_name" value="${escapeHtml(r?.full_name || '')}" minlength="2" required /></div>
      <div class="field"><label for="rider-phone">Phone number</label><input id="rider-phone" name="phone" type="tel" value="${escapeHtml(r?.phone || '')}" placeholder="08031234567" required /></div>
      <div class="field"><label for="rider-email">Email</label><input id="rider-email" name="email" type="email" value="${escapeHtml(r?.email || '')}" autocomplete="off" required /><span class="hint">They sign in with this, and delivery emails go to it.</span></div>
      <div class="field"><label for="rider-password">${editing ? 'New password' : 'Password'}</label><input id="rider-password" name="password" type="text" minlength="8" autocomplete="off" ${editing ? '' : 'required'} /><span class="hint">${editing ? 'Leave empty to keep the current one. ' : ''}At least 8 characters, with a capital letter, a small letter and a number.</span></div>`;

    // Reopens with what was typed if the server refuses it.
    async function edit(rider) {
      let draft = rider;
      for (;;) {
        // eslint-disable-next-line no-await-in-loop
        const data = await formModal({ title: rider ? `Edit ${escapeHtml(rider.full_name)}` : 'Add a rider', fieldsHtml: fields(draft, Boolean(rider)), submitLabel: rider ? 'Save' : 'Create rider' });
        if (!data) return;
        if (!data.password) delete data.password;
        try {
          // eslint-disable-next-line no-await-in-loop
          await (rider ? window.AromaApi.patch(`/riders/${rider.id}`, data) : window.AromaApi.post('/riders', data));
          toast(rider ? 'Rider updated.' : 'Rider created. Give them their email and password to sign in.', 'success', 6000);
          load();
          return;
        } catch (err) {
          toast(escapeHtml(friendlyError(err)), 'error', 6000);
          draft = data;
        }
      }
    }

    async function change(rider, body, message) {
      try { await window.AromaApi.patch(`/riders/${rider.id}`, body); toast(message, 'success'); }
      catch (err) { toast(escapeHtml(friendlyError(err)), 'error'); }
      load();
    }

    async function load() {
      const { riders } = await window.AromaApi.get('/riders');
      panel.innerHTML = `
        <div class="admin-toolbar">
          <span class="text-muted" style="font-size:var(--fs-sm);">Riders sign in on the normal login page and see only their own deliveries.</span>
          ${canManage ? `<button class="btn btn-primary" data-add>${AromaIcons.icon('plus', { size: 16 })} Add rider</button>` : ''}
        </div>
        ${riders.length ? `<table class="admin-table">
          <thead><tr><th>Name</th><th>Phone</th><th>Email</th><th>Availability</th><th>Active deliveries</th><th>Account</th>${canManage ? '<th>Actions</th>' : ''}</tr></thead>
          <tbody>${riders.map((r) => `
            <tr data-rider="${r.id}">
              <td><strong>${escapeHtml(r.full_name)}</strong></td>
              <td>${escapeHtml(r.phone || '—')}</td>
              <td>${escapeHtml(r.email)}</td>
              <td>${r.availability === 'available' ? '<span class="badge badge-success">Available</span>' : '<span class="badge badge-neutral">Not available</span>'}</td>
              <td>${r.active_deliveries}</td>
              <td>${r.is_active ? '<span class="badge badge-success">Active</span>' : '<span class="badge badge-error">Disabled</span>'}</td>
              ${canManage ? `<td style="white-space:nowrap;">
                <button class="btn btn-ghost btn-sm" data-act="edit">Edit</button>
                <button class="btn btn-ghost btn-sm" data-act="availability">${r.availability === 'available' ? 'Set unavailable' : 'Set available'}</button>
                <button class="btn btn-ghost btn-sm" data-act="account">${r.is_active ? 'Disable' : 'Enable'}</button>
              </td>` : ''}
            </tr>`).join('')}</tbody>
        </table>` : `<div class="empty-state">${AromaIcons.icon('truck', { size: 40 })}<h3>No riders yet</h3><p>${canManage ? 'Add your first rider to start sending deliveries.' : 'An admin can add riders here.'}</p></div>`}`;

      panel.querySelector('[data-add]')?.addEventListener('click', () => edit(null));
      panel.querySelectorAll('[data-act]').forEach((btn) => btn.addEventListener('click', async () => {
        const rider = riders.find((r) => r.id === btn.closest('[data-rider]').dataset.rider);
        if (btn.dataset.act === 'edit') { edit(rider); return; }
        if (btn.dataset.act === 'availability') { change(rider, { availability: rider.availability === 'available' ? 'unavailable' : 'available' }, 'Availability updated.'); return; }
        if (rider.is_active) {
          const n = rider.active_deliveries;
          const ok = await confirmModal({
            title: 'Disable this rider?',
            message: `They will be signed out and can't sign in.${n ? ` They still have ${n} active deliver${n === 1 ? 'y' : 'ies'}: give ${n === 1 ? 'it' : 'them'} to another rider in Deliveries.` : ''}`,
            confirmLabel: 'Disable',
            danger: true,
          });
          if (!ok) return;
        }
        change(rider, { is_active: !rider.is_active }, rider.is_active ? 'Rider disabled.' : 'Rider enabled.');
      }));
    }

    await load();
  },
};
