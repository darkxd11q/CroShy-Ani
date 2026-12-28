require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const http = require('http');
const ejs = require('ejs');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

const core = require('../src/core');
const db = require('../db');
const users = require('../users');
const admins = require('../admins');
const identityLinks = require('../identityLinks');
const likes = require('../likes');
const logs = require('../logs');
const social = require('../social');
const blocks = require('../blocks');
const viewsStore = require('../views_store');
const photoTags = require('../photoTags');
const activeUsers = require('../src/activeUsers');
const snapshotMod = require('../src/snapshot');
const app = require('../src/app');

const sidOf = (r) =>
  (r.headers.getSetCookie ? r.headers.getSetCookie() : [r.headers.get('set-cookie')])
    .filter(Boolean)
    .map((c) => c.split(';')[0])
    .find((c) => c.startsWith('croshy.sid=')) || '';

// ==================== 1. Migration 025 & Quote / Remix Memory ====================
test('1. Migration 025 ve supabase-schema.sql senkron + Quote/Remix HTTP, bildirim, silinmiş/arşivli fallback', async () => {
  const mig = read('migrations/025_quoted_memory.sql');
  const schema = read('supabase-schema.sql');
  assert.ok(mig.includes('quoted_memory_id') && mig.includes('on delete set null'));
  assert.ok(schema.includes('quoted_memory_id') && schema.includes('idx_items_quoted_memory'));

  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;

  const orig = {
    findByUsernameAdm: admins.findByUsername,
    findByIdAdm: admins.findById,
    touchLogin: admins.touchLogin,
    findByUser: identityLinks.findByUser,
    findByAdmin: identityLinks.findByAdmin,
    findUserById: users.findUserById,
    getUsersByIds: users.getUsersByIds,
    getAllAvatars: users.getAllAvatars,
    countToday: logs.countToday,
    recordSubmission: logs.recordSubmission,
    insertItem: db.insertItem,
    getItemById: db.getItemById,
    getApprovedItems: db.getApprovedItems,
    countLikesForItemIds: likes.countLikesForItemIds,
    getAllCounts: likes.getAllCounts,
    getLikedSetForIp: likes.getLikedSetForIp,
    reactionSummary: social.reactionSummary,
    listComments: social.listComments,
    commentCountsAll: social.commentCountsAll,
    reactionCountsAll: social.reactionCountsAll,
    getBlockedIds: blocks.getBlockedIds,
    isBlocked: blocks.isBlocked,
    markSeen: viewsStore.markSeen,
    listPhotoTags: photoTags.listForMemory,
  };

  try {
    const pwHash = core.hashPassword('Sifre12345!');
    const uOrig = { id: 'u-q-1', username: 'orijinal', passwordHash: pwHash, banned: false, badges: ['member'], badgeExpiry: {}, profileCustomization: {}, nameStyle: null };
    const uReply = { id: 'u-q-2', username: 'yanitci', passwordHash: pwHash, banned: false, badges: ['special'], badgeExpiry: {}, profileCustomization: {}, nameStyle: null };
    const admReply = { id: 'a-q-2', username: 'admq2', role: 'moderator', passwordHash: pwHash, totpEnabled: false, disabled: false };

    admins.findByUsername = async (n) => (String(n).toLowerCase() === 'admq2' ? admReply : null);
    admins.findById = async (id) => (id === 'a-q-2' ? admReply : null);
    admins.touchLogin = async () => {};
    identityLinks.findByUser = async (uid) => (uid === 'u-q-2' ? { adminKey: 'db:a-q-2' } : null);
    identityLinks.findByAdmin = async (k) => (k === 'db:a-q-2' ? { userId: 'u-q-2' } : null);
    users.findUserById = async (id) => (id === 'u-q-2' ? uReply : id === 'u-q-1' ? uOrig : null);
    users.getUsersByIds = async () => ({ 'u-q-1': uOrig, 'u-q-2': uReply });
    users.getAllAvatars = async () => ({});
    logs.countToday = async () => 0;
    logs.recordSubmission = async () => {};
    likes.countLikesForItemIds = async () => 0;
    likes.getAllCounts = async () => ({});
    likes.getLikedSetForIp = async () => new Set();
    social.reactionSummary = async () => ({ counts: {}, mine: [] });
    social.listComments = async () => [];
    social.commentCountsAll = async () => ({});
    social.reactionCountsAll = async () => ({});
    blocks.getBlockedIds = async () => new Set();
    blocks.isBlocked = async () => false;
    viewsStore.markSeen = async () => {};
    photoTags.listForMemory = async () => [];

    const origMemory = {
      id: 'mem-orig-1',
      url: 'https://res.cloudinary.com/c/image/upload/v1/orig.jpg',
      publicId: 'croshy/media/orig',
      type: 'image',
      mediaItems: [{ url: 'https://res.cloudinary.com/c/image/upload/v1/orig.jpg', type: 'image' }],
      uploaderName: 'orijinal',
      userId: 'u-q-1',
      caption: 'İlk anı burada',
      tags: ['yaz'],
      status: 'approved',
      createdAt: Date.now() - 5000,
    };
    const archivedMemory = { ...origMemory, id: 'mem-arch-1', archivedAt: Date.now() };
    const inserted = [];
    db.insertItem = async (it) => { inserted.push(it); };
    db.getItemById = async (id) => {
      if (id === 'mem-orig-1') return origMemory;
      if (id === 'mem-arch-1') return archivedMemory;
      return inserted.find((x) => x.id === id) || null;
    };
    db.getApprovedItems = async () => [origMemory, ...inserted.map((x) => ({ ...x, status: 'approved' }))];
    snapshotMod.invalidateSnapshot();

    const r1 = await fetch(base + '/admin/login', {
      method: 'POST',
      redirect: 'manual',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ username: 'admq2', password: 'Sifre12345!' }),
    });
    const r2 = await fetch(base + '/api/identity/switch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sidOf(r1) },
      body: JSON.stringify({ to: 'user' }),
    });
    const ck = sidOf(r2);

    // quote-preview: onaylı anı -> 200, arşivli anı -> 404
    const qpOk = await fetch(base + '/api/memory/mem-orig-1/quote-preview', { headers: { Cookie: ck } });
    assert.equal(qpOk.status, 200);
    const qpJson = await qpOk.json();
    assert.equal(qpJson.memory.uploaderName, 'orijinal');

    const qpArch = await fetch(base + '/api/memory/mem-arch-1/quote-preview', { headers: { Cookie: ck } });
    assert.equal(qpArch.status, 404);

    // Arşivli anıyı alıntılayarak gönderim -> 400
    const badSub = await fetch(base + '/api/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ck },
      body: JSON.stringify({
        url: 'https://res.cloudinary.com/c/image/upload/v1/r1.jpg',
        publicId: 'croshy/media/r1',
        type: 'image',
        quotedMemoryId: 'mem-arch-1',
        caption: 'Arşivliye yanıt',
        tags: ['yaz'],
      }),
    });
    assert.equal(badSub.status, 400);

    // Geçerli alıntılı anı gönderimi -> 200
    const okSub = await fetch(base + '/api/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ck },
      body: JSON.stringify({
        url: 'https://res.cloudinary.com/c/image/upload/v1/reply.jpg',
        publicId: 'croshy/media/reply',
        type: 'image',
        quotedMemoryId: 'mem-orig-1',
        caption: 'Buna benim cevabım!',
        tags: ['yaz'],
      }),
    });
    assert.equal(okSub.status, 200);
    assert.equal(inserted.length, 1);
    assert.equal(inserted[0].quotedMemoryId, 'mem-orig-1');
    const replyApproved = { ...inserted[0], status: 'approved' };
    inserted[0] = replyApproved;
    snapshotMod.invalidateSnapshot();

    // Orijinal anı sayfasında "Bu anıya gelen yanıt anıları" şeridi + "Anı ile Yanıtla" linki görünür
    const origPage = await fetch(base + '/m/mem-orig-1');
    assert.equal(origPage.status, 200);
    const origHtml = await origPage.text();
    assert.ok(origHtml.includes('/upload?quote=mem-orig-1') && origHtml.includes('Anı ile Yanıtla'));
    assert.ok(origHtml.includes('Bu anıya gelen yanıt anıları') && origHtml.includes('Buna benim cevabım!'));

    // Yanıt anısının sayfasında alıntılanan anı kartı görünür
    const replyPage = await fetch(base + '/m/' + replyApproved.id);
    assert.equal(replyPage.status, 200);
    const replyHtml = await replyPage.text();
    assert.ok(replyHtml.includes('id="quotedMemoryCard"') && replyHtml.includes('İlk anı burada'));

    // Orijinal anı arşivlenince yanıt sayfasında güvenli "Bu anı artık görüntülenemiyor" durumu gösterilir
    origMemory.archivedAt = Date.now();
    snapshotMod.invalidateSnapshot();
    const replyAfterArchive = await fetch(base + '/m/' + replyApproved.id);
    assert.equal(replyAfterArchive.status, 200);
    const replyAfterHtml = await replyAfterArchive.text();
    assert.ok(replyAfterHtml.includes('Bu anı artık görüntülenemiyor') && !replyAfterHtml.includes('İlk anı burada'));
  } finally {
    admins.findByUsername = orig.findByUsernameAdm;
    admins.findById = orig.findByIdAdm;
    admins.touchLogin = orig.touchLogin;
    identityLinks.findByUser = orig.findByUser;
    identityLinks.findByAdmin = orig.findByAdmin;
    users.findUserById = orig.findUserById;
    users.getUsersByIds = orig.getUsersByIds;
    users.getAllAvatars = orig.getAllAvatars;
    logs.countToday = orig.countToday;
    logs.recordSubmission = orig.recordSubmission;
    db.insertItem = orig.insertItem;
    db.getItemById = orig.getItemById;
    db.getApprovedItems = orig.getApprovedItems;
    likes.countLikesForItemIds = orig.countLikesForItemIds;
    likes.getAllCounts = orig.getAllCounts;
    likes.getLikedSetForIp = orig.getLikedSetForIp;
    social.reactionSummary = orig.reactionSummary;
    social.listComments = orig.listComments;
    social.commentCountsAll = orig.commentCountsAll;
    social.reactionCountsAll = orig.reactionCountsAll;
    blocks.getBlockedIds = orig.getBlockedIds;
    blocks.isBlocked = orig.isBlocked;
    viewsStore.markSeen = orig.markSeen;
    photoTags.listForMemory = orig.listPhotoTags;
    snapshotMod.invalidateSnapshot();
    if (server.closeAllConnections) server.closeAllConnections();
    await new Promise((r) => server.close(r));
  }
});

