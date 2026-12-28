// Anı sayfası (/m/:id), yorumlar (yanıt zinciri + sabitleme), emoji tepkileri ve rastgele anı.
const core = require('../core');
const { SAFE_CLOUD_URL, app, asyncRoute, requireUserApi, createRateLimiter, db, users, likes, viewsStore, renderNameHtml, ROOT } = core;
const path = require('path');
const social = require('../../social');
const { notifyAsync, runInBackground } = require('../notify');
const { renderRich, extractMentions, escapeHtml } = require('../lib/richtext');
const { cloudImg, videoPoster } = require('../lib/cloud');
const { getSnapshot, invalidateSnapshot, seenKeyFor } = require('../snapshot');
const { buildThread, countThread } = require('../lib/threads');
const { findRelatedMemories, findNeighborMemories } = require('../lib/related');
const { normalizeCustomization } = require('../lib/profileCustomization');
const typingStore = require('../lib/typing');
const pointsLib = require('../lib/points');
const customEmojis = require('../lib/customEmojis');
const gifsLib = require('../lib/gifs');
const blocks = require('../../blocks');
const photoTags = require('../../photoTags');

app.locals.renderRich = renderRich;
app.locals.renderReactionHtml = function renderReactionHtml(token) {
  const code = customEmojis.parseCustomReactionToken(token);
  if (code) {
    const hit = customEmojis.getCachedEmojiMap().get(code);
    if (hit && hit.imageUrl) {
      return `<img class="custom-emoji react-custom-emoji" src="${escapeHtml(hit.imageUrl)}" alt=":${code}:" title=":${code}:" loading="lazy" decoding="async" />`;
    }
  }
  return escapeHtml(token);
};
app.locals.formatRelativeTime = require('../lib/time').formatRelativeTime;
app.locals.formatFullDate = require('../lib/time').formatFullDate;
app.locals.cloudImg = cloudImg;

const commentLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 20, message: 'Çok hızlı yorum yazıyorsun. Biraz bekleyip tekrar dene.' });
const reactLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 120, message: 'Çok fazla tepki verdin. Biraz bekle.' });
const likersLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 90, message: 'Çok fazla istek. Biraz bekle.' });
const commentLikeLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 120, message: 'Çok fazla beğeni işlemi yaptın. Biraz bekle.' });
const typingLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 120, message: 'Çok fazla istek.' });
const gifSearchLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 60, message: 'Çok hızlı GIF arıyorsun. Biraz bekle.' });
const VOICE_MAX_DURATION_SEC = 15;

function viewer(req) {
  return {
    id: req.session && req.session.userId,
    isAdmin: !!(req.session && req.session.isAdmin),
    isSuper: !!(req.session && req.session.isAdmin && req.session.adminRole === 'superadmin'),
  };
}

// Düz yorum listesi -> gösterime hazır alanlar (üst yorum / yanıt ayrımı, sabitleme yetkisi)
async function serializeComments(rows, v, ownerId) {
  const [authors, likeInfo] = await Promise.all([
    users.getUsersByIds(rows.map((r) => r.userId)),
    // beğeni tablosu henüz yoksa yorumlar yine görünür (beğeni sayısı 0)
    social.commentLikes(rows.map((r) => r.id), v.id).catch(() => ({ counts: {}, mine: new Set() })),
  ]);
  return rows.map((r) => {
    const a = authors[r.userId];
    const name = a ? a.username : 'silinmiş hesap';
    return {
      id: r.id,
      userId: r.userId,
      parentId: r.parentId || null,
      pinnedAt: r.pinnedAt || null,
      editedAt: r.editedAt || null,
      username: name,
      avatarUrl: a ? a.avatarUrl : null,
      nameHtml: renderNameHtml(name, a && a.nameStyle),
      bodyHtml: r.body ? renderRich(r.body) : '',
      body: r.body || '', // düzenleme kutusunu doldurmak için ham metin
      audioUrl: r.audioUrl || null,
      audioDurationSec: r.audioDurationSec || null,
      gifUrl: r.gifUrl || null,
      createdAt: r.createdAt,
      likes: likeInfo.counts[r.id] || 0,
      likedByMe: likeInfo.mine.has(r.id),
      byOwner: !!ownerId && r.userId === ownerId, // yorumu anı sahibi yazdı
      isMine: !!v.id && v.id === r.userId,
      canEdit: !!v.id && v.id === r.userId, // yalnızca yorum sahibi düzenler
      canDelete: v.isSuper || (!!v.id && (v.id === r.userId || v.id === ownerId)),
      // yalnızca anı sahibi (ya da süper admin) ÜST yorumlardan birini sabitleyebilir
      canPin: !r.parentId && (v.isSuper || (!!v.id && v.id === ownerId)),
    };
  });
}

