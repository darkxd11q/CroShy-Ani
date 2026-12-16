// Bildirim göndermek ASLA asıl işlemi bozmamalı ve yanıtı bloklamamalıdır:
// hatalar yutulur (sadece günlüğe yazılır), arka planda çalışır.
const notifications = require('../notifications');
const push = require('./push');

async function notify(userId, { type, text, link, dedupeKey }) {
  try {
    if (!userId) return;
    const created = await notifications.create({ userId, type, text, link, dedupeKey });
    // Yeni bir bildirimse kullanıcının kayıtlı cihazlarına da (telefon/tarayıcı) gönder
    if (created !== false) {
      push.sendToUser(userId, { type, text, link }).catch((e) => {
        console.error('Push arka plan hatası:', e && e.message ? e.message : e);
      });
    }
  } catch (e) {
    console.error('Bildirim oluşturulamadı:', e && e.message ? e.message : e);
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
