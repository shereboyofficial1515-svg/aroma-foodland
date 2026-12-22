const { supabaseAdmin } = require('../config/supabase');

// Customers choose these under My Account > Notification Preferences:
//   email       emails about their orders, reservations and bookings
//   push        updates in the in-app Notifications page
//   promotions  promotional announcements
// Anything not explicitly switched off counts as on, matching the column's
// default and the way the account page shows the switches.
const isOn = (prefs, key) => prefs?.[key] !== false;

// Promotions are delivered in-app, so they need both switches on.
const wantsPromotions = (prefs) => isOn(prefs, 'push') && isOn(prefs, 'promotions');

// If the lookup fails we still send: missing an order update is worse for a
// customer than receiving one they had switched off.
async function userAllows(userId, key) {
  if (!userId) return true; // guests have no account, so no preferences
  const { data, error } = await supabaseAdmin.from('profiles').select('notification_prefs').eq('id', userId).maybeSingle();
  if (error) {
    // eslint-disable-next-line no-console
    console.error('[notificationPrefs] could not read preferences:', error.message);
    return true;
  }
  return isOn(data?.notification_prefs, key);
}

module.exports = { userAllows, wantsPromotions };
