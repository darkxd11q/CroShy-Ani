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
const social = require('../social');
const blocks = require('../blocks');
const viewsStore = require('../views_store');
const photoTags = require('../photoTags');
const snapshotMod = require('../src/snapshot');
const app = require('../src/app');

const sidOf = (r) =>
  (r.headers.getSetCookie ? r.headers.getSetCookie() : [r.headers.get('set-cookie')])
    .filter(Boolean)
    .map((c) => c.split(';')[0])
    .find((c) => c.startsWith('croshy.sid=')) || '';

// ==================== 5 & 6. /profile Üst Kart Özelleştirmesi & Taslaklarım Sekmesi ====================
test('5 & 6. views/profile.ejs ilk açılışta üst profil kartında tüm Profil Stüdyosu özelliklerini render eder ve Taslaklarım sekmesi Anılarım yanındadır', async () => {
  const html = await ejs.renderFile(path.join(ROOT, 'views', 'profile.ejs'), {
    username: 'dark',
    bio: 'Merhaba',
    badges: ['special'],
    BADGE_INFO: core.BADGE_INFO,
    BADGE_ORDER: core.BADGE_ORDER,
    createdAt: Date.now() - 100000,
    approvedCount: 4,
    pendingCount: 1,
    totalLikes: 12,
    items: [],
    likedItems: [],
    archivedItems: [],
    limits: { unlimited: false, imageBytes: 10e6, videoBytes: 50e6, videoDurationSec: 120, dailyLimit: 3 },
    remainingToday: 2,
    premium: true,
    theme: null,
    allowedThemes: ['gta', 'ocean'],
    canThemes: true,
    avatarUrl: 'https://res.cloudinary.com/demo/image/upload/v1/a.png',
    canGif: true,
    canStyleName: true,
    nameStyle: { type: 'preset', id: 'sunrise' },
    socialLinks: { discord: 'dark#1' },
    favoriteSong: null,
    profileCustomization: {
      displayName: 'Dark King',
      pronouns: 'he/him',
      bannerUrl: 'https://res.cloudinary.com/demo/image/upload/v1/banner.jpg',
      bannerColor: '',
      themePrimary: '#1b1438',
      themeAccent: '#ec4899',
      avatarDecoration: 'aurora-halo',
      profileEffect: 'stardust',
      nameplate: 'cyber-pulse',
      cardFrame: 'neon-border',
      nameFont: 'display',
      nameEffect: 'shimmer',
      statusState: 'gaming',
      statusText: 'Klip editliyor',
    },
    statusLabelFor: (s) => (s === 'gaming' ? 'Oyunda' : ''),
    hasCustomLimits: false,
    error: null,
    success: null,
    renderName: core.renderNameHtml,
  });

  // Üst profil kartı (#ownProfileCard) tüm özelleştirmeleri taşır
  assert.ok(html.includes('id="ownProfileCard"'));
  assert.ok(html.includes('profile-custom-card has-custom-theme'));
  assert.ok(html.includes('--pc-primary:#1b1438;--pc-accent:#ec4899;'));
  assert.ok(html.includes('data-effect="stardust"') && html.includes('data-frame="neon-border"'));
  assert.ok(html.includes('id="ownProfileBanner"') && html.includes('banner.jpg'));
  assert.ok(html.includes('id="ownProfileDeco" data-deco="aurora-halo"'));
  assert.ok(html.includes('id="ownProfileStatusDot" data-status="gaming"'));
  assert.ok(html.includes('id="ownProfileNameplate" data-nameplate="cyber-pulse"'));
  assert.ok(html.includes('id="ownProfileName" data-font="display" data-neffect="shimmer"'));
  assert.ok(html.includes('Dark King') && html.includes('he/him') && html.includes('Klip editliyor'));

  // Taslaklarım ayrı akordeon değil, Anılarım/Beğendiklerim yanındaki sekme
  assert.ok(!html.includes('id="acc-taslaklar"'), 'ayrı taslak akordeonu kaldırılmış olmalı');
  assert.ok(html.includes('data-profile-tab="drafts"') && html.includes('id="profileTabDrafts"') && html.includes('id="draftList"'));

  // Birleşik kaydetme çubuğu & çıkış onay modalı mevcut; dağınık kaydetme butonları yok
  assert.ok(html.includes('id="profileUnsavedBar"') && html.includes('Dikkat — kaydedilmemiş değişikliklerin var!'));
  assert.ok(html.includes('id="profileSaveAllBtn"') && html.includes('id="profileDiscardBtn"'));
  assert.ok(html.includes('id="unsavedLeaveModal"') && html.includes('Kaydet ve Çık') && html.includes('Sıfırla ve Çık') && html.includes('İptal'));
  assert.ok(!html.includes('id="nameStyleSave"') && !html.includes('id="studioSaveBtn"'));
});

