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
const social = require('../social');
const pointsLib = require('../src/lib/points');
const customEmojis = require('../src/lib/customEmojis');
const gifsLib = require('../src/lib/gifs');
const richtext = require('../src/lib/richtext');
const pc = require('../src/lib/profileCustomization');
const snapshotMod = require('../src/snapshot');
const app = require('../src/app');

const sidOf = (r) =>
  (r.headers.getSetCookie ? r.headers.getSetCookie() : [r.headers.get('set-cookie')])
    .filter(Boolean)
    .map((c) => c.split(';')[0])
    .find((c) => c.startsWith('croshy.sid=')) || '';

async function loginAsUser(base, username, password) {
  const r = await fetch(base + '/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ username, password }),
    redirect: 'manual',
  });
  return sidOf(r);
}

async function loginAsAdmin(base, username, password) {
  const r = await fetch(base + '/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ username, password }),
    redirect: 'manual',
  });
  return sidOf(r);
}

// ==================== 1. Migrations 026-028, Schema & .env.example ====================
test('1. Migrations 026, 027, 028, supabase-schema.sql ve .env.example tam ve senkron', () => {
  const m26 = read('migrations/026_points_shop.sql');
  const m27 = read('migrations/027_custom_emojis.sql');
  const m28 = read('migrations/028_comment_gifs.sql');
  const schema = read('supabase-schema.sql');
  const envEx = read('.env.example');

  assert.ok(m26.includes('point_transactions') && m26.includes('user_unlocked_items') && m26.includes('dedupe_key'));
  assert.ok(m27.includes('custom_emojis') && m27.includes('shortcode'));
  assert.ok(m28.includes('gif_url'));

  assert.ok(schema.includes('point_transactions') && schema.includes('user_unlocked_items'));
  assert.ok(schema.includes('custom_emojis'));
  assert.ok(schema.includes('add column if not exists gif_url'));

  assert.ok(envEx.includes('TENOR_API_KEY') && envEx.includes('GIPHY_API_KEY'));
});

