// Geçen yıl bugün, arama + trend etiketler, yıl özeti.
const core = require('../core');
const { app, asyncRoute, requireUserPage, requireUserApi, createRateLimiter } = core;
const supabase = require('../../supabaseClient');
const { fetchAll } = require('../../pager');
const { getSnapshot } = require('../snapshot');
const snapshotMod = require('../snapshot');
const { onThisDay } = require('../lib/onthisday');
const { searchItems, searchUsers, searchTags, trendingTags, popularTags, suggestUsers, suggestTags } = require('../lib/search');
const { buildWrapped, trYear } = require('../lib/wrapped');
const { computeCommunityStats, computeLeaderboard } = require('../lib/communityStats');
const { cloudImg, videoPoster } = require('../lib/cloud');
const blocks = require('../../blocks');
const activeUsers = require('../activeUsers');
const { normalizeCustomization, statusLabelFor } = require('../lib/profileCustomization');

app.locals.videoPoster = videoPoster;

const searchLimiter = createRateLimiter({ name: 'searchLimiter', windowMs: 10 * 60 * 1000, max: 200, message: 'Çok fazla arama yaptın. Biraz bekle.' });

const suggestLimiter = createRateLimiter({ name: 'suggestLimiter', windowMs: 60 * 1000, max: 120, message: 'Çok hızlı yazıyorsun. Biraz bekle.' });
const sq = (v) => String(v == null ? '' : v).slice(0, 40);

// Yorum / açıklama kutusunda @kullanıcı otomatik tamamlama (giriş gerekir; en fazla 6 sonuç)
app.get(
  '/api/suggest/users',
  requireUserApi,
  suggestLimiter,
  asyncRoute(async (req, res) => {
    const snap = await snapshotMod.getSnapshot();
    res.set('Cache-Control', 'private, max-age=30');
    res.json({ users: suggestUsers(snap.items, sq(req.query.q), 6) });
  })
);

// #etiket otomatik tamamlama (gerçek kullanımdan; "croshy" önerilmez; en fazla 6 sonuç)
app.get(
  '/api/suggest/tags',
  requireUserApi,
  suggestLimiter,
  asyncRoute(async (req, res) => {
    const snap = await snapshotMod.getSnapshot();
    res.set('Cache-Control', 'private, max-age=30');
    res.json({ tags: suggestTags(snap.items, sq(req.query.q), 6) });
  })
);

const pub = (i) => ({
  id: i.id, url: i.url, type: i.type, thumbnailUrl: i.thumbnailUrl || null,
  isSpoiler: !!i.isSpoiler, spoilerLabel: i.spoilerLabel || '',
  displayMode: i.displayMode || 'carousel', compareLabels: i.compareLabels || [],
  uploaderName: i.uploaderName, uploaderAvatar: i.uploaderAvatar || null,
  caption: i.caption || '', tags: i.tags || [], likes: i.likes || 0, commentCount: i.commentCount || 0, createdAt: i.createdAt,
});

app.get(
  '/api/on-this-day',
  asyncRoute(async (req, res) => {
    const uid = req.session && req.session.userId;
    const [snap, blockedIds] = await Promise.all([
      getSnapshot(),
      uid ? blocks.getBlockedIds(uid) : Promise.resolve(new Set()),
    ]);
    const pubSnap = (snap.items || []).filter((i) => core.db.isPubliclyVisible(i));
    const source = blockedIds.size > 0 ? pubSnap.filter((i) => !blockedIds.has(i.userId)) : pubSnap;
    const groups = onThisDay(source).map((g) => ({ ...g, items: g.items.map(pub) }));
    res.set('Cache-Control', uid ? 'private, max-age=60' : 'public, max-age=300');
    res.json({ groups });
  })
);

const renderSearch = (req, res) => res.render('search', { q: String(req.query.q || '').slice(0, 60) });
app.get('/ara', renderSearch);
app.get('/search', renderSearch);
app.get('/liderler', (req, res) => res.render('leaderboard'));
app.get('/leaderboard', (req, res) => res.render('leaderboard'));

