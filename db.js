const supabase = require('./supabaseClient');
const { fetchAll } = require('./pager');

function clampPct(v, fallback = 50) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.min(100, Math.max(0, n)) * 10) / 10;
}

function cleanAltText(v) {
  return String(v == null ? '' : v).trim().slice(0, 150);
}

function cleanSpoilerLabel(v) {
  return String(v == null ? '' : v).replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, 40);
}

const SAFE_THUMB_URL_RE = /^https:\/\/res\.cloudinary\.com\/[A-Za-z0-9_-]+\/image\/upload\/[^\s"'<>]+$/;

function cleanThumbnailUrl(v) {
  const s = String(v == null ? '' : v).trim();
  return SAFE_THUMB_URL_RE.test(s) ? s : '';
}

function cleanDisplayMode(mode, mediaItems) {
  if (
    mode === 'compare' &&
    Array.isArray(mediaItems) &&
    mediaItems.length === 2 &&
    mediaItems.every((m) => m && m.type === 'image')
  ) {
    return 'compare';
  }
  return 'carousel';
}

function cleanCompareLabels(raw) {
  if (!Array.isArray(raw)) return [];
  const a = String(raw[0] == null ? '' : raw[0]).replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, 24);
  const b = String(raw[1] == null ? '' : raw[1]).replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, 24);
  if (!a && !b) return [];
  return [a || 'Önce', b || 'Sonra'];
}

function isPublishedNow(item, now = Date.now()) {
  if (!item || !item.scheduledAt) return true;
  return Number(item.scheduledAt) <= now;
}

function isArchived(item) {
  return !!(item && item.archivedAt);
}

function isPubliclyVisible(item, now = Date.now()) {
  return !!(item && item.status === 'approved' && !item.deletedAt && isPublishedNow(item, now) && !isArchived(item));
}

function normalizeMediaItems(row) {
  const arr = Array.isArray(row.media_items) ? row.media_items : Array.isArray(row.mediaItems) ? row.mediaItems : [];
  const rootFx = clampPct(row.focal_x != null ? row.focal_x : row.focalX, 50);
  const rootFy = clampPct(row.focal_y != null ? row.focal_y : row.focalY, 50);
  const rootAlt = cleanAltText(row.alt_text != null ? row.alt_text : row.altText);
  const rootThumb = cleanThumbnailUrl(row.thumbnail_url != null ? row.thumbnail_url : row.thumbnailUrl);
  const rootThumbPid = rootThumb ? String(row.thumbnail_public_id || row.thumbnailPublicId || '').slice(0, 200) : '';
  const clean = arr
    .filter((m) => m && typeof m.url === 'string' && (m.type === 'image' || m.type === 'video'))
    .slice(0, 3)
    .map((m, idx) => {
      const mThumb = m.type === 'video' ? cleanThumbnailUrl(m.thumbnailUrl != null ? m.thumbnailUrl : (m.thumbnail_url != null ? m.thumbnail_url : rootThumb)) : '';
      return {
        url: m.url,
        publicId: m.publicId || m.public_id || '',
        type: m.type,
        focalX: clampPct(m.focalX != null ? m.focalX : m.focal_x, idx === 0 ? rootFx : 50),
        focalY: clampPct(m.focalY != null ? m.focalY : m.focal_y, idx === 0 ? rootFy : 50),
        altText: cleanAltText(m.altText != null ? m.altText : (m.alt_text != null ? m.alt_text : (idx === 0 ? rootAlt : ''))),
        ...(mThumb ? { thumbnailUrl: mThumb, thumbnailPublicId: String(m.thumbnailPublicId || m.thumbnail_public_id || rootThumbPid || '').slice(0, 200) } : {}),
      };
    });
  if (clean.length > 0) return clean;
  if (row.url && (row.type === 'image' || row.type === 'video')) {
    return [{
      url: row.url,
      publicId: row.public_id || row.publicId || '',
      type: row.type,
      focalX: rootFx,
      focalY: rootFy,
      altText: rootAlt,
      ...(row.type === 'video' && rootThumb ? { thumbnailUrl: rootThumb, thumbnailPublicId: rootThumbPid } : {}),
    }];
  }
  return [];
}