// ==================== 2. CroShy Puanı & Stüdyo Mağazası (Unit + HTTP) ====================
test('2. CroShy Puanı kuralları, mağaza kataloğu ve kilitli öğe koruması', async () => {
  assert.equal(pointsLib.POINT_RULES.approve.delta, 25);
  assert.equal(pointsLib.POINT_RULES.comment.delta, 5);
  assert.ok(pointsLib.POINT_RULES.comment.dailyCap > 0);
  assert.equal(pointsLib.POINT_RULES.like.delta, 2);
  assert.equal(pointsLib.POINT_RULES.weekly_badge.delta, 100);
  assert.equal(pointsLib.POINT_RULES.feedback_accepted.delta, 50);

  assert.equal(pointsLib.SHOP_DECORATIONS.length, 4);
  assert.equal(pointsLib.SHOP_EFFECTS.length, 3);
  assert.equal(pointsLib.SHOP_NAMEPLATES.length, 3);

  // Eski ücretsiz kataloglar bozulmamış olmalı
  assert.equal(pc.DECORATION_CATALOG.length, 9);
  assert.equal(pc.EFFECT_CATALOG.length, 7);
  assert.equal(pc.NAMEPLATE_CATALOG.length, 7);
  // Yeni mağaza öğeleri doğrulayıcı tarafından kabul edilmeli
  const check = pc.sanitizeProfileCustomization({
    avatarDecoration: 'starlight-crown',
    profileEffect: 'meteor-shower',
    nameplate: 'obsidian',
  });
  assert.equal(check.ok, true);
  assert.equal(check.customization.avatarDecoration, 'starlight-crown');
  assert.equal(check.customization.profileEffect, 'meteor-shower');
  assert.equal(check.customization.nameplate, 'obsidian');

  // Kilitli öğe tespiti
  const locked = pointsLib.findLockedShopItems(check.customization, new Set(['avatarDecoration:starlight-crown']));
  assert.equal(locked.length, 2);
  assert.ok(locked.some((x) => x.id === 'meteor-shower'));
  assert.ok(locked.some((x) => x.id === 'obsidian'));
  // Ücretsiz öğelerde kilit yok
  assert.equal(
    pointsLib.findLockedShopItems({ avatarDecoration: 'neon-ring', profileEffect: 'stardust', nameplate: 'cosmic' }, new Set()).length,
    0
  );

  // HTTP rota testleri: GET /api/profile/points, POST /api/shop/unlock, kilitli özelleştirme reddi
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;

  const orig = {
    findUserById: users.findUserById,
    findUserByUsername: users.findUserByUsername,
    updateProfileCustomization: users.updateProfileCustomization,
    getUserPointsSummary: pointsLib.getUserPointsSummary,
    getUnlockedKeys: pointsLib.getUnlockedKeys,
    unlockShopItem: pointsLib.unlockShopItem,
  };

  try {
    const pw = 'TestPass123!';
    const me = { id: 'u-pts-1', username: 'puanli', passwordHash: core.hashPassword(pw), banned: false, badges: ['member'], badgeExpiry: {}, profileCustomization: {} };
    let balance = 200;
    const unlocked = [];
    const txs = [{ id: 1, delta: 25, reason: 'approve', label: 'Anın onaylandı', createdAt: Date.now() }];

    users.findUserById = async (id) => (id === 'u-pts-1' ? me : null);
    users.findUserByUsername = async (n) => (String(n).toLowerCase() === 'puanli' ? me : null);
    users.updateProfileCustomization = async (uid, c) => {
      if (uid === 'u-pts-1') me.profileCustomization = c;
    };
    pointsLib.getUserPointsSummary = async () => ({ balance, unlockedKeys: [...unlocked], transactions: txs });
    pointsLib.getUnlockedKeys = async () => [...unlocked];
    pointsLib.unlockShopItem = async (uid, type, id) => {
      const it = pointsLib.getShopItem(type, id);
      if (!it) return { ok: false, status: 404, error: 'Bulunamadı.' };
      if (balance < it.cost) return { ok: false, status: 400, error: 'Yeterli CroShy Puanın yok.', balance };
      balance -= it.cost;
      unlocked.push(`${type}:${id}`);
      return { ok: true, alreadyUnlocked: false, balance, item: it, unlockedKeys: [...unlocked] };
    };

    const ck = await loginAsUser(base, 'puanli', pw);
    assert.ok(ck);

    // Puan özeti
    const rPts = await fetch(base + '/api/profile/points', { headers: { Cookie: ck } });
    assert.equal(rPts.status, 200);
    const dPts = await rPts.json();
    assert.equal(dPts.balance, 200);
    assert.equal(dPts.transactions.length, 1);

    // Kilitli öğeyi açmadan kaydetmeye çalış -> 403
    const rLocked = await fetch(base + '/api/profile/customization', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ck },
      body: JSON.stringify({ avatarDecoration: 'starlight-crown' }),
    });
    assert.equal(rLocked.status, 403);

    // 150 Puan ile aç -> 200, bakiye 50
    const rUnlock = await fetch(base + '/api/shop/unlock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ck },
      body: JSON.stringify({ itemType: 'avatarDecoration', itemId: 'starlight-crown' }),
    });
    assert.equal(rUnlock.status, 200);
    const dUnlock = await rUnlock.json();
    assert.equal(dUnlock.balance, 50);
    assert.ok(dUnlock.unlockedKeys.includes('avatarDecoration:starlight-crown'));

    // Artık açılan öğeyi kaydedebilmeli -> 200
    const rSaveOk = await fetch(base + '/api/profile/customization', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ck },
      body: JSON.stringify({ avatarDecoration: 'starlight-crown' }),
    });
    assert.equal(rSaveOk.status, 200);

    // Yetersiz bakiye (50 < 250) -> 400
    const rPoor = await fetch(base + '/api/shop/unlock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ck },
      body: JSON.stringify({ itemType: 'profileEffect', itemId: 'meteor-shower' }),
    });
    assert.equal(rPoor.status, 400);
  } finally {
    Object.assign(users, {
      findUserById: orig.findUserById,
      findUserByUsername: orig.findUserByUsername,
      updateProfileCustomization: orig.updateProfileCustomization,
    });
    Object.assign(pointsLib, {
      getUserPointsSummary: orig.getUserPointsSummary,
      getUnlockedKeys: orig.getUnlockedKeys,
      unlockShopItem: orig.unlockShopItem,
    });
    server.close();
  }
});

