// Sayfalar: ana sayfa, yükleme, herkese açık profil, kod kullanma.
const { BADGE_INFO, BADGE_ORDER, ROOT, app, asyncRoute, canStyleName, db, likes, path, redeemCodes, redeemGuard, requireUserPage, users } = require('../core');
const blocks = require('../../blocks');
const follows = require('../../follows');
const stories = require('../../stories');
const collections = require('../../collections');
const { cloudImg, videoPoster } = require('../lib/cloud');
const { computeProfileLevel } = require('../lib/communityStats');
const { getSnapshot } = require('../snapshot');
const { normalizeCustomization, statusLabelFor } = require('../lib/profileCustomization');
const { possessiveTr } = require('../lib/turkish');
app.locals.possessiveTr = possessiveTr;

// ---------- Sayfalar ----------

app.get('/', (req, res) => {
  res.sendFile(path.join(ROOT, 'public', 'index.html'));
});

app.get('/upload', requireUserPage, (req, res) => {
  res.sendFile(path.join(ROOT, 'protected', 'upload.html'));
});

// Herkese açık profil — sadece onaylı anılar, sadece herkese açık bilgiler
// (bekleyen sayısı, sınırlar, IP gibi özel bilgiler asla gösterilmez).
app.get(
  '/u/:username',
  asyncRoute(async (req, res) => {
    const user = await users.findUserByUsername(req.params.username);
    if (!user) return res.status(404).sendFile(path.join(ROOT, 'public', '404.html'));

    const viewerId = req.session && req.session.userId;
    const isOwnProfile = !!(req.session && req.session.username === user.username);
    const [myItems, snap, isBlocked, followersCount, isFollowing, rawHighlights, rawPublicCollections] = await Promise.all([
      db.getItemsByUserOrCollab(user.id),
      getSnapshot().catch(() => ({ byId: new Map() })),
      viewerId && !isOwnProfile ? blocks.isBlocked(viewerId, user.id) : Promise.resolve(false),
      follows.countFollowers(user.id),
      viewerId && !isOwnProfile ? follows.isFollowing(viewerId, user.id) : Promise.resolve(false),
      stories.listHighlightsForUser(user.id).catch(() => []),
      collections.listPublicForUser(user.id).catch(() => []),
    ]);
    const rawApproved = myItems.filter((i) => i.status === 'approved' && db.isPublishedNow(i) && !db.isArchived(i));
    const highlights = isBlocked ? [] : rawHighlights.map((h) => ({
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
    }));
    const publicCollections = isBlocked ? [] : rawPublicCollections.map((c) => {
      const cover = c.coverItemId && snap && snap.byId ? snap.byId.get(c.coverItemId) : null;
      return {
        id: c.id,
        name: c.name,
        count: c.count,
        coverUrl: cover ? (cover.type === 'video' ? videoPoster(cover.url, 400) : cloudImg(cover.url, 400)) : null,
      };
    });
    const byId = (snap && snap.byId) || new Map();
    const missingIds = rawApproved.filter((i) => !byId.has(i.id)).map((i) => i.id);
    const extraLikes = missingIds.length > 0 ? await likes.countsForItemIds(missingIds).catch(() => ({})) : {};
    const approvedItems = rawApproved
      .map((i) => ({
        ...i,
        isCollab: !!(i.collaboratorId && i.collabStatus === 'accepted'),
        likes: byId.has(i.id) ? byId.get(i.id).likes || 0 : extraLikes[i.id] || 0,
        ip: undefined,
      }))
      .sort((a, b) => b.createdAt - a.createdAt);
    const totalLikes = approvedItems.reduce((sum, i) => sum + i.likes, 0);
    const profileLevel = computeProfileLevel(approvedItems, totalLikes);
    // Vitrin anısı: hâlâ onaylı ve yayındaysa profilin en üstünde gösterilir (engelliyse gizlenir)
    const pinned = !isBlocked && user.pinnedItemId ? approvedItems.find((i) => i.id === user.pinnedItemId) || null : null;

    res.render('public-profile', {
      profileUsername: user.username,
      avatarUrl: user.avatarUrl,
      nameStyle: canStyleName(user) ? user.nameStyle : null,
      bio: user.bio,
      socialLinks: user.socialLinks || {},
      favoriteSong: user.favoriteSong || null,
      profileCustomization: normalizeCustomization(user.profileCustomization),
      statusLabelFor,
      possessiveTr,
      badges: user.badges,
      BADGE_INFO,
      BADGE_ORDER,
      createdAt: user.createdAt,
      approvedCount: approvedItems.length,
      totalLikes,
      followersCount,
      isFollowing,
      highlights,
      publicCollections,
      profileLevel,
      items: isBlocked ? [] : approvedItems,
      pinned,
      isOwnProfile,
      loggedIn: !!viewerId,
      isBlocked,
    });
  })
);

// ---------- Kod kullanma (/redeem) ----------

app.get('/redeem', requireUserPage, (req, res) => {
  res.render('redeem', { error: null, success: null });
});

app.post(
  '/redeem',
  requireUserPage,
  asyncRoute(async (req, res) => {
    const ip = req.ip;
    const { locked, remainingMs } = redeemGuard.getLoginStatus(ip);
    if (locked) {
      const minutes = Math.ceil(remainingMs / 60000);
      return res.status(429).render('redeem', {
        error: `Çok fazla hatalı deneme yapıldı. Lütfen ${minutes} dakika sonra tekrar dene.`,
        success: null,
      });
    }

    const raw = (req.body.code || '').toString().trim();
    // Kod yerine "admin" yazılırsa admin GİRİŞ sayfasına yönlendir.
    if (raw.toLowerCase() === 'admin') return res.redirect('/admin/login');
    const fail = (msg) => {
      redeemGuard.registerFailedAttempt(ip);
      return res.render('redeem', { error: msg, success: null });
    };

    // Büyük/küçük harf ayrımı önemli: DARK-1907- + tam 8 harf.
    if (!/^DARK-1907-[A-Za-z]{8}$/.test(raw)) return fail('Bu kod geçerli bir formatta değil.');

    const record = await redeemCodes.findByCode(raw);
    if (!record) return fail('Böyle bir kod bulunamadı.');
    if (record.redeemedBy) return fail('Bu kod daha önce kullanılmış.');
    if (record.expiresAt < Date.now()) return fail('Bu kodun süresi dolmuş.');

    // Atomik "sahiplen": aynı anda iki kişi denerse sadece biri başarılı olur.
    const claimed = await redeemCodes.markRedeemed(record.code, req.session.username);
    if (!claimed) return fail('Bu kod daha önce kullanılmış.');

    await users.grantBadge(req.session.username, record.badge, { days: record.durationDays });
    redeemGuard.resetAttempts(ip);

    res.render('redeem', {
      error: null,
      success: {
        badge: record.badge,
        label: BADGE_INFO[record.badge].label,
        icon: BADGE_INFO[record.badge].icon,
        username: req.session.username,
        days: record.durationDays,
      },
    });
  })
);