test('6. Taslaklarım sekmesi tıklama ve #taslaklar / #acc-taslaklar hash ile doğru açılır', () => {
  const dom = new JSDOM(
    `<!DOCTYPE html><body>
      <details class="acc" id="acc-animlar">
        <button data-profile-tab="mine" class="active"></button>
        <button data-profile-tab="liked"></button>
        <button data-profile-tab="drafts"></button>
        <button data-profile-tab="archived"></button>
        <div id="profileTabMine"></div>
        <div id="profileTabLiked" hidden></div>
        <div id="profileTabDrafts" hidden><div id="draftList"></div></div>
        <div id="profileTabArchived" hidden></div>
      </details>
    </body>`,
    { url: 'http://localhost/profile#taslaklar', runScripts: 'outside-only' }
  );
  dom.window.Element.prototype.scrollIntoView = () => {};
  dom.window.eval(read('public/js/block-user.js'));
  const doc = dom.window.document;
  assert.equal(doc.getElementById('profileTabDrafts').hidden, false);
  assert.equal(doc.getElementById('profileTabMine').hidden, true);
  assert.equal(doc.querySelector('[data-profile-tab="drafts"]').classList.contains('active'), true);

  doc.querySelector('[data-profile-tab="mine"]').click();
  assert.equal(doc.getElementById('profileTabMine').hidden, false);
  assert.equal(doc.getElementById('profileTabDrafts').hidden, true);
  dom.window.close();
});