// ==================== 2. Canlı "Şu An Aktif" Şeridi (/api/presence/active) ====================
test('2. GET /api/presence/active: 5 dk pencere, hidden/none ("Gizli") ve engellenen kullanıcı filtresi, maks 20 kişi', async () => {
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;

  const orig = {
    getUsersByIds: users.getUsersByIds,
    getBlockedIds: blocks.getBlockedIds,
  };

  try {
    activeUsers._resetForTests();
    const now = Date.now();
    activeUsers.touchVisitor({ path: '/', session: { userId: 'u-p1', username: 'aktif1' }, ip: '1.1.1.1', headers: {} }, now - 30_000);
    activeUsers.touchVisitor({ path: '/', session: { userId: 'u-p2', username: 'gizli_hidden' }, ip: '1.1.1.2', headers: {} }, now - 20_000);
    activeUsers.touchVisitor({ path: '/', session: { userId: 'u-p3', username: 'gizli_none' }, ip: '1.1.1.3', headers: {} }, now - 15_000);
    activeUsers.touchVisitor({ path: '/', session: { userId: 'u-p4', username: 'oyuncu' }, ip: '1.1.1.4', headers: {} }, now - 10_000);
    activeUsers.touchVisitor({ path: '/', session: { userId: 'u-p5', username: 'eski' }, ip: '1.1.1.5', headers: {} }, now - 6 * 60 * 1000); // > 5 dk

    users.getUsersByIds = async () => ({
      'u-p1': { id: 'u-p1', username: 'aktif1', banned: false, avatarUrl: null, profileCustomization: {} },
      'u-p2': { id: 'u-p2', username: 'gizli_hidden', banned: false, avatarUrl: null, profileCustomization: { statusState: 'hidden' } },
      'u-p3': { id: 'u-p3', username: 'gizli_none', banned: false, avatarUrl: null, profileCustomization: { statusState: 'none' } },
      'u-p4': { id: 'u-p4', username: 'oyuncu', banned: false, avatarUrl: 'https://res.cloudinary.com/c/image/upload/v1/av.png', profileCustomization: { displayName: 'Pro Oyuncu', statusState: 'gaming', statusText: 'Valorant' } },
      'u-p5': { id: 'u-p5', username: 'eski', banned: false, avatarUrl: null, profileCustomization: { statusState: 'online' } },
    });
    blocks.getBlockedIds = async () => new Set();

    const res = await fetch(base + '/api/presence/active');
    assert.equal(res.status, 200);
    const body = await res.json();
    const names = body.users.map((u) => u.username);
    assert.deepEqual(names, ['oyuncu', 'aktif1'], 'hidden, none (Gizli) ve 5 dk üstü eski kayıt hariç tutulmalı');
    assert.equal(body.users[0].displayName, 'Pro Oyuncu');
    assert.equal(body.users[0].statusState, 'gaming');
    assert.equal(body.users[1].statusState, 'online');

    // Ana sayfada presenceBar ve main.js 60 sn yoklama mevcut
    assert.ok(read('public/index.html').includes('id="presenceBar"'));
    assert.ok(read('public/js/main.js').includes('/api/presence/active') && read('public/js/main.js').includes('visibilitychange'));
  } finally {
    activeUsers._resetForTests();
    users.getUsersByIds = orig.getUsersByIds;
    blocks.getBlockedIds = orig.getBlockedIds;
    if (server.closeAllConnections) server.closeAllConnections();
    await new Promise((r) => server.close(r));
  }
});

