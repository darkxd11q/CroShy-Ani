// 24 saatlik "Anlık" (Stories), izlenme kayıtları, tepkiler ve Öne Çıkanlar (Highlights) veri katmanı.
const supabase = require('./supabaseClient');

const STORY_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_ACTIVE_PER_USER = 5;
const STORY_REACTION_EMOJIS = ['❤️', '🔥', '😂', '😮', '👏'];

function isMissingTable(err) {
  return !!(err && (err.code === '42P01' || err.code === 'PGRST205'));
}

function isMissingCol(err) {
  return !!(err && (err.code === '42703' || err.code === 'PGRST204'));
}

function fromRow(r) {
  return {
    id: r.id,
    userId: r.user_id,
    username: r.username,
    url: r.url,
    publicId: r.public_id || '',
    type: r.type,
    caption: r.caption || '',
    createdAt: Number(r.created_at),
    expiresAt: Number(r.expires_at),
    archived: !!r.archived,
  };
}

const STORY_COLS = 'id, user_id, username, url, public_id, type, caption, created_at, expires_at, archived';
const STORY_COLS_LEGACY = 'id, user_id, username, url, public_id, type, caption, created_at, expires_at';

async function listActive(now = Date.now()) {
  let { data, error } = await supabase
    .from('stories')
    .select(STORY_COLS)
    .gt('expires_at', now)
    .order('created_at', { ascending: true })
    .limit(300);
  if (error && isMissingCol(error)) {
    ({ data, error } = await supabase
      .from('stories')
      .select(STORY_COLS_LEGACY)
      .gt('expires_at', now)
      .order('created_at', { ascending: true })
      .limit(300));
  }
  if (error) {
    if (isMissingTable(error)) return [];
    throw error;
  }
  return (data || []).map(fromRow);
}

async function listArchiveForUser(userId, limit = 60) {
  if (!userId) return [];
  let { data, error } = await supabase
    .from('stories')
    .select(STORY_COLS)
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error && isMissingCol(error)) {
    ({ data, error } = await supabase
      .from('stories')
      .select(STORY_COLS_LEGACY)
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(limit));
  }
  if (error) {
    if (isMissingTable(error)) return [];
    throw error;
  }
  return (data || []).map(fromRow);
}

async function getById(id) {
  let { data, error } = await supabase
    .from('stories')
    .select(STORY_COLS)
    .eq('id', id)
    .maybeSingle();
  if (error && isMissingCol(error)) {
    ({ data, error } = await supabase
      .from('stories')
      .select(STORY_COLS_LEGACY)
      .eq('id', id)
      .maybeSingle());
  }
  if (error) {
    if (isMissingTable(error)) return null;
    throw error;
  }
  return data ? fromRow(data) : null;
}

async function countActiveForUser(userId, now = Date.now()) {
  const { count, error } = await supabase
    .from('stories')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .gt('expires_at', now);
  if (error) {
    if (isMissingTable(error)) return 0;
    throw error;
  }
  return count || 0;
}

async function create(story) {
  const { error } = await supabase.from('stories').insert({
    id: story.id,
    user_id: story.userId,
    username: story.username,
    url: story.url,
    public_id: story.publicId || '',
    type: story.type,
    caption: story.caption || '',
    created_at: story.createdAt,
    expires_at: story.expiresAt,
  });
  if (error) throw error;
}

async function remove(id) {
  const { error } = await supabase.from('stories').delete().eq('id', id);
  if (error) throw error;
}

async function markArchived(storyId, archived = true) {
  try {
    const { error } = await supabase.from('stories').update({ archived: !!archived }).eq('id', storyId);
    if (error && !isMissingCol(error) && !isMissingTable(error)) throw error;
  } catch {}
}

async function markViewed(storyId, viewerId, viewedAt = Date.now()) {
  const { error } = await supabase
    .from('story_views')
    .upsert({ story_id: storyId, viewer_id: viewerId, viewed_at: viewedAt }, { onConflict: 'story_id,viewer_id', ignoreDuplicates: true });
  if (error && !isMissingTable(error)) throw error;
}

async function getViewedSet(viewerId, storyIds) {
  const ids = [...new Set((storyIds || []).filter(Boolean))];
  if (!viewerId || ids.length === 0) return new Set();
  const { data, error } = await supabase
    .from('story_views')
    .select('story_id')
    .eq('viewer_id', viewerId)
    .in('story_id', ids);
  if (error) {
    if (isMissingTable(error)) return new Set();
    throw error;
  }
  return new Set((data || []).map((r) => r.story_id));
}