// ==================== 1. Birleşik Profil Kaydetme & Çıkış Koruması ====================
test('1. Birleşik profil kaydetme: dirty takibi, Vazgeç, tek istek kaydetme, üst kart canlı güncelleme ve çıkış modalı', async () => {
  const dom = new JSDOM(
    `<!DOCTYPE html><body>
      <header class="site"><a href="/search" id="leaveLink">Ara</a></header>
      <div id="ownProfileCard" class="profile-custom-card" data-effect="none" data-frame="none">
        <div id="ownProfileBanner" hidden></div>
        <div id="ownProfileDeco" data-deco="none"></div>
        <span id="ownProfileStatusDot" data-status="none" hidden></span>
        <span id="ownProfileNameplate" data-nameplate="none">
          <span id="ownProfileName" data-font="default" data-neffect="none" data-rendered-username="dark">dark</span>
        </span>
        <span id="ownProfileHandle" hidden></span>
        <span id="ownProfilePronouns" hidden></span>
        <div id="ownProfileStatusPill" hidden></div>
      </div>
      <form id="bioForm"><textarea id="bio">Eski bio</textarea></form>
      <div id="profileStudio" data-username="dark" data-initial='{"displayName":"","avatarDecoration":"none","profileEffect":"none"}'>
        <button type="button" data-studio-field="avatarDecoration" data-studio-val="neon-ring">Neon</button>
        <input id="stDisplayName" value="" />
      </div>
      <div id="nameStyleEditor" data-name="dark" data-style="null">
        <div id="namePreview"></div>
        <button type="button" class="name-preset" data-preset="ocean">Okyanus</button>
        <button type="button" class="name-preset" data-preset="none">Düz</button>
        <div id="nameLetters"></div>
      </div>
      <div id="profileUnsavedBar" hidden>
        <small id="profileUnsavedSummary"></small>
        <button type="button" id="profileDiscardBtn">Vazgeç</button>
        <button type="button" id="profileSaveAllBtn">Değişiklikleri Kaydet</button>
      </div>
      <div id="unsavedLeaveModal" hidden>
        <button type="button" id="unsavedSaveLeaveBtn">Kaydet ve Çık</button>
        <button type="button" id="unsavedDiscardLeaveBtn">Kaydetmeden Çık</button>
        <button type="button" id="unsavedCancelLeaveBtn">İptal</button>
      </div>
    </body>`,
    { url: 'http://localhost/profile', runScripts: 'outside-only' }
  );
  const { window } = dom;
  const doc = window.document;
  const toasts = [];
  window.showToast = (m, t) => toasts.push({ m, t });
  const sentBodies = [];
  window.fetch = async (url, init) => {
    sentBodies.push({ url, body: JSON.parse(init.body) });
    return {
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        bio: 'Yeni bio',
        nameStyle: { type: 'preset', id: 'ocean' },
        nameHtml: '<span class="name-grad">dark</span>',
        customization: { displayName: 'Yeni Ad', avatarDecoration: 'neon-ring', profileEffect: 'none' },
      }),
    };
  };

  window.eval(read('public/js/name-style-editor.js'));
  window.eval(read('public/js/profile-studio.js'));

  assert.equal(doc.getElementById('profileUnsavedBar').hidden, true);
  assert.equal(window.CroshyProfileEditor.isDirty(), false);

  // Bio, İsim Rengi ve Profil Stüdyosu değiştir -> tek çubuk açılır
  const bio = doc.getElementById('bio');
  bio.value = 'Yeni bio';
  bio.dispatchEvent(new window.Event('input', { bubbles: true }));
  doc.querySelector('[data-preset="ocean"]').click();
  doc.querySelector('[data-studio-val="neon-ring"]').click();
  const dn = doc.getElementById('stDisplayName');
  dn.value = 'Yeni Ad';
  dn.dispatchEvent(new window.Event('input', { bubbles: true }));

  assert.equal(window.CroshyProfileEditor.isDirty(), true);
  assert.equal(doc.getElementById('profileUnsavedBar').hidden, false);
  assert.ok(doc.getElementById('profileUnsavedSummary').textContent.includes('Hakkımda'));
  assert.ok(doc.getElementById('profileUnsavedSummary').textContent.includes('Profil Stüdyosu'));
  assert.ok(doc.getElementById('profileUnsavedSummary').textContent.includes('İsim Rengi'));

  // Kaydedilmemiş değişiklik varken başka linke tıklanınca çıkış onay modalı açılır
  doc.getElementById('leaveLink').click();
  assert.equal(doc.getElementById('unsavedLeaveModal').hidden, false);
  doc.getElementById('unsavedCancelLeaveBtn').click();
  assert.equal(doc.getElementById('unsavedLeaveModal').hidden, true);

  // Tek seferde kaydet -> tek istek, üst profil kartı canlı güncellenir, çubuk gizlenir
  const savedOk = await window.CroshyProfileEditor.saveAll();
  assert.equal(savedOk, true);
  assert.equal(sentBodies.length, 1);
  assert.equal(sentBodies[0].url, '/api/profile/save-all');
  assert.equal(sentBodies[0].body.bio, 'Yeni bio');
  assert.equal(sentBodies[0].body.nameStyle.id, 'ocean');
  assert.equal(sentBodies[0].body.customization.avatarDecoration, 'neon-ring');
  assert.equal(window.CroshyProfileEditor.isDirty(), false);
  assert.equal(doc.getElementById('profileUnsavedBar').hidden, true);
  assert.equal(doc.getElementById('ownProfileDeco').dataset.deco, 'neon-ring');
  assert.equal(doc.getElementById('ownProfileName').textContent, 'Yeni Ad');
  assert.ok(toasts.some((t) => t.t === 'ok'));
  window.close();
});