// ==================== 3. Sinematik Ambiyans Işığı (Ambient Glow) ====================
test('3. Sinematik Ambiyans Işığı: renk çıkarma, CORS fallback ve Veri Tasarrufu Modunda devre dışı kalma', () => {
  const dom = new JSDOM(
    `<!DOCTYPE html><body>
      <main class="memory-page" data-id="amb-1" data-logged-in="0" data-can-interact="0" data-is-owner="0">
        <article class="memory-view">
          <div class="ambient-glow-bg" id="ambientGlowBg"></div>
          <div class="memory-media">
            <img id="testImg" crossorigin="anonymous" src="https://res.cloudinary.com/c/image/upload/v1/a.jpg" />
          </div>
        </article>
        <ul id="commentList"></ul>
      </main>
    </body>`,
    { url: 'http://localhost/m/amb-1', runScripts: 'outside-only' }
  );
  const { window } = dom;
  const doc = window.document;
  const img = doc.getElementById('testImg');
  Object.defineProperty(img, 'complete', { value: true, configurable: true });
  Object.defineProperty(img, 'naturalWidth', { value: 600, configurable: true });
  Object.defineProperty(img, 'naturalHeight', { value: 400, configurable: true });

  // Canlı 24x24 piksel verisi (mor + turkuaz)
  window.HTMLCanvasElement.prototype.getContext = function () {
    return {
      drawImage: () => {},
      getImageData: () => {
        const data = new Uint8ClampedArray(24 * 24 * 4);
        for (let i = 0; i < 24 * 24; i++) {
          const isLeft = i % 24 < 12;
          data[i * 4] = isLeft ? 220 : 30;
          data[i * 4 + 1] = isLeft ? 40 : 210;
          data[i * 4 + 2] = isLeft ? 150 : 230;
          data[i * 4 + 3] = 255;
        }
        return { data };
      },
    };
  };

  window.eval(read('public/js/memory-page.js'));
  const glow = doc.getElementById('ambientGlowBg');
  assert.equal(glow.classList.contains('is-lit'), true);
  assert.ok(glow.style.getPropertyValue('--amb-c1').startsWith('rgb('));
  assert.ok(glow.style.getPropertyValue('--amb-c2').startsWith('rgb('));

  // Veri Tasarrufu Modu açıldığında ambiyans ışığı devre dışı kalır
  window.localStorage.setItem('croshy_data_saver', '1');
  window.CroshyAmbient.updateAmbientForSlide();
  assert.equal(glow.hidden, true);
  window.close();
});