// Canlı "Şu An Aktif" şeridi: son 5 dk içinde istek atan girişli üyeler (en fazla 20).
// Profil Stüdyosu özel durumu 'hidden' veya 'none' ("Gizli") olanlar ve engellenenler kesinlikle hariç tutulur.
app.get(
  '/api/presence/active',
  asyncRoute(async (req, res) => {
    const uid = req.session && req.session.userId;
    const recent = activeUsers.getRecentLoggedInUsers().slice(0, 60);
    if (recent.length === 0) {
      res.set('Cache-Control', 'no-store');
      return res.json({ users: [], count: 0, windowSec: Math.round(activeUsers.PRESENCE_WINDOW_MS / 1000) });
    }
    const [userMap, blockedIds] = await Promise.all([
      core.users.getUsersByIds(recent.map((r) => r.userId)).catch(() => ({})),
      uid ? blocks.getBlockedIds(uid).catch(() => new Set()) : Promise.resolve(new Set()),
    ]);
    const list = [];
    for (const entry of recent) {
      if (list.length >= 20) break;
      if (blockedIds.has(entry.userId)) continue;
      const u = userMap[entry.userId];
      if (!u || u.banned) continue;
      const rawCustom = u.profileCustomization && typeof u.profileCustomization === 'object' ? u.profileCustomization : {};
      const rawState = String(rawCustom.statusState || '').trim().toLowerCase();
      if (rawState === 'hidden' || rawState === 'none') continue;
      const pc = normalizeCustomization(rawCustom);
      const effState = rawState && rawState !== 'none' ? pc.statusState : 'online';
      list.push({
        username: u.username,
        displayName: pc.displayName || u.username,
        avatarUrl: u.avatarUrl ? cloudImg(u.avatarUrl, 96) : null,
        statusState: effState,
        statusLabel: statusLabelFor(effState) || 'Çevrimiçi',
        statusText: pc.statusText || '',
      });
    }
    res.set('Cache-Control', 'no-store');
    res.json({ users: list, count: list.length, windowSec: Math.round(activeUsers.PRESENCE_WINDOW_MS / 1000) });
  })
);