// ---------- Anı sayfası (paylaşılabilir bağlantı + önizleme etiketleri) ----------
app.get(
  '/m/:id',
  asyncRoute(async (req, res) => {
    const v = viewer(req);
    const [item, blockedIds] = await Promise.all([
      db.getItemById(req.params.id),
      v.id ? blocks.getBlockedIds(v.id) : Promise.resolve(new Set()),
    ]);
    // Taslaklar kimseye (sahibine bile) anı sayfası olarak açılmaz; engellenen kullanıcının veya ortağın anısı engelleyene gösterilmez.
    // Zamanlanmış anıları (scheduled_at > şimdi) yalnızca sahibi, kabul edilmiş ortak kullanıcı veya admin görebilir.
    const isOwnerBlocked = !!(item && item.userId && blockedIds.has(item.userId));
    const isCollabBlocked = !!(item && item.collaboratorId && item.collabStatus === 'accepted' && blockedIds.has(item.collaboratorId));
    const isAcceptedCollabViewer = !!(item && v.id && item.collaboratorId === v.id && item.collabStatus === 'accepted');
    const isPendingCollabViewer = !!(item && v.id && item.collaboratorId === v.id && item.collabStatus === 'pending');
    const isOwnerViewer = !!(item && v.id && item.userId === v.id);
    const isScheduledFuture = !!(item && !db.isPublishedNow(item));
    const canSeeScheduled = !isScheduledFuture || v.isAdmin || isOwnerViewer || isAcceptedCollabViewer;
    const isArchived = !!(item && db.isArchived(item));
    const canSeeArchived = !isArchived || v.isAdmin || isOwnerViewer;
    const allowed =
      item &&
      !item.deletedAt &&
      !isOwnerBlocked &&
      !isCollabBlocked &&
      item.status !== 'draft' &&
      canSeeScheduled &&
      canSeeArchived &&
      (item.status === 'approved' || v.isAdmin || isOwnerViewer || isAcceptedCollabViewer || (isPendingCollabViewer && !isScheduledFuture));
    if (!allowed) {
      res.set('Cache-Control', 'no-store');
      return res.status(404).sendFile(path.join(ROOT, 'public', '404.html'));
    }
    if (isScheduledFuture || isArchived || item.status !== 'approved') {
      res.set('Cache-Control', 'no-store');
    }

    // Benzersiz görüntülenmeyi arka planda kaydet (yalnızca herkese açık yayındaki anılar için)
    if (db.isPubliclyVisible(item)) {
      viewsStore.markSeen([item.id], seenKeyFor(req)).catch(() => {});
    }

    const userIdsToFetch = [item.userId, item.collaboratorId && item.collabStatus === 'accepted' ? item.collaboratorId : null].filter(Boolean);
    const [ownerMap, likeTotal, likedSet, reactions, commentRows, me, snap, rawPhotoTags] = await Promise.all([
      userIdsToFetch.length ? users.getUsersByIds(userIdsToFetch) : Promise.resolve({}),
      likes.countLikesForItemIds([item.id]),
      v.id ? likes.getLikedSetForIp('u:' + v.id) : Promise.resolve(new Set()),
      social.reactionSummary(item.id, v.id).catch(() => ({ counts: {}, mine: [] })),
      social.listComments(item.id).catch(() => []),
      v.id ? users.findUserById(v.id) : Promise.resolve(null),
      getSnapshot().catch(() => ({ items: [] })),
      photoTags.listForMemory(item.id).catch(() => []),
      customEmojis.listEmojis().catch(() => []),
    ]);
    const tagUserIds = [...new Set(rawPhotoTags.map((t) => t.taggedUserId))];
    const tagUserMap = tagUserIds.length ? await users.getUsersByIds(tagUserIds).catch(() => ({})) : {};
    const resolvedPhotoTags = rawPhotoTags
      .map((t) => {
        const u = tagUserMap[t.taggedUserId];
        if (!u || blockedIds.has(u.id)) return null;
        return { mediaIndex: t.mediaIndex, username: u.username, xPct: t.xPct, yPct: t.yPct };
      })
      .filter(Boolean);
    const visibleSnap = blockedIds.size > 0 ? (snap.items || []).filter((i) => !blockedIds.has(i.userId)) : (snap.items || []);
    const relatedMemories = item.status === 'approved' ? findRelatedMemories(visibleSnap, item, 6) : [];
    const neighbors = item.status === 'approved' ? findNeighborMemories(visibleSnap, item.id) : { prev: null, next: null };

    // Alıntılanan anı (Quote / Remix) + bu anıya gelen yanıt anıları
    let quotedMemory = null;
    if (item.quotedMemoryId) {
      let q = snap && snap.byId ? snap.byId.get(item.quotedMemoryId) : null;
      if (!q) q = await db.getItemById(item.quotedMemoryId).catch(() => null);
      const qBlocked = !!(q && q.userId && blockedIds.has(q.userId));
      const qCollabBlocked = !!(q && q.collaboratorId && q.collabStatus === 'accepted' && blockedIds.has(q.collaboratorId));
      if (q && db.isPubliclyVisible(q) && !qBlocked && !qCollabBlocked) {
        const qSpoiler = !!q.isSpoiler;
        quotedMemory = {
          available: true,
          id: q.id,
          uploaderName: q.uploaderName,
          caption: String(q.caption || '').slice(0, 100),
          type: q.type,
          isSpoiler: qSpoiler,
          spoilerLabel: q.spoilerLabel || '',
          thumbUrl: qSpoiler
            ? null
            : q.type === 'video'
              ? (q.thumbnailUrl ? cloudImg(q.thumbnailUrl, 200) : videoPoster(q.url, 200))
              : cloudImg(q.url, 200),
        };
      } else {
        quotedMemory = { available: false };
      }
    }
    const allQuoteReplies = item.status === 'approved'
      ? visibleSnap
          .filter((x) => x.quotedMemoryId === item.id && db.isPubliclyVisible(x))
          .sort((a, b) => b.createdAt - a.createdAt)
      : [];
    const quoteReplyCount = allQuoteReplies.length;
    const quoteReplies = allQuoteReplies.slice(0, 12);
    const visibleComments = blockedIds.size > 0 ? commentRows.filter((c) => !blockedIds.has(c.userId)) : commentRows;
    const ownerRaw = ownerMap[item.userId] || { username: item.uploaderName, avatarUrl: null, nameStyle: null, profileCustomization: {} };
    const ownerInfo = { ...ownerRaw, profileCustomization: normalizeCustomization(ownerRaw.profileCustomization) };
    const collabRaw = item.collaboratorId && item.collabStatus === 'accepted' ? ownerMap[item.collaboratorId] || null : null;
    const collaboratorInfo = collabRaw ? { username: collabRaw.username, avatarUrl: collabRaw.avatarUrl || null, nameStyle: collabRaw.nameStyle || null } : null;
    const thread = buildThread(await serializeComments(visibleComments, v, item.userId));
    const isOwner = !!v.id && v.id === item.userId;
    const isAcceptedCollab = !!v.id && item.collaboratorId === v.id && item.collabStatus === 'accepted';
    const isPendingCollab = !!v.id && item.collaboratorId === v.id && item.collabStatus === 'pending';

    const base = `${req.protocol}://${req.get('host')}`;
    const isSpoiler = !!item.isSpoiler;
    const rawOgImage = item.type === 'video'
      ? (item.thumbnailUrl ? cloudImg(item.thumbnailUrl, 1200) : videoPoster(item.url, 1200))
      : cloudImg(item.url, 1200);
    const ogImage = isSpoiler ? `${base}/img/logo-192.png` : rawOgImage;
    const ogOwnerText = collaboratorInfo ? `${ownerInfo.username} ve ${collaboratorInfo.username}` : ownerInfo.username;
    const ogDescription = isSpoiler
      ? (item.spoilerLabel ? `Spoiler (${item.spoilerLabel}) — Görmek için CroShy Anı'nda aç` : 'Spoiler içerik — Görmek için CroShy Anı\'nda aç')
      : String(item.caption || 'CroShy Anı\'nda paylaşılan bir anı').slice(0, 160);
    res.render('memory', {
      item,
      tags: item.tags || [],
      owner: ownerInfo,
      ownerNameHtml: renderNameHtml(ownerInfo.username, ownerInfo.nameStyle),
      collaborator: collaboratorInfo,
      collaboratorNameHtml: collaboratorInfo ? renderNameHtml(collaboratorInfo.username, collaboratorInfo.nameStyle) : null,
      isPendingCollab,
      likeTotal,
      likedByMe: likedSet.has(item.id),
      reactions,
      EMOJIS: social.EMOJIS,
      comments: thread,
      commentTotal: countThread(thread),
      commentsDisabled: !!item.commentsDisabled,
      photoTags: resolvedPhotoTags,
      quotedMemory,
      quoteReplies,
      quoteReplyCount,
      isScheduledFuture,
      relatedMemories,
      neighbors,
      loggedIn: !!v.id,
      isOwner,
      isAdmin: v.isAdmin,
      canViewInsights: isOwner || isAcceptedCollab || v.isAdmin,
      canToggleComments: isOwner || v.isSuper,
      isArchived,
      canArchive: isOwner || v.isSuper,
      viewerUser: me ? { username: me.username, avatarUrl: me.avatarUrl || null, nameHtml: renderNameHtml(me.username, me.nameStyle) } : null,
      isPinnedOnProfile: !!(me && me.pinnedItemId === item.id),
      canInteract: !!v.id && !(me && me.banned),
      pageUrl: `${base}/m/${item.id}`,
      ogImage,
      ogTitle: `${ogOwnerText} bir anı paylaştı — CroShy Anı`,
      ogDescription,
    });
  })
);

