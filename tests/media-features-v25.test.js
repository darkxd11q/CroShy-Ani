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
const snapshotMod = require('../src/snapshot');
const app = require('../src/app');

const sidOf = (r) =>
  (r.headers.getSetCookie ? r.headers.getSetCookie() : [r.headers.get('set-cookie')])
    .filter(Boolean)
    .map((c) => c.split(';')[0])
    .find((c) => c.startsWith('croshy.sid=')) || '';

// ==================== Migration 024 & db.js Sanitizers ====================
test('Migration 024 ve supabase-schema.sql senkron + db.js doğrulayıcıları', () => {
  const mig = read('migrations/024_media_features.sql');
  const schema = read('supabase-schema.sql');
  for (const col of ['thumbnail_url', 'thumbnail_public_id', 'is_spoiler', 'spoiler_label', 'display_mode', 'compare_labels']) {
    assert.ok(mig.includes(col), '024 migration eksik kolon: ' + col);
    assert.ok(schema.includes(col), 'supabase-schema.sql eksik kolon: ' + col);
  }

  assert.equal(db.cleanSpoilerLabel('  Oyun Spoiler\'ı \n '), "Oyun Spoiler'ı");
  assert.equal(db.cleanSpoilerLabel('a'.repeat(80)).length, 40);

  assert.equal(db.cleanThumbnailUrl('https://res.cloudinary.com/c/image/upload/v1/t.jpg'), 'https://res.cloudinary.com/c/image/upload/v1/t.jpg');
  assert.equal(db.cleanThumbnailUrl('https://evil.example/x.jpg'), '');
  assert.equal(db.cleanThumbnailUrl('javascript:alert(1)'), '');

  const twoImgs = [{ type: 'image', url: 'a' }, { type: 'image', url: 'b' }];
  const threeImgs = [...twoImgs, { type: 'image', url: 'c' }];
  const vidAndImg = [{ type: 'video', url: 'v' }, { type: 'image', url: 'a' }];
  assert.equal(db.cleanDisplayMode('compare', twoImgs), 'compare');
  assert.equal(db.cleanDisplayMode('compare', threeImgs), 'carousel');
  assert.equal(db.cleanDisplayMode('compare', vidAndImg), 'carousel');
  assert.equal(db.cleanDisplayMode('carousel', twoImgs), 'carousel');
  assert.deepEqual(db.cleanCompareLabels(['Eski', 'Yeni']), ['Eski', 'Yeni']);
  assert.deepEqual(db.cleanCompareLabels(['', '']), []);
});

