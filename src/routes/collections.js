// Koleksiyonlar (kaydetme listeleri): API + sayfalar. Listeler yalnızca sahibine görünür.
const core = require('../core');
const { app, asyncRoute, requireUserApi, requireUserPage, createRateLimiter, ROOT } = core;
const path = require('path');
const collections = require('../../collections');
const blocks = require('../../blocks');
const { users, db } = core;
const { getSnapshot } = require('../snapshot');

async function assertPublicItem(itemId) {
  const item = await db.getItemById(String(itemId || ''));
  if (!item || !db.isPubliclyVisible(item)) {
    const err = new Error('Anı bulunamadı.');
    err.status = 404;
    throw err;
  }
  return item;
}

const limiter = createRateLimiter({ name: 'collectionsLimiter', windowMs: 10 * 60 * 1000, max: 200, message: 'Çok hızlı işlem yapıyorsun. Biraz bekle.' });

// Hizmet katmanının {status,message} hatalarını JSON yanıta çevirir
const api = (fn) =>
  asyncRoute(async (req, res) => {
    try {
      await fn(req, res);
    } catch (e) {
      if (e && e.status) return res.status(e.status).json({ error: e.message });
      throw e;
    }
  });

app.get(
  '/api/collections',
  requireUserApi,
  api(async (req, res) => {
    const uid = req.session.userId;
    const mine = await collections.lists(uid);
    const rows = await collections.rowsFor(mine.map((l) => l.id));
    const itemId = String(req.query.item || '');
    const counts = {};
    const has = new Set();
    for (const r of rows) {
      counts[r.collection_id] = (counts[r.collection_id] || 0) + 1;
      if (itemId && r.item_id === itemId) has.add(r.collection_id);
    }
    res.json({ max: collections.MAX_LISTS, collections: mine.map((l) => ({ id: l.id, name: l.name, count: counts[l.id] || 0, hasItem: has.has(l.id) })) });
  })
);

app.post(
  '/api/collections',
  requireUserApi,
  limiter,
  api(async (req, res) => {
    if (req.body.itemId) await assertPublicItem(req.body.itemId);
    const c = await collections.create(req.session.userId, req.body.name);
    if (req.body.itemId) await collections.addItem(req.session.userId, c.id, String(req.body.itemId));
    res.json({ ok: true, collection: { id: c.id, name: c.name, hasItem: !!req.body.itemId } });
  })
);

app.post('/api/collections/:id/rename', requireUserApi, limiter, api(async (req, res) => {
  await collections.rename(req.session.userId, Number(req.params.id), req.body.name);
  res.json({ ok: true });
}));
app.post('/api/collections/:id/delete', requireUserApi, limiter, api(async (req, res) => {
  await collections.remove(req.session.userId, Number(req.params.id));
  res.json({ ok: true });
}));
app.post('/api/collections/:id/toggle', requireUserApi, limiter, api(async (req, res) => {
  const itemId = String(req.body.itemId || '');
  await assertPublicItem(itemId);
  const r = await collections.toggleItem(req.session.userId, Number(req.params.id), itemId);
  res.json({ ok: true, ...r });
}));
app.post('/api/collections/:id/items/:itemId/remove', requireUserApi, limiter, api(async (req, res) => {
  await collections.removeItem(req.session.userId, Number(req.params.id), String(req.params.itemId));
  res.json({ ok: true });
}));

app.post('/api/collections/:id/visibility', requireUserApi, limiter, api(async (req, res) => {
  const isPublic = !!(req.body && req.body.isPublic);
  const updated = await collections.setPublic(Number(req.params.id), req.session.userId, isPublic);
  res.json({ ok: true, isPublic: updated.isPublic, shareUrl: `/c/${updated.id}` });
}));

