// Ara katmanlar: güvenlik başlıkları, oturum, otomatik giriş, tema/oturum koruması.
const { REMEMBER_COOKIE, REWARD_THEMES, ROOT, STATIC_EXT, allowedThemesFor, app, awards, deletedUserIds, express, getCookie, helmet, isProd, issueRememberCookie, path, rememberTokens, renamedUsers, session, setThemeCookie, sha256, users } = require('./core');
const { sessionStore } = require('./sessionStore');
const nodeCrypto = require('crypto');
const { pickRotation, pruneRotations } = require('./lib/rotation');

// Belirteç döndürme tolerans süresi (aynı anda gelen paralel istekler için)
const REMEMBER_GRACE_MS = 2 * 60 * 1000;
const rotations = new Map();
setInterval(() => pruneRotations(rotations, Date.now()), 60 * 1000).unref();
const admins = require('../admins');
const activeUsers = require('./activeUsers');
const { parseUserAgent } = require('./lib/deviceUa');
const { createCompressionMiddleware } = require('./lib/compress');

// "trust proxy" SADECE üretimde (Render'ın tek katmanlı ters proxy'si arkasında)
// açık olmalı. Yerelde (npm start ile doğrudan çalıştırırken) bunu açık
// bırakmak, herkesin sahte bir X-Forwarded-For başlığıyla IP'sini
// değiştirebilmesine (spoof) izin verir — bu da admin panelindeki IP
// adreslerinin yanlış/güvenilmez görünmesine yol açan asıl sebepti.
// NODE_ENV=production Render'da otomatik ayarlanır.
app.set('trust proxy', isProd ? 1 : false);
app.set('view engine', 'ejs');
app.set('views', path.join(ROOT, 'views'));

app.use(helmet({ contentSecurityPolicy: false }));
app.use(createCompressionMiddleware());
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));
// index:false -> "/" statik dosya olarak değil, route üzerinden sunulur; böylece ana sayfa
// da oturum/tema kontrolünden geçer.
app.use(
  express.static(path.join(ROOT, 'public'), {
    index: false,
    etag: true,
    lastModified: true,
    setHeaders(res, filePath) {
      const normalized = String(filePath || '').replace(/\\/g, '/').toLowerCase();
      if (/(?:^|\/)(?:sw|service-worker)\.js$/.test(normalized)) {
        res.setHeader('Cache-Control', 'no-cache');
      } else if (/\/img\/|\.(?:png|jpe?g|webp|gif|svg|ico|woff2)$/.test(normalized)) {
        res.setHeader('Cache-Control', 'public, max-age=604800, stale-while-revalidate=86400');
      } else if (/\.webmanifest$/.test(normalized)) {
        res.setHeader('Cache-Control', 'public, max-age=3600');
      } else if (/\.(?:css|js)$/.test(normalized)) {
        res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=86400');
      }
    },
  })
);

app.use(
  session({
    store: sessionStore, // kalıcı (Supabase) oturum deposu
    name: 'croshy.sid',
    secret: process.env.SESSION_SECRET || 'change-me',
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'strict',
      secure: isProd,
      maxAge: 1000 * 60 * 60 * 8, // 8 saat
    },
  })
);
app.use((req, res, next) => {
  // Şifresi sıfırlanan / devre dışı bırakılan yöneticinin eski oturumlarını kapat
  const aid = req.session && req.session.adminId;
  if (aid && admins.revokedAt.has(aid) && (req.session.adminLoginAt || 0) < admins.revokedAt.get(aid)) {
    return req.session.destroy(() => {
      res.clearCookie('croshy.sid');
      next();
    });
  }
  const uid = req.session && req.session.userId;
  if (uid && deletedUserIds.has(uid)) {
    return req.session.destroy(() => {
      res.clearCookie('croshy.sid');
      res.clearCookie('croshy_remember', { path: '/' });
      next();
    });
  }
  if (uid && renamedUsers.has(uid)) req.session.username = renamedUsers.get(uid);
  next();
});