function fromRow(row) {
  const mediaItems = normalizeMediaItems(row);
  const scheduledRaw = row.scheduled_at != null ? Number(row.scheduled_at) : null;
  const videoSlide = mediaItems.find((m) => m.type === 'video' && m.thumbnailUrl);
  const thumbnailUrl = cleanThumbnailUrl(row.thumbnail_url) || (videoSlide ? videoSlide.thumbnailUrl : '') || null;
  const thumbnailPublicId = thumbnailUrl ? String(row.thumbnail_public_id || (videoSlide && videoSlide.thumbnailPublicId) || '').slice(0, 200) : '';
  const displayMode = cleanDisplayMode(row.display_mode, mediaItems);
  const compareLabels = displayMode === 'compare' ? cleanCompareLabels(row.compare_labels) : [];
  return {
    id: row.id,
    url: row.url,
    publicId: row.public_id,
    type: row.type,
    mediaItems,
    thumbnailUrl,
    thumbnailPublicId,
    isSpoiler: !!row.is_spoiler,
    spoilerLabel: cleanSpoilerLabel(row.spoiler_label),
    displayMode,
    compareLabels,
    quotedMemoryId: row.quoted_memory_id || null,
    focalX: row.focal_x != null ? clampPct(row.focal_x, 50) : (mediaItems[0] ? mediaItems[0].focalX : 50),
    focalY: row.focal_y != null ? clampPct(row.focal_y, 50) : (mediaItems[0] ? mediaItems[0].focalY : 50),
    altText: row.alt_text != null ? cleanAltText(row.alt_text) : (mediaItems[0] ? mediaItems[0].altText : ''),
    scheduledAt: Number.isFinite(scheduledRaw) && scheduledRaw > 0 ? scheduledRaw : null,
    uploaderName: row.uploader_name,
    userId: row.user_id,
    ip: row.ip,
    caption: row.caption,
    status: row.status,
    createdAt: row.created_at,
    deletedAt: row.deleted_at || null,
    archivedAt: row.archived_at ? (typeof row.archived_at === 'number' ? row.archived_at : Date.parse(row.archived_at) || null) : null,
    rejectReason: row.reject_reason || null,
    tags: Array.isArray(row.tags) ? row.tags : [],
    collaboratorId: row.collaborator_id || null,
    collabStatus: row.collab_status || null,
    commentsDisabled: !!row.comments_disabled,
    shareCount: Number(row.share_count || 0),
    mediaHash: row.media_hash || null,
    modFlags: Array.isArray(row.mod_flags) ? row.mod_flags : [],
  };
}