// ==================== 3. Özel Topluluk Emojileri (:shortcode:) ====================
test('3. Özel Topluluk Emojileri: doğrulama, richtext XSS güvenliği, tepki + admin CRUD', async () => {
  assert.equal(customEmojis.validateShortcode('croshy_gg').ok, true);
  assert.equal(customEmojis.validateShortcode('a').ok, false);
  assert.equal(customEmojis.validateShortcode('bad-name!').ok, false);
  assert.equal(customEmojis.validateEmojiUrl('https://res.cloudinary.com/c/image/upload/v1/e.png', { cloudName: 'c' }).ok, true);
  assert.equal(customEmojis.validateEmojiUrl('https://evil.com/x.png', { cloudName: 'c' }).ok, false);

  customEmojis.setCacheForTests([
    { id: 1, shortcode: 'croshy', imageUrl: 'https://res.cloudinary.com/c/image/upload/v1/croshy.webp' },
  ]);

  const html = richtext.renderRich('Selam :croshy: <script>alert(1)</script> :bilinmeyen:');
  assert.ok(html.includes('<img class="custom-emoji" src="https://res.cloudinary.com/c/image/upload/v1/croshy.webp"'));
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(html.includes(':bilinmeyen:'));

  // HTTP: GET /api/emojis, POST /api/memory/:id/react ile özel emoji, Admin ekle/sil
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;

  const orig = {
    listEmojis: customEmojis.listEmojis,
    addEmoji: customEmojis.addEmoji,
    deleteEmoji: customEmojis.deleteEmoji,
    findUserById: users.findUserById,
    findUserByUsername: users.findUserByUsername,
    findByUsernameAdm: admins.findByUsername,
    findByIdAdm: admins.findById,
    touchLogin: admins.touchLogin,
    findByAdmin: identityLinks.findByAdmin,
    getItemById: db.getItemById,
    toggleReaction: social.toggleReaction,
    reactionSummary: social.reactionSummary,
  };

  try {
    const pw = 'TestPass123!';
    const pwHash = core.hashPassword(pw);
    const me = { id: 'u-em-1', username: 'emojici', passwordHash: pwHash, banned: false, badges: ['member'], badgeExpiry: {}, profileCustomization: {} };
    const adm = { id: 'a-em-1', username: 'superem', role: 'superadmin', passwordHash: pwHash, totpEnabled: false, disabled: false };
    const store = [{ id: 1, shortcode: 'croshy', imageUrl: 'https://res.cloudinary.com/c/image/upload/v1/croshy.webp' }];

    customEmojis.setCacheForTests(store);
    customEmojis.listEmojis = async () => store;
    customEmojis.addEmoji = async ({ shortcode, imageUrl }) => {
      const sc = customEmojis.validateShortcode(shortcode);
      if (!sc.ok) return { ok: false, status: 400, error: sc.error };
      const ur = customEmojis.validateEmojiUrl(imageUrl, { cloudName: 'c' });
      if (!ur.ok) return { ok: false, status: 400, error: ur.error };
      const em = { id: 2, shortcode: sc.shortcode, imageUrl: ur.imageUrl, publicId: '' };
      store.push(em);
      customEmojis.setCacheForTests(store);
      return { ok: true, emoji: em };
    };
    customEmojis.deleteEmoji = async (id) => ({ ok: true, deleted: { id: Number(id), shortcode: 'test_em', publicId: '' } });

    users.findUserById = async (id) => (id === 'u-em-1' ? me : null);
    users.findUserByUsername = async (n) => (String(n).toLowerCase() === 'emojici' ? me : null);
    admins.findByUsername = async (n) => (String(n).toLowerCase() === 'superem' ? adm : null);
    admins.findById = async (id) => (id === 'a-em-1' ? adm : null);
    admins.touchLogin = async () => {};
    identityLinks.findByAdmin = async () => null;
    db.getItemById = async (id) =>
      id === 'm-em-1' ? { id: 'm-em-1', status: 'approved', userId: 'u-other', url: 'https://res.cloudinary.com/c/image/upload/v1/a.jpg', type: 'image' } : null;
    social.toggleReaction = async () => ({ active: true });
    social.reactionSummary = async () => ({ counts: { ':croshy:': 1 }, mine: [':croshy:'] });
    snapshotMod.invalidateSnapshot();

    // Herkese açık /api/emojis
    const rList = await fetch(base + '/api/emojis');
    assert.equal(rList.status, 200);
    const dList = await rList.json();
    assert.equal(dList.emojis[0].shortcode, 'croshy');

    // Özel emoji ile tepki verme
    const ckUser = await loginAsUser(base, 'emojici', pw);
    const rReactOk = await fetch(base + '/api/memory/m-em-1/react', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ckUser },
      body: JSON.stringify({ emoji: ':croshy:' }),
    });
    assert.equal(rReactOk.status, 200);
    const dReact = await rReactOk.json();
    assert.equal(dReact.summary.counts[':croshy:'], 1);

    // Tanımsız özel emoji -> 400
    const rReactBad = await fetch(base + '/api/memory/m-em-1/react', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ckUser },
      body: JSON.stringify({ emoji: ':olmayan:' }),
    });
    assert.equal(rReactBad.status, 400);

    // Admin özel emoji ekle / sil
    const ckAdm = await loginAsAdmin(base, 'superem', pw);
    const rAdd = await fetch(base + '/api/admin/emojis', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ckAdm },
      body: JSON.stringify({ shortcode: 'hype_gg', imageUrl: 'https://res.cloudinary.com/c/image/upload/v1/hype.gif' }),
    });
    assert.equal(rAdd.status, 200);
    const rDel = await fetch(base + '/api/admin/emojis/2/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ckAdm },
      body: '{}',
    });
    assert.equal(rDel.status, 200);
  } finally {
    Object.assign(customEmojis, {
      listEmojis: orig.listEmojis,
      addEmoji: orig.addEmoji,
      deleteEmoji: orig.deleteEmoji,
    });
    Object.assign(users, { findUserById: orig.findUserById, findUserByUsername: orig.findUserByUsername });
    Object.assign(admins, { findByUsername: orig.findByUsernameAdm, findById: orig.findByIdAdm, touchLogin: orig.touchLogin });
    identityLinks.findByAdmin = orig.findByAdmin;
    db.getItemById = orig.getItemById;
    social.toggleReaction = orig.toggleReaction;
    social.reactionSummary = orig.reactionSummary;
    customEmojis.setCacheForTests([]);
    server.close();
  }
});