// Her istekte: aktif bir oturum yoksa ama geçerli bir "hatırlama" çerezi
// varsa, sessizce oturumu yeniden kur. Token tek kullanımlıktır (kullanılınca
// hemen yenisiyle değiştirilir) — biri bu çerezi çalarsa eski token zaten
// geçersizleşmiş olur ve kullanıcı bir sonraki ziyaretinde fark edebilir.
app.use(async (req, res, next) => {
  if (req.session && (req.session.userId || req.session.isAdmin)) return next();

  const raw = getCookie(req, REMEMBER_COOKIE);
  if (!raw) return next();

  try {
    const record = await rememberTokens.findValid(sha256(raw));
    if (!record) {
      res.clearCookie(REMEMBER_COOKIE, { path: '/' });
      return next();
    }

    // Belirteç döndürme: eskisi 2 dk daha geçerli kalır, aynı anda gelen istekler aynı yeni belirteci alır
    const rotation = pickRotation(rotations, record.tokenHash, Date.now(), REMEMBER_GRACE_MS, () => nodeCrypto.randomBytes(32).toString('hex'));
    if (!rotation.reused) await rememberTokens.expireSoon(record.tokenHash, REMEMBER_GRACE_MS);

    // Kişisel yönetici hesabıysa hâlâ var ve etkin mi?
    let adminRec = null;
    if (record.subjectType === 'admin' && record.subjectId && record.subjectId !== 'admin') {
      adminRec = await admins.findById(record.subjectId);
      if (!adminRec || adminRec.disabled) {
        res.clearCookie(REMEMBER_COOKIE, { path: '/' });
        return next();
      }
    }

    req.session.regenerate(async (err) => {
      try {
        if (err) return next();

        if (record.subjectType === 'admin') {
          req.session.isAdmin = true;
          req.session.adminRole = adminRec ? adminRec.role : record.role || 'superadmin';
          req.session.adminId = adminRec ? adminRec.id : null;
          req.session.adminLoginAt = Date.now();
        } else {
          req.session.userId = record.subjectId;
        }
        req.session.username = record.username;
        req.session.justAutoLoggedIn = true;
        req.session.device = parseUserAgent(req.headers['user-agent']);
        req.session.lastActiveAt = Date.now();
        rememberTokens.touch(record.tokenHash, req.session.device).catch(() => {});

        await issueRememberCookie(res, {
          subjectType: record.subjectType,
          subjectId: record.subjectId,
          username: record.username,
          role: adminRec ? adminRec.role : record.role,
          raw: rotation.raw,
          skipInsert: rotation.reused,
          deviceInfo: req.session.device,
        }, req);
        next();
      } catch (e) {
        console.error('Otomatik giriş kurulum hatası:', e.message);
        next();
      }
    });
  } catch (e) {
    console.error('Otomatik giriş kontrolü hatası:', e.message);
    next();
  }
});
app.use(async (req, res, next) => {
  try {
    if (req.method !== 'GET' || req.path.startsWith('/api/') || STATIC_EXT.test(req.path)) return next();

    const s = req.session;
    const uid = s && s.userId;
    let theme = null;
    if (uid) {
      // Rozet/ödül değişikliklerini (örn. ödül teması bitti) yakalamak için 10 dakikada bir tazele
      if (Date.now() - (s.themeCheckedAt || 0) > 10 * 60 * 1000) {
        const user = await users.findUserById(uid);
        const rewardExpiry = user && REWARD_THEMES.includes(user.theme) ? await awards.getRewardExpiry(uid) : 0;
        theme = user && user.theme && allowedThemesFor(user, rewardExpiry).includes(user.theme) ? user.theme : null;
        s.theme = theme;
        s.themeRewardExpiry = rewardExpiry;
        s.themeCheckedAt = Date.now();
      } else {
        theme = s.theme || null;
      }
    }

    const cookieTheme = getCookie(req, 'croshy_theme') || null;
    if (cookieTheme !== theme) {
      if (theme) setThemeCookie(res, theme, (s && s.themeRewardExpiry) || 0);
      else res.clearCookie('croshy_theme', { path: '/' });
    }
  } catch (e) {
    // tema yüzünden sayfa asla bozulmasın
  }
  next();
});

// Canlı aktif ziyaretçi takibi + Veri Tasarrufu yerel değişkeni + cihaz/son aktif damgası
app.use((req, res, next) => {
  try {
    res.locals.dataSaver = getCookie(req, 'croshy_data_saver') === '1';
    if (req.session && req.session.userId) {
      if (!req.session.device) req.session.device = parseUserAgent(req.headers['user-agent']);
      const now = Date.now();
      if (!req.session.lastActiveAt || now - Number(req.session.lastActiveAt) > 5 * 60 * 1000) {
        req.session.lastActiveAt = now;
      }
    }
    activeUsers.touchVisitor(req);
  } catch (e) {}
  next();
});