// ==================== HTTP Integration: thumb signature, submit, edit, spoiler OG, compare ====================
test('1, 2 & 3 HTTP: thumb imzası, submit/edit spoiler+compare+thumbnail ve OpenGraph spoiler koruması', async () => {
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
    updateMemoryDetails: db.updateMemoryDetails,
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
    const uMe = {
      id: 'u-mf-1',
      username: 'medyaci',
      passwordHash: pwHash,
      banned: false,
      badges: ['special'],
      badgeExpiry: {},
      bio: '',
      profileCustomization: {},
      nameStyle: null,
    };
    const adm = { id: 'a-mf-1', username: 'admmf', role: 'moderator', passwordHash: pwHash, totpEnabled: false, disabled: false };
    admins.findByUsername = async (n) => (String(n).toLowerCase() === 'admmf' ? adm : null);
    admins.findById = async (id) => (id === 'a-mf-1' ? adm : null);
    admins.touchLogin = async () => {};
    identityLinks.findByUser = async (uid) => (uid === 'u-mf-1' ? { adminKey: 'db:a-mf-1' } : null);
    identityLinks.findByAdmin = async (k) => (k === 'db:a-mf-1' ? { userId: 'u-mf-1' } : null);
    users.findUserById = async (id) => (id === 'u-mf-1' ? uMe : null);
    users.getUsersByIds = async () => ({ 'u-mf-1': uMe });
    users.getAllAvatars = async () => ({});
    logs.countToday = async () => 0;
    logs.recordSubmission = async () => {};

    const inserted = [];
    db.insertItem = async (it) => { inserted.push(it); };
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

    const r1 = await fetch(base + '/admin/login', {
      method: 'POST',
      redirect: 'manual',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ username: 'admmf', password: 'Sifre12345!' }),
    });
    const r2 = await fetch(base + '/api/identity/switch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sidOf(r1) },
      body: JSON.stringify({ to: 'user' }),
    });
    const ck = sidOf(r2);

    // 1) kind: 'thumb' upload signature -> croshy/thumbs, video reddedilir
    const thumbOk = await fetch(base + '/api/upload-signature', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ck },
      body: JSON.stringify({ kind: 'thumb', resourceType: 'image' }),
    });
    assert.equal(thumbOk.status, 200);
    const thumbBody = await thumbOk.json();
    assert.equal(thumbBody.params.folder, 'croshy/thumbs');

    const thumbBad = await fetch(base + '/api/upload-signature', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ck },
      body: JSON.stringify({ kind: 'thumb', resourceType: 'video' }),
    });
    assert.equal(thumbBad.status, 400);

    // 2) Submit: video + custom thumbnail + spoiler
    const subVid = await fetch(base + '/api/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ck },
      body: JSON.stringify({
        url: 'https://res.cloudinary.com/c/video/upload/v1/clip.mp4',
        publicId: 'croshy/media/clip',
        type: 'video',
        thumbnailUrl: 'https://res.cloudinary.com/c/image/upload/v1/custom-thumb.jpg',
        thumbnailPublicId: 'croshy/thumbs/custom-thumb',
        isSpoiler: true,
        spoilerLabel: "Oyun Spoiler'ı",
        caption: 'Gizli final sahnesi',
        tags: ['oyun'],
      }),
    });
    assert.equal(subVid.status, 200);
    const vidItem = inserted[0];
    assert.equal(vidItem.thumbnailUrl, 'https://res.cloudinary.com/c/image/upload/v1/custom-thumb.jpg');
    assert.equal(vidItem.isSpoiler, true);
    assert.equal(vidItem.spoilerLabel, "Oyun Spoiler'ı");
    assert.equal(vidItem.displayMode, 'carousel');

    // 3) Submit: 2 images + displayMode: 'compare'
    const subCmp = await fetch(base + '/api/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ck },
      body: JSON.stringify({
        url: 'https://res.cloudinary.com/c/image/upload/v1/before.jpg',
        publicId: 'croshy/media/before',
        type: 'image',
        displayMode: 'compare',
        compareLabels: ['Önce', 'Sonra'],
        mediaItems: [
          { url: 'https://res.cloudinary.com/c/image/upload/v1/before.jpg', publicId: 'croshy/media/before', type: 'image' },
          { url: 'https://res.cloudinary.com/c/image/upload/v1/after.jpg', publicId: 'croshy/media/after', type: 'image' },
        ],
        caption: 'Renk düzenleme öncesi ve sonrası',
        tags: ['edit'],
      }),
    });
    assert.equal(subCmp.status, 200);
    const cmpItem = inserted[1];
    assert.equal(cmpItem.displayMode, 'compare');
    assert.deepEqual(cmpItem.compareLabels, ['Önce', 'Sonra']);

    // 4) GET /m/:id OpenGraph spoiler koruması + özel video posteri
    const approvedSpoiler = { ...vidItem, status: 'approved' };
    const approvedCompare = { ...cmpItem, status: 'approved' };
    db.getItemById = async (id) => (id === approvedSpoiler.id ? approvedSpoiler : id === approvedCompare.id ? approvedCompare : null);
    db.getApprovedItems = async () => [approvedSpoiler, approvedCompare];
    snapshotMod.invalidateSnapshot();

    const spPage = await fetch(base + '/m/' + approvedSpoiler.id);
    assert.equal(spPage.status, 200);
    const spHtml = await spPage.text();
    assert.ok(!spHtml.includes('og:image" content="https://res.cloudinary.com/c/image/upload/v1/custom-thumb.jpg'), 'Spoiler OG görseli açığa çıkmamalı');
    assert.ok(spHtml.includes('/img/logo-192.png'), 'Spoiler OG görseli site logosu olmalı');
    assert.ok(!spHtml.includes('og:description" content="Gizli final sahnesi'), 'Spoiler OG açıklaması gizli metni sızdırmamalı');
    assert.ok(spHtml.includes('Spoiler — Görmek için tıkla') && spHtml.includes("Oyun Spoiler&#39;ı") || spHtml.includes("Oyun Spoiler'ı"));
    assert.ok(spHtml.includes('custom-thumb.jpg'), 'Video poster özelliği özel kapak fotoğrafını kullanmalı');

    // 5) GET /m/:id Önce/Sonra karşılaştırma sürgüsü render edilir
    const cmpPage = await fetch(base + '/m/' + approvedCompare.id);
    assert.equal(cmpPage.status, 200);
    const cmpHtml = await cmpPage.text();
    assert.ok(cmpHtml.includes('id="memoryCompare"') && cmpHtml.includes('ba-before') && cmpHtml.includes('ba-after') && cmpHtml.includes('role="slider"'));

    // 6) POST /api/memory/:id/edit spoiler durumunu günceller
    let updatedPayload = null;
    db.updateMemoryDetails = async (_id, _uid, p) => { updatedPayload = p; return true; };
    const edRes = await fetch(base + '/api/memory/' + approvedCompare.id + '/edit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ck },
      body: JSON.stringify({ caption: 'Güncel', tags: ['edit'], isSpoiler: true, spoilerLabel: 'Sürpriz' }),
    });
    assert.equal(edRes.status, 200);
    const edJson = await edRes.json();
    assert.equal(edJson.isSpoiler, true);
    assert.equal(edJson.spoilerLabel, 'Sürpriz');
    assert.equal(updatedPayload.isSpoiler, true);
    assert.equal(updatedPayload.spoilerLabel, 'Sürpriz');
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
    db.updateMemoryDetails = orig.updateMemoryDetails;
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

