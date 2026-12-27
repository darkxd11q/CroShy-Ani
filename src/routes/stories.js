// 24 saatlik "Anlık" (Stories) API rotaları — giriş yapmış tüm üyelere açık.
const { SAFE_CLOUD_URL, app, asyncRoute, cloudinary, createRateLimiter, crypto, renderNameHtml, requireUserApi, users } = require('../core');
const { notifyAsync, runInBackground } = require('../notify');
const { cloudImg, videoPoster } = require('../lib/cloud');
const stories = require('../../stories');
const blocks = require('../../blocks');

const storyLimiter = createRateLimiter({ name: 'storyLimiter', windowMs: 60 * 60 * 1000, max: 20, message: 'Çok hızlı Anlık paylaşıyorsun. Biraz bekle.' });
const STORY_MAX_VIDEO_SEC = 45;

// Aktif (<24 saat) anlıkları kullanıcı bazında gruplayıp döndürür (herkese açık; engellenenler gizlenir)
app.get(
  '/api/stories',
  asyncRoute(async (req, res) => {
    const uid = req.session && req.session.userId;
    const now = Date.now();
    const [active, blockedIds] = await Promise.all([
      stories.listActive(now),
      uid ? blocks.getBlockedIds(uid).catch(() => new Set()) : Promise.resolve(new Set()),
    ]);
    const visible = blockedIds.size > 0 ? active.filter((s) => !blockedIds.has(s.userId)) : active;
    if (visible.length === 0) {
      res.set('Cache-Control', 'no-store');
      return res.json({ groups: [] });
    }

    const userIds = [...new Set(visible.map((s) => s.userId))];
    const [userMap, viewedSet, myReacts] = await Promise.all([
      users.getUsersByIds(userIds).catch(() => ({})),
      uid ? stories.getViewedSet(uid, visible.map((s) => s.id)).catch(() => new Set()) : Promise.resolve(new Set()),
      uid ? stories.getMyReactionsForStories(uid, visible.map((s) => s.id)).catch(() => ({})) : Promise.resolve({}),
    ]);

    const byUser = new Map();
    for (const s of visible) {
      const u = userMap[s.userId] || { username: s.username, avatarUrl: null, nameStyle: null };
      let g = byUser.get(s.userId);
      if (!g) {
        g = {
          userId: s.userId,
          username: u.username || s.username,
          avatarUrl: u.avatarUrl || null,
          nameHtml: renderNameHtml(u.username || s.username, u.nameStyle),
          isOwn: !!uid && s.userId === uid,
          hasUnseen: false,
          latestAt: 0,
          stories: [],
        };
        byUser.set(s.userId, g);
      }
      const seen = g.isOwn || viewedSet.has(s.id);
      if (!seen) g.hasUnseen = true;
      if (s.createdAt > g.latestAt) g.latestAt = s.createdAt;
      g.stories.push({
        id: s.id,
        url: s.type === 'image' ? cloudImg(s.url, 1280) : s.url,
        posterUrl: s.type === 'video' ? videoPoster(s.url, 720) : cloudImg(s.url, 480),
        type: s.type,
        caption: s.caption || '',
        createdAt: s.createdAt,
        expiresAt: s.expiresAt,
        seen,
        myReaction: myReacts[s.id] || null,
      });
    }

    const groups = [...byUser.values()].sort((a, b) => {
      if (a.isOwn !== b.isOwn) return a.isOwn ? -1 : 1;
      if (a.hasUnseen !== b.hasUnseen) return a.hasUnseen ? -1 : 1;
      return b.latestAt - a.latestAt;
    });

    res.set('Cache-Control', 'no-store');
    res.json({ groups });
  })
);

// Yeni 24 saatlik Anlık paylaş (tüm giriş yapmış, yasaksız üyelere açık)
app.post(
  '/api/stories',
  requireUserApi,
  storyLimiter,
  asyncRoute(async (req, res) => {
    const uid = req.session.userId;
    const now = Date.now();
    const [me, activeCount] = await Promise.all([users.findUserById(uid), stories.countActiveForUser(uid, now)]);
    if (!me) return res.status(401).json({ error: 'Hesap bulunamadı.', loginRequired: true });
    if (me.banned) return res.status(403).json({ error: 'Hesabının paylaşım yetkisi kaldırılmış.' });
    if (activeCount >= stories.MAX_ACTIVE_PER_USER) {
      return res.status(409).json({ error: `Aynı anda en fazla ${stories.MAX_ACTIVE_PER_USER} aktif Anlık paylaşabilirsin.` });
    }

    const { url, publicId, type, caption, durationSec } = req.body || {};
    const cloud = process.env.CLOUDINARY_CLOUD_NAME;
    if (!url || (type !== 'image' && type !== 'video') || !SAFE_CLOUD_URL.test(String(url))) {
      return res.status(400).json({ error: 'Geçersiz medya bağlantısı.' });
    }
    if (cloud && !String(url).startsWith(`https://res.cloudinary.com/${cloud}/`)) {
      return res.status(400).json({ error: 'Geçersiz medya kaynağı.' });
    }
    if (type === 'video' && typeof durationSec === 'number' && durationSec > STORY_MAX_VIDEO_SEC + 1) {
      return res.status(400).json({ error: `Anlık videolar en fazla ${STORY_MAX_VIDEO_SEC} saniye olabilir.` });
    }

    const cleanCaption = String(caption || '').trim().slice(0, 140);
    const story = {
      id: crypto.randomUUID(),
      userId: me.id,
      username: me.username,
      url: String(url),
      publicId: String(publicId || '').slice(0, 200),
      type,
      caption: cleanCaption,
      createdAt: now,
      expiresAt: now + stories.STORY_TTL_MS,
    };
    await stories.create(story);
    res.status(201).json({ ok: true, story });
  })
);