// ==================== 4. Yorumlarda GIF Desteği (Allowlist, Search Fallback, Comment API, EJS & JSDOM) ====================
test('4. Yorum GIF beyaz listesi, anahtarsız arama, GIF yorum gönderme ve Veri Tasarrufu JSDOM', async () => {
  // Beyaz liste doğrulaması
  assert.equal(gifsLib.sanitizeGifUrl('https://media.giphy.com/media/abc/giphy.gif').ok, true);
  assert.equal(gifsLib.sanitizeGifUrl('https://media.tenor.com/abc/tenor.gif').ok, true);
  assert.equal(gifsLib.sanitizeGifUrl('https://res.cloudinary.com/c/image/upload/v1/x.gif', { cloudName: 'c' }).ok, true);
  assert.equal(gifsLib.sanitizeGifUrl('http://media.giphy.com/media/abc/giphy.gif').ok, false);
  assert.equal(gifsLib.sanitizeGifUrl('https://evil.example/a.gif').ok, false);
  assert.equal(gifsLib.sanitizeGifUrl('javascript:alert(1)').ok, false);
  assert.equal(gifsLib.sanitizeGifUrl('https://media.giphy.com/a"><script>').ok, false);

  // Anahtarsız yerleşik arama
  const built = await gifsLib.searchGifs('alkış', { env: {} });
  assert.equal(built.source, 'builtin');
  assert.ok(built.gifs.length >= 1);

  // HTTP: GET /api/gifs/search ve POST /api/memory/:id/comments (yalnızca GIF)
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;

  const orig = {
    findUserById: users.findUserById,
    findUserByUsername: users.findUserByUsername,
    getItemById: db.getItemById,
    addComment: social.addComment,
  };

  try {
    const pw = 'TestPass123!';
    const me = { id: 'u-gif-1', username: 'gifci', passwordHash: core.hashPassword(pw), banned: false, badges: ['member'], badgeExpiry: {}, profileCustomization: {} };
    users.findUserById = async (id) => (id === 'u-gif-1' ? me : null);
    users.findUserByUsername = async (n) => (String(n).toLowerCase() === 'gifci' ? me : null);
    db.getItemById = async (id) =>
      id === 'm-gif-1' ? { id: 'm-gif-1', status: 'approved', userId: 'u-other', url: 'https://res.cloudinary.com/c/image/upload/v1/a.jpg', type: 'image' } : null;
    social.addComment = async ({ itemId, userId, body, parentId, audioUrl, audioDurationSec, gifUrl }) => ({
      id: 901,
      itemId,
      userId,
      body,
      parentId,
      audioUrl,
      audioDurationSec,
      gifUrl,
      createdAt: Date.now(),
    });

    const rSearch = await fetch(base + '/api/gifs/search?q=kalp');
    assert.equal(rSearch.status, 200);
    const dSearch = await rSearch.json();
    assert.equal(dSearch.ok, true);
    assert.ok(dSearch.gifs.length >= 1);

    const ck = await loginAsUser(base, 'gifci', pw);

    // Kötü GIF URL -> 400
    const rBad = await fetch(base + '/api/memory/m-gif-1/comments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ck },
      body: JSON.stringify({ body: '', gifUrl: 'https://evil.com/hack.gif' }),
    });
    assert.equal(rBad.status, 400);

    // Yalnızca geçerli GIF ile yorum -> 200
    const validGif = 'https://media.giphy.com/media/l4q8cJzGdR9J8w3hS/giphy.gif';
    const rGood = await fetch(base + '/api/memory/m-gif-1/comments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ck },
      body: JSON.stringify({ body: '', gifUrl: validGif }),
    });
    assert.equal(rGood.status, 200);
    const dGood = await rGood.json();
    assert.equal(dGood.comment.gifUrl, validGif);

    // views/partials/comment.ejs GIF render testi
    const rendered = ejs.render(read('views/partials/comment.ejs'), {
      c: {
        id: 901,
        username: 'gifci',
        nameHtml: 'gifci',
        body: '',
        bodyHtml: '',
        gifUrl: validGif,
        createdAt: Date.now(),
        likes: 0,
        likedByMe: false,
        replies: [],
      },
      isReply: false,
      loggedIn: true,
      canInteract: true,
    });
    assert.ok(rendered.includes('comment-gif-wrap'));
    assert.ok(rendered.includes(validGif));

    // JSDOM: public/js/gif-picker.js Veri Tasarrufu modu tıklayınca yükle
    const dom = new JSDOM('<!doctype html><html><body><div id="host"></div></body></html>', { runScripts: 'outside-only' });
    dom.window.CroshyDataSaver = { isOn: () => true };
    dom.window.eval(read('public/js/gif-picker.js'));
    const card = dom.window.CroshyGifPicker.buildCommentGifEl(validGif);
    assert.ok(card.querySelector('.comment-gif-saver'), 'Veri Tasarrufu açıkken tıklayınca yükle butonu görünmeli');
    assert.equal(card.querySelector('img'), null);
    card.querySelector('.comment-gif-saver').click();
    assert.ok(card.querySelector('img.comment-gif-img'), 'Tıklandıktan sonra GIF görseli yüklenmeli');
  } finally {
    users.findUserById = orig.findUserById;
    users.findUserByUsername = orig.findUserByUsername;
    db.getItemById = orig.getItemById;
    social.addComment = orig.addComment;
    server.close();
  }
});