function toRow(item) {
  const mediaItems = Array.isArray(item.mediaItems) && item.mediaItems.length > 0
    ? item.mediaItems.slice(0, 3).map((m) => {
        const mThumb = m.type === 'video' ? cleanThumbnailUrl(m.thumbnailUrl) : '';
        return {
          url: m.url,
          publicId: m.publicId || '',
          type: m.type,
          focalX: clampPct(m.focalX, 50),
          focalY: clampPct(m.focalY, 50),
          altText: cleanAltText(m.altText),
          ...(mThumb ? { thumbnailUrl: mThumb, thumbnailPublicId: String(m.thumbnailPublicId || '').slice(0, 200) } : {}),
        };
      })
    : [];
  const thumbnailUrl = cleanThumbnailUrl(item.thumbnailUrl) || (mediaItems.find((m) => m.thumbnailUrl)?.thumbnailUrl || '');
  const thumbnailPublicId = thumbnailUrl ? String(item.thumbnailPublicId || mediaItems.find((m) => m.thumbnailPublicId)?.thumbnailPublicId || '').slice(0, 200) : '';
  const displayMode = cleanDisplayMode(item.displayMode, mediaItems);
  const compareLabels = displayMode === 'compare' ? cleanCompareLabels(item.compareLabels) : [];
  const row = {
    id: item.id,
    url: item.url,
    public_id: item.publicId,
    type: item.type,
    uploader_name: item.uploaderName,
    user_id: item.userId,
    ip: item.ip,
    caption: item.caption,
    status: item.status,
    created_at: item.createdAt,
    tags: item.tags || [],
    focal_x: clampPct(item.focalX, 50),
    focal_y: clampPct(item.focalY, 50),
    alt_text: cleanAltText(item.altText),
    is_spoiler: !!item.isSpoiler,
    spoiler_label: cleanSpoilerLabel(item.spoilerLabel),
    display_mode: displayMode,
    compare_labels: compareLabels,
  };
  if (thumbnailUrl) {
    row.thumbnail_url = thumbnailUrl;
    if (thumbnailPublicId) row.thumbnail_public_id = thumbnailPublicId;
  }
  if (item.scheduledAt && Number.isFinite(Number(item.scheduledAt))) {
    row.scheduled_at = Number(item.scheduledAt);
  }
  if (item.quotedMemoryId && typeof item.quotedMemoryId === 'string') {
    row.quoted_memory_id = item.quotedMemoryId.slice(0, 64);
  }
  if (item.mediaHash && typeof item.mediaHash === 'string') {
    row.media_hash = item.mediaHash.trim().toLowerCase().slice(0, 32);
  }
  if (Array.isArray(item.modFlags) && item.modFlags.length > 0) {
    row.mod_flags = item.modFlags.slice(0, 10);
  }
  if (mediaItems.length > 0) row.media_items = mediaItems;
  if (item.collaboratorId) {
    row.collaborator_id = item.collaboratorId;
    row.collab_status = item.collabStatus || 'pending';
  }
  return row;
}

// Aşağıdaki tüm "normal" sorgular (pending/approved/tek öğe/kullanıcının
// öğeleri) yumuşak silinmiş (deleted_at dolu) öğeleri hariç tutar — silinen
// bir şey, kalıcı temizlik süresi dolana kadar hiçbir listede görünmez,
// sadece admin'in "Son Silinenler" ekranında geri alınabilir durumda kalır.

const PUBLIC_ITEM_COLS = 'id, url, public_id, type, media_items, thumbnail_url, thumbnail_public_id, is_spoiler, spoiler_label, display_mode, compare_labels, quoted_memory_id, media_hash, uploader_name, user_id, caption, status, created_at, archived_at, tags, collaborator_id, collab_status, comments_disabled, share_count, focal_x, focal_y, alt_text, scheduled_at';
const ADMIN_ITEM_COLS = 'id, url, public_id, type, media_items, thumbnail_url, thumbnail_public_id, is_spoiler, spoiler_label, display_mode, compare_labels, quoted_memory_id, media_hash, mod_flags, uploader_name, user_id, ip, caption, status, created_at, deleted_at, archived_at, reject_reason, tags, collaborator_id, collab_status, comments_disabled, share_count, focal_x, focal_y, alt_text, scheduled_at';

function isMissingColErr(err) {
  return !!(err && (err.code === '42703' || err.code === 'PGRST204'));
}

async function fetchItemsCols(cols, apply) {
  try {
    return await fetchAll(supabase, 'items', cols, apply);
  } catch (e) {
    if (isMissingColErr(e)) return fetchAll(supabase, 'items', '*', apply);
    throw e;
  }
}

async function getPendingItems() {
  const rows = await fetchItemsCols(ADMIN_ITEM_COLS, (q) => q.eq('status', 'pending').is('deleted_at', null).order('created_at', { ascending: true }).order('id'));
  return rows.map(fromRow);
}

async function getApprovedItems() {
  const rows = await fetchItemsCols(PUBLIC_ITEM_COLS, (q) => q.eq('status', 'approved').is('deleted_at', null).order('created_at', { ascending: true }).order('id'));
  return rows.map(fromRow);
}

