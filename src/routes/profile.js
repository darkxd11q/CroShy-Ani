// Profil: şifre, biyografi, tema, fotoğraf, isim.
const { AVATAR_GIF_MAX_BYTES, AVATAR_MAX_BYTES, REWARD_THEMES, SAFE_CLOUD_URL, allowedThemesFor, app, asyncRoute, avatarLimiter, awards, buildOwnProfileData, canStyleName, canUseGifAvatar, cloudinary, createRateLimiter, db, hashPassword, likes, renamedUsers, renderNameHtml, requireUserApi, requireUserPage, sanitizeNameStyle, setThemeCookie, users, validateNewUsername, verifyHashedPassword } = require('../core');
const { runInBackground } = require('../notify');
const blocks = require('../../blocks');
const { getSnapshot, invalidateSnapshot } = require('../snapshot');
const { sanitizeSocialLinks, sanitizeFavoriteSong } = require('../lib/profileExtras');
const { sanitizeProfileCustomization, normalizeCustomization, statusLabelFor } = require('../lib/profileCustomization');
const { normalizeNotificationPrefs, sanitizeNotificationPrefs } = require('../lib/notificationPrefs');
const pointsLib = require('../lib/points');
const follows = require('../../follows');
const { sessionStore } = require('../sessionStore');
const { REMEMBER_COOKIE, getCookie, rememberTokens, sha256 } = require('../core');
const { notifyAsync } = require('../notify');
const archiver = require('archiver');
const { Readable } = require('stream');
const social = require('../../social');

const exportZipLimiter = createRateLimiter({ name: 'exportZipLimiter', windowMs: 60 * 60 * 1000, max: 4, message: 'Saatlik anı yedekleme hakkını doldurdun. Biraz sonra tekrar dene.' });

const followLimiter = createRateLimiter({ name: 'followLimiter', windowMs: 10 * 60 * 1000, max: 120, message: 'Çok hızlı takip işlemi yapıyorsun. Biraz bekle.' });

const customLimiter = createRateLimiter({ name: 'customLimiter', windowMs: 10 * 60 * 1000, max: 60, message: 'Çok hızlı profil güncellemesi yapıyorsun. Biraz bekle.' });

const blockLimiter = createRateLimiter({ name: 'blockLimiter', windowMs: 10 * 60 * 1000, max: 120, message: 'Çok hızlı işlem yapıyorsun. Biraz bekle.' });

app.get(
  '/profile',
  requireUserPage,
  asyncRoute(async (req, res) => {
    const data = await buildOwnProfileData(req.session.userId, req.session.username);
    let success = null;
    let error = null;
    if (req.query.theme_ok === '1') success = 'Tema uygulandı.';
    else if (req.query.theme_ok === 'default') success = 'Varsayılan temaya dönüldü.';
    if (req.query.theme_err === 'reward') error = 'Bu tema sadece haftalık rozet kazananlara özel (kazandıktan sonra 15 gün).';
    else if (req.query.theme_err === 'premium') error = 'Tema seçimi sadece ÖZEL ve Plus üyelere açık.';
    res.render('profile', { ...data, ...(success ? { success } : {}), ...(error ? { error } : {}) });
  })
);

app.post(
  '/profile/change-password',
  requireUserPage,
  asyncRoute(async (req, res) => {
    const { currentPassword, newPassword, confirmNewPassword } = req.body;

    const user = await users.findUserById(req.session.userId);
    if (!user || !verifyHashedPassword(currentPassword, user.passwordHash)) {
      const data = await buildOwnProfileData(req.session.userId, req.session.username);
      return res.render('profile', { ...data, error: 'Mevcut şifren yanlış.' });
    }
    if (!newPassword || newPassword.length < 6) {
      const data = await buildOwnProfileData(req.session.userId, req.session.username);
      return res.render('profile', { ...data, error: 'Yeni şifre en az 6 karakter olmalı.' });
    }
    if (newPassword !== confirmNewPassword) {
      const data = await buildOwnProfileData(req.session.userId, req.session.username);
      return res.render('profile', { ...data, error: 'Yeni şifreler eşleşmiyor.' });
    }

    await users.updatePasswordHash(user.id, hashPassword(newPassword));
    const data = await buildOwnProfileData(req.session.userId, req.session.username);
    res.render('profile', { ...data, success: 'Şifren başarıyla güncellendi.' });
  })
);

