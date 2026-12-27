// Bildirim çanı: liste, okunmamış sayısı, hepsini okundu yap.
const { app, asyncRoute, db, requireUserApi } = require('../core');
const notifications = require('../../notifications');
const { groupNotifications } = require('../lib/notifGroup');

app.get(
  '/api/notifications',
  requireUserApi,
  asyncRoute(async (req, res) => {
    const uid = req.session.userId;
    const [rawItems, unread] = await Promise.all([
      notifications.list(uid, 60),
      notifications.unreadCount(uid),
    ]);
    const grouped = groupNotifications(rawItems).slice(0, 30);

    // Ortak gönderi (collab_invite) bildirimlerinin güncel onay durumunu ekle
    const collabItemIds = grouped
      .filter((n) => n.type === 'collab_invite' && typeof n.link === 'string')
      .map((n) => {
        const m = n.link.match(/^\/m\/([^/?#]+)/);
        return m ? m[1] : null;
      })
      .filter(Boolean);
    const collabMap = collabItemIds.length > 0 ? await db.getCollabStatuses(collabItemIds).catch(() => ({})) : {};
    const items = grouped.map((n) => {
      if (n.type !== 'collab_invite' || typeof n.link !== 'string') return n;
      const m = n.link.match(/^\/m\/([^/?#]+)/);
      const cid = m ? m[1] : null;
      const st = cid && collabMap[cid];
      if (!cid || !st || st.collaboratorId !== uid) return n;
      return { ...n, collabItemId: cid, collabStatus: st.collabStatus };
    });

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
