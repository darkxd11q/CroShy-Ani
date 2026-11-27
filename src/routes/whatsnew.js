// "Neler yeni?" duyurusu: güncellemeden sonraki İLK girişte (siteyi açan HERKESE) bir kez gösterilir.
const core = require('../core');
const { app, asyncRoute, users } = core;
const { LATEST, RELEASES } = require('../releases');

app.get(
  '/api/whats-new',
  asyncRoute(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const force = req.query.force === '1'; // önizleme / "Neler yeni?" bağlantısı
    const clientSeen = typeof req.query.seen === 'string' ? req.query.seen.slice(0, 40) : '';
    const uid = req.session && req.session.userId;

    // Hesabı olan kişi: bir kez görmesi tüm cihazlarda geçerli (veritabanı). Tablo hazır değilse / misafir ve adminlerde
    // tarayıcı kaydı (localStorage) devreye girer. Hiç kaydı olmayan HERKES (misafir, admin dahil) duyuruyu görür.
    let seen = clientSeen;
    if (uid) {
      try {
        const u = await users.findUserById(uid);
        if (u && u.seenRelease === LATEST.id) seen = LATEST.id;
      } catch {}
    }
    if (!force && seen === LATEST.id) return res.json({ release: null, latestId: LATEST.id });
    res.json({ release: LATEST, latestId: LATEST.id });
  })
);

app.post(
  '/api/whats-new/seen',
  asyncRoute(async (req, res) => {
    const id = String((req.body && req.body.id) || '');
    if (!RELEASES.some((r) => r.id === id)) return res.status(400).json({ error: 'Geçersiz sürüm.' });
    if (req.session && req.session.userId) {
      try {
        await users.setSeenRelease(req.session.userId, id);
      } catch {}
    }
    res.json({ ok: true });
  })
);