// İzlenme kaydı
app.post(
  '/api/stories/:id/view',
  requireUserApi,
  asyncRoute(async (req, res) => {
    const story = await stories.getById(req.params.id);
    if (!story || story.expiresAt <= Date.now()) return res.status(404).json({ error: 'Anlık bulunamadı.' });
    if (story.userId !== req.session.userId) {
      await stories.markViewed(story.id, req.session.userId);
    }
    res.json({ ok: true });
  })
);

// İzleyenler listesi (yalnızca anlık sahibi veya admin görebilir)
app.get(
  '/api/stories/:id/views',
  asyncRoute(async (req, res) => {
    const uid = req.session && req.session.userId;
    const isAdmin = !!(req.session && req.session.isAdmin);
    if (!uid && !isAdmin) return res.status(401).json({ error: 'Bu işlem için giriş yapmalısın.', loginRequired: true });

    const story = await stories.getById(req.params.id);
    if (!story) return res.status(404).json({ error: 'Anlık bulunamadı.' });
    if (!isAdmin && story.userId !== uid) return res.status(403).json({ error: 'İzleyenleri yalnızca Anlık sahibi görebilir.' });

    const [rows, reactData] = await Promise.all([
      stories.listViewers(story.id, 200),
      stories.listReactions(story.id),
    ]);
    const viewerIds = new Set(rows.filter((r) => r.viewerId !== story.userId).map((r) => r.viewerId));
    for (const r of reactData.list) {
      if (r.userId !== story.userId) viewerIds.add(r.userId);
    }
    const allIds = [...viewerIds];
    const userMap = allIds.length > 0 ? await users.getUsersByIds(allIds).catch(() => ({})) : {};
    const viewTimeMap = new Map(rows.map((r) => [r.viewerId, r.viewedAt]));
    const reactTimeMap = new Map(reactData.list.map((r) => [r.userId, r.createdAt]));
    const viewers = allIds
      .map((vid) => {
        const u = userMap[vid];
        if (!u) return null;
        return {
          username: u.username,
          avatarUrl: u.avatarUrl || null,
          nameHtml: renderNameHtml(u.username, u.nameStyle),
          viewedAt: viewTimeMap.get(vid) || reactTimeMap.get(vid) || Date.now(),
          reaction: reactData.map.get(vid) || null,
        };
      })
      .filter(Boolean)
      .sort((a, b) => b.viewedAt - a.viewedAt);

    res.set('Cache-Control', 'no-store');
    res.json({ total: viewers.length, viewers });
  })
);

// ---------- Anlık Tepkileri ----------
app.post(
  '/api/stories/:id/react',
  requireUserApi,
  asyncRoute(async (req, res) => {
    const story = await stories.getById(req.params.id);
    if (!story) return res.status(404).json({ error: 'Anlık bulunamadı.' });
    const emoji = String((req.body && req.body.emoji) || '').trim();
    if (!emoji) {
      await stories.removeReaction(story.id, req.session.userId);
      return res.json({ ok: true, emoji: null });
    }
    if (!stories.STORY_REACTION_EMOJIS.includes(emoji)) {
      return res.status(400).json({ error: 'Geçersiz tepki emojisi.' });
    }
    await stories.setReaction(story.id, req.session.userId, emoji);
    if (story.userId && story.userId !== req.session.userId) {
      notifyAsync(story.userId, {
        type: 'reaction',
        text: `${req.session.username} Anlığına ${emoji} tepkisi verdi`,
        link: `/u/${encodeURIComponent(req.session.username)}`,
        dedupeKey: `sreact:${story.id}:${req.session.userId}`,
      });
    }
    res.json({ ok: true, emoji });
  })
);