async function listViewers(storyId, limit = 200) {
  const { data, error } = await supabase
    .from('story_views')
    .select('viewer_id, viewed_at')
    .eq('story_id', storyId)
    .order('viewed_at', { ascending: false })
    .limit(limit);
  if (error) {
    if (isMissingTable(error)) return [];
    throw error;
  }
  return (data || []).map((r) => ({ viewerId: r.viewer_id, viewedAt: Number(r.viewed_at) }));
}

// ---------- Tepkiler (story_reactions) ----------
async function setReaction(storyId, userId, emoji) {
  const { error } = await supabase
    .from('story_reactions')
    .upsert({ story_id: storyId, user_id: userId, emoji, created_at: Date.now() }, { onConflict: 'story_id,user_id' });
  if (error && !isMissingTable(error)) throw error;
}

async function removeReaction(storyId, userId) {
  const { error } = await supabase
    .from('story_reactions')
    .delete()
    .eq('story_id', storyId)
    .eq('user_id', userId);
  if (error && !isMissingTable(error)) throw error;
}

async function listReactions(storyId) {
  try {
    const { data, error } = await supabase
      .from('story_reactions')
      .select('user_id, emoji, created_at')
      .eq('story_id', storyId)
      .order('created_at', { ascending: false });
    if (error) {
      if (isMissingTable(error)) return { map: new Map(), list: [] };
      throw error;
    }
    const list = (data || []).map((r) => ({ userId: r.user_id, emoji: r.emoji, createdAt: Number(r.created_at) }));
    const map = new Map(list.map((r) => [r.userId, r.emoji]));
    return { map, list };
  } catch {
    return { map: new Map(), list: [] };
  }
}

async function getMyReactionsForStories(userId, storyIds) {
  const ids = [...new Set((storyIds || []).filter(Boolean))];
  if (!userId || ids.length === 0) return {};
  try {
    const { data, error } = await supabase
      .from('story_reactions')
      .select('story_id, emoji')
      .eq('user_id', userId)
      .in('story_id', ids);
    if (error) {
      if (isMissingTable(error)) return {};
      throw error;
    }
    const out = {};
    for (const r of data || []) out[r.story_id] = r.emoji;
    return out;
  } catch {
    return {};
  }
}

// ---------- Öne Çıkanlar (story_highlights & story_highlight_items) ----------
async function listHighlightsForUser(userId) {
  if (!userId) return [];
  try {
    const { data: hs, error } = await supabase
      .from('story_highlights')
      .select('id, user_id, title, cover_url, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (error) {
      if (isMissingTable(error)) return [];
      throw error;
    }
    if (!hs || hs.length === 0) return [];
    const hIds = hs.map((h) => h.id);
    const { data: links, error: lErr } = await supabase
      .from('story_highlight_items')
      .select('highlight_id, story_id, added_at')
      .in('highlight_id', hIds)
      .order('added_at', { ascending: true });
    if (lErr) {
      if (isMissingTable(lErr)) return [];
      throw lErr;
    }
    const sIds = [...new Set((links || []).map((l) => l.story_id))];
    let storyMap = new Map();
    if (sIds.length > 0) {
      let { data: sRows, error: sErr } = await supabase
        .from('stories')
        .select(STORY_COLS)
        .in('id', sIds);
      if (sErr && isMissingCol(sErr)) {
        ({ data: sRows, error: sErr } = await supabase
          .from('stories')
          .select(STORY_COLS_LEGACY)
          .in('id', sIds));
      }
      if (!sErr && sRows) {
        storyMap = new Map(sRows.map((r) => [r.id, fromRow(r)]));
      }
    }
    const byH = new Map();
    for (const l of links || []) {
      const s = storyMap.get(l.story_id);
      if (!s) continue;
      if (!byH.has(l.highlight_id)) byH.set(l.highlight_id, []);
      byH.get(l.highlight_id).push(s);
    }
    return hs.map((h) => {
      const items = byH.get(h.id) || [];
      return {
        id: h.id,
        userId: h.user_id,
        title: h.title,
        coverUrl: h.cover_url || (items[0] ? items[0].url : null),
        coverType: items[0] ? items[0].type : 'image',
        createdAt: Number(h.created_at),
        items,
      };
    });
  } catch {
    return [];
  }
}

