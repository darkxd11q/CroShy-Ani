// Anılar: liste, beğeni, gönderme.
const { ABSOLUTE_VIDEO_CEILING_BYTES, SAFE_CLOUD_URL, app, asyncRoute, bans, cloudinary, createRateLimiter, crypto, db, effectiveLimitsFor, formatDuration, getSettingsSafe, likes, logs, requireUserApi, users, viewsStore } = require('../core');
const { notifyAsync, runInBackground } = require('../notify');
const pointsLib = require('../lib/points');
const moderation = require('../lib/moderation');
const { nextMidnightTR } = require('../lib/time');
const { getSnapshot, invalidateSnapshot, createBrowse, getBrowse, seenKeyFor } = require('../snapshot');
const { extractTags } = require('../lib/richtext');
const { collectTags } = require('../lib/tags');
const { checkMedia, extractMediaList, destroyMediaList } = require('../lib/mediaChecks');
const { cloudImg, videoPoster } = require('../lib/cloud');
const collections = require('../../collections');

function buildQuotedPreview(q) {
  const isSpoiler = !!q.isSpoiler;
  return {
    available: true,
    id: q.id,
    uploaderName: q.uploaderName,
    caption: String(q.caption || '').slice(0, 90),
    type: q.type,
    isSpoiler,
    spoilerLabel: q.spoilerLabel || '',
    thumbUrl: isSpoiler
      ? null
      : q.type === 'video'
        ? (q.thumbnailUrl ? cloudImg(q.thumbnailUrl, 160) : videoPoster(q.url, 160))
        : cloudImg(q.url, 160),
    createdAt: q.createdAt,
  };
}
const blocks = require('../../blocks');
const social = require('../../social');
const photoTags = require('../../photoTags');

const shareTrackLimiter = createRateLimiter({ name: 'shareTrackLimiter', windowMs: 10 * 60 * 1000, max: 120, message: 'Çok fazla paylaşım isteği.' });
const memoryMutateLimiter = createRateLimiter({ name: 'memoryMutateLimiter', windowMs: 10 * 60 * 1000, max: 60, message: 'Çok hızlı işlem yapıyorsun. Biraz bekle.' });

// ---------- Herkese açık API ----------

app.get(
  '/api/config',
  asyncRoute(async (req, res) => {
    const s = await getSettingsSafe();
    res.json({
      cloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
      // Imzalı yükleme açıkken (varsayılan) preset sızdırılmaz
      uploadPreset:
        process.env.CLOUDINARY_SIGNED_UPLOADS === 'false' || !process.env.CLOUDINARY_API_SECRET
          ? process.env.CLOUDINARY_UPLOAD_PRESET || ''
          : '',
      maxImageBytes: s.maxImageBytes,
      maxVideoBytes: s.maxVideoBytes,
      maxVideoDurationSec: s.maxVideoDurationSec,
    });
  })
);

