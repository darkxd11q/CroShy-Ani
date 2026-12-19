// Anı sayfası (/m/:id), yorumlar (yanıt zinciri + sabitleme), emoji tepkileri ve rastgele anı.
const core = require('../core');
const { app, asyncRoute, requireUserApi, createRateLimiter, db, users, likes, renderNameHtml, ROOT } = core;
const path = require('path');
const social = require('../../social');
const { notifyAsync, runInBackground } = require('../notify');
const { renderRich, extractMentions } = require('../lib/richtext');
const { cloudImg, videoPoster } = require('../lib/cloud');
const { getSnapshot, invalidateSnapshot } = require('../snapshot');
const { buildThread, countThread } = require('../lib/threads');
const { findRelatedMemories, findNeighborMemories } = require('../lib/related');
const blocks = require('../../blocks');

app.locals.renderRich = renderRich;
app.locals.formatRelativeTime = require('../lib/time').formatRelativeTime;
app.locals.formatFullDate = require('../lib/time').formatFullDate;
app.locals.cloudImg = cloudImg;

const commentLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 20, message: 'Çok hızlı yorum yazıyorsun. Biraz bekleyip tekrar dene.' });
const reactLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 120, message: 'Çok fazla tepki verdin. Biraz bekle.' });
const likersLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 90, message: 'Çok fazla istek. Biraz bekle.' });
const commentLikeLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 120, message: 'Çok fazla beğeni işlemi yaptın. Biraz bekle.' });

