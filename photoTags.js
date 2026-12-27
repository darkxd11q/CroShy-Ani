// Fotoğraf üzerinde kişi etiketleme veri katmanı (memory_photo_tags tablosu).
const crypto = require('crypto');
const supabase = require('./supabaseClient');

const MAX_TAGS_PER_MEDIA = 5;

function isMissingTable(err) {
  return !!(err && (err.code === '42P01' || err.code === 'PGRST205'));
}

function clampPct(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 50;
  return Math.round(Math.min(100, Math.max(0, n)) * 10) / 10;
}

// Görsel başına en fazla 5, aynı görselde aynı kullanıcı tekil.
function sanitizeTags(rawTags) {
  if (!Array.isArray(rawTags)) return [];
  const counts = new Map(); // mediaIndex -> count
  const seen = new Set(); // `${mediaIndex}:${key}`
  const out = [];
  for (const t of rawTags) {
    if (!t || typeof t !== 'object') continue;
    const mediaIndex = Math.min(2, Math.max(0, Math.floor(Number(t.mediaIndex != null ? t.mediaIndex : t.media_index) || 0)));
    const rawUser = String(t.username || '').trim().replace(/^@+/, '');
    const taggedUserId = String(t.taggedUserId || t.tagged_user_id || '').trim();
    const key = (taggedUserId || rawUser.toLowerCase());
    if (!key) continue;
    const dedupeKey = `${mediaIndex}:${key}`;
    if (seen.has(dedupeKey)) continue;
    const c = counts.get(mediaIndex) || 0;
    if (c >= MAX_TAGS_PER_MEDIA) continue;
    seen.add(dedupeKey);
    counts.set(mediaIndex, c + 1);
    out.push({
      mediaIndex,
      username: rawUser || undefined,
      taggedUserId: taggedUserId || undefined,
      xPct: clampPct(t.xPct != null ? t.xPct : t.x_pct),
      yPct: clampPct(t.yPct != null ? t.yPct : t.y_pct),
    });
  }
  return out;
}

function fromRow(r) {
  return {
    id: r.id,
    memoryId: r.memory_id,
    mediaIndex: Number(r.media_index || 0),
    taggedUserId: r.tagged_user_id,
    xPct: Number(r.x_pct),
    yPct: Number(r.y_pct),
    createdAt: Number(r.created_at),
  };
}

async function listForMemory(memoryId) {
  if (!memoryId) return [];
  try {
    const { data, error } = await supabase
      .from('memory_photo_tags')
      .select('id, memory_id, media_index, tagged_user_id, x_pct, y_pct, created_at')
      .eq('memory_id', memoryId)
      .order('media_index', { ascending: true })
      .order('created_at', { ascending: true });
    if (error) {
      if (isMissingTable(error)) return [];
      throw error;
    }
    return (data || []).map(fromRow);
  } catch {
    return [];
  }
}

async function replaceForMemory(memoryId, rows) {
  if (!memoryId) return;
  try {
    const { error: delErr } = await supabase.from('memory_photo_tags').delete().eq('memory_id', memoryId);
    if (delErr) {
      if (isMissingTable(delErr)) return;
      throw delErr;
    }
    if (!Array.isArray(rows) || rows.length === 0) return;
    const now = Date.now();
    const clean = rows.map((r) => ({
      id: r.id || crypto.randomUUID(),
      memory_id: memoryId,
      media_index: Math.min(2, Math.max(0, Math.floor(Number(r.mediaIndex) || 0))),
      tagged_user_id: r.taggedUserId,
      x_pct: clampPct(r.xPct),
      y_pct: clampPct(r.yPct),
      created_at: r.createdAt || now,
    }));
    const { error: insErr } = await supabase.from('memory_photo_tags').insert(clean);
    if (insErr && !isMissingTable(insErr)) throw insErr;
  } catch (e) {
    if (!isMissingTable(e)) throw e;
  }
}

async function deleteForMemory(memoryId) {
  if (!memoryId) return;
  try {
    const { error } = await supabase.from('memory_photo_tags').delete().eq('memory_id', memoryId);
    if (error && !isMissingTable(error)) throw error;
  } catch {}
}

module.exports = {
  MAX_TAGS_PER_MEDIA,
  clampPct,
  sanitizeTags,
  listForMemory,
  replaceForMemory,
  deleteForMemory,
};