// ==================== JSDOM UI: Spoiler Reveal & Before/After Compare Slider ====================
test('2 & 3 JSDOM: memory-page.js spoiler perdesini açar ve Önce/Sonra sürgüsü klavye + sürükleme ile çalışır', async () => {
  const html = await ejs.renderFile(path.join(ROOT, 'views', 'memory.ejs'), {
    item: {
      id: 'cmp-sp-1',
      url: 'https://res.cloudinary.com/c/image/upload/v1/a.jpg',
      type: 'image',
      mediaItems: [
        { url: 'https://res.cloudinary.com/c/image/upload/v1/a.jpg', type: 'image', focalX: 50, focalY: 50, altText: '' },
        { url: 'https://res.cloudinary.com/c/image/upload/v1/b.jpg', type: 'image', focalX: 50, focalY: 50, altText: '' },
      ],
      displayMode: 'compare',
      compareLabels: ['Önce', 'Sonra'],
      isSpoiler: true,
      spoilerLabel: 'Test Sürprizi',
      caption: 'Kıyaslama',
      status: 'approved',
      createdAt: Date.now(),
    },
    tags: ['edit'],
    owner: { username: 'dark', avatarUrl: null, nameStyle: null, profileCustomization: {} },
    ownerNameHtml: 'dark',
    collaborator: null,
    collaboratorNameHtml: null,
    isPendingCollab: false,
    likeTotal: 0,
    likedByMe: false,
    reactions: { counts: {}, mine: [] },
    EMOJIS: ['❤️'],
    comments: [],
    commentTotal: 0,
    commentsDisabled: false,
    photoTags: [],
    isScheduledFuture: false,
    relatedMemories: [],
    neighbors: { prev: null, next: null },
    loggedIn: false,
    isOwner: false,
    isAdmin: false,
    canViewInsights: false,
    canToggleComments: false,
    isArchived: false,
    canArchive: false,
    viewerUser: null,
    isPinnedOnProfile: false,
    canInteract: false,
    pageUrl: 'http://localhost/m/cmp-sp-1',
    ogImage: 'http://localhost/img/logo-192.png',
    ogTitle: 'Test',
    ogDescription: 'Test',
    cloudImg: (u) => u,
    videoPoster: (u) => u,
    renderRich: (t) => t,
  });

  const stripped = html.replace(/<script[^>]*src=[^>]*><\/script>/g, '');
  const dom = new JSDOM(stripped, { url: 'http://localhost/m/cmp-sp-1', runScripts: 'outside-only' });
  const { window } = dom;
  const doc = window.document;
  window.eval(read('public/js/memory-page.js'));

  const memMedia = doc.querySelector('.memory-media');
  const curtain = doc.getElementById('memorySpoilerCurtain');
  assert.equal(memMedia.classList.contains('is-spoiler'), true);
  assert.ok(curtain);

  // Spoiler perdesine tıklayınca netleşir ve perde kalkar
  curtain.click();
  assert.equal(memMedia.classList.contains('is-spoiler'), false);
  assert.equal(memMedia.classList.contains('spoiler-revealed'), true);
  assert.equal(doc.getElementById('memorySpoilerCurtain'), null);

  // Karşılaştırma sürgüsü klavye (ArrowRight / ArrowLeft / Home / End) ile güncellenir
  const cmp = doc.getElementById('memoryCompare');
  const handle = cmp.querySelector('.ba-handle');
  assert.equal(cmp.dataset.baPos, '50');
  handle.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  assert.equal(cmp.dataset.baPos, '55');
  assert.equal(handle.getAttribute('aria-valuenow'), '55');
  handle.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
  assert.equal(cmp.dataset.baPos, '0');
  handle.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'End', bubbles: true }));
  assert.equal(cmp.dataset.baPos, '100');

  // Pointer sürükleme
  cmp.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 150 });
  cmp.dispatchEvent(new window.MouseEvent('pointerdown', { clientX: 60, clientY: 50, button: 0, bubbles: true }));
  assert.equal(cmp.dataset.baPos, '30');
  cmp.dispatchEvent(new window.MouseEvent('pointermove', { clientX: 140, clientY: 50, bubbles: true }));
  assert.equal(cmp.dataset.baPos, '70');
  cmp.dispatchEvent(new window.MouseEvent('pointerup', { clientX: 140, clientY: 50, bubbles: true }));
  assert.equal(cmp.dataset.baPos, '70');

  window.close();
});