// ---------- Önceki / Sonraki anı komşuları ----------
app.get(
  '/api/memory/:id/neighbors',
  asyncRoute(async (req, res) => {
    const v = viewer(req);
    const [snap, blockedIds] = await Promise.all([
      getSnapshot(),
      v.id ? blocks.getBlockedIds(v.id) : Promise.resolve(new Set()),
    ]);
    const target = snap.byId && snap.byId.get(req.params.id);
    if (!target || !db.isPubliclyVisible(target) || (target.userId && blockedIds.has(target.userId))) return res.status(404).json({ error: 'Bulunamadı.' });
    const visible = (snap.items || []).filter((i) => db.isPubliclyVisible(i) && !blockedIds.has(i.userId));
    res.json(findNeighborMemories(visible, target.id));
  })
);

// ---------- Rastgele anı (engellenen kullanıcıları atlar, önbellekten hızlı seçer) ----------
app.get(
  '/random',
  asyncRoute(async (req, res) => {
    const v = viewer(req);
    const [snap, blockedIds] = await Promise.all([
      getSnapshot().catch(() => ({ items: [] })),
      v.id ? blocks.getBlockedIds(v.id).catch(() => new Set()) : Promise.resolve(new Set()),
    ]);
    const pool = (snap.items || []).filter(
      (i) => db.isPubliclyVisible(i) && !blockedIds.has(i.userId) && !(i.collaborator && blockedIds.has(i.collaborator.id))
    );
    if (pool.length > 0) {
      const picked = pool[Math.floor(Math.random() * pool.length)];
      return res.redirect(`/m/${picked.id}`);
    }
    const id = await db.getRandomApprovedId();
    res.redirect(id ? `/m/${id}` : '/');
  })
);