// ==================== 5. Arayüz & Kontrat Bütünlüğü ====================
test('5. Profil 4 akordeon, Admin emoji bölümü, :autocomplete ve reaction-picker topluluk sekmesi', () => {
  const profileEjs = read('views/profile.ejs');
  const accCount = (profileEjs.match(/<details class="acc"/g) || []).length;
  assert.equal(accCount, 4, 'views/profile.ejs 4 akordeon yapısını korumalı');
  assert.ok(profileEjs.includes('pointsHistoryModal'));
  assert.ok(profileEjs.includes('studioShopUnlockBar'));
  assert.ok(profileEjs.includes('shopDecorations'));

  const adminEjs = read('views/admin.ejs');
  assert.ok(adminEjs.includes('customEmojiForm') && adminEjs.includes('adminEmojiGrid'));

  const adminTabs = read('public/js/admin-tabs.js');
  assert.ok(adminTabs.includes('emoji'));

  // JSDOM: mention-autocomplete ":" token algılama
  const dom = new JSDOM('<!doctype html><html><body><textarea id="commentBody"></textarea></body></html>', { runScripts: 'outside-only' });
  dom.window.eval(read('public/js/mention-autocomplete.js'));
  const ta = dom.window.document.getElementById('commentBody');
  ta.value = 'Harika :cro';
  ta.selectionStart = ta.selectionEnd = ta.value.length;
  const tok = dom.window.CroshyMention.tokenAt(ta);
  assert.deepEqual({ ...tok }, { type: ':', query: 'cro', start: 7 });

  // reaction-picker.js topluluk emojileri sekmesi
  const rp = read('public/js/reaction-picker.js');
  assert.ok(rp.includes('Topluluk Emojileri') && rp.includes('renderTokenEl') && rp.includes('loadCustomEmojis'));
});
