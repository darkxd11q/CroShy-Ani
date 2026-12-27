require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const ejs = require('ejs');

const root = path.join(__dirname, '..');
const { computeCommunityStats, computeLeaderboard, computeProfileLevel } = require('../src/lib/communityStats');
const { findRelatedMemories, findNeighborMemories } = require('../src/lib/related');

// ===================== 1. Saf Yardımcı Testleri =====================
test('computeCommunityStats: toplam anı, paylaşımcı, beğeni, bu hafta, video ve karusel sayıları', () => {
  const now = 1_750_000_000_000;
  const DAY = 24 * 60 * 60 * 1000;
  const items = [
    { id: '1', userId: 'u1', uploaderName: 'ali', type: 'image', likes: 10, createdAt: now - 1 * DAY, mediaItems: [{ url: 'a', type: 'image' }, { url: 'b', type: 'image' }] },
    { id: '2', userId: 'u1', uploaderName: 'ali', type: 'video', likes: 5, createdAt: now - 2 * DAY },
    { id: '3', userId: 'u2', uploaderName: 'ayse', type: 'image', likes: 20, createdAt: now - 20 * DAY },
  ];
  const s = computeCommunityStats(items, now);
  assert.deepEqual(s, {
    totalMemories: 3,
    totalContributors: 2,
    totalLikes: 35,
    thisWeekMemories: 2,
    totalVideos: 1,
    totalCarousels: 1,
  });
  assert.equal(computeCommunityStats([], now).totalMemories, 0);
});

test('computeLeaderboard: dönem filtresi (week/month/all), sıralama ve myRank hesaplaması', () => {
  const now = 1_750_000_000_000;
  const DAY = 24 * 60 * 60 * 1000;
  const items = [
    { id: '1', userId: 'u1', uploaderName: 'ali', likes: 3, createdAt: now - 1 * DAY },
    { id: '2', userId: 'u1', uploaderName: 'ali', likes: 4, createdAt: now - 2 * DAY },
    { id: '3', userId: 'u2', uploaderName: 'ayse', likes: 50, createdAt: now - 3 * DAY },
    { id: '4', userId: 'u3', uploaderName: 'eski', likes: 200, createdAt: now - 60 * DAY },
  ];

  const week = computeLeaderboard(items, { period: 'week', now, viewerId: 'u1' });
  assert.equal(week.totalRanked, 2);
  assert.deepEqual(week.topActive.map((u) => u.username), ['ali', 'ayse']);
  assert.deepEqual(week.topLiked.map((u) => u.username), ['ayse', 'ali']);
  assert.equal(week.myRank.activeRank, 1);
  assert.equal(week.myRank.likedRank, 2);

  const all = computeLeaderboard(items, { period: 'all', now, viewerId: 'u3' });
  assert.equal(all.totalRanked, 3);
  assert.equal(all.topLiked[0].username, 'eski');
  assert.equal(all.myRank.likedRank, 1);
});

test('computeProfileLevel: seviye ilerlemesi ve ardışık haftalık seri', () => {
  const DAY = 24 * 60 * 60 * 1000;
  const now = Date.UTC(2026, 5, 17, 12, 0, 0); // Çarşamba
  const low = computeProfileLevel([], 0, now);
  assert.equal(low.level, 1);
  assert.equal(low.streakWeeks, 0);
  assert.equal(low.nextTitle, 'Anı Biriktirici');

  const active = computeProfileLevel(
    [{ createdAt: now }, { createdAt: now - 7 * DAY }, { createdAt: now - 14 * DAY }],
    60,
    now
  );
  assert.equal(active.score, 90); // 3*10 + 60
  assert.equal(active.level, 3);
  assert.equal(active.streakWeeks, 3);

  const max = computeProfileLevel(Array.from({ length: 100 }, () => ({ createdAt: now })), 500, now);
  assert.equal(max.level, 6);
  assert.equal(max.progressPct, 100);
  assert.equal(max.nextTitle, null);
});