// Admin paneli için sayfalı + aranabilir onaylı anı listesi (hepsini çekmez)
async function listApprovedPage({ offset = 0, limit = 40, q = '' } = {}) {
  const run = async (cols) => {
    let query = supabase.from('items').select(cols, { count: 'exact' }).eq('status', 'approved').is('deleted_at', null);
    const term = String(q || '').trim().replace(/[%,()*\\]/g, '').slice(0, 40);
    if (term) query = query.or(`uploader_name.ilike.%${term}%,caption.ilike.%${term}%`);
    return query.order('created_at', { ascending: false }).order('id').range(offset, offset + limit - 1);
  };
  let { data, error, count } = await run(PUBLIC_ITEM_COLS);
  if (error && isMissingColErr(error)) ({ data, error, count } = await run('*'));
  if (error) throw error;
  return { items: (data || []).map(fromRow), total: count || 0 };
}

async function getApprovedCount() {
  const { count, error } = await supabase
    .from('items')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'approved')
    .is('deleted_at', null);
  if (error) throw error;
  return count || 0;
}

async function getItemById(id) {
  let { data, error } = await supabase.from('items').select(ADMIN_ITEM_COLS).eq('id', id).is('deleted_at', null).maybeSingle();
  if (error && isMissingColErr(error)) ({ data, error } = await supabase.from('items').select('*').eq('id', id).is('deleted_at', null).maybeSingle());
  if (error) throw error;
  return data ? fromRow(data) : null;
}

async function getPendingItemsByIp(ip) {
  const rows = await fetchAll(supabase, 'items', '*', (q) => q.eq('status', 'pending').eq('ip', ip).is('deleted_at', null).order('id'));
  return rows.map(fromRow);
}

async function insertItem(item) {
  const row = toRow(item);
  let { error } = await supabase.from('items').insert(row);
  if (error && isMissingColErr(error)) {
    const legacy = { ...row };
    delete legacy.focal_x;
    delete legacy.focal_y;
    delete legacy.alt_text;
    delete legacy.scheduled_at;
    delete legacy.thumbnail_url;
    delete legacy.thumbnail_public_id;
    delete legacy.is_spoiler;
    delete legacy.spoiler_label;
    delete legacy.display_mode;
    delete legacy.compare_labels;
    delete legacy.quoted_memory_id;
    delete legacy.media_hash;
    delete legacy.mod_flags;
    ({ error } = await supabase.from('items').insert(legacy));
  }
  if (error) throw error;
}

async function approveItem(id) {
  const { error } = await supabase.from('items').update({ status: 'approved' }).eq('id', id).eq('status', 'pending');
  if (error) throw error;
}

async function getItemsByUserId(userId) {
  const rows = await fetchItemsCols(PUBLIC_ITEM_COLS, (q) => q.eq('user_id', userId).is('deleted_at', null).neq('status', 'draft').order('created_at', { ascending: false }).order('id'));
  return rows.map(fromRow);
}

// Kullanıcının kendi anıları + kabul ettiği ortak (collab) anılar
async function getItemsByUserOrCollab(userId) {
  const own = await getItemsByUserId(userId);
  try {
    const collabRows = await fetchItemsCols(PUBLIC_ITEM_COLS, (q) =>
      q.eq('collaborator_id', userId).eq('collab_status', 'accepted').eq('status', 'approved').is('deleted_at', null).order('created_at', { ascending: false }).order('id')
    );
    const seen = new Set(own.map((i) => i.id));
    const merged = [...own];
    for (const r of collabRows.map(fromRow)) {
      if (!seen.has(r.id)) {
        seen.add(r.id);
        merged.push(r);
      }
    }
    return merged.sort((a, b) => b.createdAt - a.createdAt);
  } catch (e) {
    if (isMissingColErr(e)) return own;
    throw e;
  }
}

async function getCollabStatuses(itemIds) {
  const ids = [...new Set((itemIds || []).filter(Boolean))];
  if (!ids.length) return {};
  try {
    const { data, error } = await supabase.from('items').select('id, collaborator_id, collab_status, deleted_at').in('id', ids);
    if (error) {
      if (isMissingColErr(error)) return {};
      throw error;
    }
    const map = {};
    for (const r of data || []) {
      if (!r.deleted_at) map[r.id] = { collaboratorId: r.collaborator_id || null, collabStatus: r.collab_status || null };
    }
    return map;
  } catch (e) {
    if (isMissingColErr(e)) return {};
    throw e;
  }
}