// ---------- Yorumlar ----------
app.get(
  '/api/memory/:id/comments',
  asyncRoute(async (req, res) => {
    const v = viewer(req);
    const [item, blockedIds] = await Promise.all([
      db.getItemById(req.params.id),
      v.id ? blocks.getBlockedIds(v.id) : Promise.resolve(new Set()),
    ]);
    if (!item || !db.isPubliclyVisible(item) || (item.userId && blockedIds.has(item.userId))) {
      const canPriv =
        item &&
        item.status === 'approved' &&
        !item.deletedAt &&
        (v.isAdmin || (!!v.id && item.userId === v.id) || (!!v.id && item.collaboratorId === v.id && item.collabStatus === 'accepted'));
      if (!canPriv || (item && item.userId && blockedIds.has(item.userId))) {
        return res.status(404).json({ error: 'Bulunamadı.' });
      }
    }
    const rows = await social.listComments(item.id);
    const visible = blockedIds.size > 0 ? rows.filter((c) => !blockedIds.has(c.userId)) : rows;
    const thread = buildThread(await serializeComments(visible, v, item.userId));
    res.json({ comments: thread, total: countThread(thread) });
  })
);

app.post(
  '/api/memory/:id/comments',
  requireUserApi,
  commentLimiter,
  asyncRoute(async (req, res) => {
    const parentIdRaw = req.body.parentId ? Number(req.body.parentId) : null;
    const [item, me, parent] = await Promise.all([
      db.getItemById(req.params.id),
      users.findUserById(req.session.userId),
      parentIdRaw ? social.getComment(parentIdRaw) : Promise.resolve(null),
    ]);
    if (!item || !db.isPubliclyVisible(item)) return res.status(404).json({ error: 'Bulunamadı.' });
    if (item.commentsDisabled) return res.status(403).json({ error: 'Bu anıda yorumlar kapatılmış.' });
    if (!me) return res.status(401).json({ error: 'Hesap bulunamadı.', loginRequired: true });
    if (me.banned) return res.status(403).json({ error: 'Hesabının yorum yazma yetkisi kaldırılmış.' });

    const body = String(req.body.body || '').trim();
    const rawAudioUrl = String(req.body.audioUrl || '').trim();
    let audioUrl = null;
    let audioDurationSec = null;
    if (rawAudioUrl) {
      const cloud = process.env.CLOUDINARY_CLOUD_NAME || '';
      if (!SAFE_CLOUD_URL.test(rawAudioUrl) || (cloud && !rawAudioUrl.startsWith(`https://res.cloudinary.com/${cloud}/`))) {
        return res.status(400).json({ error: 'Geçersiz ses kaydı kaynağı.' });
      }
      const dur = Number(req.body.audioDurationSec);
      if (!Number.isFinite(dur) || dur <= 0 || dur > VOICE_MAX_DURATION_SEC + 0.5) {
        return res.status(400).json({ error: `Sesli yorum en fazla ${VOICE_MAX_DURATION_SEC} saniye olabilir.` });
      }
      audioUrl = rawAudioUrl;
      audioDurationSec = Math.min(VOICE_MAX_DURATION_SEC, Math.max(0.5, Math.round(dur * 10) / 10));
    }
    const gifCheck = gifsLib.sanitizeGifUrl(req.body.gifUrl, { cloudName: process.env.CLOUDINARY_CLOUD_NAME || '' });
    if (!gifCheck.ok) return res.status(400).json({ error: gifCheck.error });
    const gifUrl = gifCheck.url;

    if (body.length < 1 && !audioUrl && !gifUrl) return res.status(400).json({ error: 'Yorum boş olamaz.' });
    if (body.length > 300) return res.status(400).json({ error: 'Yorum en fazla 300 karakter olabilir.' });

    // Yanıt: tek seviye — bir yanıta yanıt verilirse aynı üst yorumun altına eklenir
    let rootId = null;
    if (parentIdRaw) {
      if (!parent || parent.itemId !== item.id) return res.status(404).json({ error: 'Yanıt verilen yorum bulunamadı.' });
      rootId = parent.parentId || parent.id;
    }

    const c = await social.addComment({ itemId: item.id, userId: me.id, body, parentId: rootId, audioUrl, audioDurationSec, gifUrl });
    typingStore.clearTyping(item.id, me.id);
    invalidateSnapshot();

    // Bildirim, puan ve bahsetme (mention) taramasını yanıtı bloklamadan arka planda yürüt
    const commentLink = `/m/${item.id}#comment-${c.id}`;
    const snippet = body ? body.slice(0, 60) : (audioUrl ? 'Sesli yorum' : 'GIF yorum');
    runInBackground('comment-notifications', async () => {
      pointsLib.awardPoints(me.id, 'comment', { dedupeKey: `comment:${c.id}` }).catch(() => {});
      const notified = new Set([me.id]);
      if (parent && parent.userId !== me.id) {
        notified.add(parent.userId);
        notifyAsync(parent.userId, { type: 'comment', text: `${me.username} yorumuna yanıt verdi: “${snippet}”`, link: commentLink, dedupeKey: `reply:${c.id}` });
      }
      if (item.userId && !notified.has(item.userId)) {
        notified.add(item.userId);
        notifyAsync(item.userId, { type: 'comment', text: `${me.username} anına yorum yaptı: “${snippet}”`, link: commentLink, dedupeKey: `comment:${c.id}` });
      }
      if (item.collaboratorId && item.collabStatus === 'accepted' && !notified.has(item.collaboratorId)) {
        notified.add(item.collaboratorId);
        notifyAsync(item.collaboratorId, { type: 'comment', text: `${me.username} ortak anına yorum yaptı: “${snippet}”`, link: commentLink, dedupeKey: `comment_collab:${c.id}:${item.collaboratorId}` });
      }
      const mentions = body ? extractMentions(body) : [];
      if (mentions.length > 0) {
        const mentionedUsers = await users.findUsersByUsernames(mentions);
        for (const u of mentionedUsers) {
          if (notified.has(u.id)) continue;
          notified.add(u.id);
          notifyAsync(u.id, { type: 'mention', text: `${me.username} bir yorumda seni etiketledi: “${snippet}”`, link: commentLink, dedupeKey: `cmention:${c.id}:${u.id}` });
        }
      }
    });

    const out = {
      id: c.id,
      userId: c.userId,
      parentId: c.parentId || null,
      pinnedAt: c.pinnedAt || null,
      editedAt: c.editedAt || null,
      username: me.username,
      avatarUrl: me.avatarUrl || null,
      nameHtml: renderNameHtml(me.username, me.nameStyle),
      bodyHtml: c.body ? renderRich(c.body) : '',
      body: c.body || '',
      audioUrl: c.audioUrl || null,
      audioDurationSec: c.audioDurationSec || null,
      gifUrl: c.gifUrl || null,
      createdAt: c.createdAt,
      likes: 0,
      likedByMe: false,
      byOwner: !!item.userId && c.userId === item.userId,
      isMine: true,
      canEdit: true,
      canDelete: true,
      canPin: !c.parentId && (viewer(req).isSuper || (!!me.id && me.id === item.userId)),
      replies: [],
    };
    res.json({ ok: true, comment: out });
  })
);

