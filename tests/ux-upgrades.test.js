require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const ejs = require('ejs');

const root = path.join(__dirname, '..');
const { validateMediaComposition, checkMedia } = require('../src/lib/mediaChecks');
const { groupNotifications } = require('../src/lib/notifGroup');
const { notifyAsync, runInBackground } = require('../src/notify');

// ===================== 1. Toast & Optimistic UI =====================
test('toast.js tüm sayfalarda yüklü ve projede hiç alert() çağrısı kalmadı', () => {
  const htmlFiles = [
    ...fs.readdirSync(path.join(root, 'views')).filter((f) => f.endsWith('.ejs')).map((f) => path.join('views', f)),
    'public/index.html',
    'public/404.html',
    'protected/upload.html',
  ];
  for (const f of htmlFiles) {
    const content = fs.readFileSync(path.join(root, f), 'utf8');
    assert.ok(content.includes('/js/toast.js'), 'toast.js eksik: ' + f);
    assert.ok(!/\balert\s*\(/.test(content), 'alert() bulundu: ' + f);
  }
  const jsDir = path.join(root, 'public', 'js');
  for (const f of fs.readdirSync(jsDir)) {
    const js = fs.readFileSync(path.join(jsDir, f), 'utf8');
    assert.ok(!/\balert\s*\(/.test(js), 'alert() bulundu: public/js/' + f);
  }
});

test('optimistic UI: beğeni/tepki/kaydet/sabitle akışlarında btn.disabled = true kilidi yok', () => {
  for (const f of ['pin.js', 'reaction-picker.js', 'save-menu.js']) {
    const js = fs.readFileSync(path.join(root, 'public', 'js', f), 'utf8');
    assert.ok(!/\.disabled\s*=\s*true/.test(js), f + ' içinde disabled=true kilidi olmamalı');
  }
  const mainJs = fs.readFileSync(path.join(root, 'public', 'js', 'main.js'), 'utf8');
  const likeFn = mainJs.slice(mainJs.indexOf('async function handleLike'), mainJs.indexOf('const revealIO'));
  assert.ok(!likeFn.includes('btn.disabled = true'), 'main.js handleLike içinde btn.disabled = true olmamalı');
  assert.ok(likeFn.includes('likeSeqMap'), 'main.js handleLike son-istek koruması içermeli');
});

test('notifyAsync ve runInBackground senkron olarak yanıtı bloklamaz ve hataları yutar', async () => {
  let ran = false;
  runInBackground('test-ok', async () => {
    ran = true;
  });
  runInBackground('test-err', async () => {
    throw new Error('beklenen arka plan hatası');
  });
  notifyAsync(null, { type: 'like', text: 'x', link: '/' });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(ran, true);
});

// ===================== 2. Mobil Alt Bar & Prefetch =====================
test('mobil alt bar, /search rotası ve prefetch desteği mevcut', () => {
  const nav = fs.readFileSync(path.join(root, 'public', 'js', 'auth-nav.js'), 'utf8');
  assert.ok(nav.includes('mobile-bottom-nav') && nav.includes('/search') && nav.includes('/upload') && nav.includes('/profile'));
  assert.ok(nav.includes('mbn-badge'), 'mobil alt barda okunmamış bildirim rozeti olmalı');

  const mainJs = fs.readFileSync(path.join(root, 'public', 'js', 'main.js'), 'utf8');
  assert.ok(mainJs.includes('prefetchMemory') && mainJs.includes("rel = 'prefetch'") && mainJs.includes("'mouseenter'") && mainJs.includes("'touchstart'"));

  const css = fs.readFileSync(path.join(root, 'public', 'css', 'style.css'), 'utf8');
  assert.ok(css.includes('.mobile-bottom-nav') && css.includes('max-width: 768px') && css.includes('padding-bottom'));
});

// ===================== 3. Çoklu Medya / Karusel =====================
test('çoklu medya kompozisyon kuralı: en fazla 3 medya, en fazla 1 video + 2 fotoğraf', () => {
  assert.equal(validateMediaComposition([{ type: 'image' }]), null);
  assert.equal(validateMediaComposition([{ type: 'image' }, { type: 'image' }, { type: 'image' }]), null);
  assert.equal(validateMediaComposition([{ type: 'video' }]), null);
  assert.equal(validateMediaComposition([{ type: 'video' }, { type: 'image' }]), null);
  assert.equal(validateMediaComposition([{ type: 'video' }, { type: 'image' }, { type: 'image' }]), null);

  assert.equal(validateMediaComposition([]).status, 400);
  assert.equal(validateMediaComposition([{ type: 'image' }, { type: 'image' }, { type: 'image' }, { type: 'image' }]).status, 400);
  assert.equal(validateMediaComposition([{ type: 'video' }, { type: 'video' }]).status, 400);
  assert.equal(validateMediaComposition([{ type: 'video' }, { type: 'video' }, { type: 'image' }]).status, 400);
  assert.equal(validateMediaComposition([{ type: 'video' }, { type: 'image' }, { type: 'image' }, { type: 'image' }]).status, 400);
});

test('checkMedia çoklu medya listesini doğrular ve ihlalde tüm dosyaları Cloudinary\'den siler', async () => {
  const destroyed = [];
  const cloudinary = { uploader: { destroy: async (id, o) => destroyed.push([id, o.resource_type]) } };
  const base = {
    limits: { unlimited: false, imageBytes: 1000, videoBytes: 5000, videoDurationSec: 60 },
    cloudinary,
    formatDuration: (s) => s + ' sn',
    ceilingBytes: 20000,
    safeUrl: /^https:\/\/res\.cloudinary\.com\//,
  };
  const img1 = { url: 'https://res.cloudinary.com/c/image/upload/1.jpg', publicId: 'p1', type: 'image', bytes: 500 };
  const img2 = { url: 'https://res.cloudinary.com/c/image/upload/2.jpg', publicId: 'p2', type: 'image', bytes: 500 };
  const vid1 = { url: 'https://res.cloudinary.com/c/video/upload/v1.mp4', publicId: 'v1', type: 'video', bytes: 3000, durationSec: 20 };
  const vid2 = { url: 'https://res.cloudinary.com/c/video/upload/v2.mp4', publicId: 'v2', type: 'video', bytes: 3000, durationSec: 20 };

  assert.equal(await checkMedia({ ...base, body: { mediaItems: [vid1, img1, img2] } }), null);
  assert.equal(destroyed.length, 0);

  // 2 video → kural ihlali, tüm yüklenenler temizlenir
  const err2v = await checkMedia({ ...base, body: { mediaItems: [vid1, vid2] } });
  assert.equal(err2v.status, 400);
  assert.deepEqual(destroyed, [['v1', 'video'], ['v2', 'video']]);

  // 2. fotoğraf boyut aşımı → 1. ve 2. dosya da silinir
  destroyed.length = 0;
  const errBig = await checkMedia({ ...base, body: { mediaItems: [img1, { ...img2, bytes: 9999 }] } });
  assert.equal(errBig.status, 413);
  assert.deepEqual(destroyed, [['p1', 'image'], ['p2', 'image']]);
});

test('migration 012 (media_items) ve 013 (user_blocks) mevcut ve supabase-schema.sql ile senkron', () => {
  const m12 = fs.readFileSync(path.join(root, 'migrations', '012_multi_media.sql'), 'utf8');
  const m13 = fs.readFileSync(path.join(root, 'migrations', '013_user_blocks.sql'), 'utf8');
  const schema = fs.readFileSync(path.join(root, 'supabase-schema.sql'), 'utf8');

  assert.ok(m12.includes('media_items jsonb'));
  assert.ok(m13.includes('create table if not exists user_blocks') && m13.includes('blocker_id') && m13.includes('blocked_id'));
  assert.ok(schema.includes('012_multi_media.sql') && schema.includes('013_user_blocks.sql'));
});

test('memory.ejs çoklu medyada karusel (oklar, noktalar, 1/3 sayacı), teklide geriye dönük uyumlu render eder', async () => {
  const baseLocals = {
    ogTitle: 't',
    ogDescription: 'd',
    ogImage: '',
    pageUrl: 'http://localhost/m/1',
    owner: { username: 'ali', avatarUrl: null },
    ownerNameHtml: 'ali',
    likeTotal: 3,
    likedByMe: false,
    reactions: { counts: {}, mine: [] },
    comments: [],
    commentTotal: 0,
    loggedIn: false,
    isOwner: false,
    canInteract: false,
    renderRich: (s) => s,
    cloudImg: (u) => u,
    tags: [],
  };
  const multiHtml = await ejs.renderFile(path.join(root, 'views', 'memory.ejs'), {
    ...baseLocals,
    item: {
      id: 'm1',
      url: 'https://res.cloudinary.com/c/image/upload/1.jpg',
      type: 'image',
      caption: 'karusel',
      status: 'approved',
      createdAt: Date.now(),
      mediaItems: [
        { url: 'https://res.cloudinary.com/c/image/upload/1.jpg', type: 'image' },
        { url: 'https://res.cloudinary.com/c/video/upload/2.mp4', type: 'video' },
        { url: 'https://res.cloudinary.com/c/image/upload/3.jpg', type: 'image' },
      ],
    },
  });
  assert.ok(multiHtml.includes('carousel-counter') && multiHtml.includes('1/3'));
  assert.ok(multiHtml.includes('carousel-prev') && multiHtml.includes('carousel-next') && multiHtml.includes('carousel-dots'));
  assert.ok(multiHtml.includes('<video src="https://res.cloudinary.com/c/video/upload/2.mp4"'));

  const singleHtml = await ejs.renderFile(path.join(root, 'views', 'memory.ejs'), {
    ...baseLocals,
    item: { id: 'm2', url: 'https://res.cloudinary.com/c/image/upload/tek.jpg', type: 'image', caption: 'tek', status: 'approved', createdAt: Date.now() },
  });
  assert.ok(!singleHtml.includes('carousel-counter'));
  assert.ok(singleHtml.includes('tek.jpg'));
});

// ===================== 4. Sessiz Video Otomatik Oynatma & Ses Kontrolü =====================
test('video otomatik oynatma: sessiz tercih kalıcılığı ve ses düğmesi mevcut', () => {
  const js = fs.readFileSync(path.join(root, 'public', 'js', 'main.js'), 'utf8');
  assert.ok(js.includes('croshy_video_muted'));
  assert.ok(js.includes('video-mute-btn'));
  assert.ok(js.includes('muted loop playsinline'));
  assert.ok(js.includes('tryPlayVideo'));
});

// ===================== 6. Gruplanmış Bildirimler & Yorum Vurgulama =====================
test('bildirim gruplama: aynı anıya kısa sürede gelen aynı tür bildirimleri birleştirir', () => {
  const now = 1_700_000_000_000;
  const raw = [
    { id: 10, type: 'like', text: 'ahmet anını beğendi ❤️', link: '/m/abc', createdAt: now, read: false },
    { id: 9, type: 'like', text: 'ayse anını beğendi ❤️', link: '/m/abc', createdAt: now - 60_000, read: true },
    { id: 8, type: 'like', text: 'mehmet anını beğendi ❤️', link: '/m/abc', createdAt: now - 120_000, read: true },
    { id: 7, type: 'like', text: 'can anını beğendi ❤️', link: '/m/abc', createdAt: now - 180_000, read: true },
    { id: 6, type: 'reaction', text: 'zeynep anına 🔥 tepkisi verdi', link: '/m/abc', createdAt: now - 30_000, read: true },
    { id: 5, type: 'reaction', text: 'ali anına 😂 tepkisi verdi', link: '/m/abc', createdAt: now - 90_000, read: true },
    { id: 4, type: 'like', text: 'eski anını beğendi ❤️', link: '/m/abc', createdAt: now - 10 * 3600_000, read: true }, // pencere dışı
    { id: 3, type: 'approved', text: 'Anın onaylandı', link: '/m/abc', createdAt: now - 5000, read: true },
  ];
  const grouped = groupNotifications(raw);
  assert.equal(grouped.length, 4);

  const likeGroup = grouped.find((g) => g.type === 'like' && g.groupedCount === 4);
  assert.ok(likeGroup);
  assert.equal(likeGroup.text, 'ahmet ve 3 kişi daha anını beğendi ❤️');
  assert.equal(likeGroup.read, false, 'grupta 1 okunmamış varsa grup okunmamış kalmalı');

  const reactGroup = grouped.find((g) => g.type === 'reaction');
  assert.equal(reactGroup.text, 'zeynep ve 1 kişi daha anına tepki verdi');
  assert.equal(reactGroup.groupedCount, 2);

  const oldLike = grouped.find((g) => g.id === 4);
  assert.equal(oldLike.text, 'eski anını beğendi ❤️');

  const approved = grouped.find((g) => g.type === 'approved');
  assert.equal(approved.text, 'Anın onaylandı');
});

test('yorum derin bağlantısı (#comment-:cid) ve vurgulama desteği mevcut', async () => {
  const socialRoute = fs.readFileSync(path.join(root, 'src', 'routes', 'social.js'), 'utf8');
  assert.ok(socialRoute.includes('#comment-${c.id}'), 'bildirim linkleri #comment-:cid üretmeli');
  const memJs = fs.readFileSync(path.join(root, 'public', 'js', 'memory-page.js'), 'utf8');
  assert.ok(memJs.includes('highlightCommentFromHash') && memJs.includes('comment-highlight'));
  const html = await ejs.renderFile(path.join(root, 'views', 'partials', 'comment.ejs'), {
    isReply: false,
    loggedIn: true,
    canInteract: true,
    c: { id: 42, username: 'ali', nameHtml: 'ali', bodyHtml: 'selam', body: 'selam', createdAt: 1000, replies: [] },
  });
  assert.ok(html.includes('id="comment-42"'));
});

// ===================== 7. Cloudinary Türkçe Hata Çevirisi, Sınırsız Hesap Sıkıştırma & Bağlantılar Menüsü =====================
const { translateUploadError } = require('../public/js/cloud-upload.js');

test('translateUploadError Cloudinary ve ağ hatalarını düzgün Türkçeye çevirir', () => {
  const big = translateUploadError('File size too large. Got 11114504. Maximum is 10485760.');
  assert.ok(big.includes('10.6 MB') && big.includes('10.0 MB'), 'MB değerleri gösterilmeli: ' + big);
  assert.ok(!/File size too large/i.test(big), 'İngilizce metin kalmamalı');

  assert.match(translateUploadError('Invalid image file'), /desteklenmiyor|bozuk/i);
  assert.match(translateUploadError('Invalid Signature'), /doğrulaması başarısız/i);
  assert.match(translateUploadError('Failed to fetch'), /Bağlantı hatası/i);
  assert.equal(translateUploadError('Açıklama yazman zorunlu.'), 'Açıklama yazman zorunlu.');
});

test('sınırsız hesapta büyük fotoğraflar Cloudinary 10 MB tavanına göre sıkıştırılır, büyük videolar parça parça gönderilir', () => {
  const js = fs.readFileSync(path.join(root, 'public', 'js', 'upload.js'), 'utf8');
  assert.ok(js.includes('CLOUDINARY_MAX_IMAGE_BYTES'), 'Cloudinary fotoğraf tavanı tanımlı olmalı');
  assert.ok(js.includes('uploadChunkedWithProgress'), 'büyük videolar için parçalı yükleme olmalı');
  assert.ok(js.includes('translateUploadError'), 'hata mesajları Türkçeye çevrilmeli');
});

test('bağlantılar menüsü hover köprüsü, fareyle açılma ve Instagram + Instagram 2 linkleri tüm sayfalarda mevcut', () => {
  const css = fs.readFileSync(path.join(root, 'public', 'css', 'style.css'), 'utf8');
  assert.ok(css.includes('.social-menu::before'), 'hover boşluk köprüsü olmalı');
  const smJs = fs.readFileSync(path.join(root, 'public', 'js', 'social-menu.js'), 'utf8');
  assert.ok(smJs.includes('pointerenter') && smJs.includes('pointerleave'), 'fare hover dinleyicileri olmalı');

  const menuFiles = [
    'public/index.html', 'protected/upload.html', 'views/admin.ejs', 'views/collection.ejs',
    'views/collections.ejs', 'views/legal.ejs', 'views/memory.ejs', 'views/profile.ejs',
    'views/public-profile.ejs', 'views/recovery-codes.ejs', 'views/redeem.ejs', 'views/search.ejs', 'views/wrapped.ejs',
  ];
  for (const f of menuFiles) {
    const h = fs.readFileSync(path.join(root, f), 'utf8');
    assert.ok(h.includes('https://www.instagram.com/croshymc/'), 'croshymc linki eksik: ' + f);
    assert.ok(h.includes('https://www.instagram.com/crofasulye/'), 'crofasulye linki eksik: ' + f);
  }
});

// ===================== 5. Kullanıcı Engelleme & Profil "Beğendiklerim" (HTTP Entegrasyon) =====================
const core = require('../src/core');
const admins = require('../admins');
const users = require('../users');
const identityLinks = require('../identityLinks');
const db = require('../db');
const likes = require('../likes');
const social = require('../social');
const blocks = require('../blocks');
const snapshotMod = require('../src/snapshot');
const viewsStore = require('../views_store');
const collections = require('../collections');
const app = require('../src/app');

let server;
let base;
test.before(async () => {
  await new Promise((r) => {
    server = app.listen(0, () => {
      base = 'http://127.0.0.1:' + server.address().port;
      r();
    });
  });
});
test.after(() => server && server.close());

const sidOf = (r) =>
  (r.headers.getSetCookie ? r.headers.getSetCookie() : [r.headers.get('set-cookie')])
    .filter(Boolean)
    .map((c) => c.split(';')[0])
    .find((c) => c.startsWith('croshy.sid=')) || '';

test('/search rotası 200 döner ve yeni uçlar misafirlere 401 döner', async () => {
  const sr = await fetch(base + '/search?q=test');
  assert.equal(sr.status, 200);
  assert.ok((await sr.text()).includes('id="searchInput"'));

  assert.equal((await fetch(base + '/api/users/veli/block', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 401);
  assert.equal((await fetch(base + '/api/profile/blocks')).status, 401);
  assert.equal((await fetch(base + '/api/profile/likes')).status, 401);
});

test('engelleme akışı ve Beğendiklerim API\'si: engellenen kişinin anı ve yorumları filtrelenir', async () => {
  const pwHash = core.hashPassword('Sifre12345!');
  const adminRec = { id: 'adm-b', username: 'modblock', role: 'moderator', passwordHash: pwHash, totpEnabled: false, totpSecret: null, disabled: false };
  const uMe = { id: 'u-me', username: 'ayse', passwordHash: pwHash, banned: false, theme: null, badges: ['member'], badgeExpiry: {} };
  const uBad = { id: 'u-bad', username: 'troll', passwordHash: pwHash, banned: false, theme: null, badges: ['member'], badgeExpiry: {}, avatarUrl: null };
  const uGood = { id: 'u-good', username: 'kerem', passwordHash: pwHash, banned: false, theme: null, badges: ['member'], badgeExpiry: {}, avatarUrl: null };

  const blockedSet = new Set();
  admins.findByUsername = async (n) => (String(n).toLowerCase() === 'modblock' ? adminRec : null);
  admins.findById = async (id) => (id === 'adm-b' ? adminRec : null);
  admins.touchLogin = async () => {};
  identityLinks.findByUser = async (uid) => (uid === 'u-me' ? { adminKey: 'db:adm-b' } : null);
  identityLinks.findByAdmin = async (k) => (k === 'db:adm-b' ? { userId: 'u-me' } : null);
  users.findUserById = async (id) => (id === 'u-me' ? uMe : id === 'u-bad' ? uBad : id === 'u-good' ? uGood : null);
  users.findUserByUsername = async (n) => {
    const l = String(n).toLowerCase();
    if (l === 'ayse') return uMe;
    if (l === 'troll') return uBad;
    if (l === 'kerem') return uGood;
    return null;
  };
  users.getUsersByIds = async (ids) => {
    const map = { 'u-me': uMe, 'u-bad': uBad, 'u-good': uGood };
    const out = {};
    for (const id of ids) if (map[id]) out[id] = map[id];
    return out;
  };
  users.getAllAvatars = async () => ({});

  blocks.toggleBlock = async (blockerId, blockedId) => {
    if (blockedSet.has(blockedId)) {
      blockedSet.delete(blockedId);
      return { blocked: false };
    }
    blockedSet.add(blockedId);
    return { blocked: true };
  };
  blocks.getBlockedIds = async (blockerId) => (blockerId === 'u-me' ? new Set(blockedSet) : new Set());
  blocks.isBlocked = async (blockerId, blockedId) => blockerId === 'u-me' && blockedSet.has(blockedId);
  blocks.listBlocked = async (blockerId) => (blockerId === 'u-me' ? [...blockedSet].map((id) => ({ blockedId: id, createdAt: 1000 })) : []);

  const fakeItems = [
    { id: 'item-good', url: 'https://res.cloudinary.com/c/image/upload/g.jpg', publicId: 'g', type: 'image', uploaderName: 'kerem', userId: 'u-good', caption: 'güzel deniz anısı', tags: ['deniz'], status: 'approved', createdAt: 2000 },
    { id: 'item-bad', url: 'https://res.cloudinary.com/c/image/upload/b.jpg', publicId: 'b', type: 'image', uploaderName: 'troll', userId: 'u-bad', caption: 'troll deniz anısı', tags: ['deniz'], status: 'approved', createdAt: 3000 },
  ];
  db.getApprovedItems = async () => fakeItems;
  db.getItemById = async (id) => fakeItems.find((i) => i.id === id) || null;
  likes.getAllCounts = async () => ({ 'item-good': 5, 'item-bad': 2 });
  likes.getLikedSetForIp = async () => new Set(['item-good', 'item-bad']);
  likes.listLikedItemsForIp = async () => [{ itemId: 'item-good', ts: 5000 }, { itemId: 'item-bad', ts: 4000 }];
  viewsStore.getSeenSetForIp = async () => new Set();
  viewsStore.markSeen = async () => {};
  collections.savedItemIds = async () => new Set();
  social.commentCountsAll = async () => ({});
  social.reactionCountsAll = async () => ({});
  social.listComments = async () => [
    { id: 1, itemId: 'item-good', userId: 'u-good', body: 'harika', createdAt: 100, parentId: null, pinnedAt: null, editedAt: null },
    { id: 2, itemId: 'item-good', userId: 'u-bad', body: 'kötü yorum', createdAt: 101, parentId: null, pinnedAt: null, editedAt: null },
  ];
  social.commentLikes = async () => ({ counts: {}, mine: new Set() });
  snapshotMod.invalidateSnapshot();

  // Oturum aç (u-me / ayse)
  const login = await fetch(base + '/admin/login', {
    method: 'POST',
    redirect: 'manual',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ username: 'modblock', password: 'Sifre12345!' }),
  });
  const sw = await fetch(base + '/api/identity/switch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: sidOf(login) },
    body: JSON.stringify({ to: 'user' }),
  });
  const ck = sidOf(sw);

  // Kendini engelleyemez (400), olmayan kullanıcı 404
  assert.equal((await fetch(base + '/api/users/ayse/block', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: ck }, body: '{}' })).status, 400);
  assert.equal((await fetch(base + '/api/users/yokboylebiri/block', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: ck }, body: '{}' })).status, 404);

  // troll kullanıcısını engelle
  const blk = await fetch(base + '/api/users/troll/block', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: ck }, body: '{}' });
  assert.equal(blk.status, 200);
  assert.equal((await blk.json()).blocked, true);

  // Engellenenler listesinde görünür
  const blist = await (await fetch(base + '/api/profile/blocks', { headers: { Cookie: ck } })).json();
  assert.deepEqual(blist.blocks.map((b) => b.username), ['troll']);

  // Akışta (GET /api/approved) engellenen kullanıcının anısı yok
  const feed = await (await fetch(base + '/api/approved?sort=newest', { headers: { Cookie: ck } })).json();
  assert.deepEqual(feed.items.map((i) => i.id), ['item-good']);

  // Aramada (GET /api/search) engellenen kullanıcının anısı yok
  const srch = await (await fetch(base + '/api/search?q=deniz', { headers: { Cookie: ck } })).json();
  assert.deepEqual(srch.items.map((i) => i.id), ['item-good']);

  // Anı sayfasında engellenen kullanıcının anısı 404, diğer anıdaki yorumları filtrelenmiş
  assert.equal((await fetch(base + '/m/item-bad', { headers: { Cookie: ck } })).status, 404);
  const cmts = await (await fetch(base + '/api/memory/item-good/comments', { headers: { Cookie: ck } })).json();
  assert.deepEqual(cmts.comments.map((c) => c.userId), ['u-good']);

  // Beğendiklerim API'si yalnızca engellenmemiş beğendiklerimi döner
  const liked = await (await fetch(base + '/api/profile/likes', { headers: { Cookie: ck } })).json();
  assert.deepEqual(liked.items.map((i) => i.id), ['item-good']);

  // Engeli kaldır -> tekrar akışta görünür
  const unblk = await (await fetch(base + '/api/users/troll/block', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: ck }, body: '{}' })).json();
  assert.equal(unblk.blocked, false);
  const feedAfter = await (await fetch(base + '/api/approved?sort=newest', { headers: { Cookie: ck } })).json();
  assert.equal(feedAfter.items.length, 2);

  // Günlük hak doluyken normal yükleme imzası 429 döner, ama taslak (draft: true) imzası 200 döner; 10 taslak dolunca 409 döner
  const prevCloud = [process.env.CLOUDINARY_CLOUD_NAME, process.env.CLOUDINARY_API_KEY, process.env.CLOUDINARY_API_SECRET, process.env.CLOUDINARY_SIGNED_UPLOADS];
  process.env.CLOUDINARY_CLOUD_NAME = 'testcloud';
  process.env.CLOUDINARY_API_KEY = 'testkey';
  process.env.CLOUDINARY_API_SECRET = 'testsecret';
  delete process.env.CLOUDINARY_SIGNED_UPLOADS;
  const logsMod = require('../logs');
  const origCountToday = logsMod.countToday;
  const origCountDrafts = db.countDrafts;
  try {
    logsMod.countToday = async () => 99; // günlük hak dolu
    db.countDrafts = async () => 2;
    const normalSig = await fetch(base + '/api/upload-signature', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ck },
      body: JSON.stringify({ kind: 'media', resourceType: 'image' }),
    });
    assert.equal(normalSig.status, 429);

    const draftSig = await fetch(base + '/api/upload-signature', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ck },
      body: JSON.stringify({ kind: 'media', resourceType: 'image', draft: true }),
    });
    assert.equal(draftSig.status, 200);
    const sigJson = await draftSig.json();
    assert.equal(sigJson.signed, true);
    assert.ok(sigJson.signature);

    db.countDrafts = async () => 10; // taslak limiti dolu
    const fullDraftSig = await fetch(base + '/api/upload-signature', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ck },
      body: JSON.stringify({ kind: 'media', resourceType: 'image', draft: true }),
    });
    assert.equal(fullDraftSig.status, 409);
  } finally {
    logsMod.countToday = origCountToday;
    db.countDrafts = origCountDrafts;
    [process.env.CLOUDINARY_CLOUD_NAME, process.env.CLOUDINARY_API_KEY, process.env.CLOUDINARY_API_SECRET, process.env.CLOUDINARY_SIGNED_UPLOADS] = prevCloud;
  }
});