async function respondCollab(itemId, collaboratorId, accept) {
  const nextStatus = accept ? 'accepted' : 'declined';
  const { data, error } = await supabase
    .from('items')
    .update({ collab_status: nextStatus })
    .eq('id', itemId)
    .eq('collaborator_id', collaboratorId)
    .eq('collab_status', 'pending')
    .is('deleted_at', null)
    .select('id');
  if (error) throw error;
  return (data || []).length === 1;
}

async function updateMemoryDetails(itemId, userId, { caption, tags, isSpoiler, spoilerLabel }) {
  const patch = { caption, tags };
  if (typeof isSpoiler === 'boolean') patch.is_spoiler = isSpoiler;
  if (spoilerLabel !== undefined) patch.spoiler_label = cleanSpoilerLabel(spoilerLabel);
  let { data, error } = await supabase
    .from('items')
    .update(patch)
    .eq('id', itemId)
    .eq('user_id', userId)
    .is('deleted_at', null)
    .neq('status', 'draft')
    .select('id');
  if (error && isMissingColErr(error)) {
    ({ data, error } = await supabase
      .from('items')
      .update({ caption, tags })
      .eq('id', itemId)
      .eq('user_id', userId)
      .is('deleted_at', null)
      .neq('status', 'draft')
      .select('id'));
  }
  if (error) throw error;
  return (data || []).length === 1;
}

async function setCommentsDisabled(itemId, disabled) {
  const { error } = await supabase
    .from('items')
    .update({ comments_disabled: !!disabled })
    .eq('id', itemId)
    .is('deleted_at', null);
  if (error) throw error;
}

async function setArchived(itemId, archived) {
  const archivedAt = archived ? new Date().toISOString() : null;
  const { error } = await supabase
    .from('items')
    .update({ archived_at: archivedAt })
    .eq('id', itemId)
    .is('deleted_at', null);
  if (error) throw error;
  return archived ? Date.parse(archivedAt) : null;
}

async function incrementShareCount(itemId) {
  const { data, error } = await supabase
    .from('items')
    .select('share_count')
    .eq('id', itemId)
    .is('deleted_at', null)
    .maybeSingle();
  if (error) {
    if (isMissingColErr(error)) return 0;
    throw error;
  }
  if (!data) return null;
  const next = Number(data.share_count || 0) + 1;
  const { error: upErr } = await supabase.from('items').update({ share_count: next }).eq('id', itemId);
  if (upErr && !isMissingColErr(upErr)) throw upErr;
  return next;
}

// deleted_at durumuna bakmaksızın ham kaydı getirir — sadece geri alma
// (restore) işleminden önce "gerçekten silinmiş mi" diye doğrulamak için.
async function getAnyItemById(id) {
  const { data, error } = await supabase.from('items').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return data ? fromRow(data) : null;
}

// "Rastgele anı" için: onaylı, yayınlanmış ve arşivlenmemiş anılardan rastgele birinin kimliği
async function getRandomApprovedId() {
  const now = Date.now();
  const schedFilter = `scheduled_at.is.null,scheduled_at.lte.${now}`;
  let { count, error } = await supabase
    .from('items')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'approved')
    .is('deleted_at', null)
    .is('archived_at', null)
    .or(schedFilter);
  const noExtraCols = !!(error && isMissingColErr(error));
  if (noExtraCols) {
    ({ count, error } = await supabase
      .from('items')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'approved')
      .is('deleted_at', null));
  }
  if (error) throw error;
  if (!count) return null;
  const offset = Math.floor(Math.random() * count);
  let q2 = supabase
    .from('items')
    .select('id')
    .eq('status', 'approved')
    .is('deleted_at', null);
  if (!noExtraCols) q2 = q2.is('archived_at', null).or(schedFilter);
  const { data, error: e2 } = await q2.order('created_at', { ascending: true }).range(offset, offset);
  if (e2) throw e2;
  return data && data.length ? data[0].id : null;
}

// ---------- Yumuşak silme / geri alma ----------

async function softDeleteItem(id, reason) {
  const { error } = await supabase
    .from('items')
    .update({ deleted_at: Date.now(), reject_reason: reason ? String(reason).slice(0, 200) : null })
    .eq('id', id);
  if (error) throw error;
}