// ==================== 4. Sesli Yorum Düşük Gecikmeli Kayıt & Mikrofon Temizliği ====================
test('4. voice-comment.js: 0 ms hazırlık geri bildirimi, start(100), onstart zamanlayıcı ve temiz track.stop()', async () => {
  const dom = new JSDOM(
    `<!DOCTYPE html><body>
      <button type="button" id="voiceRecordBtn"></button>
      <div id="voiceBar" hidden></div>
    </body>`,
    { runScripts: 'outside-only' }
  );
  const { window } = dom;
  const doc = window.document;
  let stoppedTracks = 0;
  let startedSlice = null;
  let resolveMic = null;

  Object.defineProperty(window.navigator, 'mediaDevices', {
    value: {
      getUserMedia: () =>
        new Promise((res) => {
          resolveMic = () =>
            res({
              getTracks: () => [{ stop: () => { stoppedTracks++; } }],
            });
        }),
    },
    configurable: true,
  });

  window.MediaRecorder = class FakeMR {
    static isTypeSupported(m) { return m === 'audio/webm;codecs=opus'; }
    constructor(_stream, opts) {
      this.mimeType = (opts && opts.mimeType) || 'audio/webm';
      this.state = 'inactive';
    }
    start(slice) {
      startedSlice = slice;
      this.state = 'recording';
      if (this.onstart) this.onstart();
    }
    stop() {
      this.state = 'inactive';
      if (this.ondataavailable) this.ondataavailable({ data: new window.Blob(['abc'], { type: this.mimeType }) });
      if (this.onstop) this.onstop();
    }
  };
  window.URL.createObjectURL = () => 'blob:fake-voice';
  window.URL.revokeObjectURL = () => {};

  window.eval(read('public/js/voice-comment.js'));

  // 1) Tıklar tıklamaz 0 ms'de "Mikrofon hazırlanıyor…" görünmeli
  doc.getElementById('voiceRecordBtn').click();
  assert.equal(doc.getElementById('voiceBar').hidden, false);
  assert.ok(doc.getElementById('voiceBar').textContent.includes('hazırlanıyor'));

  // 2) Mikrofon izni çözülünce start(100) çağrılır ve "Kaydediliyor" görünür
  resolveMic();
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(startedSlice, 100, 'MediaRecorder.start(100) ile düşük gecikmeli başlamalı');
  assert.ok(doc.getElementById('voiceBar').textContent.includes('Kaydediliyor'));

  // 3) Durdurulunca mikrofon track'i temizce kapatılır
  doc.getElementById('voiceStopBtn').click();
  assert.equal(stoppedTracks, 1, 'kayıt bitince mikrofon track.stop() çağrılmalı');

  // 4) Hazırlık aşamasında iptal edilirse izin sonradan gelse bile mikrofon hemen kapatılır
  doc.getElementById('voiceRecordBtn').click();
  doc.getElementById('voiceCancelBtn').click();
  resolveMic();
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(stoppedTracks, 2, 'hazırlıkta iptal edilince mikrofon ışığı sönmeli');
  window.close();
});