// ==================== 4. Anı Takvimi — Aylık Görsel Ajanda ====================
test('4. Anı Takvimi: Izgara/Takvim geçişi, 7 sütunlu ay görünümü, +2 rozeti, çoklu gün modalı ve profil/public-profile uyumu', () => {
  const profEjs = read('views/profile.ejs');
  const pubEjs = read('views/public-profile.ejs');
  assert.ok(profEjs.includes('id="profileCalendarToggle"') && profEjs.includes('id="profileCalendarView"') && profEjs.includes('/js/memory-calendar.js'));
  assert.ok(pubEjs.includes('id="publicCalendarToggle"') && pubEjs.includes('id="publicCalendarView"') && pubEjs.includes('/js/memory-calendar.js'));
  assert.equal((profEjs.match(/<details class="acc"/g) || []).length, 4, 'profile.ejs akordeon sayısı korunmalı');

  const day15 = Date.UTC(2026, 11, 15, 10, 0, 0); // 15 Aralık 2026 (TR)
  const day20 = Date.UTC(2026, 11, 20, 12, 0, 0);
  const sampleItems = [
    { id: 'm1', url: 'https://res.cloudinary.com/c/image/upload/v1/1.jpg', type: 'image', caption: 'İlk', status: 'approved', likes: 5, createdAt: day15 },
    { id: 'm2', url: 'https://res.cloudinary.com/c/image/upload/v1/2.jpg', type: 'image', caption: 'İkinci', status: 'approved', likes: 3, createdAt: day15 + 3600_000 },
    { id: 'm3', url: 'https://res.cloudinary.com/c/image/upload/v1/3.jpg', type: 'image', caption: 'Üçüncü', status: 'approved', likes: 2, createdAt: day15 + 7200_000 },
    { id: 'm4', url: 'https://res.cloudinary.com/c/image/upload/v1/4.jpg', type: 'image', caption: 'Tekil gün', status: 'approved', likes: 9, createdAt: day20 },
  ];

  const dom = new JSDOM(
    `<!DOCTYPE html><body>
      <div id="profileCalendarToggle">
        <button type="button" data-cal-mode="grid" class="active">Izgara</button>
        <button type="button" data-cal-mode="calendar">Takvim</button>
      </div>
      <div id="profileMineGrid"></div>
      <div id="profileCalendarView" hidden></div>
    </body>`,
    { url: 'http://localhost/profile', runScripts: 'outside-only' }
  );
  const { window } = dom;
  const doc = window.document;
  window.PROFILE_CALENDAR_ITEMS = sampleItems;
  window.eval(read('public/js/memory-calendar.js'));

  // Takvim moduna geç
  doc.querySelector('[data-cal-mode="calendar"]').click();
  assert.equal(doc.getElementById('profileMineGrid').hidden, true);
  assert.equal(doc.getElementById('profileCalendarView').hidden, false);
  assert.equal(doc.querySelectorAll('.cal-weekday').length, 7);

  // 15 Aralık hücresinde 3 anı var -> +2 rozeti görünür ve tıklanınca modal açılır
  const cell15 = doc.querySelector('[data-cal-date="2026-12-15"]');
  assert.ok(cell15, '15 Aralık hücresi render edilmeli');
  assert.equal(cell15.querySelector('.cal-day-more').textContent, '+2');
  cell15.click();
  const modal = doc.getElementById('calendarDayModal');
  assert.ok(modal, 'Birden fazla anılı güne tıklanınca mini modal açılmalı');
  assert.equal(modal.querySelectorAll('.cal-day-item').length, 3);

  // Escape ile modal kapanır
  doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(doc.getElementById('calendarDayModal'), null);

  // Önceki Ay butonu Kasım 2026'ya geçer
  doc.querySelector('.cal-nav-btn').click();
  assert.ok(doc.querySelector('.cal-summary').textContent.includes('Kasım 2026'));

  // Izgara moduna geri dön
  doc.querySelector('[data-cal-mode="grid"]').click();
  assert.equal(doc.getElementById('profileMineGrid').hidden, false);
  assert.equal(doc.getElementById('profileCalendarView').hidden, true);
  window.close();
});
