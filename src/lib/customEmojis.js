// Özel Topluluk Emojileri (:shortcode:) — önbellekli Supabase mağazası ve sıkı doğrulama.
const supabase = require('../../supabaseClient');

const SHORTCODE_RE = /^[a-z0-9_]{2,24}$/;
const SAFE_EMOJI_URL_RE = /^https:\/\/res\.cloudinary\.com\/[A-Za-z0-9_-]+\/image\/upload\/[^\s"'<>]+$/;
const CUSTOM_REACTION_RE = /^:([a-z0-9_]{2,24}):$/;
const CACHE_TTL_MS = 60 * 1000;

let cachedList = [];
let cachedMap = new Map();
let cacheAt = 0;

function isSchemaMissingError(err) {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '');
  return (
    code === '42P01' ||
    code === '42703' ||
    code === 'PGRST204' ||
    code === 'PGRST205' ||
    /does not exist|Could not find the/i.test(msg)
  );
}

function normalizeShortcode(raw) {
  return String(raw == null ? '' : raw)
    .trim()
    .replace(/^:+|:+$/g, '')
    .toLowerCase();
}

function validateShortcode(raw) {
  const code = normalizeShortcode(raw);
  if (!SHORTCODE_RE.test(code)) {
    return { ok: false, error: 'Emoji kısayolu 2–24 karakter arasında yalnızca küçük harf, rakam ve alt çizgi (_) içerebilir.' };
  }
  return { ok: true, shortcode: code };
}

function validateEmojiUrl(raw, { cloudName = '' } = {}) {
  const url = String(raw == null ? '' : raw).trim();
  if (!SAFE_EMOJI_URL_RE.test(url)) {
    return { ok: false, error: 'Emoji görseli yalnızca güvenli Cloudinary bağlantısı olabilir.' };
  }
  if (cloudName && !url.startsWith(`https://res.cloudinary.com/${cloudName}/`)) {
    return { ok: false, error: 'Emoji görseli yalnızca site depolamasından yüklenebilir.' };
  }
  return { ok: true, imageUrl: url };
}

function setCache(list) {
  cachedList = Array.isArray(list) ? list : [];
  cachedMap = new Map(cachedList.map((e) => [e.shortcode, e]));
  cacheAt = Date.now();
}

function clearCache() {
  cacheAt = 0;
}

function getCachedEmojis() {
  return cachedList;
}

function getCachedEmojiMap() {
  return cachedMap;
}

async function listEmojis({ force = false } = {}) {
  if (!force && cacheAt > 0 && Date.now() - cacheAt < CACHE_TTL_MS) {
    return cachedList;
  }
  const { data, error } = await supabase
    .from('custom_emojis')
    .select('id, shortcode, image_url, public_id, created_by, created_at')
    .order('created_at', { ascending: false });
  if (error) {
    if (isSchemaMissingError(error)) {
      setCache([]);
      return [];
    }
    throw error;
  }
  const rows = (data || []).map((r) => ({
    id: r.id,
    shortcode: r.shortcode,
    imageUrl: r.image_url,
    publicId: r.public_id || '',
    createdBy: r.created_by || '',
    createdAt: Number(r.created_at) || 0,
  }));
  setCache(rows);
  return rows;
}

async function addEmoji({ shortcode, imageUrl, publicId = '', createdBy = '' }, { cloudName = '' } = {}) {
  const sc = validateShortcode(shortcode);
  if (!sc.ok) return { ok: false, status: 400, error: sc.error };
  const ur = validateEmojiUrl(imageUrl, { cloudName });
  if (!ur.ok) return { ok: false, status: 400, error: ur.error };

  const cleanPubId = String(publicId || '').replace(/[^A-Za-z0-9_/\-.]/g, '').slice(0, 200);
  const { data, error } = await supabase
    .from('custom_emojis')
    .insert({
      shortcode: sc.shortcode,
      image_url: ur.imageUrl,
      public_id: cleanPubId,
      created_by: String(createdBy || '').slice(0, 60),
      created_at: Date.now(),
    })
    .select('id, shortcode, image_url, public_id, created_by, created_at')
    .single();
  if (error) {
    if (error.code === '23505') return { ok: false, status: 409, error: `:${sc.shortcode}: kısayolu zaten kayıtlı.` };
    if (isSchemaMissingError(error)) return { ok: false, status: 503, error: 'Özel emoji tablosu bulunamadı (027 migration gerekir).' };
    throw error;
  }
  const emoji = {
    id: data.id,
    shortcode: data.shortcode,
    imageUrl: data.image_url,
    publicId: data.public_id || '',
    createdBy: data.created_by || '',
    createdAt: Number(data.created_at) || 0,
  };
  setCache([emoji, ...cachedList.filter((e) => e.shortcode !== emoji.shortcode)]);
  return { ok: true, emoji };
}

async function deleteEmoji(id) {
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) return { ok: false, status: 400, error: 'Geçersiz emoji kaydı.' };
  const { data, error } = await supabase
    .from('custom_emojis')
    .delete()
    .eq('id', numId)
    .select('id, shortcode, public_id')
    .maybeSingle();
  if (error) {
    if (isSchemaMissingError(error)) return { ok: false, status: 503, error: 'Özel emoji tablosu bulunamadı.' };
    throw error;
  }
  if (!data) return { ok: false, status: 404, error: 'Emoji bulunamadı.' };
  setCache(cachedList.filter((e) => e.id !== numId));
  return { ok: true, deleted: { id: data.id, shortcode: data.shortcode, publicId: data.public_id || '' } };
}

function parseCustomReactionToken(raw) {
  const m = String(raw || '').match(CUSTOM_REACTION_RE);
  return m ? m[1] : null;
}

async function isValidCustomReaction(raw) {
  const code = parseCustomReactionToken(raw);
  if (!code) return null;
  if (cachedMap.has(code)) return cachedMap.get(code);
  try {
    await listEmojis();
  } catch {
    return null;
  }
  return cachedMap.get(code) || null;
}

module.exports = {
  SHORTCODE_RE,
  CUSTOM_REACTION_RE,
  normalizeShortcode,
  validateShortcode,
  validateEmojiUrl,
  listEmojis,
  addEmoji,
  deleteEmoji,
  getCachedEmojis,
  getCachedEmojiMap,
  setCacheForTests: setCache,
  clearCache,
  parseCustomReactionToken,
  isValidCustomReaction,
};