// Canlı akış kontrolü: sekme görünürken yeni onaylanmış anı var mı?
app.get(
  '/api/feed/check',
  asyncRoute(async (req, res) => {
    const since = Number(req.query.since) || 0;
    const tag = String(req.query.tag || '').toLowerCase().replace(/^#/, '').replace(/[^\p{L}\p{N}_]/gu, '').slice(0, 24);
    const media = ['all', 'image', 'video', 'carousel'].includes(req.query.media) ? req.query.media : 'all';
    const uid = req.session && req.session.userId;
    const [snap, blockedIds] = await Promise.all([
      getSnapshot(),
      uid ? blocks.getBlockedIds(uid) : Promise.resolve(new Set()),
    ]);
    let list = (snap.items || []).filter((i) => core.db.isPubliclyVisible(i));
    if (blockedIds.size > 0) list = list.filter((i) => !blockedIds.has(i.userId));
    if (tag) list = list.filter((i) => (i.tags || []).includes(tag));
    if (media === 'image') list = list.filter((i) => i.type === 'image');
    else if (media === 'video') list = list.filter((i) => i.type === 'video' || (Array.isArray(i.mediaItems) && i.mediaItems.some((m) => m.type === 'video')));
    else if (media === 'carousel') list = list.filter((i) => Array.isArray(i.mediaItems) && i.mediaItems.length > 1);

    const newer = since > 0 ? list.filter((i) => Number(i.createdAt) > since) : [];
    const latestAt = list.reduce((mx, i) => Math.max(mx, Number(i.createdAt) || 0), 0);
    res.set('Cache-Control', 'no-store');
    res.json({
      count: newer.length,
      latestAt,
      ids: newer.sort((a, b) => b.createdAt - a.createdAt).slice(0, 5).map((i) => i.id),
    });
  })
);

// Özel #Etiket sayfası (/tag/:tag)
app.get(
  '/tag/:tag',
  asyncRoute(async (req, res) => {
    const tag = String(req.params.tag || '').toLowerCase().replace(/^#/, '').replace(/[^\p{L}\p{N}_]/gu, '').slice(0, 24);
    if (!tag) return res.status(404).sendFile(core.path.join(core.ROOT, 'public', '404.html'));
    const sort = req.query.sort === 'likes' ? 'likes' : 'newest';
    const uid = req.session && req.session.userId;
    const [snap, blockedIds] = await Promise.all([
      getSnapshot(),
      uid ? blocks.getBlockedIds(uid) : Promise.resolve(new Set()),
    ]);
    let list = (snap.items || []).filter((i) => core.db.isPubliclyVisible(i) && (i.tags || []).includes(tag));
    if (blockedIds.size > 0) list = list.filter((i) => !blockedIds.has(i.userId));
    const ordered = sort === 'likes'
      ? [...list].sort((a, b) => (b.likes || 0) - (a.likes || 0) || b.createdAt - a.createdAt)
      : [...list].sort((a, b) => b.createdAt - a.createdAt);
    res.render('tag', { tag, sort, total: ordered.length, items: ordered });
  })
);

app.get(
  '/api/community/stats',
  asyncRoute(async (req, res) => {
    const snap = await getSnapshot();
    res.set('Cache-Control', 'public, max-age=60');
    res.json(computeCommunityStats(snap.items));
  })
);

app.get(
  '/api/leaderboard',
  asyncRoute(async (req, res) => {
    const uid = req.session && req.session.userId;
    const period = ['week', 'month', 'all'].includes(req.query.period) ? req.query.period : 'week';
    const limit = Math.min(30, Math.max(3, Number(req.query.limit) || 20));
    const [snap, blockedIds] = await Promise.all([
      getSnapshot(),
      uid ? blocks.getBlockedIds(uid) : Promise.resolve(new Set()),
    ]);
    const pubSnap = (snap.items || []).filter((i) => core.db.isPubliclyVisible(i));
    const visible = blockedIds.size > 0 ? pubSnap.filter((i) => !blockedIds.has(i.userId)) : pubSnap;
    const board = computeLeaderboard(visible, { period, limit, viewerId: uid || null });
    const withHtml = (arr) =>
      arr.map((u) => ({
        rank: u.rank,
        username: u.username,
        avatarUrl: u.avatarUrl,
        nameHtml: core.renderNameHtml(u.username, u.nameStyle),
        count: u.count,
        likes: u.likes,
      }));
    res.set('Cache-Control', uid ? 'private, max-age=30' : 'public, max-age=60');
    res.json({
      period: board.period,
      totalRanked: board.totalRanked,
      topActive: withHtml(board.topActive),
      topLiked: withHtml(board.topLiked),
      myRank: board.myRank,
    });
  })
);

app.get(
  '/api/search',
  searchLimiter,
  asyncRoute(async (req, res) => {
    const q = String(req.query.q || '').trim().slice(0, 60);
    const offset = Math.max(0, Number(req.query.offset) || 0);
    const limit = Math.min(40, Math.max(1, Number(req.query.limit) || 20));
    if (q.replace(/#/g, '').length < 2) return res.json({ q, items: [], users: [], tags: [], total: 0, hasMore: false, nextOffset: 0 });

    const uid = req.session && req.session.userId;
    const [snap, blockedIds] = await Promise.all([
      getSnapshot(),
      uid ? blocks.getBlockedIds(uid) : Promise.resolve(new Set()),
    ]);
    const pubSnap = (snap.items || []).filter((i) => core.db.isPubliclyVisible(i));
    const visibleItems = blockedIds.size > 0 ? pubSnap.filter((i) => !blockedIds.has(i.userId)) : pubSnap;
    const r = searchItems(visibleItems, q, { limit, offset });
    res.json({
      q,
      items: r.items.map(pub),
      users: offset === 0 ? searchUsers(visibleItems, q) : [],
      tags: offset === 0 ? searchTags(visibleItems, q) : [],
      total: r.total,
      nextOffset: offset + r.items.length,
      hasMore: offset + r.items.length < r.total,
    });
  })
);

// Üst menü canlı anlık arama: en fazla 4 kullanıcı, 4 #etiket, 4 anı (küçük önizleme ile)
app.get(
  '/api/search/instant',
  searchLimiter,
  asyncRoute(async (req, res) => {
    const q = String(req.query.q || '').trim().slice(0, 60);
    const cleaned = q.replace(/[#@]/g, '').trim();
    if (cleaned.length < 1) {
      return res.json({ q, users: [], tags: [], items: [] });
    }

    const uid = req.session && req.session.userId;
    const [snap, blockedIds] = await Promise.all([
      getSnapshot(),
      uid ? blocks.getBlockedIds(uid) : Promise.resolve(new Set()),
    ]);
    const pubSnap = (snap.items || []).filter((i) => core.db.isPubliclyVisible(i));
    const visibleItems =
      blockedIds.size > 0
        ? pubSnap.filter((i) => !blockedIds.has(i.userId) && !(i.collaborator && blockedIds.has(i.collaborator.id)))
        : pubSnap;

    const onlyTag = q.startsWith('#');
    const onlyUser = q.startsWith('@');
    const foundUsers = onlyTag
      ? []
      : suggestUsers(visibleItems, q, 4).map((u) => ({
          username: u.username,
          avatarUrl: u.avatarUrl ? cloudImg(u.avatarUrl, 96) : null,
          count: u.count,
        }));
    const foundTags = onlyUser ? [] : suggestTags(visibleItems, q, 4);
    const itemQuery = onlyUser ? cleaned : q;
    const foundItems =
      cleaned.length >= 2
        ? searchItems(visibleItems, itemQuery, { limit: 4, offset: 0 }).items.map((i) => ({
            id: i.id,
            type: i.type,
            isSpoiler: !!i.isSpoiler,
            spoilerLabel: i.spoilerLabel || '',
            thumbUrl: i.isSpoiler
              ? null
              : i.type === 'video'
                ? (i.thumbnailUrl ? cloudImg(i.thumbnailUrl, 160) : videoPoster(i.url, 160))
                : cloudImg(i.url, 160),
            uploaderName: i.uploaderName,
            caption: i.isSpoiler ? (i.spoilerLabel ? `Spoiler: ${i.spoilerLabel}` : 'Spoiler içerik') : (i.caption || '').slice(0, 72),
            likes: i.likes || 0,
          }))
        : [];

    res.set('Cache-Control', uid ? 'private, max-age=15' : 'public, max-age=30');
    res.json({ q, users: foundUsers, tags: foundTags, items: foundItems });
  })
);

app.get(
  '/api/tags/trending',
  asyncRoute(async (req, res) => {
    const snap = await getSnapshot();
    res.set('Cache-Control', 'public, max-age=120');
    res.json({ tags: trendingTags(snap.items) });
  })
);

// Anı yüklerken önerilen "sık kullanılan etiketler": GERÇEK kullanımdan (en çok farklı kişinin kullandığı); hiç yoksa boş
app.get(
  '/api/tags/popular',
  asyncRoute(async (req, res) => {
    const snap = await getSnapshot();
    res.set('Cache-Control', 'public, max-age=120');
    res.json({ tags: popularTags(snap.items, Math.min(20, Math.max(1, Number(req.query.limit) || 12))) });
  })
);

// ---------- Yıl özeti (yalnızca kendi verin) ----------
async function userAwards(uid) {
  try {
    const { data, error } = await supabase.from('weekly_awards').select('badge, week_end, submissions, likes, awarded_at').eq('user_id', uid);
    if (error) throw error;
    return data || [];
  } catch {
    return [];
  }
}
async function reactionsReceived(ids) {
  if (!ids.length) return 0;
  try {
    const rows = await fetchAll(supabase, 'reactions', 'item_id', (q) => q.in('item_id', ids.slice(0, 150)).order('item_id').order('user_id'));
    return rows.length;
  } catch {
    return null;
  }
}

app.get(
  '/yilim',
  requireUserPage,
  asyncRoute(async (req, res) => {
    const nowYear = trYear(Date.now());
    let year = Number(req.query.yil) || nowYear;
    if (!Number.isInteger(year) || year < 2020 || year > nowYear) year = nowYear;

    const snap = await getSnapshot();
    const uid = req.session.userId;
    const myIds = snap.items.filter((i) => i.userId === uid && trYear(i.createdAt) === year).map((i) => i.id);
    const [awards, reactions] = await Promise.all([userAwards(uid), reactionsReceived(myIds)]);

    const data = buildWrapped({ items: snap.items, userId: uid, year, awards, reactionsReceived: reactions });
    if (data.topMemory) data.topMemory.imageUrl = data.topMemory.type === 'video' ? videoPoster(data.topMemory.url, 700) : cloudImg(data.topMemory.url, 700);

    res.render('wrapped', {
      data, year, username: req.session.username, host: req.get('host'),
      years: [nowYear, nowYear - 1].filter((y) => y >= 2023),
    });
  })
);