app.post(
  '/api/comments/:id/delete',
  requireUserApi,
  asyncRoute(async (req, res) => {
    const c = await social.getComment(Number(req.params.id));
    if (!c) return res.status(404).json({ error: 'Bulunamadı.' });
    const item = await db.getAnyItemById(c.itemId);
    const v = viewer(req);
    const allowed = v.isSuper || v.id === c.userId || (item && item.userId === v.id);
    if (!allowed) return res.status(403).json({ error: 'Bu yorumu silme yetkin yok.' });
    await social.deleteComment(c.id); // yanıtları da silinir
    invalidateSnapshot();
    res.json({ ok: true });
  })
);

// ---------- Yorum beğen / beğeniyi geri al ----------
app.post(
  '/api/comments/:id/like',
  requireUserApi,
  commentLikeLimiter,
  asyncRoute(async (req, res) => {
    const [c, me] = await Promise.all([social.getComment(Number(req.params.id)), users.findUserById(req.session.userId)]);
    if (!c) return res.status(404).json({ error: 'Bulunamadı.' });
    if (!me) return res.status(401).json({ error: 'Hesap bulunamadı.', loginRequired: true });
    if (me.banned) return res.status(403).json({ error: 'Hesabının etkileşim yetkisi kaldırılmış.' });
    const item = await db.getItemById(c.itemId);
    if (!item || !db.isPubliclyVisible(item)) return res.status(404).json({ error: 'Bulunamadı.' });

    const r = await social.toggleCommentLike(c.id, me.id);
    if (r.liked && c.userId !== me.id) {
      notifyAsync(c.userId, { type: 'like', text: `${me.username} yorumunu beğendi ❤️`, link: `/m/${item.id}#comment-${c.id}`, dedupeKey: `clike:${c.id}:${me.id}` });
    }
    res.json({ ok: true, liked: r.liked, count: r.count });
  })
);