app.post(
  '/profile/update-bio',
  requireUserPage,
  asyncRoute(async (req, res) => {
    const bio = (req.body.bio || '').toString().trim().slice(0, 160);
    await users.updateBio(req.session.userId, bio);
    const data = await buildOwnProfileData(req.session.userId, req.session.username);
    res.render('profile', { ...data, success: 'Profilin güncellendi.' });
  })
);

app.post(
  '/profile/update-socials',
  requireUserPage,
  asyncRoute(async (req, res) => {
    const renderWith = async (extra) => {
      const data = await buildOwnProfileData(req.session.userId, req.session.username);
      return res.render('profile', { ...data, ...extra });
    };
    const socRes = sanitizeSocialLinks({
      discord: req.body.discord,
      twitch: req.body.twitch,
      kick: req.body.kick,
      instagram: req.body.instagram,
    });
    if (!socRes.ok) return renderWith({ error: socRes.error });

    const songRes = sanitizeFavoriteSong({
      url: req.body.favoriteSongUrl,
      title: req.body.favoriteSongTitle,
    });
    if (!songRes.ok) return renderWith({ error: songRes.error });

    try {
      await users.updateProfileExtras(req.session.userId, {
        socialLinks: socRes.socialLinks,
        favoriteSong: songRes.favoriteSong,
      });
    } catch (e) {
      console.error('Profil sosyal/şarkı kayıt hatası:', e && e.message);
      return renderWith({ error: 'Sosyal bağlantılar kaydedilemedi. Veritabanı güncellemesi gerekebilir.' });
    }
    return renderWith({ success: 'Sosyal bağlantılar ve favori şarkın güncellendi.' });
  })
);

// Kendi gönderdiğin bir anıyı (bekleyen ya da onaylı) sil (24 saat içinde
// admin tarafından geri alınabilir durumda kalır).
app.post(
  '/profile/delete/:id',
  requireUserPage,
  asyncRoute(async (req, res) => {
    const item = await db.getItemById(req.params.id);
    if (item && item.userId === req.session.userId) {
      await db.softDeleteItem(item.id);
      invalidateSnapshot();
    }
    // item bulunamadıysa ya da başkasına aitse sessizce yok say — kendi
    // anılarının kimliğini/id'sini bilmeyen biri başkasının anısını silemez.
    const data = await buildOwnProfileData(req.session.userId, req.session.username);
    res.render('profile', { ...data, success: 'Anı silindi.' });
  })
);

// ---------- Tema seçimi (sadece ÖZEL / Plus) ----------

app.post(
  '/profile/update-theme',
  requireUserPage,
  asyncRoute(async (req, res) => {
    const [user, rewardExpiry] = await Promise.all([
      users.findUserById(req.session.userId),
      awards.getRewardExpiry(req.session.userId),
    ]);
    const theme = (req.body.theme || '').toString().trim();

    const allowed = allowedThemesFor(user, rewardExpiry);
    if (theme && !allowed.includes(theme)) {
      return res.redirect('/profile?theme_err=' + (REWARD_THEMES.includes(theme) ? 'reward' : 'premium'));
    }

    await users.updateTheme(user.id, theme || null);
    setThemeCookie(res, theme, rewardExpiry);
    req.session.theme = theme || null;
    req.session.themeRewardExpiry = rewardExpiry;
    req.session.themeCheckedAt = Date.now();
    return res.redirect('/profile?theme_ok=' + (theme ? '1' : 'default'));
  })
);

