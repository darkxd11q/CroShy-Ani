// İnce Bildirim Tercihleri & Sessiz Saatler (Türkiye saati UTC+3).
const PREF_TOGGLES = [
  { key: 'likes', label: 'Beğeniler', desc: 'Anıların veya yorumların beğenildiğinde' },
  { key: 'comments', label: 'Yorumlar', desc: 'Anılarına yeni yorum yazıldığında' },
  { key: 'replies', label: 'Yanıtlar', desc: 'Yorumlarına yanıt geldiğinde' },
  { key: 'mentions', label: 'Bahsetmeler (@etiket)', desc: 'Bir anıda, yorumda veya fotoğrafta etiketlendiğinde' },
  { key: 'reactions', label: 'Emoji Tepkileri', desc: 'Anılarına tepki verildiğinde' },
  { key: 'follows', label: 'Takipçiler', desc: 'Biri seni takip ettiğinde' },
  { key: 'collabs', label: 'Ortak Gönderiler', desc: 'Ortak gönderi daveti veya onayı geldiğinde' },
  { key: 'story_reactions', label: 'Anlık Tepkileri', desc: 'Anlıklarına tepki geldiğinde' },
  { key: 'quotes', label: 'Anı ile Yanıtlar', desc: 'Anın başka bir anıda alıntılandığında' },
  { key: 'approvals', label: 'Anı Onay / Durum', desc: 'Anın onaylandığında veya durum değişikliğinde' },
];

const PREF_KEYS = PREF_TOGGLES.map((t) => t.key);
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

const DEFAULT_NOTIFICATION_PREFS = {
  likes: true,
  comments: true,
  replies: true,
  mentions: true,
  reactions: true,
  follows: true,
  collabs: true,
  story_reactions: true,
  quotes: true,
  approvals: true,
  quiet_enabled: false,
  quiet_start: '00:00',
  quiet_end: '09:00',
};

function normalizeNotificationPrefs(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = { ...DEFAULT_NOTIFICATION_PREFS };
  for (const key of PREF_KEYS) {
    if (typeof src[key] === 'boolean') out[key] = src[key];
  }
  out.quiet_enabled = Boolean(src.quiet_enabled);
  out.quiet_start = typeof src.quiet_start === 'string' && TIME_RE.test(src.quiet_start.trim())
    ? src.quiet_start.trim()
    : DEFAULT_NOTIFICATION_PREFS.quiet_start;
  out.quiet_end = typeof src.quiet_end === 'string' && TIME_RE.test(src.quiet_end.trim())
    ? src.quiet_end.trim()
    : DEFAULT_NOTIFICATION_PREFS.quiet_end;
  return out;
}

function sanitizeNotificationPrefs(input) {
  if (!input || typeof input !== 'object') {
    return { ok: false, error: 'Geçersiz bildirim tercihi verisi.' };
  }
  const out = { ...DEFAULT_NOTIFICATION_PREFS };
  for (const key of PREF_KEYS) {
    if (Object.prototype.hasOwnProperty.call(input, key)) {
      out[key] = Boolean(input[key]);
    }
  }
  out.quiet_enabled = Boolean(input.quiet_enabled);
  const startRaw = input.quiet_start != null ? String(input.quiet_start).trim() : DEFAULT_NOTIFICATION_PREFS.quiet_start;
  const endRaw = input.quiet_end != null ? String(input.quiet_end).trim() : DEFAULT_NOTIFICATION_PREFS.quiet_end;
  if (!TIME_RE.test(startRaw) || !TIME_RE.test(endRaw)) {
    return { ok: false, error: 'Sessiz saatler SS:DD biçiminde olmalıdır (ör. 00:00 - 09:00).' };
  }
  out.quiet_start = startRaw;
  out.quiet_end = endRaw;
  return { ok: true, prefs: out };
}

function prefKeyForNotification({ type, dedupeKey } = {}) {
  const t = String(type || '').toLowerCase();
  const dk = String(dedupeKey || '').toLowerCase();
  if (t === 'like') return 'likes';
  if (t === 'reply' || (t === 'comment' && dk.startsWith('reply:'))) return 'replies';
  if (t === 'comment') return 'comments';
  if (t === 'mention') return 'mentions';
  if (t === 'reaction') return 'reactions';
  if (t === 'follow') return 'follows';
  if (t === 'collab' || t === 'collab_invite' || t === 'collab_accepted' || dk.startsWith('collab')) return 'collabs';
  if (t === 'story_reaction' || dk.startsWith('sreact:')) return 'story_reactions';
  if (t === 'quote' || dk.startsWith('quote:')) return 'quotes';
  if (t === 'approved' || t === 'rejected' || t === 'removed') return 'approvals';
  return null; // system / award her zaman açık kalır
}

function isNotificationEnabled(prefs, { type, dedupeKey } = {}) {
  const norm = normalizeNotificationPrefs(prefs);
  const key = prefKeyForNotification({ type, dedupeKey });
  if (!key) return true;
  return norm[key] !== false;
}

function parseMinutes(hhmm) {
  const m = String(hhmm || '').match(TIME_RE);
  if (!m) return 0;
  return Number(m[1]) * 60 + Number(m[2]);
}

// Türkiye saati (UTC+3) üzerinden sessiz saat kontrolü.
function isInQuietHours(prefs, nowMs = Date.now()) {
  const norm = normalizeNotificationPrefs(prefs);
  if (!norm.quiet_enabled) return false;
  const startMin = parseMinutes(norm.quiet_start);
  const endMin = parseMinutes(norm.quiet_end);
  if (startMin === endMin) return true;
  const trMinutes = (((Math.floor(nowMs / 60000) + 180) % 1440) + 1440) % 1440;
  if (startMin < endMin) {
    return trMinutes >= startMin && trMinutes < endMin;
  }
  // Gece yarısını aşan aralık (ör. 23:00 -> 08:00)
  return trMinutes >= startMin || trMinutes < endMin;
}

module.exports = {
  PREF_TOGGLES,
  PREF_KEYS,
  DEFAULT_NOTIFICATION_PREFS,
  normalizeNotificationPrefs,
  sanitizeNotificationPrefs,
  prefKeyForNotification,
  isNotificationEnabled,
  isInQuietHours,
};