// ---------- Yorumu düzenle (YALNIZCA yorum sahibi, en fazla 300 karakter; edited_at güncellenir) ----------
app.post(
  '/api/comments/:id/edit',
  requireUserApi,
  commentLimiter,
  asyncRoute(async (req, res) => {
    const [c, me] = await Promise.all([social.getComment(Number(req.params.id)), users.findUserById(req.session.userId)]);
    if (!c) return res.status(404).json({ error: 'Bulunamadı.' });
    if (!me) return res.status(401).json({ error: 'Hesap bulunamadı.', loginRequired: true });
    if (me.banned) return res.status(403).json({ error: 'Hesabının yorum yazma yetkisi kaldırılmış.' });
    if (c.userId !== me.id) return res.status(403).json({ error: 'Yalnızca kendi yorumunu düzenleyebilirsin.' });
    const item = await db.getItemById(c.itemId);
    if (!item || !db.isPubliclyVisible(item)) return res.status(404).json({ error: 'Bulunamadı.' });

    const body = String((req.body && req.body.body) || '').trim();
    if (body.length < 1) return res.status(400).json({ error: 'Yorum boş olamaz.' });
    if (body.length > 300) return res.status(400).json({ error: 'Yorum en fazla 300 karakter olabilir.' });

    let updated = c;
    if (body !== c.body) {
      updated = await social.editComment(c.id, me.id, body); // metin değişmediyse "düzenlendi" işaretlenmez
      if (!updated) return res.status(404).json({ error: 'Bulunamadı.' });
      invalidateSnapshot();
      const mentions = extractMentions(body);
      if (mentions.length > 0) {
        runInBackground('comment-edit-mentions', async () => {
          for (const u of await users.findUsersByUsernames(mentions)) {
            if (u.id === me.id) continue;
            notifyAsync(u.id, { type: 'mention', text: `${me.username} bir yorumda seni etiketledi: “${body.slice(0, 60)}”`, link: `/m/${item.id}#comment-${c.id}`, dedupeKey: `cmention:${c.id}:${u.id}` });
          }
        });
      }
    }
    res.json({ ok: true, comment: { id: updated.id, body: updated.body, bodyHtml: renderRich(updated.body), editedAt: updated.editedAt || null } });
  })
);