async function restoreItem(id) {
  const { error } = await supabase.from('items').update({ deleted_at: null, reject_reason: null }).eq('id', id);
  if (error) throw error;
}

// Admin'in "Son Silinenler" ekranında gösterdiği, henüz kalıcı olarak
// temizlenmemiş (24 saati doldurmamış) silinmiş öğeler.
async function getDeletedItems() {
  const rows = await fetchAll(supabase, 'items', '*', (q) => q.not('deleted_at', 'is', null).order('deleted_at', { ascending: false }).order('id'));
  return rows.map(fromRow);
}

// 24 saati dolmuş, artık kalıcı olarak temizlenmesi gereken öğeler.
async function getExpiredDeletedItems(cutoffMs) {
  const rows = await fetchAll(supabase, 'items', '*', (q) => q.not('deleted_at', 'is', null).lt('deleted_at', cutoffMs).order('id'));
  return rows.map(fromRow);
}

// Kalıcı silme — sadece süresi dolmuş silinenleri temizlerken kullanılır.
async function hardDeleteItem(id) {
  const { error } = await supabase.from('items').delete().eq('id', id);
  if (error) throw error;
}

// ---------- Taslaklar (status = 'draft'): yayınlanana kadar kimseye görünmez, günlük hakka sayılmaz ----------
async function getDraftsByUserId(userId) {
  const { data, error } = await supabase.from('items').select('*').eq('user_id', userId).eq('status', 'draft').order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []).map(fromRow);
}
async function countDrafts(userId) {
  const { count, error } = await supabase.from('items').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('status', 'draft');
  if (error) throw error;
  return count || 0;
}
async function getDraft(id, userId) {
  const { data, error } = await supabase.from('items').select('*').eq('id', id).eq('user_id', userId).eq('status', 'draft').maybeSingle();
  if (error) throw error;
  return data ? fromRow(data) : null;
}
async function updateDraft(id, userId, { caption, tags }) {
  const { error } = await supabase.from('items').update({ caption, tags }).eq('id', id).eq('user_id', userId).eq('status', 'draft');
  if (error) throw error;
}
// Yayınlar: taslak -> onay bekleyen; sıralamada yeni görünsün diye tarih güncellenir. Taslak değilse false.
async function publishDraft(id, userId) {
  const { data, error } = await supabase
    .from('items')
    .update({ status: 'pending', created_at: Date.now() })
    .eq('id', id)
    .eq('user_id', userId)
    .eq('status', 'draft')
    .select('id');
  if (error) throw error;
  return (data || []).length === 1;
}
async function deleteDraft(id, userId) {
  const { error } = await supabase.from('items').delete().eq('id', id).eq('user_id', userId).eq('status', 'draft');
  if (error) throw error;
}
async function getExpiredDrafts(cutoffMs) {
  const rows = await fetchAll(supabase, 'items', '*', (q) => q.eq('status', 'draft').lt('created_at', cutoffMs).order('id'));
  return rows.map(fromRow);
}

module.exports = {
  clampPct,
  cleanAltText,
  cleanSpoilerLabel,
  cleanThumbnailUrl,
  cleanDisplayMode,
  cleanCompareLabels,
  isPublishedNow,
  isArchived,
  isPubliclyVisible,
  normalizeMediaItems,
  getPendingItems,
  getApprovedItems,
  listApprovedPage,
  getDraftsByUserId,
  countDrafts,
  getDraft,
  updateDraft,
  publishDraft,
  deleteDraft,
  getExpiredDrafts,
  getApprovedCount,
  getItemById,
  getPendingItemsByIp,
  getItemsByUserId,
  getItemsByUserOrCollab,
  getCollabStatuses,
  respondCollab,
  updateMemoryDetails,
  setCommentsDisabled,
  setArchived,
  incrementShareCount,
  getAnyItemById,
  getRandomApprovedId,
  insertItem,
  approveItem,
  softDeleteItem,
  restoreItem,
  getDeletedItems,
  getExpiredDeletedItems,
  hardDeleteItem,
};