// Hızlı kaydet: ilk tıkta "Favoriler" listesi otomatik oluşturulur
app.post('/api/memory/:id/quick-save', requireUserApi, limiter, api(async (req, res) => {
  await assertPublicItem(req.params.id);
  const def = await collections.ensureDefault(req.session.userId);
  await collections.addItem(req.session.userId, def.id, String(req.params.id));
  res.json({ ok: true, collection: def });
}));

const pubItem = (i) => ({
  id: i.id,
  url: i.url,
  type: i.type,
  uploaderName: i.uploaderName,
  caption: i.caption || '',
  likes: i.likes || 0,
  focalX: i.focalX != null ? i.focalX : 50,
  focalY: i.focalY != null ? i.focalY : 50,
  altText: i.altText || '',
});

app.get(
  '/koleksiyonlar',
  requireUserPage,
  asyncRoute(async (req, res) => {
    const uid = req.session.userId;
    const [mine, snap] = await Promise.all([collections.lists(uid), getSnapshot()]);
    const rows = await collections.rowsFor(mine.map((l) => l.id));
    const grouped = new Map();
    for (const r of rows) {
      if (!snap.byId.has(r.item_id)) continue; // artık yayında olmayan anılar sayılmaz
      if (!grouped.has(r.collection_id)) grouped.set(r.collection_id, []);
      grouped.get(r.collection_id).push(r);
    }
    const cards = mine.map((l) => {
      const list = (grouped.get(l.id) || []).sort((a, b) => b.added_at - a.added_at);
      return { id: l.id, name: l.name, count: list.length, previews: list.slice(0, 4).map((r) => pubItem(snap.byId.get(r.item_id))) };
    });
    res.render('collections', { cards, max: collections.MAX_LISTS });
  })
);

app.get(
  '/koleksiyonlar/:id',
  requireUserPage,
  asyncRoute(async (req, res) => {
    const uid = req.session.userId;
    const col = await collections.getOwned(uid, Number(req.params.id));
    if (!col) return res.status(404).sendFile(path.join(ROOT, 'public', '404.html'));
    const [rows, snap] = await Promise.all([collections.rowsFor([col.id]), getSnapshot()]);
    const items = rows
      .sort((a, b) => b.added_at - a.added_at)
      .filter((r) => snap.byId.has(r.item_id))
      .map((r) => pubItem(snap.byId.get(r.item_id)));
    res.render('collection', { col, items, isOwner: true, isPublicView: false, ownerUsername: req.session.username });
  })
);

// Herkese açık paylaşılabilir koleksiyon görünümü (/c/:id)
app.get(
  '/c/:id',
  asyncRoute(async (req, res) => {
    const colId = Number(req.params.id);
    if (!Number.isInteger(colId) || colId <= 0) {
      return res.status(404).sendFile(path.join(ROOT, 'public', '404.html'));
    }
    const uid = req.session && req.session.userId;
    const col = await collections.getById(colId);
    if (!col) return res.status(404).sendFile(path.join(ROOT, 'public', '404.html'));
    const isOwner = !!uid && col.userId === uid;
    if (!isOwner && !col.isPublic) {
      return res.status(404).sendFile(path.join(ROOT, 'public', '404.html'));
    }
    const [owner, rows, snap, blockedIds] = await Promise.all([
      users.findUserById(col.userId).catch(() => null),
      collections.rowsFor([col.id]),
      getSnapshot(),
      uid ? blocks.getBlockedIds(uid) : Promise.resolve(new Set()),
    ]);
    if (!isOwner && owner && blockedIds.has(owner.id)) {
      return res.status(404).sendFile(path.join(ROOT, 'public', '404.html'));
    }
    const items = rows
      .sort((a, b) => b.added_at - a.added_at)
      .map((r) => snap.byId.get(r.item_id))
      .filter((it) => it && !blockedIds.has(it.userId))
      .map(pubItem);
    res.render('collection', {
      col,
      items,
      isOwner,
      isPublicView: !isOwner,
      ownerUsername: owner ? owner.username : 'Kullanıcı',
    });
  })
);