// ---------- Yorumu sabitle / kaldır (yalnızca anı sahibi; bir anıda en fazla 1 sabit yorum) ----------
app.post(
  '/api/comments/:id/pin',
  requireUserApi,
  asyncRoute(async (req, res) => {
    const c = await social.getComment(Number(req.params.id));
    if (!c) return res.status(404).json({ error: 'Bulunamadı.' });
    const item = await db.getItemById(c.itemId);
    if (!item || !db.isPubliclyVisible(item)) return res.status(404).json({ error: 'Bulunamadı.' });
    const v = viewer(req);
    if (!(v.isSuper || (v.id && v.id === item.userId))) return res.status(403).json({ error: 'Yorumları yalnızca anı sahibi sabitleyebilir.' });
    if (c.parentId) return res.status(400).json({ error: 'Yalnızca ana yorumlar sabitlenebilir.' });

    const pin = req.body.pinned !== false;
    await social.setPinned(item.id, pin ? c.id : null);
    if (pin && c.userId !== v.id) {
      notifyAsync(c.userId, { type: 'comment', text: 'Yorumun anı sahibi tarafından en üste sabitlendi 📌', link: `/m/${item.id}#comment-${c.id}`, dedupeKey: `pin:${c.id}` });
    }
    res.json({ ok: true, pinned: pin });
  })
);

// ---------- Emoji tepkileri ----------
app.get(
  '/api/memory/:id/reactions',
  asyncRoute(async (req, res) => {
    const item = await db.getItemById(req.params.id);
    if (!item || !db.isPubliclyVisible(item)) return res.status(404).json({ error: 'Bulunamadı.' });
    res.json(await social.reactionSummary(item.id, viewer(req).id));
  })
);

// Beğenenler listesi (herkese açık; kullanıcı adı + avatar + renkli isim)
app.get(
  '/api/memory/:id/likes',
  likersLimiter,
  asyncRoute(async (req, res) => {
    const item = await db.getItemById(req.params.id);
    if (!item || !db.isPubliclyVisible(item)) return res.status(404).json({ error: 'Bulunamadı.' });
    const [ids, total] = await Promise.all([likes.listLikerIds(item.id, 200), likes.countLikesForItemIds([item.id])]);
    const map = await users.getUsersByIds(ids);
    const list = ids
      .map((id) => map[id])
      .filter(Boolean) // silinmiş hesaplar atlanır
      .map((u) => ({ username: u.username, avatarUrl: u.avatarUrl || null, nameHtml: renderNameHtml(u.username, u.nameStyle) }));
    // "others": hesabı gösterilemeyenler (eski anonim beğeniler / silinen hesaplar / ilk 200 sınırı)
    res.set('Cache-Control', 'no-store');
    res.json({ total, users: list, others: Math.max(0, total - list.length) });
  })
);