// Sayfalı anı listesi: ?sort=&limit=&offset=&tag=&token=
// İlk istekte sıralı liste hazırlanır ve bir "token" döner; sonraki sayfalarda aynı
// token gönderilirse sıralama kaymaz (görüldü işaretleri değişse bile).
function normalizeTag(q) {
  return String(q || '').toLowerCase().replace(/^#/, '').replace(/[^\p{L}\p{N}_]/gu, '').slice(0, 24);
}

app.get(
  '/api/approved',
  asyncRoute(async (req, res) => {
    const validSorts = ['oldest', 'likes', 'newest', 'algorithm'];
    const sort = validSorts.includes(req.query.sort) ? req.query.sort : 'algorithm';
    const validMedia = ['all', 'image', 'video', 'carousel'];
    const media = validMedia.includes(req.query.media) ? req.query.media : 'all';
    const tag = normalizeTag(req.query.tag);
    const limit = Math.min(30, Math.max(1, Number(req.query.limit) || 12));
    const offset = Math.max(0, Number(req.query.offset) || 0);
    const uid = req.session && req.session.userId;
    const seenKey = seenKeyFor(req);

    const [snap, blockedIds] = await Promise.all([
      getSnapshot(),
      uid ? blocks.getBlockedIds(uid) : Promise.resolve(new Set()),
    ]);
    let browse = getBrowse(req.query.token);
    let token = req.query.token;

    if (!browse || browse.sort !== sort || browse.tag !== tag || (browse.media || 'all') !== media || (uid && browse.uid !== uid)) {
      let list = (snap.items || []).filter((i) => db.isPubliclyVisible(i));
      if (blockedIds.size > 0) list = list.filter((i) => !blockedIds.has(i.userId));
      if (tag) list = list.filter((i) => (i.tags || []).includes(tag));
      if (media === 'image') list = list.filter((i) => i.type === 'image');
      else if (media === 'video') list = list.filter((i) => i.type === 'video' || (Array.isArray(i.mediaItems) && i.mediaItems.some((m) => m.type === 'video')));
      else if (media === 'carousel') list = list.filter((i) => Array.isArray(i.mediaItems) && i.mediaItems.length > 1);

      let ordered;
      if (sort === 'oldest') ordered = [...list].sort((a, b) => a.createdAt - b.createdAt);
      else if (sort === 'likes') ordered = [...list].sort((a, b) => b.likes - a.likes || b.createdAt - a.createdAt);
      else if (sort === 'newest') ordered = [...list].sort((a, b) => b.createdAt - a.createdAt);
      else {
        // "Önerilen": önce hiç görmediklerin (en çok beğenilen önde), sonra gördüklerin (en yeni önde)
        const seen = await viewsStore.getSeenSetForIp(seenKey);
        const unseen = list.filter((i) => !seen.has(i.id)).sort((a, b) => b.likes - a.likes || b.createdAt - a.createdAt);
        const old = list.filter((i) => seen.has(i.id)).sort((a, b) => b.createdAt - a.createdAt);
        ordered = [...unseen, ...old];
      }
      token = createBrowse(ordered.map((i) => i.id), { sort, tag, media, uid: uid || null });
      browse = getBrowse(token);
    }

    const visibleIds = blockedIds.size > 0
      ? browse.ids.filter((id) => {
          const it = snap.byId.get(id);
          return it && !blockedIds.has(it.userId);
        })
      : browse.ids;
    const pageIds = visibleIds.slice(offset, offset + limit);
    const pageItems = pageIds.map((id) => snap.byId.get(id)).filter(Boolean);
    const [liked, saved] = uid
      ? await Promise.all([likes.getLikedSetForIp('u:' + uid), collections.savedItemIds(uid).catch(() => new Set())])
      : [new Set(), new Set()];

    // Bu sayfadaki anılar artık "görüldü" sayılır
    viewsStore.markSeen(pageIds, seenKey).catch((e) => console.error('markSeen hatası:', e.message));

    res.json({
      items: pageItems.map((i) => {
        let quotedMemory = null;
        if (i.quotedMemoryId) {
          const q = snap.byId.get(i.quotedMemoryId);
          const qOk =
            q &&
            db.isPubliclyVisible(q) &&
            !blockedIds.has(q.userId) &&
            !(q.collaborator && blockedIds.has(q.collaborator.id));
          quotedMemory = qOk ? buildQuotedPreview(q) : { available: false };
        }
        return { ...i, quotedMemory, likedByMe: liked.has(i.id), savedByMe: saved.has(i.id) };
      }),
      total: visibleIds.length,
      offset,
      nextOffset: offset + pageIds.length,
      hasMore: offset + limit < visibleIds.length,
      token,
    });
  })
);

// Yükleme ekranında (?quote=<id>) alıntılanan anının güvenli önizlemesi
app.get(
  '/api/memory/:id/quote-preview',
  asyncRoute(async (req, res) => {
    const uid = req.session && req.session.userId;
    const [item, blockedIds] = await Promise.all([
      db.getItemById(req.params.id),
      uid ? blocks.getBlockedIds(uid) : Promise.resolve(new Set()),
    ]);
    if (!item || !db.isPubliclyVisible(item)) return res.status(404).json({ error: 'Alıntılanacak anı bulunamadı.' });
    if (item.userId && blockedIds.has(item.userId)) return res.status(404).json({ error: 'Alıntılanacak anı bulunamadı.' });
    if (uid && item.userId && item.userId !== uid) {
      const theyBlocked = await blocks.isBlocked(item.userId, uid).catch(() => false);
      if (theyBlocked) return res.status(404).json({ error: 'Alıntılanacak anı bulunamadı.' });
    }
    res.set('Cache-Control', 'private, max-age=30');
    res.json({ ok: true, memory: buildQuotedPreview(item) });
  })
);

// Yükleme öncesi hafif kopya görsel (dHash) kontrolü — yalnızca uyarı verir, engellemez
app.post(
  '/api/media/check-duplicate',
  requireUserApi,
  asyncRoute(async (req, res) => {
    const hash = moderation.normalizeMediaHash(req.body && req.body.mediaHash);
    if (!hash) return res.json({ ok: true, duplicate: false, match: null });
    const snap = await getSnapshot().catch(() => null);
    const pool = (snap && Array.isArray(snap.items) && snap.items.length > 0)
      ? snap.items
      : await db.getApprovedItems().catch(() => []);
    const match = moderation.findDuplicateMatch(hash, pool);
    res.json({ ok: true, duplicate: !!match, match });
  })
);

// Bir anıyı beğen / beğeniyi geri al — HESAP başına 1 beğeni (giriş gerekir).
// Ortak IP'li (mobil) kullanıcılar birbirinin beğenisini engellemez.
app.post(
  '/api/like/:id',
  requireUserApi,
  asyncRoute(async (req, res) => {
    const [item, user] = await Promise.all([db.getItemById(req.params.id), users.findUserById(req.session.userId)]);
    if (!item || !db.isPubliclyVisible(item)) return res.status(404).json({ error: 'Bulunamadı.' });
    if (!user) return res.status(401).json({ error: 'Hesap bulunamadı.', loginRequired: true });
    if (user.banned) return res.status(403).json({ error: 'Hesabının etkileşim yetkisi kaldırılmış.' });

    const result = await likes.toggleLike(item.id, 'u:' + user.id);
    invalidateSnapshot();
    if (result.liked && item.userId && item.userId !== user.id) {
      notifyAsync(item.userId, {
        type: 'like',
        text: `${user.username} anını beğendi ❤️`,
        link: `/m/${item.id}`,
        dedupeKey: `like:${item.id}:${user.id}`,
      });
      runInBackground('points-like', () =>
        pointsLib.awardPoints(item.userId, 'like', { dedupeKey: `like:${item.id}:${user.id}` })
      );
    }
    res.json(result);
  })
);

// Giriş yapmış kullanıcının kendi bilgisi + günlük kalan hakkı + fiili sınırları
app.get(
  '/api/me',
  requireUserApi,
  asyncRoute(async (req, res) => {
    const [used, user, globalSettings] = await Promise.all([
      logs.countToday('u:' + req.session.userId),
      users.findUserById(req.session.userId),
      getSettingsSafe(),
    ]);
    const limits = effectiveLimitsFor(user, globalSettings);
    res.json({
      unlimited: limits.unlimited,
      premium: limits.premium,
      premiumRole: user && user.badges.includes('special') ? 'special' : user && user.badges.includes('plus') ? 'plus' : null,
      username: (user && user.username) || req.session.username,
      dailyLimit: limits.dailyLimit,
      resetAt: nextMidnightTR(), // hak, gece yarısı (Türkiye saati) yenilenir
      usedToday: used,
      remainingToday: Math.max(0, limits.dailyLimit - used),
      maxImageBytes: limits.imageBytes,
      maxVideoBytes: limits.videoBytes,
      maxVideoDurationSec: limits.videoDurationSec,
      hasCustomLimits: !!(
        user &&
        (user.customImageBytes || user.customVideoBytes || user.customVideoDurationSec)
      ),
    });
  })
);

app.post(
  '/api/submit',
  requireUserApi,
  asyncRoute(async (req, res) => {
    const ip = req.ip; // sadece güvenlik kaydı için (30 gün sonra silinir)
    // Günlük limit HESABA bağlıdır (IP'ye değil): ortak IP'li kullanıcılar birbirini etkilemez.
    const key = 'u:' + req.session.userId;

    const [uploader, globalSettings, usedToday] = await Promise.all([
      users.findUserById(req.session.userId),
      getSettingsSafe(),
      logs.countToday(key),
    ]);

    if (!uploader) {
      return res.status(401).json({ error: 'Hesap bulunamadı. Lütfen tekrar giriş yap.', loginRequired: true });
    }
    if (uploader.banned) {
      return res.status(403).json({ error: 'Hesabının anı gönderme yetkisi kaldırılmış.' });
    }
    const limits = effectiveLimitsFor(uploader, globalSettings);

    if (usedToday >= limits.dailyLimit) {
      return res.status(429).json({
        error: `Bugün için gönderme hakkını doldurdun (günde en fazla ${limits.dailyLimit} anı). Hakkın gece yarısı (Türkiye saati) yenilenir; istersen taslak olarak kaydedebilirsin.`,
      });
    }

    // Kaynak / boyut / süre / çoklu medya doğrulaması (taslaklarla ORTAK); ihlalde yüklenen dosyalar Cloudinary'den de silinir
    const bad = await checkMedia({ body: req.body, limits, cloudinary, formatDuration, ceilingBytes: ABSOLUTE_VIDEO_CEILING_BYTES, safeUrl: SAFE_CLOUD_URL });
    if (bad) return res.status(bad.status).json({ error: bad.error });

    const rawMediaMeta = Array.isArray(req.body.mediaItems) ? req.body.mediaItems : [];
    const rootFocalX = db.clampPct(req.body.focalX != null ? req.body.focalX : (rawMediaMeta[0] && rawMediaMeta[0].focalX), 50);
    const rootFocalY = db.clampPct(req.body.focalY != null ? req.body.focalY : (rawMediaMeta[0] && rawMediaMeta[0].focalY), 50);
    const rootAltText = db.cleanAltText(req.body.altText != null ? req.body.altText : (rawMediaMeta[0] && rawMediaMeta[0].altText));

    const cloudName = process.env.CLOUDINARY_CLOUD_NAME || '';
    const checkThumbUrl = (raw) => {
      const clean = db.cleanThumbnailUrl(raw);
      if (!clean) return '';
      if (cloudName && !clean.startsWith(`https://res.cloudinary.com/${cloudName}/`)) return '';
      return clean;
    };
    const rootThumbUrl = checkThumbUrl(req.body.thumbnailUrl);
    const rootThumbPid = rootThumbUrl ? String(req.body.thumbnailPublicId || '').replace(/[^A-Za-z0-9_/\-.]/g, '').slice(0, 200) : '';

    const mediaList = extractMediaList(req.body).map((m, idx) => {
      const meta = rawMediaMeta[idx] || {};
      const mThumb = m.type === 'video' ? (checkThumbUrl(meta.thumbnailUrl) || rootThumbUrl) : '';
      const mThumbPid = mThumb ? String(meta.thumbnailPublicId || rootThumbPid || '').replace(/[^A-Za-z0-9_/\-.]/g, '').slice(0, 200) : '';
      return {
        url: m.url,
        publicId: m.publicId,
        type: m.type,
        focalX: db.clampPct(meta.focalX != null ? meta.focalX : (idx === 0 ? rootFocalX : 50), 50),
        focalY: db.clampPct(meta.focalY != null ? meta.focalY : (idx === 0 ? rootFocalY : 50), 50),
        altText: db.cleanAltText(meta.altText != null ? meta.altText : (idx === 0 ? rootAltText : '')),
        ...(mThumb ? { thumbnailUrl: mThumb, thumbnailPublicId: mThumbPid } : {}),
      };
    });
    const primary = mediaList[0];
    const isSpoiler = !!req.body.isSpoiler;
    const spoilerLabel = isSpoiler ? db.cleanSpoilerLabel(req.body.spoilerLabel) : '';
    const displayMode = db.cleanDisplayMode(req.body.displayMode, mediaList);
    const compareLabels = displayMode === 'compare' ? db.cleanCompareLabels(req.body.compareLabels) : [];
    const effectiveThumbUrl = rootThumbUrl || (mediaList.find((m) => m.thumbnailUrl)?.thumbnailUrl || null);
    const effectiveThumbPid = effectiveThumbUrl ? (rootThumbPid || (mediaList.find((m) => m.thumbnailPublicId)?.thumbnailPublicId || '')) : '';
    const { caption } = req.body;
    const cleanCaption = (caption || '').toString().trim();
    const kill = (why) => destroyMediaList(mediaList, cloudinary, why);
    if (!cleanCaption) {
      await kill('açıklama yok');
      return res.status(400).json({ error: 'Açıklama yazman zorunlu.' });
    }

    // İsteğe bağlı zamanlanmış paylaşım (en fazla 30 gün ileri)
    let scheduledAt = null;
    if (req.body.scheduledAt) {
      const ts = typeof req.body.scheduledAt === 'number' ? req.body.scheduledAt : Date.parse(String(req.body.scheduledAt));
      const now = Date.now();
      const maxAhead = now + 30 * 24 * 60 * 60 * 1000;
      if (!Number.isFinite(ts) || ts < now + 60 * 1000) {
        await kill('geçersiz zamanlama');
        return res.status(400).json({ error: 'Zamanlanmış tarih en az 1 dakika ileride olmalı.' });
      }
      if (ts > maxAhead) {
        await kill('çok ileri tarih');
        return res.status(400).json({ error: 'En fazla 30 gün sonrasına zamanlayabilirsin.' });
      }
      scheduledAt = Math.round(ts);
    }

    // Her anıda EN AZ 1 etiket zorunlu ("croshy" kullanılamaz)
    const tagRes = collectTags({ tagsInput: req.body.tags, caption: cleanCaption.slice(0, 200), required: true });
    if (tagRes.error) {
      await kill('etiket');
      return res.status(400).json({ error: tagRes.error });
    }

    // İsteğe bağlı ortak kullanıcı (Collab): en fazla 1 kullanıcı davet edilebilir
    let collaborator = null;
    const rawCollab = String(req.body.collaboratorUsername || '').trim().replace(/^@+/, '');
    if (rawCollab) {
      collaborator = await users.findUserByUsername(rawCollab);
      if (!collaborator) {
        await kill('ortak kullanıcı bulunamadı');
        return res.status(400).json({ error: `@${rawCollab} kullanıcısı bulunamadı.` });
      }
      if (collaborator.id === uploader.id) {
        await kill('kendini ortak ekleme');
        return res.status(400).json({ error: 'Kendini ortak kullanıcı olarak ekleyemezsin.' });
      }
      if (collaborator.banned) {
        await kill('yasaklı ortak kullanıcı');
        return res.status(400).json({ error: 'Bu kullanıcı ortak gönderi davetine uygun değil.' });
      }
      const [iBlocked, theyBlocked] = await Promise.all([
        blocks.isBlocked(uploader.id, collaborator.id).catch(() => false),
        blocks.isBlocked(collaborator.id, uploader.id).catch(() => false),
      ]);
      if (iBlocked || theyBlocked) {
        await kill('engelli ortak kullanıcı');
        return res.status(400).json({ error: 'Bu kullanıcıya ortak gönderi daveti gönderilemez.' });
      }
    }

    // İsteğe bağlı alıntılanan anı (Quote / Remix Memory)
    let quotedItem = null;
    const rawQuotedId = String(req.body.quotedMemoryId || '').trim().slice(0, 64);
    if (rawQuotedId) {
      quotedItem = await db.getItemById(rawQuotedId);
      if (!quotedItem || !db.isPubliclyVisible(quotedItem)) {
        await kill('alıntılanan anı bulunamadı');
        return res.status(400).json({ error: 'Alıntılanan anı bulunamadı veya yanıtlanamaz.' });
      }
      if (quotedItem.userId && quotedItem.userId !== uploader.id) {
        const [iBlockedQ, qBlockedMe] = await Promise.all([
          blocks.isBlocked(uploader.id, quotedItem.userId).catch(() => false),
          blocks.isBlocked(quotedItem.userId, uploader.id).catch(() => false),
        ]);
        if (iBlockedQ || qBlockedMe) {
          await kill('engelli alıntı anısı');
          return res.status(400).json({ error: 'Bu anıya yanıt verilemez.' });
        }
      }
    }

    // Kopya görsel parmak izi (dHash) ve akıllı metin moderasyon işaretleri (reddetmez, admin kuyruğunda öne çıkarır)
    const mediaHash = moderation.normalizeMediaHash(req.body.mediaHash);
    const snapForMod = await getSnapshot().catch(() => null);
    const approvedPool =
      snapForMod && Array.isArray(snapForMod.items) && snapForMod.items.length > 0
        ? snapForMod.items
        : mediaHash
          ? await db.getApprovedItems().catch(() => [])
          : [];
    const modFlags = moderation.buildModFlags({
      caption: cleanCaption.slice(0, 200),
      tags: tagRes.tags,
      mediaHash,
      approvedItems: approvedPool,
    });

    const item = {
      id: crypto.randomUUID(),
      url: primary.url,
      publicId: primary.publicId,
      type: primary.type,
      mediaItems: mediaList,
      thumbnailUrl: effectiveThumbUrl,
      thumbnailPublicId: effectiveThumbPid,
      isSpoiler,
      spoilerLabel,
      displayMode,
      compareLabels,
      quotedMemoryId: quotedItem ? quotedItem.id : null,
      mediaHash,
      modFlags,
      focalX: rootFocalX,
      focalY: rootFocalY,
      altText: rootAltText,
      scheduledAt,
      // İsim her zaman oturum açmış kullanıcıdan alınır, client'tan gelen
      // herhangi bir isim asla güvenilmez / kullanılmaz.
      uploaderName: (uploader && uploader.username) || req.session.username,
      userId: req.session.userId,
      ip,
      caption: cleanCaption.slice(0, 200),
      tags: tagRes.tags,
      collaboratorId: collaborator ? collaborator.id : null,
      collabStatus: collaborator ? 'pending' : null,
      status: 'pending',
      createdAt: Date.now(),
    };
    await Promise.all([db.insertItem(item), logs.recordSubmission(key)]);

    // Fotoğraf üzerinde kişi etiketleri (opsiyonel, görsel başına en fazla 5)
    const rawPhotoTags = photoTags.sanitizeTags(req.body.photoTags);
    if (rawPhotoTags.length > 0) {
      const names = [...new Set(rawPhotoTags.map((t) => t.username).filter(Boolean))];
      const foundUsers = names.length ? await users.findUsersByUsernames(names).catch(() => []) : [];
      const nameMap = new Map(foundUsers.map((u) => [u.username.toLowerCase(), u]));
      const rows = rawPhotoTags
        .map((t) => {
          const u = t.username ? nameMap.get(t.username.toLowerCase()) : null;
          if (!u) return null;
          return { mediaIndex: t.mediaIndex, taggedUserId: u.id, xPct: t.xPct, yPct: t.yPct };
        })
        .filter(Boolean);
      if (rows.length > 0) {
        await photoTags.replaceForMemory(item.id, rows).catch(() => {});
        const uniqueIds = [...new Set(rows.map((r) => r.taggedUserId))].filter((id) => id !== uploader.id);
        for (const tid of uniqueIds) {
          notifyAsync(tid, {
            type: 'mention',
            text: `${item.uploaderName} bir fotoğrafta seni etiketledi`,
            link: `/m/${item.id}`,
            dedupeKey: `ptag:${item.id}:${tid}`,
          });
        }
      }
    }

    if (collaborator) {
      notifyAsync(collaborator.id, {
        type: 'collab_invite',
        text: `${item.uploaderName} seni bir anıya ortak (collab) olarak davet etti 🤝`,
        link: `/m/${item.id}`,
        dedupeKey: `collab:${item.id}:${collaborator.id}`,
      });
    }

    if (quotedItem && quotedItem.userId && quotedItem.userId !== uploader.id) {
      notifyAsync(quotedItem.userId, {
        type: 'quote',
        text: `${item.uploaderName} anına yeni bir anıyla yanıt verdi`,
        link: `/m/${item.id}`,
        dedupeKey: `quote:${item.id}:${quotedItem.userId}`,
      });
    }

    res.json({ ok: true, item: { ...item, ip: undefined } });
  })
);

// ---------- Ortak gönderi (Collab) davetine yanıt (kabul / red) ----------
app.post(
  '/api/memory/:id/collab/respond',
  requireUserApi,
  memoryMutateLimiter,
  asyncRoute(async (req, res) => {
    const action = req.body && req.body.action;
    if (action !== 'accept' && action !== 'decline') {
      return res.status(400).json({ error: 'Geçersiz işlem.' });
    }
    const [item, me] = await Promise.all([db.getItemById(req.params.id), users.findUserById(req.session.userId)]);
    if (!item || item.status === 'draft') return res.status(404).json({ error: 'Anı bulunamadı.' });
    if (!me) return res.status(401).json({ error: 'Hesap bulunamadı.', loginRequired: true });
    if (item.collaboratorId !== me.id) return res.status(403).json({ error: 'Bu davet sana ait değil.' });
    if (item.collabStatus !== 'pending') {
      return res.json({ ok: true, status: item.collabStatus, alreadyHandled: true });
    }

    const accept = action === 'accept';
    await db.respondCollab(item.id, me.id, accept);
    invalidateSnapshot();

    if (item.userId && item.userId !== me.id) {
      notifyAsync(item.userId, {
        type: 'collab_response',
        text: accept
          ? `${me.username} ortak anı davetini kabul etti 🤝`
          : `${me.username} ortak anı davetini reddetti.`,
        link: `/m/${item.id}`,
        dedupeKey: `collab_res:${item.id}:${me.id}`,
      });
    }
    res.json({ ok: true, status: accept ? 'accepted' : 'declined' });
  })
);

// ---------- Anı düzenleme (yalnızca anı sahibi: açıklama + etiketler) ----------
app.post(
  '/api/memory/:id/edit',
  requireUserApi,
  memoryMutateLimiter,
  asyncRoute(async (req, res) => {
    const [item, me] = await Promise.all([db.getItemById(req.params.id), users.findUserById(req.session.userId)]);
    if (!item || item.status === 'draft') return res.status(404).json({ error: 'Anı bulunamadı.' });
    if (!me) return res.status(401).json({ error: 'Hesap bulunamadı.', loginRequired: true });
    if (me.banned) return res.status(403).json({ error: 'Hesabının işlem yetkisi kaldırılmış.' });
    if (item.userId !== me.id) return res.status(403).json({ error: 'Yalnızca kendi anını düzenleyebilirsin.' });

    const cleanCaption = String((req.body && req.body.caption) || '').trim().slice(0, 200);
    if (!cleanCaption) return res.status(400).json({ error: 'Açıklama boş olamaz.' });

    const tagRes = collectTags({ tagsInput: req.body && req.body.tags, caption: cleanCaption, required: true });
    if (tagRes.error) return res.status(400).json({ error: tagRes.error });

    const hasSpoiler = req.body && typeof req.body.isSpoiler === 'boolean';
    const nextSpoiler = hasSpoiler ? req.body.isSpoiler : !!item.isSpoiler;
    const nextSpoilerLabel = hasSpoiler
      ? (nextSpoiler ? db.cleanSpoilerLabel(req.body.spoilerLabel) : '')
      : (item.spoilerLabel || '');

    await db.updateMemoryDetails(item.id, me.id, {
      caption: cleanCaption,
      tags: tagRes.tags,
      ...(hasSpoiler ? { isSpoiler: nextSpoiler, spoilerLabel: nextSpoilerLabel } : {}),
    });
    invalidateSnapshot();
    const { renderRich } = require('../lib/richtext');
    res.json({
      ok: true,
      caption: cleanCaption,
      captionHtml: renderRich(cleanCaption),
      tags: tagRes.tags,
      isSpoiler: nextSpoiler,
      spoilerLabel: nextSpoilerLabel,
    });
  })
);

// ---------- Yorumları kapat / aç (anı sahibi veya süper admin) ----------
app.post(
  '/api/memory/:id/comments-toggle',
  memoryMutateLimiter,
  asyncRoute(async (req, res) => {
    const uid = req.session && req.session.userId;
    const isSuper = !!(req.session && req.session.isAdmin && req.session.adminRole === 'superadmin');
    if (!uid && !isSuper) return res.status(401).json({ error: 'Bu işlem için giriş yapmalısın.', loginRequired: true });

    const item = await db.getItemById(req.params.id);
    if (!item || item.status === 'draft') return res.status(404).json({ error: 'Anı bulunamadı.' });
    if (!isSuper && item.userId !== uid) return res.status(403).json({ error: 'Yalnızca anı sahibi yorumları kapatıp açabilir.' });

    const disabled = typeof (req.body && req.body.disabled) === 'boolean' ? req.body.disabled : !item.commentsDisabled;
    await db.setCommentsDisabled(item.id, disabled);
    invalidateSnapshot();
    res.json({ ok: true, commentsDisabled: disabled });
  })
);

// ---------- Anı arşivleme / arşivden çıkarma (silmeden gizleme) ----------
app.post(
  '/api/memory/:id/archive',
  memoryMutateLimiter,
  asyncRoute(async (req, res) => {
    const uid = req.session && req.session.userId;
    const isSuper = !!(req.session && req.session.isAdmin && req.session.adminRole === 'superadmin');
    if (!uid && !isSuper) return res.status(401).json({ error: 'Bu işlem için giriş yapmalısın.', loginRequired: true });

    const item = await db.getItemById(req.params.id);
    if (!item || item.status === 'draft') return res.status(404).json({ error: 'Anı bulunamadı.' });
    if (!isSuper && item.userId !== uid) return res.status(403).json({ error: 'Yalnızca anı sahibi arşivleyebilir.' });

    const next = typeof (req.body && req.body.archived) === 'boolean' ? req.body.archived : !db.isArchived(item);
    await db.setArchived(item.id, next);
    invalidateSnapshot();
    res.json({ ok: true, archived: next });
  })
);

// ---------- Paylaşım sayacı takibi ----------
app.post(
  '/api/memory/:id/share-track',
  shareTrackLimiter,
  asyncRoute(async (req, res) => {
    const item = await db.getItemById(req.params.id);
    if (!item || !db.isPubliclyVisible(item)) return res.status(404).json({ error: 'Bulunamadı.' });
    const shares = await db.incrementShareCount(item.id);
    invalidateSnapshot();
    res.json({ ok: true, shares: shares != null ? shares : (item.shareCount || 0) + 1 });
  })
);

// ---------- Mini İstatistikler / Insights (sadece anı sahibi, kabul edilmiş ortak veya admin) ----------
app.get(
  '/api/memory/:id/insights',
  asyncRoute(async (req, res) => {
    const uid = req.session && req.session.userId;
    const isAdmin = !!(req.session && req.session.isAdmin);
    if (!uid && !isAdmin) return res.status(401).json({ error: 'Bu işlem için giriş yapmalısın.', loginRequired: true });

    const item = await db.getItemById(req.params.id);
    if (!item || item.status === 'draft') return res.status(404).json({ error: 'Anı bulunamadı.' });

    const isOwner = !!uid && item.userId === uid;
    const isAcceptedCollab = !!uid && item.collaboratorId === uid && item.collabStatus === 'accepted';
    if (!isOwner && !isAcceptedCollab && !isAdmin) {
      return res.status(403).json({ error: 'İstatistikleri yalnızca anı sahibi görebilir.' });
    }

    const [views, likeCount, commentCount, reactionCount, saves] = await Promise.all([
      viewsStore.countUniqueViews(item.id).catch(() => 0),
      likes.countLikes(item.id).catch(() => 0),
      social.countCommentsForItem(item.id).catch(() => 0),
      social.countReactionsForItem(item.id).catch(() => 0),
      collections.countSavesForItem(item.id).catch(() => 0),
    ]);

    res.set('Cache-Control', 'no-store');
    res.json({
      ok: true,
      views,
      likes: likeCount,
      comments: commentCount,
      reactions: reactionCount,
      saves,
      shares: item.shareCount || 0,
    });
  })
);

// ---------- Fotoğraf üzerinde kişi etiketlerini güncelle (sahip veya süper admin) ----------
app.post(
  '/api/memory/:id/photo-tags',
  requireUserApi,
  memoryMutateLimiter,
  asyncRoute(async (req, res) => {
    const uid = req.session.userId;
    const isSuper = !!(req.session.isAdmin && req.session.adminRole === 'superadmin');
    const item = await db.getItemById(req.params.id);
    if (!item || item.status === 'draft') return res.status(404).json({ error: 'Anı bulunamadı.' });
    if (!isSuper && item.userId !== uid) {
      return res.status(403).json({ error: 'Yalnızca anı sahibi kişi etiketi düzenleyebilir.' });
    }
    const existing = await photoTags.listForMemory(item.id);
    const prevIds = new Set(existing.map((x) => x.taggedUserId));
    const sanitized = photoTags.sanitizeTags(req.body && req.body.tags);
    const names = [...new Set(sanitized.map((t) => t.username).filter(Boolean))];
    const foundUsers = names.length ? await users.findUsersByUsernames(names).catch(() => []) : [];
    const nameMap = new Map(foundUsers.map((u) => [u.username.toLowerCase(), u]));
    const rows = sanitized
      .map((t) => {
        const u = t.username ? nameMap.get(t.username.toLowerCase()) : null;
        if (!u) return null;
        return { mediaIndex: t.mediaIndex, taggedUserId: u.id, xPct: t.xPct, yPct: t.yPct, username: u.username };
      })
      .filter(Boolean);
    await photoTags.replaceForMemory(item.id, rows);
    const newlyTagged = [...new Set(rows.map((r) => r.taggedUserId))].filter((id) => !prevIds.has(id) && id !== uid);
    for (const tid of newlyTagged) {
      notifyAsync(tid, {
        type: 'mention',
        text: `${req.session.username} bir fotoğrafta seni etiketledi`,
        link: `/m/${item.id}`,
        dedupeKey: `ptag:${item.id}:${tid}`,
      });
    }
    res.json({
      ok: true,
      tags: rows.map((r) => ({ mediaIndex: r.mediaIndex, username: r.username, xPct: r.xPct, yPct: r.yPct })),
    });
  })
);
