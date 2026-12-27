// Bellek içi hafif "yorum yazılıyor…" durum deposu (TTL ~6 sn; DB/Redis şişirmez).
const DEFAULT_TTL_MS = 6000;

function createTypingStore({ ttlMs = DEFAULT_TTL_MS } = {}) {
  const rooms = new Map(); // itemId -> Map<userId, { username, expiresAt }>

  function prune(now = Date.now()) {
    for (const [itemId, users] of rooms) {
      for (const [uid, rec] of users) {
        if (rec.expiresAt <= now) users.delete(uid);
      }
      if (users.size === 0) rooms.delete(itemId);
    }
  }

  const timer = setInterval(() => prune(Date.now()), 15 * 1000);
  if (timer.unref) timer.unref();

  function markTyping(itemId, userId, username, active = true, now = Date.now()) {
    const key = String(itemId || '');
    const uid = String(userId || '');
    if (!key || !uid) return;
    if (!active) {
      clearTyping(key, uid);
      return;
    }
    let users = rooms.get(key);
    if (!users) {
      if (rooms.size > 500) prune(now);
      users = new Map();
      rooms.set(key, users);
    }
    users.set(uid, {
      username: String(username || '').slice(0, 30),
      expiresAt: now + ttlMs,
    });
  }

  function clearTyping(itemId, userId) {
    const key = String(itemId || '');
    const uid = String(userId || '');
    const users = rooms.get(key);
    if (!users) return;
    users.delete(uid);
    if (users.size === 0) rooms.delete(key);
  }

  function getTyping(itemId, { excludeUserId = null, blockedIds = null, now = Date.now() } = {}) {
    const key = String(itemId || '');
    const users = rooms.get(key);
    if (!users) return [];
    const out = [];
    for (const [uid, rec] of users) {
      if (rec.expiresAt <= now) {
        users.delete(uid);
        continue;
      }
      if (excludeUserId && String(excludeUserId) === uid) continue;
      if (blockedIds && typeof blockedIds.has === 'function' && blockedIds.has(uid)) continue;
      if (rec.username) out.push(rec.username);
    }
    if (users.size === 0) rooms.delete(key);
    return out;
  }

  return { markTyping, clearTyping, getTyping, prune, ttlMs };
}

const defaultStore = createTypingStore();
module.exports = { createTypingStore, ...defaultStore };