// ==================== 3 & 1 HTTP Entegrasyon: Zamanlanmış Anı Koruması & /api/profile/save-all ====================
test('3 & 1 HTTP: zamanlanmış anı direct-link/API sızıntısı engellenir (404), sahibi/kabul edilmiş ortak/admin görür ve /api/profile/save-all çalışır', async () => {
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;

  const orig = {
    getItemById: db.getItemById,
    getApprovedItems: db.getApprovedItems,
    findByUsernameAdm: admins.findByUsername,
    findByIdAdm: admins.findById,
    touchLogin: admins.touchLogin,
    findByUser: identityLinks.findByUser,
    findByAdmin: identityLinks.findByAdmin,
    findUserById: users.findUserById,
    getUsersByIds: users.getUsersByIds,
    getAllAvatars: users.getAllAvatars,
    updateBio: users.updateBio,
    updateProfileExtras: users.updateProfileExtras,
    setNameStyle: users.setNameStyle,
    updateProfileCustomization: users.updateProfileCustomization,
    countLikesForItemIds: likes.countLikesForItemIds,
    getAllCounts: likes.getAllCounts,
    getLikedSetForIp: likes.getLikedSetForIp,
    reactionSummary: social.reactionSummary,
    listComments: social.listComments,
    commentCountsAll: social.commentCountsAll,
    reactionCountsAll: social.reactionCountsAll,
    getBlockedIds: blocks.getBlockedIds,
    markSeen: viewsStore.markSeen,
    listPhotoTags: photoTags.listForMemory,
  };

  try {
    const pwHash = core.hashPassword('Sifre12345!');
    const uOwner = { id: 'u-sch-own', username: 'sahip', passwordHash: pwHash, banned: false, badges: ['special'], badgeExpiry: {}, bio: '', socialLinks: {}, favoriteSong: null, profileCustomization: {}, nameStyle: null };
    const uOther = { id: 'u-sch-oth', username: 'yabanci', passwordHash: pwHash, banned: false, badges: ['member'], badgeExpiry: {}, bio: '', socialLinks: {}, favoriteSong: null, profileCustomization: {}, nameStyle: null };
    const uCollabAcc = { id: 'u-sch-acc', username: 'ortakok', passwordHash: pwHash, banned: false, badges: ['member'], badgeExpiry: {} };
    const uCollabPend = { id: 'u-sch-pnd', username: 'ortakbekle', passwordHash: pwHash, banned: false, badges: ['member'], badgeExpiry: {} };
    const uMap = { 'u-sch-own': uOwner, 'u-sch-oth': uOther, 'u-sch-acc': uCollabAcc, 'u-sch-pnd': uCollabPend };

    const admMap = {
      admown: { id: 'a-own', username: 'admown', role: 'moderator', passwordHash: pwHash, totpEnabled: false, disabled: false, userId: 'u-sch-own' },
      admoth: { id: 'a-oth', username: 'admoth', role: 'moderator', passwordHash: pwHash, totpEnabled: false, disabled: false, userId: 'u-sch-oth' },
      admacc: { id: 'a-acc', username: 'admacc', role: 'moderator', passwordHash: pwHash, totpEnabled: false, disabled: false, userId: 'u-sch-acc' },
      admpnd: { id: 'a-pnd', username: 'admpnd', role: 'moderator', passwordHash: pwHash, totpEnabled: false, disabled: false, userId: 'u-sch-pnd' },
    };

    admins.findByUsername = async (n) => admMap[String(n).toLowerCase()] || null;
    admins.findById = async (id) => Object.values(admMap).find((a) => a.id === id) || null;
    admins.touchLogin = async () => {};
    identityLinks.findByUser = async (uid) => {
      const a = Object.values(admMap).find((x) => x.userId === uid);
      return a ? { adminKey: 'db:' + a.id } : null;
    };
    identityLinks.findByAdmin = async (k) => {
      const a = Object.values(admMap).find((x) => 'db:' + x.id === k);
      return a ? { userId: a.userId } : null;
    };
    users.findUserById = async (id) => uMap[id] || null;
    users.getUsersByIds = async (ids) => {
      const out = {};
      for (const id of ids) if (uMap[id]) out[id] = uMap[id];
      return out;
    };
    users.getAllAvatars = async () => ({});

    const futureTs = Date.now() + 2 * 24 * 60 * 60 * 1000;
    const schedItemAccepted = {
      id: 'sch-future-1',
      url: 'https://res.cloudinary.com/demo/image/upload/v1/secret-future.jpg',
      publicId: 'sec1',
      type: 'image',
      mediaItems: [{ url: 'https://res.cloudinary.com/demo/image/upload/v1/secret-future.jpg', type: 'image' }],
      uploaderName: 'sahip',
      userId: 'u-sch-own',
      collaboratorId: 'u-sch-acc',
      collabStatus: 'accepted',
      caption: 'COK_GIZLI_ZAMANLANMIS_BASLIK',
      tags: ['gizli'],
      status: 'approved',
      createdAt: Date.now(),
      scheduledAt: futureTs,
      archivedAt: null,
      deletedAt: null,
    };
    const schedItemPendingCollab = {
      ...schedItemAccepted,
      id: 'sch-future-pend',
      collaboratorId: 'u-sch-pnd',
      collabStatus: 'pending',
    };

    db.getItemById = async (id) => (id === 'sch-future-1' ? schedItemAccepted : id === 'sch-future-pend' ? schedItemPendingCollab : null);
    db.getApprovedItems = async () => [schedItemAccepted, schedItemPendingCollab];
    likes.countLikesForItemIds = async () => 0;
    likes.getAllCounts = async () => ({});
    likes.getLikedSetForIp = async () => new Set();
    social.reactionSummary = async () => ({ counts: {}, mine: [] });
    social.listComments = async () => [];
    social.commentCountsAll = async () => ({});
    social.reactionCountsAll = async () => ({});
    blocks.getBlockedIds = async () => new Set();
    viewsStore.markSeen = async () => {};
    photoTags.listForMemory = async () => [];
    snapshotMod.invalidateSnapshot();

    async function loginAs(admUsername, asUser = true) {
      const r1 = await fetch(base + '/admin/login', {
        method: 'POST',
        redirect: 'manual',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ username: admUsername, password: 'Sifre12345!' }),
      });
      if (!asUser) return sidOf(r1);
      const r2 = await fetch(base + '/api/identity/switch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: sidOf(r1) },
        body: JSON.stringify({ to: 'user' }),
      });
      return sidOf(r2);
    }

    // 1) Misafir /m/sch-future-1 -> 404 ve hiçbir OG / başlık / görsel sızıntısı yok
    const guestPage = await fetch(base + '/m/sch-future-1');
    assert.equal(guestPage.status, 404);
    const guestHtml = await guestPage.text();
    assert.ok(!guestHtml.includes('COK_GIZLI_ZAMANLANMIS_BASLIK'), 'OG/sayfa başlık sızdırmamalı');
    assert.ok(!guestHtml.includes('secret-future.jpg'), 'OG görsel URL sızdırmamalı');

    // 2) Misafir API uçları -> 404
    assert.equal((await fetch(base + '/api/memory/sch-future-1/comments')).status, 404);
    assert.equal((await fetch(base + '/api/memory/sch-future-1/reactions')).status, 404);
    assert.equal((await fetch(base + '/api/memory/sch-future-1/likes')).status, 404);
    assert.equal((await fetch(base + '/api/memory/sch-future-1/neighbors')).status, 404);
    assert.equal((await fetch(base + '/api/memory/sch-future-1/share-track', { method: 'POST' })).status, 404);

    // 3) Başka girişli üye -> 404 (sayfa + tüm etkileşim API'leri)
    const ckOther = await loginAs('admoth', true);
    assert.equal((await fetch(base + '/m/sch-future-1', { headers: { Cookie: ckOther } })).status, 404);
    assert.equal((await fetch(base + '/api/like/sch-future-1', { method: 'POST', headers: { Cookie: ckOther } })).status, 404);
    assert.equal((await fetch(base + '/api/memory/sch-future-1/comments', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: ckOther }, body: JSON.stringify({ body: 'hi' }) })).status, 404);
    assert.equal((await fetch(base + '/api/memory/sch-future-1/react', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: ckOther }, body: JSON.stringify({ emoji: '🔥' }) })).status, 404);
    assert.equal((await fetch(base + '/api/memory/sch-future-1/quick-save', { method: 'POST', headers: { Cookie: ckOther } })).status, 404);
    assert.equal((await fetch(base + '/api/memory/sch-future-1/report', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: ckOther }, body: JSON.stringify({ reason: 'spam' }) })).status, 404);

    // 4) Henüz daveti kabul etmemiş ortak kullanıcı -> 404
    const ckPend = await loginAs('admpnd', true);
    assert.equal((await fetch(base + '/m/sch-future-pend', { headers: { Cookie: ckPend } })).status, 404);

    // 5) Sahibi -> 200 + Zamanlanmış rozeti + no-store
    const ckOwner = await loginAs('admown', true);
    const ownerRes = await fetch(base + '/m/sch-future-1', { headers: { Cookie: ckOwner } });
    assert.equal(ownerRes.status, 200);
    assert.equal(ownerRes.headers.get('cache-control'), 'no-store');
    const ownerHtml = await ownerRes.text();
    assert.ok(ownerHtml.includes('Zamanlanmış —') && ownerHtml.includes('tarihinde yayınlanacak'));

    // 6) Kabul edilmiş ortak kullanıcı -> 200
    const ckAcc = await loginAs('admacc', true);
    assert.equal((await fetch(base + '/m/sch-future-1', { headers: { Cookie: ckAcc } })).status, 200);

    // 7) Admin -> 200
    const ckAdmin = await loginAs('admoth', false);
    assert.equal((await fetch(base + '/m/sch-future-1', { headers: { Cookie: ckAdmin } })).status, 200);

    // 8) Birleşik /api/profile/save-all testi
    assert.equal((await fetch(base + '/api/profile/save-all', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 401);

    const written = {};
    users.updateBio = async (_id, b) => { written.bio = b; };
    users.updateProfileExtras = async (_id, ex) => { written.extras = ex; };
    users.setNameStyle = async (_id, st) => { written.nameStyle = st; };
    users.updateProfileCustomization = async (_id, pc) => { written.pc = pc; };

    // Geçersiz favori şarkı -> 400 ve hiçbir şey yazılmaz
    const badSave = await fetch(base + '/api/profile/save-all', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ckOwner },
      body: JSON.stringify({ bio: 'yazılmamalı', favoriteSong: { url: 'https://evil.example/hack' } }),
    });
    assert.equal(badSave.status, 400);
    assert.equal(written.bio, undefined);

    // Geçerli birleşik kayıt -> 200, tüm alanlar paralel güncellenir
    const okSave = await fetch(base + '/api/profile/save-all', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ckOwner },
      body: JSON.stringify({
        bio: 'Tek seferde kayıt',
        socialLinks: { discord: 'sahip_dc' },
        favoriteSong: { url: 'https://youtu.be/dQw4w9WgXcQ', title: 'Parça' },
        nameStyle: { type: 'preset', id: 'sunrise' },
        customization: { displayName: 'Sahip Pro', avatarDecoration: 'gold-crest', themePrimary: '#1b1438', themeAccent: '#ec4899' },
      }),
    });
    assert.equal(okSave.status, 200);
    const okJson = await okSave.json();
    assert.equal(okJson.ok, true);
    assert.equal(written.bio, 'Tek seferde kayıt');
    assert.equal(written.extras.socialLinks.discord, 'sahip_dc');
    assert.equal(written.nameStyle.id, 'sunrise');
    assert.equal(written.pc.avatarDecoration, 'gold-crest');
    assert.ok(okJson.nameHtml.includes('name-grad'));
  } finally {
    db.getItemById = orig.getItemById;
    db.getApprovedItems = orig.getApprovedItems;
    admins.findByUsername = orig.findByUsernameAdm;
    admins.findById = orig.findByIdAdm;
    admins.touchLogin = orig.touchLogin;
    identityLinks.findByUser = orig.findByUser;
    identityLinks.findByAdmin = orig.findByAdmin;
    users.findUserById = orig.findUserById;
    users.getUsersByIds = orig.getUsersByIds;
    users.getAllAvatars = orig.getAllAvatars;
    users.updateBio = orig.updateBio;
    users.updateProfileExtras = orig.updateProfileExtras;
    users.setNameStyle = orig.setNameStyle;
    users.updateProfileCustomization = orig.updateProfileCustomization;
    likes.countLikesForItemIds = orig.countLikesForItemIds;
    likes.getAllCounts = orig.getAllCounts;
    likes.getLikedSetForIp = orig.getLikedSetForIp;
    social.reactionSummary = orig.reactionSummary;
    social.listComments = orig.listComments;
    social.commentCountsAll = orig.commentCountsAll;
    social.reactionCountsAll = orig.reactionCountsAll;
    blocks.getBlockedIds = orig.getBlockedIds;
    viewsStore.markSeen = orig.markSeen;
    photoTags.listForMemory = orig.listPhotoTags;
    snapshotMod.invalidateSnapshot();
    if (server.closeAllConnections) server.closeAllConnections();
    await new Promise((r) => server.close(r));
  }
});