async function createHighlight({ id, userId, title, coverUrl, storyIds = [] }) {
  const cleanTitle = String(title || '').trim().slice(0, 30);
  if (!cleanTitle) throw Object.assign(new Error('Başlık gerekli.'), { status: 400 });
  const now = Date.now();
  const { error } = await supabase.from('story_highlights').insert({
    id,
    user_id: userId,
    title: cleanTitle,
    cover_url: coverUrl || null,
    created_at: now,
  });
  if (error) throw error;
  for (const sid of [...new Set(storyIds)].slice(0, 30)) {
    await addStoryToHighlight(id, sid, userId);
  }
  return { id, userId, title: cleanTitle, coverUrl: coverUrl || null, createdAt: now };
}

async function addStoryToHighlight(highlightId, storyId, userId) {
  const { data: h, error: hErr } = await supabase
    .from('story_highlights')
    .select('id, user_id, cover_url')
    .eq('id', highlightId)
    .eq('user_id', userId)
    .maybeSingle();
  if (hErr) throw hErr;
  if (!h) throw Object.assign(new Error('Öne çıkan bulunamadı.'), { status: 404 });

  const story = await getById(storyId);
  if (!story || story.userId !== userId) {
    throw Object.assign(new Error('Anlık bulunamadı.'), { status: 404 });
  }
  const { error } = await supabase
    .from('story_highlight_items')
    .upsert({ highlight_id: highlightId, story_id: storyId, added_at: Date.now() }, { onConflict: 'highlight_id,story_id', ignoreDuplicates: true });
  if (error) throw error;
  await markArchived(storyId, true);
  if (!h.cover_url && story.url) {
    await supabase.from('story_highlights').update({ cover_url: story.url }).eq('id', highlightId);
  }
}

async function removeStoryFromHighlight(highlightId, storyId, userId) {
  const { data: h, error: hErr } = await supabase
    .from('story_highlights')
    .select('id')
    .eq('id', highlightId)
    .eq('user_id', userId)
    .maybeSingle();
  if (hErr) throw hErr;
  if (!h) throw Object.assign(new Error('Öne çıkan bulunamadı.'), { status: 404 });
  const { error } = await supabase
    .from('story_highlight_items')
    .delete()
    .eq('highlight_id', highlightId)
    .eq('story_id', storyId);
  if (error) throw error;
}

async function deleteHighlight(highlightId, userId) {
  const { error } = await supabase
    .from('story_highlights')
    .delete()
    .eq('id', highlightId)
    .eq('user_id', userId);
  if (error) throw error;
}

// Süresi dolan anlıkları temizler; arşivlenmiş veya herhangi bir Öne Çıkan'da bulunanları ASLA silmez.
async function purgeExpired(now = Date.now()) {
  let { data, error } = await supabase
    .from('stories')
    .select('id, public_id, type, archived')
    .lte('expires_at', now)
    .limit(100);
  if (error && isMissingCol(error)) {
    ({ data, error } = await supabase
      .from('stories')
      .select('id, public_id, type')
      .lte('expires_at', now)
      .limit(100));
  }
  if (error) {
    if (isMissingTable(error)) return [];
    throw error;
  }
  const candidates = (data || []).filter((r) => !r.archived);
  if (candidates.length === 0) return [];

  let protectedIds = new Set();
  try {
    const { data: linked, error: lErr } = await supabase
      .from('story_highlight_items')
      .select('story_id')
      .in('story_id', candidates.map((r) => r.id));
    if (!lErr && linked) protectedIds = new Set(linked.map((r) => r.story_id));
  } catch {}

  const rows = candidates.filter((r) => !protectedIds.has(r.id));
  if (rows.length > 0) {
    const ids = rows.map((r) => r.id);
    await supabase.from('stories').delete().in('id', ids);
  }
  return rows.map((r) => ({ id: r.id, publicId: r.public_id || '', type: r.type }));
}

module.exports = {
  STORY_TTL_MS,
  MAX_ACTIVE_PER_USER,
  STORY_REACTION_EMOJIS,
  listActive,
  listArchiveForUser,
  getById,
  countActiveForUser,
  create,
  remove,
  markArchived,
  markViewed,
  getViewedSet,
  listViewers,
  setReaction,
  removeReaction,
  listReactions,
  getMyReactionsForStories,
  listHighlightsForUser,
  createHighlight,
  addStoryToHighlight,
  removeStoryFromHighlight,
  deleteHighlight,
  purgeExpired,
};
