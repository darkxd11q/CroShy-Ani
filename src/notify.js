// Bildirim göndermek ASLA asıl işlemi bozmamalı ve yanıtı bloklamamalıdır:
// hatalar yutulur (sadece günlüğe yazılır), arka planda çalışır.
const notifications = require('../notifications');
const users = require('../users');
const push = require('./push');
const { isNotificationEnabled, DEFAULT_NOTIFICATION_PREFS } = require('./lib/notificationPrefs');

async function loadUserPrefs(userId) {
  try {
    const u = await users.findUserById(userId);
    return (u && u.notificationPrefs) || DEFAULT_NOTIFICATION_PREFS;
  } catch {
    return DEFAULT_NOTIFICATION_PREFS;
  }
}

async function notify(userId, { type, text, link, dedupeKey, prefs, now } = {}) {
  try {
    if (!userId) return false;
    const effectivePrefs = prefs || (await loadUserPrefs(userId));
    if (!isNotificationEnabled(effectivePrefs, { type, dedupeKey })) {
      return false;
    }
    const created = await notifications.create({ userId, type, text, link, dedupeKey });
    // Yeni bir bildirimse kullanıcının kayıtlı cihazlarına da (telefon/tarayıcı) gönder
    // (Sessiz saatler içindeyse push.sendToUser sessizce atlar; çan bildirimi yine düşer)
    if (created !== false) {
      push.sendToUser(userId, { type, text, link, dedupeKey, prefs: effectivePrefs, now }).catch((e) => {
        console.error('Push arka plan hatası:', e && e.message ? e.message : e);
      });
    }
    return created;
  } catch (e) {
    console.error('Bildirim oluşturulamadı:', e && e.message ? e.message : e);
    return false;
  }
}

// Yanıtı bloklamadan bildirim (veya bildirim üreten async işi) arka planda ateşler.
function notifyAsync(userId, payload) {
  if (!userId) return;
  Promise.resolve()
    .then(() => notify(userId, payload))
    .catch((e) => console.error('Arka plan bildirim hatası:', e && e.message ? e.message : e));
}

function runInBackground(label, fn) {
  Promise.resolve()
    .then(fn)
    .catch((e) => console.error(`Arka plan hatası (${label}):`, e && e.message ? e.message : e));
}

module.exports = { notify, notifyAsync, runInBackground };
