// Sitedeki anlık aktif ziyaretçileri (giriş yapmış üye / misafir ayrımıyla)
// veritabanını hiç yormadan bellekte takip eder.
const crypto = require('crypto');

const ACTIVE_WINDOW_MS = 90 * 1000; // Son 90 saniye içinde etkileşim/sayfa/kalp atışı gönderenler
const PRESENCE_WINDOW_MS = 5 * 60 * 1000; // Canlı "Şu An Aktif" şeridi için son 5 dk
const MAX_ENTRIES = 5000;
const STATIC_SKIP_RE = /\.(css|js|png|jpe?g|gif|svg|ico|webp|woff2?|map|txt|webmanifest)$/i;

const visitors = new Map();
const loggedInPresence = new Map();

function guestIdFor(req) {
  const ip = String((req && req.ip) || (req && req.socket && req.socket.remoteAddress) || '0.0.0.0');
  const ua = String((req && req.headers && req.headers['user-agent']) || '').slice(0, 120);
  const salt = process.env.IP_SALT || 'croshy-live';
  return crypto.createHash('sha256').update(ip + '|' + ua + '|' + salt).digest('hex').slice(0, 20);
}

function pruneExpired(now = Date.now()) {
  const cutoff = now - ACTIVE_WINDOW_MS;
  for (const [key, entry] of visitors) {
    if (entry.lastSeen < cutoff) visitors.delete(key);
  }
  const pCutoff = now - PRESENCE_WINDOW_MS;
  for (const [uid, entry] of loggedInPresence) {
    if (entry.lastSeen < pCutoff) loggedInPresence.delete(uid);
  }
}

function touchVisitor(req, now = Date.now()) {
  if (!req) return;
  const p = String(req.path || req.url || '');
  if (!p || p.startsWith('/cdn/') || STATIC_SKIP_RE.test(p)) return;
  // Admin panelinin kendi yoklama (polling) istekleri ziyaretçi sayısını yapay şişirmesin
  if (p.startsWith('/admin') || p.startsWith('/api/admin')) return;

  const s = req.session;
  const gKey = 'g:' + guestIdFor(req);

  if (s && s.userId) {
    // Aynı tarayıcı misafirken giriş yaptıysa eski misafir kaydını düşür (çift sayılmasın)
    visitors.delete(gKey);
    const uid = String(s.userId);
    const uname = String(s.username || 'üye');
    const key = 'u:' + uid;
    visitors.set(key, {
      key,
      isLoggedIn: true,
      userId: uid,
      username: uname,
      lastSeen: now,
    });
    loggedInPresence.set(uid, { userId: uid, username: uname, lastSeen: now });
    if (loggedInPresence.size > MAX_ENTRIES) {
      pruneExpired(now);
      if (loggedInPresence.size > MAX_ENTRIES) {
        const oldest = loggedInPresence.keys().next().value;
        if (oldest) loggedInPresence.delete(oldest);
      }
    }
  } else {
    visitors.set(gKey, {
      key: gKey,
      isLoggedIn: false,
      userId: null,
      username: null,
      lastSeen: now,
    });
  }

  if (visitors.size > MAX_ENTRIES) {
    pruneExpired(now);
    if (visitors.size > MAX_ENTRIES) {
      const oldestKey = visitors.keys().next().value;
      if (oldestKey) visitors.delete(oldestKey);
    }
  }
}

function getActiveSummary(now = Date.now()) {
  pruneExpired(now);
  let loggedInCount = 0;
  let guestCount = 0;
  const users = [];

  for (const entry of visitors.values()) {
    if (entry.isLoggedIn && entry.username) {
      loggedInCount++;
      users.push({ username: entry.username, lastSeen: entry.lastSeen });
    } else {
      guestCount++;
    }
  }

  users.sort((a, b) => b.lastSeen - a.lastSeen || a.username.localeCompare(b.username, 'tr'));

  return {
    total: loggedInCount + guestCount,
    loggedInCount,
    guestCount,
    windowSec: Math.round(ACTIVE_WINDOW_MS / 1000),
    updatedAt: now,
    users,
  };
}

function getRecentLoggedInUsers(now = Date.now(), windowMs = PRESENCE_WINDOW_MS) {
  pruneExpired(now);
  const cutoff = now - windowMs;
  const list = [];
  for (const entry of loggedInPresence.values()) {
    if (entry.lastSeen >= cutoff) list.push({ ...entry });
  }
  list.sort((a, b) => b.lastSeen - a.lastSeen || a.username.localeCompare(b.username, 'tr'));
  return list;
}

function _resetForTests() {
  visitors.clear();
  loggedInPresence.clear();
}

const cleanupTimer = setInterval(() => pruneExpired(Date.now()), 30 * 1000);
if (cleanupTimer && typeof cleanupTimer.unref === 'function') cleanupTimer.unref();

module.exports = {
  ACTIVE_WINDOW_MS,
  PRESENCE_WINDOW_MS,
  touchVisitor,
  getActiveSummary,
  getRecentLoggedInUsers,
  pruneExpired,
  _resetForTests,
};