app.post(
  '/api/memory/:id/react',
  requireUserApi,
  reactLimiter,
  asyncRoute(async (req, res) => {
    const emoji = String(req.body.emoji || '').trim();
    const isStd = social.EMOJIS.includes(emoji);
    const customHit = isStd ? null : await customEmojis.isValidCustomReaction(emoji);
    if (!isStd && !customHit) return res.status(400).json({ error: 'Geçersiz tepki.' });

    const [item, me] = await Promise.all([db.getItemById(req.params.id), users.findUserById(req.session.userId)]);
    if (!item || !db.isPubliclyVisible(item)) return res.status(404).json({ error: 'Bulunamadı.' });
    if (!me) return res.status(401).json({ error: 'Hesap bulunamadı.', loginRequired: true });
    if (me.banned) return res.status(403).json({ error: 'Hesabının etkileşim yetkisi kaldırılmış.' });

    const r = await social.toggleReaction(item.id, me.id, emoji);
    invalidateSnapshot(); // kartlardaki "en çok verilen 2 tepki" güncel kalsın
    if (r.active) {
      if (item.userId && item.userId !== me.id) {
        notifyAsync(item.userId, { type: 'reaction', text: `${me.username} anına ${emoji} tepkisi verdi`, link: `/m/${item.id}`, dedupeKey: `react:${item.id}:${me.id}:${emoji}` });
      }
      if (item.collaboratorId && item.collabStatus === 'accepted' && item.collaboratorId !== me.id && item.collaboratorId !== item.userId) {
        notifyAsync(item.collaboratorId, { type: 'reaction', text: `${me.username} ortak anına ${emoji} tepkisi verdi`, link: `/m/${item.id}`, dedupeKey: `react_collab:${item.id}:${me.id}:${emoji}` });
      }
    }
    res.json({ ok: true, active: r.active, summary: await social.reactionSummary(item.id, me.id) });
  })
);

// ---------- Özel Topluluk Emojileri (herkese açık önbellekli liste) ----------
app.get(
  '/api/emojis',
  asyncRoute(async (req, res) => {
    const list = await customEmojis.listEmojis().catch(() => []);
    res.set('Cache-Control', 'public, max-age=60');
    res.json({ emojis: list.map((e) => ({ id: e.id, shortcode: e.shortcode, imageUrl: e.imageUrl })) });
  })
);

// ---------- Yorum GIF Arama Proxy (Tenor / Giphy / Yerleşik Güvenli Koleksiyon) ----------
app.get(
  '/api/gifs/search',
  gifSearchLimiter,
  asyncRoute(async (req, res) => {
    const q = String(req.query.q || '').trim().slice(0, 60);
    const limit = Math.max(1, Math.min(24, Number(req.query.limit) || 18));
    const result = await gifsLib.searchGifs(q, { limit });
    res.set('Cache-Control', 'public, max-age=60');
    res.json({ ok: true, source: result.source, gifs: result.gifs });
  })
);

// ---------- Canlı "Yorum Yazılıyor…" Göstergesi (bellek içi TTL ~6 sn) ----------
app.post(
  '/api/memory/:id/typing',
  requireUserApi,
  typingLimiter,
  asyncRoute(async (req, res) => {
    const active = req.body && req.body.typing !== false;
    typingStore.markTyping(req.params.id, req.session.userId, req.session.username || '', active);
    res.json({ ok: true });
  })
);

app.get(
  '/api/memory/:id/typing',
  asyncRoute(async (req, res) => {
    const v = viewer(req);
    const blockedIds = v.id ? await blocks.getBlockedIds(v.id).catch(() => new Set()) : null;
    const list = typingStore.getTyping(req.params.id, { excludeUserId: v.id, blockedIds });
    res.set('Cache-Control', 'no-store');
    res.json({ users: list });
  })
);