function viewer(req) {
  return {
    id: req.session && req.session.userId,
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
      bodyHtml: renderRich(r.body),
      body: r.body, // düzenleme kutusunu doldurmak için ham metin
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
    // Taslaklar kimseye (sahibine bile) anı sayfası olarak açılmaz; engellenen kullanıcının anısı engelleyene gösterilmez
    const isOwnerBlocked = !!(item && item.userId && blockedIds.has(item.userId));
    const allowed = item && !isOwnerBlocked && item.status !== 'draft' && (item.status === 'approved' || v.isSuper || (v.id && v.id === item.userId));
    if (!allowed) return res.status(404).sendFile(path.join(ROOT, 'public', '404.html'));

    const [owner, likeTotal, likedSet, reactions, commentRows, me, snap] = await Promise.all([
      item.userId ? users.getUsersByIds([item.userId]) : Promise.resolve({}),
      likes.countLikesForItemIds([item.id]),
      v.id ? likes.getLikedSetForIp('u:' + v.id) : Promise.resolve(new Set()),
      social.reactionSummary(item.id, v.id).catch(() => ({ counts: {}, mine: [] })),
      social.listComments(item.id).catch(() => []),
      v.id ? users.findUserById(v.id) : Promise.resolve(null),
      getSnapshot().catch(() => ({ items: [] })),
    ]);
    const visibleSnap = blockedIds.size > 0 ? (snap.items || []).filter((i) => !blockedIds.has(i.userId)) : (snap.items || []);
    const relatedMemories = item.status === 'approved' ? findRelatedMemories(visibleSnap, item, 6) : [];
    const neighbors = item.status === 'approved' ? findNeighborMemories(visibleSnap, item.id) : { prev: null, next: null };
    const visibleComments = blockedIds.size > 0 ? commentRows.filter((c) => !blockedIds.has(c.userId)) : commentRows;
    const ownerInfo = owner[item.userId] || { username: item.uploaderName, avatarUrl: null, nameStyle: null };
    const thread = buildThread(await serializeComments(visibleComments, v, item.userId));

    const base = `${req.protocol}://${req.get('host')}`;
    const ogImage = item.type === 'video' ? videoPoster(item.url, 1200) : cloudImg(item.url, 1200);
    res.render('memory', {
      item,
      tags: item.tags || [],
      owner: ownerInfo,
      ownerNameHtml: renderNameHtml(ownerInfo.username, ownerInfo.nameStyle),
      likeTotal,
      likedByMe: likedSet.has(item.id),
      reactions,
      EMOJIS: social.EMOJIS,
      comments: thread,
      commentTotal: countThread(thread),
      relatedMemories,
      neighbors,
      loggedIn: !!v.id,
      isOwner: !!v.id && v.id === item.userId,
      viewerUser: me ? { username: me.username, avatarUrl: me.avatarUrl || null, nameHtml: renderNameHtml(me.username, me.nameStyle) } : null,
      isPinnedOnProfile: !!(me && me.pinnedItemId === item.id),
      canInteract: !!v.id && !(me && me.banned),
      pageUrl: `${base}/m/${item.id}`,
      ogImage,
      ogTitle: `${ownerInfo.username} bir anı paylaştı — CroShy Anı`,
      ogDescription: String(item.caption || 'CroShy Anı\'nda paylaşılan bir anı').slice(0, 160),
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
    if (!target || (target.userId && blockedIds.has(target.userId))) return res.status(404).json({ error: 'Bulunamadı.' });
    const visible = blockedIds.size > 0 ? snap.items.filter((i) => !blockedIds.has(i.userId)) : snap.items;
    res.json(findNeighborMemories(visible, target.id));
  })
);

// ---------- Rastgele anı ----------
app.get(
  '/random',
  asyncRoute(async (req, res) => {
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
    if (!item || item.status !== 'approved' || (item.userId && blockedIds.has(item.userId))) return res.status(404).json({ error: 'Bulunamadı.' });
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
    if (!item || item.status !== 'approved') return res.status(404).json({ error: 'Bulunamadı.' });
    if (!me) return res.status(401).json({ error: 'Hesap bulunamadı.', loginRequired: true });
    if (me.banned) return res.status(403).json({ error: 'Hesabının yorum yazma yetkisi kaldırılmış.' });

    const body = String(req.body.body || '').trim();
    if (body.length < 1) return res.status(400).json({ error: 'Yorum boş olamaz.' });
    if (body.length > 300) return res.status(400).json({ error: 'Yorum en fazla 300 karakter olabilir.' });

    // Yanıt: tek seviye — bir yanıta yanıt verilirse aynı üst yorumun altına eklenir
    let rootId = null;
    if (parentIdRaw) {
      if (!parent || parent.itemId !== item.id) return res.status(404).json({ error: 'Yanıt verilen yorum bulunamadı.' });
      rootId = parent.parentId || parent.id;
    }

    const c = await social.addComment({ itemId: item.id, userId: me.id, body, parentId: rootId });
    invalidateSnapshot();

    // Bildirim ve bahsetme (mention) taramasını yanıtı bloklamadan arka planda yürüt
    const commentLink = `/m/${item.id}#comment-${c.id}`;
    const snippet = body.slice(0, 60);
    runInBackground('comment-notifications', async () => {
      const notified = new Set([me.id]);
      if (parent && parent.userId !== me.id) {
        notified.add(parent.userId);
        notifyAsync(parent.userId, { type: 'comment', text: `${me.username} yorumuna yanıt verdi: “${snippet}”`, link: commentLink, dedupeKey: `reply:${c.id}` });
      }
      if (item.userId && !notified.has(item.userId)) {
        notified.add(item.userId);
        notifyAsync(item.userId, { type: 'comment', text: `${me.username} anına yorum yaptı: “${snippet}”`, link: commentLink, dedupeKey: `comment:${c.id}` });
      }
      const mentions = extractMentions(body);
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
      bodyHtml: renderRich(c.body),
      body: c.body,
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
    if (!item || item.status !== 'approved') return res.status(404).json({ error: 'Bulunamadı.' });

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
    if (!item || item.status !== 'approved') return res.status(404).json({ error: 'Bulunamadı.' });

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
    if (!item || item.status !== 'approved') return res.status(404).json({ error: 'Bulunamadı.' });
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
    if (!item || item.status !== 'approved') return res.status(404).json({ error: 'Bulunamadı.' });
    res.json(await social.reactionSummary(item.id, viewer(req).id));
  })
);

// Beğenenler listesi (herkese açık; kullanıcı adı + avatar + renkli isim)
app.get(
  '/api/memory/:id/likes',
  likersLimiter,
  asyncRoute(async (req, res) => {
    const item = await db.getItemById(req.params.id);
    if (!item || item.status !== 'approved') return res.status(404).json({ error: 'Bulunamadı.' });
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
    const emoji = String(req.body.emoji || '');
    if (!social.EMOJIS.includes(emoji)) return res.status(400).json({ error: 'Geçersiz tepki.' });

    const [item, me] = await Promise.all([db.getItemById(req.params.id), users.findUserById(req.session.userId)]);
    if (!item || item.status !== 'approved') return res.status(404).json({ error: 'Bulunamadı.' });
    if (!me) return res.status(401).json({ error: 'Hesap bulunamadı.', loginRequired: true });
    if (me.banned) return res.status(403).json({ error: 'Hesabının etkileşim yetkisi kaldırılmış.' });

    const r = await social.toggleReaction(item.id, me.id, emoji);
    invalidateSnapshot(); // kartlardaki "en çok verilen 2 tepki" güncel kalsın
    if (r.active && item.userId && item.userId !== me.id) {
      notifyAsync(item.userId, { type: 'reaction', text: `${me.username} anına ${emoji} tepkisi verdi`, link: `/m/${item.id}`, dedupeKey: `react:${item.id}:${me.id}:${emoji}` });
    }
    res.json({ ok: true, active: r.active, summary: await social.reactionSummary(item.id, me.id) });
  })
);
