// İmzalı Cloudinary yüklemeleri: tarayıcı artık herkesin kullanabildiği "imzasız
// preset" ile değil, sunucunun verdiği kısa ömürlü imzayla yükler. Böylece giriş
// yapmamış / yasaklı / günlük hakkı dolmuş biri Cloudinary hesabına dosya yükleyemez.
const { app, cloudinary, createRateLimiter, db, effectiveLimitsFor, getSettingsSafe, logs, requireUserApi, users, asyncRoute } = require('../core');
const { MAX_MEDIA_ITEMS, MAX_VIDEO_ITEMS, validateMediaComposition } = require('../lib/mediaChecks');

const DRAFT_MAX = 10;

const FORMATS = {
  image: 'jpg,jpeg,png,webp,gif,heic,heif,avif',
  video: 'mp4,mov,webm,m4v,avi,mkv,3gp,mpeg,mpg,wmv,flv',
  avatar: 'jpg,jpeg,png,webp,gif',
  emoji: 'png,webp,gif,jpg,jpeg',
  thumb: 'jpg,jpeg,png,webp',
  voice: 'webm,ogg,mp4,m4a,mp3,wav',
};

const signLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 60,
  message: 'Çok fazla yükleme denemesi yaptın. Lütfen biraz sonra tekrar dene.',
});

app.post(
  '/api/upload-signature',
  requireUserApi,
  signLimiter,
  asyncRoute(async (req, res) => {
    const kind =
      req.body.kind === 'avatar'
        ? 'avatar'
        : req.body.kind === 'banner'
          ? 'banner'
          : req.body.kind === 'thumb'
            ? 'thumb'
            : req.body.kind === 'story'
              ? 'story'
              : req.body.kind === 'voice'
                ? 'voice'
                : req.body.kind === 'emoji'
                  ? 'emoji'
                  : 'media';
    const resourceType = kind === 'voice' ? 'video' : (req.body.resourceType === 'video' ? 'video' : 'image');
    if (kind === 'emoji' && !(req.session && req.session.isAdmin)) {
      return res.status(403).json({ error: 'Özel emoji yüklemek için yönetici yetkisi gerekir.' });
    }
    if ((kind === 'avatar' || kind === 'banner' || kind === 'thumb' || kind === 'emoji') && resourceType !== 'image') {
      return res.status(400).json({ error: 'Geçersiz tür.' });
    }
    if (kind === 'media' && Array.isArray(req.body.mediaTypes)) {
      const compErr = validateMediaComposition(req.body.mediaTypes.map((type) => ({ type })));
      if (compErr) return res.status(compErr.status).json({ error: compErr.error });
    }
    if (kind === 'media' && req.body.totalCount != null) {
      const tc = Number(req.body.totalCount);
      const vc = Number(req.body.videoCount || 0);
      if (!Number.isFinite(tc) || tc < 1 || tc > MAX_MEDIA_ITEMS) {
        return res.status(400).json({ error: `Bir anıda en fazla ${MAX_MEDIA_ITEMS} medya olabilir.` });
      }
      if (!Number.isFinite(vc) || vc < 0 || vc > MAX_VIDEO_ITEMS) {
        return res.status(400).json({ error: 'Bir anıda en fazla 1 video olabilir (en fazla 1 video + 2 fotoğraf).' });
      }
    }

    const cloudName = process.env.CLOUDINARY_CLOUD_NAME || '';
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const secret = process.env.CLOUDINARY_API_SECRET;
    if (process.env.CLOUDINARY_SIGNED_UPLOADS === 'false' || !apiKey || !secret) {
      // Eski usul (imzasız preset) — sadece açıkça kapatıldıysa / anahtar yoksa
      return res.json({ signed: false, cloudName, uploadPreset: process.env.CLOUDINARY_UPLOAD_PRESET || '' });
    }

    const user = await users.findUserById(req.session.userId);
    if (!user) return res.status(401).json({ error: 'Hesap bulunamadı.', loginRequired: true });
    if (user.banned) return res.status(403).json({ error: 'Hesabının yükleme yetkisi kaldırılmış.' });

    if (kind === 'media') {
      if (req.body.draft === true) {
        // Taslaklar günlük gönderim hakkından düşmez; yalnızca en fazla 10 taslak sınırı kontrol edilir.
        if ((await db.countDrafts(user.id)) >= DRAFT_MAX) {
          return res.status(409).json({ error: `En fazla ${DRAFT_MAX} taslak saklayabilirsin. Önce birini paylaş ya da sil.` });
        }
      } else {
        const [globalSettings, used] = await Promise.all([getSettingsSafe(), logs.countToday('u:' + user.id)]);
        const limits = effectiveLimitsFor(user, globalSettings);
        if (used >= limits.dailyLimit) {
          return res.status(429).json({ error: `Bugünkü gönderme hakkını doldurdun (günde en fazla ${limits.dailyLimit} anı).` });
        }
      }
    }

    const timestamp = Math.round(Date.now() / 1000);
    const params = {
      folder:
        kind === 'avatar'
          ? 'croshy/avatars'
          : kind === 'banner'
            ? 'croshy/banners'
            : kind === 'thumb'
              ? 'croshy/thumbs'
              : kind === 'story'
                ? 'croshy/stories'
                : kind === 'voice'
                  ? 'croshy/voice'
                  : kind === 'emoji'
                    ? 'croshy/emojis'
                    : 'croshy/media',
      allowed_formats:
        kind === 'avatar' || kind === 'banner'
          ? FORMATS.avatar
          : kind === 'emoji'
            ? FORMATS.emoji
            : kind === 'thumb'
              ? FORMATS.thumb
              : kind === 'voice'
                ? FORMATS.voice
                : FORMATS[resourceType],
    };
    const signature = cloudinary.utils.api_sign_request({ timestamp, ...params }, secret);
    res.json({ signed: true, cloudName, apiKey, timestamp, signature, params });
  })
);