app.post(
  '/api/profile/avatar',
  requireUserApi,
  avatarLimiter,
  asyncRoute(async (req, res) => {
    const { url, publicId, bytes, format } = req.body;
    const cloud = process.env.CLOUDINARY_CLOUD_NAME;
    const fmt = String(format || '').toLowerCase();
    const destroyUploaded = async () => {
      if (!publicId) return;
      try {
        await cloudinary.uploader.destroy(publicId, { resource_type: 'image' });
      } catch (e) {
        console.error('Cloudinary silme hatası (avatar):', e.message);
      }
    };

    if (!url || !publicId || !SAFE_CLOUD_URL.test(url) || (cloud && !url.startsWith(`https://res.cloudinary.com/${cloud}/`))) {
      return res.status(400).json({ error: 'Geçersiz görsel kaynağı.' });
    }
    if (!['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(fmt)) {
      await destroyUploaded();
      return res.status(400).json({ error: 'Desteklenmeyen görsel türü.' });
    }

    const user = await users.findUserById(req.session.userId);
    const isGif = fmt === 'gif';
    if (isGif && !canUseGifAvatar(user)) {
      await destroyUploaded();
      return res.status(403).json({ error: 'GIF profil fotoğrafı sadece ÖZEL ve Plus üyelere açık.' });
    }
    const limit = isGif ? AVATAR_GIF_MAX_BYTES : AVATAR_MAX_BYTES;
    if (typeof bytes === 'number' && bytes > limit) {
      await destroyUploaded();
      return res.status(413).json({ error: `Profil fotoğrafı en fazla ${(limit / (1024 * 1024)).toFixed(0)} MB olabilir.` });
    }

    const oldPublicId = user && user.avatarPublicId;
    await users.setAvatar(user.id, { url, publicId });
    if (req.session) req.session._avatarCache = { at: Date.now(), url };
    invalidateSnapshot();
    if (oldPublicId && oldPublicId !== publicId) {
      runInBackground('destroy-old-avatar', () => cloudinary.uploader.destroy(oldPublicId, { resource_type: 'image' }));
    }
    res.json({ ok: true, avatarUrl: url });
  })
);

app.post(
  '/api/profile/avatar/remove',
  requireUserApi,
  asyncRoute(async (req, res) => {
    const user = await users.findUserById(req.session.userId);
    await users.clearAvatar(req.session.userId);
    if (req.session) req.session._avatarCache = { at: Date.now(), url: null };
    invalidateSnapshot();
    if (user && user.avatarPublicId) {
      runInBackground('destroy-avatar', () => cloudinary.uploader.destroy(user.avatarPublicId, { resource_type: 'image' }));
    }
    res.json({ ok: true });
  })
);

app.post(
  '/profile/change-name',
  requireUserPage,
  asyncRoute(async (req, res) => {
    const renderWith = async (extra) => {
      const data = await buildOwnProfileData(req.session.userId, req.session.username);
      return res.render('profile', { ...data, ...extra });
    };
    const newName = String(req.body.newUsername || '').trim();
    const err = validateNewUsername(newName);
    if (err) return renderWith({ error: err });

    const info = await users.getNameChangeInfo(req.session.userId);
    if (info.remaining <= 0) {
      return renderWith({ error: 'Kullanıcı adı değiştirme hakkın doldu (14 günde en fazla 2 kez).' });
    }

    const r = await users.renameUser(req.session.userId, newName, { byAdmin: false });
    if (!r.ok) {
      if (r.reason === 'DUPLICATE') return renderWith({ error: 'Bu kullanıcı adı zaten alınmış.' });
      if (r.reason === 'SAME') return renderWith({ error: 'Bu zaten şu anki kullanıcı adın.' });
      return renderWith({ error: 'Kullanıcı adı değiştirilemedi.' });
    }

    req.session.username = r.username;
    renamedUsers.set(req.session.userId, r.username);
    invalidateSnapshot();
    return renderWith({ success: 'Kullanıcı adın güncellendi.' });
  })
);

// ---------- İsim rengi ----------
app.post(
  '/api/profile/name-style',
  requireUserApi,
  asyncRoute(async (req, res) => {
    const user = await users.findUserById(req.session.userId);
    if (!user) return res.status(401).json({ error: 'Hesap bulunamadı.', loginRequired: true });
    if (!canStyleName(user)) {
      return res.status(403).json({ error: 'İsim rengi ÖZEL, Plus ve haftalık rozet sahiplerine açık.' });
    }
    const style = sanitizeNameStyle(req.body, user.username);
    if (style === undefined) return res.status(400).json({ error: 'Geçersiz renk seçimi.' });
    await users.setNameStyle(user.id, style);
    invalidateSnapshot();
    res.json({ ok: true, style });
  })
);

// ---------- Discord Nitro Tarzı Profil Özelleştirme (tüm girişli üyelere açık) ----------
app.post(
  '/api/profile/customization',
  requireUserApi,
  customLimiter,
  asyncRoute(async (req, res) => {
    const user = await users.findUserById(req.session.userId);
    if (!user) return res.status(401).json({ error: 'Hesap bulunamadı.', loginRequired: true });
    if (user.banned) return res.status(403).json({ error: 'Hesabının işlem yetkisi kaldırılmış.' });

    const check = sanitizeProfileCustomization(req.body, { cloudName: process.env.CLOUDINARY_CLOUD_NAME || '' });
    if (!check.ok) return res.status(400).json({ error: check.error });

    if (pointsLib.findLockedShopItems(check.customization, new Set()).length > 0) {
      const unlocked = await pointsLib.getUnlockedKeys(user.id);
      const locked = pointsLib.findLockedShopItems(check.customization, unlocked);
      if (locked.length > 0) {
        return res.status(403).json({
          error: `“${locked[0].label}” öğesini kaydetmeden önce ${locked[0].cost} CroShy Puanı ile açmalısın.`,
          lockedItem: locked[0],
        });
      }
    }

    const prevBannerId = user.profileCustomization && user.profileCustomization.bannerPublicId;
    const nextBannerId = check.customization.bannerPublicId;

    try {
      await users.updateProfileCustomization(user.id, check.customization);
    } catch (e) {
      console.error('Profil özelleştirme kayıt hatası:', e && e.message);
      return res.status(503).json({ error: 'Profil özelleştirme kaydedilemedi. Veritabanı güncellemesi (017) gerekebilir.' });
    }

    if (prevBannerId && prevBannerId !== nextBannerId) {
      runInBackground('destroy-old-banner', () =>
        cloudinary.uploader.destroy(prevBannerId, { resource_type: 'image' })
      );
    }
    invalidateSnapshot();
    res.json({ ok: true, customization: check.customization });
  })
);

// ---------- Birleşik Profil Kaydetme (Bio + Sosyal/Şarkı + İsim Rengi + Profil Stüdyosu) ----------
app.post(
  '/api/profile/save-all',
  requireUserApi,
  customLimiter,
  asyncRoute(async (req, res) => {
    const user = await users.findUserById(req.session.userId);
    if (!user) return res.status(401).json({ error: 'Hesap bulunamadı.', loginRequired: true });
    if (user.banned) return res.status(403).json({ error: 'Hesabının işlem yetkisi kaldırılmış.' });

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const hasBio = Object.prototype.hasOwnProperty.call(body, 'bio');
    const hasExtras =
      Object.prototype.hasOwnProperty.call(body, 'socialLinks') ||
      Object.prototype.hasOwnProperty.call(body, 'favoriteSong');
    const hasNameStyle = Object.prototype.hasOwnProperty.call(body, 'nameStyle');
    const hasCustom = Object.prototype.hasOwnProperty.call(body, 'customization');
    const hasNotifPrefs = Object.prototype.hasOwnProperty.call(body, 'notificationPrefs');

    const cleanBio = hasBio ? String(body.bio || '').trim().slice(0, 160) : user.bio || '';

    let socRes = null;
    let songRes = null;
    if (hasExtras) {
      socRes = sanitizeSocialLinks(body.socialLinks || {});
      if (!socRes.ok) return res.status(400).json({ error: socRes.error });
      songRes = sanitizeFavoriteSong(body.favoriteSong || {});
      if (!songRes.ok) return res.status(400).json({ error: songRes.error });
    }

    let cleanNameStyle = user.nameStyle || null;
    if (hasNameStyle) {
      if (!canStyleName(user)) {
        return res.status(403).json({ error: 'İsim rengi ÖZEL, Plus ve haftalık rozet sahiplerine açık.' });
      }
      const parsed = sanitizeNameStyle(body.nameStyle, user.username);
      if (parsed === undefined) return res.status(400).json({ error: 'Geçersiz isim rengi seçimi.' });
      cleanNameStyle = parsed;
    }

    let cleanCustom = normalizeCustomization(user.profileCustomization);
    let prevBannerId = null;
    if (hasCustom) {
      const check = sanitizeProfileCustomization(body.customization, { cloudName: process.env.CLOUDINARY_CLOUD_NAME || '' });
      if (!check.ok) return res.status(400).json({ error: check.error });
      if (pointsLib.findLockedShopItems(check.customization, new Set()).length > 0) {
        const unlocked = await pointsLib.getUnlockedKeys(user.id);
        const locked = pointsLib.findLockedShopItems(check.customization, unlocked);
        if (locked.length > 0) {
          return res.status(403).json({
            error: `“${locked[0].label}” öğesini kaydetmeden önce ${locked[0].cost} CroShy Puanı ile açmalısın.`,
            lockedItem: locked[0],
          });
        }
      }
      prevBannerId = user.profileCustomization && user.profileCustomization.bannerPublicId;
      cleanCustom = check.customization;
    }

    let cleanNotifPrefs = normalizeNotificationPrefs(user.notificationPrefs);
    if (hasNotifPrefs) {
      const npCheck = sanitizeNotificationPrefs(body.notificationPrefs);
      if (!npCheck.ok) return res.status(400).json({ error: npCheck.error });
      cleanNotifPrefs = npCheck.prefs;
    }

    const tasks = [];
    if (hasBio) tasks.push(users.updateBio(user.id, cleanBio));
    if (hasExtras) {
      tasks.push(users.updateProfileExtras(user.id, { socialLinks: socRes.socialLinks, favoriteSong: songRes.favoriteSong }));
    }
    if (hasNameStyle) tasks.push(users.setNameStyle(user.id, cleanNameStyle));
    if (hasCustom) tasks.push(users.updateProfileCustomization(user.id, cleanCustom));
    if (hasNotifPrefs) tasks.push(users.updateNotificationPrefs(user.id, cleanNotifPrefs));

    if (tasks.length > 0) {
      await Promise.all(tasks);
      invalidateSnapshot();
    }

    if (hasCustom && prevBannerId && prevBannerId !== cleanCustom.bannerPublicId) {
      runInBackground('destroy-old-banner', () =>
        cloudinary.uploader.destroy(prevBannerId, { resource_type: 'image' })
      );
    }

    res.json({
      ok: true,
      bio: cleanBio,
      socialLinks: hasExtras ? socRes.socialLinks : user.socialLinks || {},
      favoriteSong: hasExtras ? songRes.favoriteSong : user.favoriteSong || null,
      nameStyle: cleanNameStyle,
      nameHtml: renderNameHtml(user.username, cleanNameStyle),
      customization: cleanCustom,
      notificationPrefs: cleanNotifPrefs,
    });
  })
);

// ---------- İnce Bildirim Tercihleri & Sessiz Saatler ----------
app.get(
  '/api/profile/notification-prefs',
  requireUserApi,
  asyncRoute(async (req, res) => {
    const user = await users.findUserById(req.session.userId);
    if (!user) return res.status(401).json({ error: 'Hesap bulunamadı.', loginRequired: true });
    res.set('Cache-Control', 'no-store');
    res.json({ ok: true, notificationPrefs: normalizeNotificationPrefs(user.notificationPrefs) });
  })
);

app.post(
  '/api/profile/notification-prefs',
  requireUserApi,
  customLimiter,
  asyncRoute(async (req, res) => {
    const user = await users.findUserById(req.session.userId);
    if (!user) return res.status(401).json({ error: 'Hesap bulunamadı.', loginRequired: true });
    if (user.banned) return res.status(403).json({ error: 'Hesabının işlem yetkisi kaldırılmış.' });
    const check = sanitizeNotificationPrefs(req.body);
    if (!check.ok) return res.status(400).json({ error: check.error });
    await users.updateNotificationPrefs(user.id, check.prefs);
    res.json({ ok: true, notificationPrefs: check.prefs });
  })
);

// ---------- CroShy Puanı & Ücretsiz Stüdyo Mağazası ----------
app.get(
  '/api/profile/points',
  requireUserApi,
  asyncRoute(async (req, res) => {
    const summary = await pointsLib.getUserPointsSummary(req.session.userId, { limit: 40 });
    res.set('Cache-Control', 'no-store');
    res.json({
      ok: true,
      balance: summary.balance,
      unlockedKeys: summary.unlockedKeys,
      transactions: summary.transactions,
      rules: pointsLib.POINT_RULES,
      shopItems: pointsLib.SHOP_ITEMS,
    });
  })
);

app.post(
  '/api/shop/unlock',
  requireUserApi,
  customLimiter,
  asyncRoute(async (req, res) => {
    const user = await users.findUserById(req.session.userId);
    if (!user) return res.status(401).json({ error: 'Hesap bulunamadı.', loginRequired: true });
    if (user.banned) return res.status(403).json({ error: 'Hesabının işlem yetkisi kaldırılmış.' });

    const itemType = String((req.body && req.body.itemType) || '').trim();
    const itemId = String((req.body && req.body.itemId) || '').trim();
    const result = await pointsLib.unlockShopItem(user.id, itemType, itemId);
    if (!result.ok) {
      return res.status(result.status || 400).json({ error: result.error, balance: result.balance, needed: result.needed });
    }
    res.json({
      ok: true,
      alreadyUnlocked: !!result.alreadyUnlocked,
      balance: result.balance,
      item: result.item,
      unlockedKeys: result.unlockedKeys,
    });
  })
);

// ---------- Kullanıcı engelleme / sessize alma ----------
app.post(
  '/api/users/:username/block',
  requireUserApi,
  blockLimiter,
  asyncRoute(async (req, res) => {
    const meId = req.session.userId;
    const target = await users.findUserByUsername(req.params.username);
    if (!target) return res.status(404).json({ error: 'Kullanıcı bulunamadı.' });
    if (target.id === meId) return res.status(400).json({ error: 'Kendini engelleyemezsin.' });

    const r = await blocks.toggleBlock(meId, target.id);
    res.json({ ok: true, blocked: r.blocked, username: target.username, userId: target.id });
  })
);

app.get(
  '/api/profile/blocks',
  requireUserApi,
  asyncRoute(async (req, res) => {
    const rows = await blocks.listBlocked(req.session.userId);
    const map = rows.length ? await users.getUsersByIds(rows.map((r) => r.blockedId)) : {};
    const list = rows
      .map((r) => {
        const u = map[r.blockedId];
        if (!u) return null;
        return { id: u.id, username: u.username, avatarUrl: u.avatarUrl || null, createdAt: r.createdAt };
      })
      .filter(Boolean);
    res.json({ blocks: list });
  })
);

// ---------- Beğendiklerim (kullanıcının kendi beğendiği onaylı anılar) ----------
app.get(
  '/api/profile/likes',
  requireUserApi,
  asyncRoute(async (req, res) => {
    const uid = req.session.userId;
    const [likedRows, snap, blockedIds] = await Promise.all([
      likes.listLikedItemsForIp('u:' + uid, 100),
      getSnapshot(),
      blocks.getBlockedIds(uid),
    ]);
    const list = likedRows
      .map((r) => snap.byId.get(r.itemId))
      .filter((it) => it && !blockedIds.has(it.userId))
      .map((it) => ({
        id: it.id,
        url: it.url,
        type: it.type,
        thumbnailUrl: it.thumbnailUrl || null,
        isSpoiler: !!it.isSpoiler,
        spoilerLabel: it.spoilerLabel || '',
        displayMode: it.displayMode || 'carousel',
        compareLabels: it.compareLabels || [],
        mediaItems: it.mediaItems || [{ url: it.url, type: it.type }],
        uploaderName: it.uploaderName,
        caption: it.caption || '',
        likes: it.likes || 0,
        createdAt: it.createdAt,
      }));
    res.json({ items: list });
  })
);

// ---------- Hover Mini Profil Kartı & Takip ----------
app.get(
  '/api/users/:username/card',
  asyncRoute(async (req, res) => {
    const user = await users.findUserByUsername(req.params.username);
    if (!user) return res.status(404).json({ error: 'Kullanıcı bulunamadı.' });
    const viewerId = req.session && req.session.userId;
    const isOwn = !!viewerId && viewerId === user.id;

    const [snap, followersCount, following, isBlocked] = await Promise.all([
      getSnapshot().catch(() => ({ items: [] })),
      follows.countFollowers(user.id),
      viewerId && !isOwn ? follows.isFollowing(viewerId, user.id) : Promise.resolve(false),
      viewerId && !isOwn ? blocks.isBlocked(viewerId, user.id) : Promise.resolve(false),
    ]);
    const memoryCount = (snap.items || []).filter(
      (i) => i.userId === user.id || (i.collaborator && i.collaborator.id === user.id)
    ).length;
    const pc = normalizeCustomization(user.profileCustomization);
    res.set('Cache-Control', 'private, max-age=15');
    res.json({
      username: user.username,
      displayName: pc.displayName || user.username,
      avatarUrl: user.avatarUrl || null,
      nameStyle: canStyleName(user) ? user.nameStyle : null,
      bio: String(user.bio || '').slice(0, 140),
      profileCustomization: pc,
      statusLabel: statusLabelFor(pc.statusState),
      memoryCount,
      followersCount,
      following,
      isOwn,
      isBlocked,
    });
  })
);

app.post(
  '/api/users/:username/follow',
  requireUserApi,
  followLimiter,
  asyncRoute(async (req, res) => {
    const meId = req.session.userId;
    const target = await users.findUserByUsername(req.params.username);
    if (!target) return res.status(404).json({ error: 'Kullanıcı bulunamadı.' });
    if (target.id === meId) return res.status(400).json({ error: 'Kendini takip edemezsin.' });

    const [iBlocked, theyBlocked] = await Promise.all([
      blocks.isBlocked(meId, target.id).catch(() => false),
      blocks.isBlocked(target.id, meId).catch(() => false),
    ]);
    if (iBlocked || theyBlocked) {
      return res.status(403).json({ error: 'Bu kullanıcı takip edilemez.' });
    }

    const r = await follows.toggle(meId, target.id);
    if (r.following) {
      notifyAsync(target.id, {
        type: 'follow',
        text: `${req.session.username} seni takip etmeye başladı`,
        link: `/u/${encodeURIComponent(req.session.username)}`,
        dedupeKey: `follow:${meId}:${target.id}`,
      });
    }
    res.json({ ok: true, following: r.following, followersCount: r.followersCount, username: target.username });
  })
);

// ---------- Aktif Oturumlar & Cihaz Yönetimi ----------
app.get(
  '/api/profile/sessions',
  requireUserApi,
  asyncRoute(async (req, res) => {
    const uid = req.session.userId;
    const rawRem = getCookie(req, REMEMBER_COOKIE);
    const currentHash = rawRem ? sha256(rawRem) : null;
    const [activeSessions, remembered] = await Promise.all([
      sessionStore.listForUser(uid, req.sessionID),
      rememberTokens.listForSubject('user', uid, currentHash),
    ]);
    const list = [
      ...activeSessions.map((s) => ({
        id: s.id || ('s-' + sha256(s.sid).slice(0, 16)),
        device: s.device,
        lastActiveAt: s.lastActiveAt,
        isCurrent: s.isCurrent,
        kind: 'session',
      })),
      ...remembered
        .filter((r) => !r.isCurrent)
        .map((r) => ({
          id: r.id,
          device: r.device,
          lastActiveAt: r.lastActiveAt,
          isCurrent: false,
          kind: 'remember',
        })),
    ];
    res.set('Cache-Control', 'no-store');
    res.json({ sessions: list });
  })
);

app.post(
  '/api/profile/sessions/:id/revoke',
  requireUserApi,
  asyncRoute(async (req, res) => {
    const uid = req.session.userId;
    const targetId = String(req.params.id || '').trim();
    if (!targetId || targetId.length > 80 || !/^[a-zA-Z0-9_-]+$/.test(targetId)) {
      return res.status(400).json({ error: 'Geçersiz oturum kimliği.' });
    }
    const rawRem = getCookie(req, REMEMBER_COOKIE);
    const currentHash = rawRem ? sha256(rawRem) : null;

    const sRes = await sessionStore.destroyOneForUser(uid, targetId, req.sessionID);
    if (sRes.isCurrent) {
      return res.status(400).json({ error: 'Bu cihaz şu an aktif; kapatmak için Çıkış Yap butonunu kullan.' });
    }
    if (sRes.removed) {
      return res.json({ ok: true, id: targetId });
    }

    const rRes = await rememberTokens.removeOneForSubject('user', uid, targetId, currentHash);
    if (rRes.isCurrent) {
      return res.status(400).json({ error: 'Bu cihaz şu an aktif; kapatmak için Çıkış Yap butonunu kullan.' });
    }
    if (rRes.removed) {
      return res.json({ ok: true, id: targetId });
    }
    return res.status(404).json({ error: 'Oturum bulunamadı.' });
  })
);

app.post(
  '/api/profile/sessions/revoke-others',
  requireUserApi,
  asyncRoute(async (req, res) => {
    const uid = req.session.userId;
    const rawRem = getCookie(req, REMEMBER_COOKIE);
    const currentHash = rawRem ? sha256(rawRem) : null;
    const [revSessions, revTokens] = await Promise.all([
      sessionStore.destroyOthersForUser(uid, req.sessionID),
      rememberTokens.removeOthersForSubject('user', uid, currentHash),
    ]);
    res.json({ ok: true, revoked: revSessions + revTokens });
  })
);

// ---------- Anı Takvimi API (kullanıcının kendi anıları, TR saatine göre aylık gruplu) ----------
const TR_OFFSET_MS = 3 * 60 * 60 * 1000;
function trDateParts(ts) {
  const d = new Date(Number(ts || 0) + TR_OFFSET_MS);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    key: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`,
  };
}

app.get(
  '/api/profile/calendar',
  requireUserApi,
  asyncRoute(async (req, res) => {
    const uid = req.session.userId;
    const all = await db.getItemsByUserOrCollab(uid);
    const active = all.filter((i) => !db.isArchived(i));
    const reqYear = Number(req.query.year);
    const reqMonth = Number(req.query.month);
    const filterMonth = Number.isInteger(reqYear) && reqYear >= 2000 && reqYear <= 2100 && Number.isInteger(reqMonth) && reqMonth >= 1 && reqMonth <= 12;

    const days = {};
    for (const it of active) {
      const p = trDateParts(it.createdAt);
      if (filterMonth && (p.year !== reqYear || p.month !== reqMonth)) continue;
      if (!days[p.key]) days[p.key] = [];
      days[p.key].push({
        id: it.id,
        url: it.url,
        type: it.type,
        thumbnailUrl: it.thumbnailUrl || null,
        focalX: it.focalX,
        focalY: it.focalY,
        isSpoiler: !!it.isSpoiler,
        spoilerLabel: it.spoilerLabel || '',
        caption: it.caption || '',
        status: it.status,
        createdAt: it.createdAt,
      });
    }
    res.set('Cache-Control', 'private, no-store');
    res.json({ ok: true, year: filterMonth ? reqYear : null, month: filterMonth ? reqMonth : null, days });
  })
);

// ---------- Tek Tıkla Anı Yedeği (.zip) ----------
function guessExtFromUrl(url, type) {
  try {
    const p = new URL(url).pathname;
    const m = p.match(/\.([a-zA-Z0-9]{2,5})$/);
    if (m) return m[1].toLowerCase();
  } catch {}
  return type === 'video' ? 'mp4' : 'jpg';
}

app.get(
  '/api/profile/export-memories',
  requireUserApi,
  exportZipLimiter,
  asyncRoute(async (req, res) => {
    const uid = req.session.userId;
    const username = req.session.username || 'kullanici';
    const myItems = await db.getItemsByUserId(uid);
    const safeUser = username.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 24) || 'croshy';
    const dateStamp = new Date().toISOString().slice(0, 10);

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="croshy-anilarim-${safeUser}-${dateStamp}.zip"`);
    res.setHeader('Cache-Control', 'no-store');

    const archive = archiver('zip', { zlib: { level: 5 } });
    archive.on('error', (err) => {
      console.error('ZIP yedek hatası:', err.message);
      if (!res.headersSent) res.status(500).json({ error: 'Yedek oluşturulamadı.' });
      else res.end();
    });
    archive.pipe(res);

    const manifest = [];
    const summaryLines = [
      `CroShy Anı Yedeği — @${username}`,
      `Oluşturulma: ${new Date().toISOString()}`,
      `Toplam Anı: ${myItems.length}`,
      '',
    ];

    for (const item of myItems) {
      const d = new Date(item.createdAt || Date.now()).toISOString().slice(0, 10);
      const shortId = String(item.id || '').slice(0, 8);
      const media = Array.isArray(item.mediaItems) && item.mediaItems.length > 0
        ? item.mediaItems
        : [{ url: item.url, type: item.type }];
      const comments = await social.listComments(item.id, 100).catch(() => []);
      const files = [];

      for (let idx = 0; idx < media.length; idx++) {
        const m = media[idx];
        if (!m || !m.url) continue;
        const ext = guessExtFromUrl(m.url, m.type);
        const fname = `medya/${d}_${shortId}_${idx + 1}.${ext}`;
        try {
          const resp = await fetch(m.url, { signal: AbortSignal.timeout(15000) });
          if (resp.ok && resp.body) {
            const nodeStream = typeof Readable.fromWeb === 'function' ? Readable.fromWeb(resp.body) : Readable.from(Buffer.from(await resp.arrayBuffer()));
            archive.append(nodeStream, { name: fname });
            files.push(fname);
          }
        } catch (e) {
          console.error('ZIP medya indirme atlandı:', m.url, e.message);
        }
      }

      manifest.push({
        id: item.id,
        date: d,
        status: item.status,
        archived: !!item.archivedAt,
        caption: item.caption || '',
        tags: item.tags || [],
        files,
        commentsCount: comments.length,
        comments: comments.map((c) => ({ body: c.body, audioUrl: c.audioUrl || null, createdAt: c.createdAt })),
      });

      summaryLines.push(`[${d}] (${item.status}${item.archivedAt ? ', arşivli' : ''}) ${item.caption || '(açıklamasız)'}`);
      if (item.tags && item.tags.length) summaryLines.push(`  Etiketler: ${item.tags.map((t) => '#' + t).join(' ')}`);
      if (files.length) summaryLines.push(`  Dosyalar: ${files.join(', ')}`);
      summaryLines.push('');
    }

    archive.append(JSON.stringify({ username, exportedAt: new Date().toISOString(), count: manifest.length, memories: manifest }, null, 2), { name: 'anilarim.json' });
    archive.append(summaryLines.join('\n'), { name: 'ozet.txt' });
    await archive.finalize();
  })
);