// ==================== 4. Canvas Media Editor (Çizim / Metin / CroShy Sticker / Undo / Apply) ====================
test('4. public/js/media-editor.js: çizim, metin, CroShy sticker, geri al, uygula ve upload/stories entegrasyonu', () => {
  const dom = new JSDOM('<!DOCTYPE html><body></body>', { runScripts: 'outside-only' });
  const { window } = dom;
  const doc = window.document;

  // JSDOM canvas 2d ve Image mock
  const drawCalls = [];
  window.HTMLCanvasElement.prototype.getContext = function () {
    return {
      clearRect: () => {},
      drawImage: () => drawCalls.push('drawImage'),
      save: () => {},
      restore: () => {},
      translate: () => {},
      scale: () => {},
      beginPath: () => {},
      closePath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      arcTo: () => {},
      bezierCurveTo: () => {},
      quadraticCurveTo: () => {},
      stroke: () => drawCalls.push('stroke'),
      fill: () => drawCalls.push('fill'),
      strokeRect: () => {},
      fillText: (t) => drawCalls.push('text:' + t),
      measureText: (t) => ({ width: String(t || '').length * 14 }),
      setLineDash: () => {},
      createLinearGradient: () => ({ addColorStop: () => {} }),
    };
  };
  window.HTMLCanvasElement.prototype.toBlob = function (cb, type) {
    cb(new window.Blob(['edited-img-bytes'], { type: type || 'image/jpeg' }));
  };
  window.URL.createObjectURL = () => 'blob:mock-editor';
  window.URL.revokeObjectURL = () => {};
  window.Image = class FakeImage {
    set src(_v) {
      this.naturalWidth = 800;
      this.naturalHeight = 600;
      if (this.onload) this.onload();
    }
  };

  window.eval(read('public/js/icons.js'));
  window.eval(read('public/js/media-editor.js'));

  assert.ok(window.CroshyMediaEditor);
  assert.ok(window.CroshyMediaEditor.STICKERS.length >= 6);

  let appliedFile = null;
  const inputFile = new window.File(['raw'], 'foto.jpg', { type: 'image/jpeg' });
  const session = window.CroshyMediaEditor.open(inputFile, {
    onApply: (f) => { appliedFile = f; },
  });

  assert.ok(doc.getElementById('mediaEditorModal'));
  const canvas = doc.getElementById('meCanvas');
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 300 });

  // 1) Serbest çizim
  canvas.dispatchEvent(new window.MouseEvent('pointerdown', { clientX: 50, clientY: 50, button: 0, bubbles: true }));
  canvas.dispatchEvent(new window.MouseEvent('pointermove', { clientX: 120, clientY: 90, bubbles: true }));
  canvas.dispatchEvent(new window.MouseEvent('pointerup', { clientX: 120, clientY: 90, bubbles: true }));
  assert.equal(session.layers.length, 1);
  assert.equal(session.layers[0].kind, 'stroke');

  // 2) Metin ekle
  doc.querySelector('[data-me-tool="text"]').click();
  const txtInp = doc.getElementById('meTextInput');
  txtInp.value = 'CroShy 2026';
  doc.getElementById('meAddTextBtn').click();
  assert.equal(session.layers.length, 2);
  assert.equal(session.layers[1].kind, 'text');
  assert.equal(session.layers[1].text, 'CroShy 2026');

  // 3) Sticker ekle + Undo
  doc.querySelector('[data-me-tool="sticker"]').click();
  doc.querySelector('[data-sticker-id="croshy"]').click();
  assert.equal(session.layers.length, 3);
  assert.equal(session.layers[2].kind, 'sticker');
  doc.getElementById('meUndoBtn').click();
  assert.equal(session.layers.length, 2, 'Geri Al son eklenen stickerı kaldırmalı');

  // 4) Uygula -> düzenlenmiş File döner ve modal kapanır
  doc.getElementById('meApplyBtn').click();
  assert.ok(appliedFile, 'Uygula sonrası düzenlenmiş dosya dönmeli');
  assert.equal(appliedFile.type, 'image/jpeg');
  assert.equal(doc.getElementById('mediaEditorModal'), null);
  assert.ok(drawCalls.includes('text:CroShy 2026'));

  // Entegrasyon kontrolleri: upload.html, upload.js, index.html, stories.js
  assert.ok(read('protected/upload.html').includes('/js/media-editor.js'));
  assert.ok(read('public/index.html').includes('/js/media-editor.js'));
  assert.ok(read('public/js/upload.js').includes('CroshyMediaEditor') && read('public/js/upload.js').includes('captureVideoFrameToFile'));
  assert.ok(read('public/js/stories.js').includes('CroshyMediaEditor'));

  window.close();
});