// ---------- Anlık Arşivi & Öne Çıkanlar (Highlights) ----------
app.get(
  '/api/stories/archive',
  requireUserApi,
  asyncRoute(async (req, res) => {
    const list = await stories.listArchiveForUser(req.session.userId, 60);
    res.set('Cache-Control', 'no-store');
    res.json({
      stories: list.map((s) => ({
        id: s.id,
        url: s.type === 'image' ? cloudImg(s.url, 480) : s.url,
        posterUrl: s.type === 'video' ? videoPoster(s.url, 480) : cloudImg(s.url, 480),
        type: s.type,
        caption: s.caption || '',
        createdAt: s.createdAt,
        archived: s.archived,
      })),
    });
  })
);

app.get(
  '/api/users/:username/highlights',
  asyncRoute(async (req, res) => {
    const user = await users.findUserByUsername(req.params.username);
    if (!user) return res.status(404).json({ error: 'Kullanıcı bulunamadı.' });
    const uid = req.session && req.session.userId;
    const isBlocked = uid && uid !== user.id ? await blocks.isBlocked(uid, user.id) : false;
    if (isBlocked) return res.json({ highlights: [] });
    const hs = await stories.listHighlightsForUser(user.id);
    res.json({
      highlights: hs.map((h) => ({
        id: h.id,
        title: h.title,
        coverUrl: h.coverType === 'video' ? videoPoster(h.coverUrl, 240) : (h.coverUrl ? cloudImg(h.coverUrl, 240) : null),
        items: h.items.map((s) => ({
          id: s.id,
          url: s.type === 'image' ? cloudImg(s.url, 1280) : s.url,
          posterUrl: s.type === 'video' ? videoPoster(s.url, 720) : cloudImg(s.url, 480),
          type: s.type,
          caption: s.caption || '',
          createdAt: s.createdAt,
        })),
      })),
    });
  })
);

app.post(
  '/api/highlights',
  requireUserApi,
  asyncRoute(async (req, res) => {
    const title = String((req.body && req.body.title) || '').trim().slice(0, 30);
    const storyIds = Array.isArray(req.body && req.body.storyIds) ? req.body.storyIds.filter(Boolean).slice(0, 30) : [];
    if (!title) return res.status(400).json({ error: 'Öne çıkan başlığı gerekli.' });
    try {
      const h = await stories.createHighlight({
        id: crypto.randomUUID(),
        userId: req.session.userId,
        title,
        coverUrl: null,
        storyIds,
      });
      res.status(201).json({ ok: true, highlight: h });
    } catch (e) {
      if (e && e.status) return res.status(e.status).json({ error: e.message });
      throw e;
    }
  })
);

app.post(
  '/api/highlights/:id/items',
  requireUserApi,
  asyncRoute(async (req, res) => {
    const storyId = String((req.body && req.body.storyId) || '').trim();
    const action = req.body && req.body.action === 'remove' ? 'remove' : 'add';
    if (!storyId) return res.status(400).json({ error: 'Anlık seçilmedi.' });
    try {
      if (action === 'remove') await stories.removeStoryFromHighlight(req.params.id, storyId, req.session.userId);
      else await stories.addStoryToHighlight(req.params.id, storyId, req.session.userId);
      res.json({ ok: true });
    } catch (e) {
      if (e && e.status) return res.status(e.status).json({ error: e.message });
      throw e;
    }
  })
);

app.post(
  '/api/highlights/:id/delete',
  requireUserApi,
  asyncRoute(async (req, res) => {
    await stories.deleteHighlight(req.params.id, req.session.userId);
    res.json({ ok: true });
  })
);

async function handleDeleteStory(req, res) {
  const uid = req.session && req.session.userId;
  const isSuper = !!(req.session && req.session.isAdmin && req.session.adminRole === 'superadmin');
  if (!uid && !isSuper) return res.status(401).json({ error: 'Bu işlem için giriş yapmalısın.', loginRequired: true });

  const story = await stories.getById(req.params.id);
  if (!story) return res.status(404).json({ error: 'Anlık bulunamadı.' });
  if (!isSuper && story.userId !== uid) return res.status(403).json({ error: 'Yalnızca kendi Anlığını silebilirsin.' });

  await stories.remove(story.id);
  if (story.publicId) {
    runInBackground('destroy-story-media', () =>
      cloudinary.uploader.destroy(story.publicId, { resource_type: story.type === 'video' ? 'video' : 'image' })
    );
  }
  res.json({ ok: true });
}

app.delete('/api/stories/:id', asyncRoute(handleDeleteStory));
app.post('/api/stories/:id/delete', asyncRoute(handleDeleteStory));

// Süresi (24 saat) dolan anlıkları arka planda sessizce temizle
const purgeTimer = setInterval(async () => {
  try {
    const expired = await stories.purgeExpired(Date.now());
    for (const s of expired) {
      if (s.publicId) {
        cloudinary.uploader.destroy(s.publicId, { resource_type: s.type === 'video' ? 'video' : 'image' }).catch(() => {});
      }
    }
  } catch {}
}, 30 * 60 * 1000);
if (purgeTimer && typeof purgeTimer.unref === 'function') purgeTimer.unref();
