// Bildirim çanı: liste, okunmamış sayısı, hepsini okundu yap.
const { app, asyncRoute, requireUserApi } = require('../core');
const notifications = require('../../notifications');
const { groupNotifications } = require('../lib/notifGroup');

app.get(
  '/api/notifications',
  requireUserApi,
  asyncRoute(async (req, res) => {
    const [rawItems, unread] = await Promise.all([
      notifications.list(req.session.userId, 60),
      notifications.unreadCount(req.session.userId),
    ]);
    const items = groupNotifications(rawItems).slice(0, 30);
    res.json({ items, unread });
  })
);

// Hafif: sadece sayı (çan rozeti için dakikada bir sorulur)
app.get(
  '/api/notifications/count',
  requireUserApi,
  asyncRoute(async (req, res) => {
    res.json({ unread: await notifications.unreadCount(req.session.userId) });
  })
);

app.post(
  '/api/notifications/read',
  requireUserApi,
  asyncRoute(async (req, res) => {
    await notifications.markAllRead(req.session.userId);
    res.json({ ok: true });
  })
);