test('findRelatedMemories ve findNeighborMemories: benzerlik puanı ve önceki/sonraki komşular', () => {
  const items = [
    { id: 'a', userId: 'u1', uploaderName: 'ali', type: 'image', tags: ['yaz', 'deniz'], likes: 5, createdAt: 3000 },
    { id: 'b', userId: 'u2', uploaderName: 'ayse', type: 'image', tags: ['yaz', 'deniz'], likes: 1, createdAt: 2000 },
    { id: 'c', userId: 'u1', uploaderName: 'ali', type: 'video', tags: ['kış'], likes: 2, createdAt: 4000 },
    { id: 'd', userId: 'u3', uploaderName: 'can', type: 'video', tags: ['oyun'], likes: 10, createdAt: 1000 },
  ];

  const rel = findRelatedMemories(items, items[0], 3);
  assert.equal(rel.length, 3);
  assert.ok(!rel.some((r) => r.id === 'a'), 'kendisi listede olmamalı');
  assert.equal(rel[0].id, 'b', 'en çok ortak etiketli anı ilk sırada olmalı');

  // Yeniden eskiye sıra: c (4000) -> a (3000) -> b (2000) -> d (1000)
  const nbA = findNeighborMemories(items, 'a');
  assert.equal(nbA.prev.id, 'c');
  assert.equal(nbA.next.id, 'b');

  const nbC = findNeighborMemories(items, 'c');
  assert.equal(nbC.prev, null);
  assert.equal(nbC.next.id, 'a');
});

// ===================== 2. Şablon & İstemci Doğrulamaları =====================
test('memory.ejs komşular, benzer anılar, hikâye kartı ve büyütme düğmelerini render eder', async () => {
  const html = await ejs.renderFile(path.join(root, 'views', 'memory.ejs'), {
    ogTitle: 't',
    ogDescription: 'd',
    ogImage: '',
    pageUrl: 'http://localhost/m/1',
    item: { id: 'm1', url: 'https://res.cloudinary.com/c/image/upload/1.jpg', type: 'image', caption: 'test', status: 'approved', createdAt: Date.now() },
    owner: { username: 'ali', avatarUrl: null },
    ownerNameHtml: 'ali',
    likeTotal: 7,
    likedByMe: false,
    reactions: { counts: {}, mine: [] },
    comments: [],
    commentTotal: 0,
    loggedIn: false,
    isOwner: false,
    canInteract: false,
    renderRich: (s) => s,
    cloudImg: (u) => u,
    videoPoster: (u) => u,
    tags: ['yaz'],
    neighbors: { prev: { id: 'm0', caption: 'önceki' }, next: { id: 'm2', caption: 'sonraki' } },
    relatedMemories: [{ id: 'm9', url: 'https://res.cloudinary.com/c/image/upload/9.jpg', type: 'image', uploaderName: 'ayse', caption: 'benzer', likes: 3 }],
  });
  assert.ok(html.includes('id="navPrevMemory"') && html.includes('id="navNextMemory"'));
  assert.ok(html.includes('id="storyCardBtn"') && html.includes('id="memoryMoreBtn"') && !html.includes('id="zoomMediaBtn"'));
  assert.ok(html.includes('id="relatedMemories"') && html.includes('Benzer Anılar'));
  assert.ok(html.includes('/js/story-card.js'));
});

test('leaderboard.ejs, story-card.js, medya filtresi ve yukarı çık düğmesi mevcut', () => {
  const lb = fs.readFileSync(path.join(root, 'views', 'leaderboard.ejs'), 'utf8');
  assert.ok(lb.includes('id="lbPodium"') && lb.includes('/js/leaderboard.js') && lb.includes('croshymc') && lb.includes('crofasulye'));
  const idx = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8');
  assert.ok(idx.includes('id="mediaFilter"') && idx.includes('id="communityPulse"') && idx.includes('id="scrollTopBtn"') && idx.includes('/leaderboard'));
  const sc = fs.readFileSync(path.join(root, 'public', 'js', 'story-card.js'), 'utf8');
  assert.ok(sc.includes('CroshyStoryCard') && sc.includes('/cdn/'));
});

// ===================== 3. HTTP Entegrasyon Testleri =====================
const db = require('../db');
const likes = require('../likes');
const users = require('../users');
const social = require('../social');
const viewsStore = require('../views_store');
const snapshotMod = require('../src/snapshot');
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

test('GET /liderler, /api/community/stats, /api/leaderboard, /api/memory/:id/neighbors ve medya filtresi çalışır', async () => {
  const now = Date.now();
  const fakeItems = [
    { id: 'p1', url: 'https://res.cloudinary.com/c/image/upload/p1.jpg', publicId: 'p1', type: 'image', mediaItems: [{ url: 'https://res.cloudinary.com/c/image/upload/p1.jpg', type: 'image' }], uploaderName: 'ali', userId: 'u1', caption: 'tek foto', tags: ['yaz'], status: 'approved', createdAt: now - 1000 },
    { id: 'v1', url: 'https://res.cloudinary.com/c/video/upload/v1.mp4', publicId: 'v1', type: 'video', mediaItems: [{ url: 'https://res.cloudinary.com/c/video/upload/v1.mp4', type: 'video' }], uploaderName: 'ayse', userId: 'u2', caption: 'video anı', tags: ['yaz'], status: 'approved', createdAt: now - 2000 },
    { id: 'c1', url: 'https://res.cloudinary.com/c/image/upload/c1.jpg', publicId: 'c1', type: 'image', mediaItems: [{ url: 'https://res.cloudinary.com/c/image/upload/c1.jpg', type: 'image' }, { url: 'https://res.cloudinary.com/c/image/upload/c2.jpg', type: 'image' }], uploaderName: 'ali', userId: 'u1', caption: 'karusel anı', tags: ['gezi'], status: 'approved', createdAt: now - 3000 },
  ];
  db.getApprovedItems = async () => fakeItems;
  likes.getAllCounts = async () => ({ p1: 4, v1: 12, c1: 6 });
  users.getAllAvatars = async () => ({});
  social.commentCountsAll = async () => ({});
  social.reactionCountsAll = async () => ({});
  viewsStore.getSeenSetForIp = async () => new Set();
  viewsStore.markSeen = async () => {};
  snapshotMod.invalidateSnapshot();

  const page = await fetch(base + '/liderler');
  assert.equal(page.status, 200);
  assert.ok((await page.text()).includes('Liderlik Tablosu'));

  const stats = await (await fetch(base + '/api/community/stats')).json();
  assert.equal(stats.totalMemories, 3);
  assert.equal(stats.totalContributors, 2);
  assert.equal(stats.totalLikes, 22);
  assert.equal(stats.totalVideos, 1);
  assert.equal(stats.totalCarousels, 1);

  const board = await (await fetch(base + '/api/leaderboard?period=all')).json();
  assert.equal(board.topActive[0].username, 'ali');
  assert.equal(board.topLiked[0].username, 'ayse');

  // Medya filtresi
  const onlyVideos = await (await fetch(base + '/api/approved?sort=newest&media=video')).json();
  assert.deepEqual(onlyVideos.items.map((i) => i.id), ['v1']);

  const onlyCarousel = await (await fetch(base + '/api/approved?sort=newest&media=carousel')).json();
  assert.deepEqual(onlyCarousel.items.map((i) => i.id), ['c1']);

  const allFeed = await (await fetch(base + '/api/approved?sort=newest')).json();
  assert.equal(allFeed.items.length, 3);

  // Komşular
  const nb = await (await fetch(base + '/api/memory/v1/neighbors')).json();
  assert.equal(nb.prev.id, 'p1');
  assert.equal(nb.next.id, 'c1');
  assert.equal((await fetch(base + '/api/memory/olmayan/neighbors')).status, 404);
});
