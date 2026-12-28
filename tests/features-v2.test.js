require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const ejs = require('ejs');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const { sanitizeSocialLinks, sanitizeFavoriteSong } = require('../src/lib/profileExtras');

// ===================== 0. Migration & Şema Doğrulaması =====================
test('014, 015, 016 migration dosyaları ve supabase-schema.sql eksiksiz', () => {
  const m14 = fs.readFileSync(path.join(root, 'migrations', '014_collab_insights_comments.sql'), 'utf8');
  const m15 = fs.readFileSync(path.join(root, 'migrations', '015_stories.sql'), 'utf8');
  const m16 = fs.readFileSync(path.join(root, 'migrations', '016_profile_socials_song.sql'), 'utf8');
  const schema = fs.readFileSync(path.join(root, 'supabase-schema.sql'), 'utf8');

  for (const col of ['collaborator_id', 'collab_status', 'comments_disabled', 'share_count']) {
    assert.ok(m14.includes(col), '014 eksik: ' + col);
    assert.ok(schema.includes(col), 'supabase-schema.sql eksik: ' + col);
  }
  for (const tbl of ['create table if not exists stories', 'create table if not exists story_views', 'expires_at']) {
    assert.ok(m15.toLowerCase().includes(tbl), '015 eksik: ' + tbl);
    assert.ok(schema.toLowerCase().includes(tbl), 'supabase-schema.sql eksik: ' + tbl);
  }
  for (const col of ['social_links', 'favorite_song']) {
    assert.ok(m16.includes(col), '016 eksik: ' + col);
    assert.ok(schema.includes(col), 'supabase-schema.sql eksik: ' + col);
  }
});

// ===================== 1. Anı Sayfası Sadeleştirme & CSS Video Fit =====================
test('Item 1: memory.ejs Instagram tarzı tek satır aksiyon barı ve ••• menüsünü render eder', async () => {
  const baseLocals = {
    ogTitle: 't',
    ogDescription: 'd',
    ogImage: '',
    pageUrl: 'http://localhost/m/m1',
    item: {
      id: 'm1',
      url: 'https://res.cloudinary.com/c/image/upload/1.jpg',
      type: 'image',
      caption: 'Harika gün',
      status: 'approved',
      createdAt: Date.now(),
    },
    owner: { username: 'ali', avatarUrl: null },
    ownerNameHtml: 'ali',
    likeTotal: 12,
    likedByMe: true,
    reactions: { counts: { '🔥': 3 }, mine: ['🔥'] },
    comments: [],
    commentTotal: 0,
    loggedIn: true,
    isOwner: true,
    canInteract: true,
    canViewInsights: true,
    canToggleComments: true,
    commentsDisabled: false,
    renderRich: (s) => s,
    cloudImg: (u) => u,
    videoPoster: (u) => u,
    tags: ['yaz'],
    neighbors: { prev: null, next: null },
    relatedMemories: [],
  };

  const ownerHtml = await ejs.renderFile(path.join(root, 'views', 'memory.ejs'), baseLocals);
  // Kaldırılan butonlar yok
  assert.ok(!ownerHtml.includes('id="zoomMediaBtn"'), 'Büyüt butonu kaldırılmış olmalı');
  assert.ok(!ownerHtml.includes('Rastgele Anı'), 'Rastgele Anı kaldırılmış olmalı');
  assert.ok(!ownerHtml.includes('Tüm Anılar'), 'Alttaki Tüm Anılar butonu kaldırılmış olmalı');
  // Yeni tek satır aksiyon barı + ••• menüsü
  assert.ok(ownerHtml.includes('memory-actions-bar'));
  assert.ok(ownerHtml.includes('memory-like-wrap') && ownerHtml.includes('heart-svg'));
  assert.ok(ownerHtml.includes('id="shareBtn"') && ownerHtml.includes('actions-divider'));
  assert.ok(ownerHtml.includes('id="reactOpen"') && ownerHtml.includes('title="Tepki ver"'));
  assert.ok(ownerHtml.includes('id="memoryMoreBtn"') && ownerHtml.includes('id="memoryMoreMenu"'));
  assert.ok(ownerHtml.includes('id="storyCardBtn"') && ownerHtml.includes('id="saveBtn"'));
  assert.ok(ownerHtml.includes('id="pinProfileBtn"') && ownerHtml.includes('id="editMemoryBtn"'));
  assert.ok(ownerHtml.includes('id="toggleCommentsBtn"') && ownerHtml.includes('id="insightsBtn"'));
  assert.ok(!ownerHtml.includes('id="reportBtn"'), 'sahibi kendini şikayet etmemeli');

  // Başka girişli kullanıcı için Şikayet Et menüde görünür, Düzenle/İstatistikler gizli
  const viewerHtml = await ejs.renderFile(path.join(root, 'views', 'memory.ejs'), {
    ...baseLocals,
    isOwner: false,
    canViewInsights: false,
    canToggleComments: false,
    collaborator: { id: 'u2', username: 'ayse', avatarUrl: null },
    collaboratorNameHtml: 'ayse',
    isPendingCollab: true,
  });
  assert.ok(viewerHtml.includes('id="reportBtn"'));
  assert.ok(!viewerHtml.includes('id="editMemoryBtn"'));
  assert.ok(!viewerHtml.includes('id="insightsBtn"'));
  assert.ok(viewerHtml.includes('id="collabInviteBanner"') && viewerHtml.includes('id="collabAcceptBtn"'));
  assert.ok(viewerHtml.includes('memory-owner-avatars') && viewerHtml.includes('>ve<'));
});

test('Item 2: ana sayfa video önizleme sığma (cover + overflow hidden) ve fullscreen (contain) CSS kuralları', () => {
  const css = fs.readFileSync(path.join(root, 'public', 'css', 'style.css'), 'utf8');
  assert.ok(css.includes('.memory-media img { cursor: zoom-in; }'));
  assert.ok(css.includes('.memory-card > .video-wrap') && css.includes('height: 100%'));
  assert.ok(css.includes('object-fit: cover') && css.includes('object-position: center'));
  assert.ok(css.includes('.memory-card video:fullscreen') && css.includes('object-fit: contain !important'));

  const mainJs = fs.readFileSync(path.join(root, 'public', 'js', 'main.js'), 'utf8');
  assert.ok(mainJs.includes('videoPosterUrl') && mainJs.includes('card-avatars-collab'));
});

// ===================== 6. Profil Sosyal Bağlantıları & Favori Şarkı (Birim + EJS) =====================
test('Item 6: sanitizeSocialLinks geçerli hesapları normalize eder, XSS ve sahte alan adlarını reddeder', () => {
  const ok = sanitizeSocialLinks({
    discord: '@CroShy_TR',
    twitch: 'https://www.twitch.tv/croshyy/',
    kick: 'kick.com/croshy',
    instagram: 'https://instagram.com/croshymc?igsh=123',
  });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.socialLinks, {
    discord: 'croshy_tr',
    twitch: 'croshyy',
    kick: 'croshy',
    instagram: 'croshymc',
  });

  const legacyDiscord = sanitizeSocialLinks({ discord: 'Ali#1907' });
  assert.equal(legacyDiscord.ok, true);
  assert.equal(legacyDiscord.socialLinks.discord, 'Ali#1907');

  assert.equal(sanitizeSocialLinks({ discord: '<script>alert(1)</script>' }).ok, false);
  assert.equal(sanitizeSocialLinks({ twitch: 'javascript:alert(1)' }).ok, false);
  assert.equal(sanitizeSocialLinks({ twitch: 'https://evil.com/croshy' }).ok, false);
  assert.equal(sanitizeSocialLinks({ kick: 'https://twitch.tv/croshy' }).ok, false);
  assert.equal(sanitizeSocialLinks({ instagram: 'https://instagram.com/reel' }).ok, false);
  assert.equal(sanitizeSocialLinks({ instagram: 'bad..name' }).ok, false);
});

test('Item 6: sanitizeFavoriteSong Spotify ve YouTube URL\'lerini sıkı doğrular', () => {
  const sp = sanitizeFavoriteSong({
    url: 'https://open.spotify.com/intl-tr/track/4cOdK2wGLETKBW3PvgPWqT?si=abc',
    title: 'Rick <Roll>',
  });
  assert.equal(sp.ok, true);
  assert.equal(sp.favoriteSong.provider, 'spotify');
  assert.equal(sp.favoriteSong.id, '4cOdK2wGLETKBW3PvgPWqT');
  assert.equal(sp.favoriteSong.url, 'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT');
  assert.ok(sp.favoriteSong.embedUrl.startsWith('https://open.spotify.com/embed/track/'));
  assert.equal(sp.favoriteSong.title, 'Rick Roll');

  const yt1 = sanitizeFavoriteSong({ url: 'https://youtu.be/dQw4w9WgXcQ?t=42' });
  assert.equal(yt1.ok, true);
  assert.equal(yt1.favoriteSong.provider, 'youtube');
  assert.equal(yt1.favoriteSong.id, 'dQw4w9WgXcQ');
  assert.equal(yt1.favoriteSong.thumbUrl, 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');

  const yt2 = sanitizeFavoriteSong({ url: 'https://www.youtube.com/shorts/dQw4w9WgXcQ' });
  assert.equal(yt2.ok, true);
  assert.equal(yt2.favoriteSong.id, 'dQw4w9WgXcQ');

  const empty = sanitizeFavoriteSong({ url: '   ' });
  assert.equal(empty.ok, true);
  assert.equal(empty.favoriteSong, null);

  assert.equal(sanitizeFavoriteSong({ url: 'javascript:alert(1)' }).ok, false);
  assert.equal(sanitizeFavoriteSong({ url: 'https://evil.com/track/4cOdK2wGLETKBW3PvgPWqT' }).ok, false);
  assert.equal(sanitizeFavoriteSong({ url: 'https://open.spotify.com/track/short' }).ok, false);
  assert.equal(sanitizeFavoriteSong({ url: 'https://youtube.com/watch?v=short' }).ok, false);
});

test('Item 6: public-profile.ejs sosyal rozetleri, favori şarkı kartını ve ortak anı etiketini güvenli render eder', async () => {
  const html = await ejs.renderFile(path.join(root, 'views', 'public-profile.ejs'), {
    profileUsername: 'ayse',
    avatarUrl: null,
    nameStyle: null,
    bio: 'Merhaba',
    socialLinks: { discord: 'ayse_dc', twitch: 'aysetv', kick: 'aysekick', instagram: 'ayseig' },
    favoriteSong: {
      provider: 'spotify',
      kind: 'track',
      id: '4cOdK2wGLETKBW3PvgPWqT',
      url: 'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT',
      embedUrl: 'https://open.spotify.com/embed/track/4cOdK2wGLETKBW3PvgPWqT?utm_source=generator&theme=0',
      title: 'Güzel Parça',
    },
    badges: ['member'],
    BADGE_INFO: { member: { icon: '🌱', label: 'Üye', className: 'b-member' } },
    BADGE_ORDER: ['member'],
    createdAt: Date.now(),
    approvedCount: 1,
    totalLikes: 5,
    profileLevel: null,
    items: [{ id: 'm1', url: 'https://res.cloudinary.com/c/image/upload/1.jpg', type: 'image', caption: 'Ortak anı', likes: 5, isCollab: true }],
    pinned: null,
    isOwnProfile: false,
    loggedIn: false,
    isBlocked: false,
    renderName: (n) => n,
  });
  assert.ok(html.includes('data-copy-discord="ayse_dc"'));
  assert.ok(html.includes('https://www.twitch.tv/aysetv'));
  assert.ok(html.includes('https://kick.com/aysekick'));
  assert.ok(html.includes('https://www.instagram.com/ayseig/'));
  assert.ok(html.includes('id="favSongCard"') && html.includes('Güzel Parça'));
  assert.ok(html.includes('public-item-collab') && html.includes('Ortak'));
});

// ===================== 7. Anlık Arama İstemci Mount Koruması (JSDOM) =====================
test('Item 7: instant-search.js header.site içine nav-cluster\'a dokunmadan yerleşir ve ok tuşlarıyla çalışır', async () => {
  const src = fs.readFileSync(path.join(root, 'public', 'js', 'instant-search.js'), 'utf8');
  assert.ok(src.includes('250') && !/\balert\s*\(/.test(src));

  const dom = new JSDOM(
    '<!doctype html><html><body><header class="site"><a class="brand" href="/">CroShy</a><nav class="site-nav"><div class="nav-cluster"><a href="/a">1</a><a href="/b">2</a><a href="/c">3</a></div></nav></header></body></html>',
    { url: 'http://localhost/', runScripts: 'dangerously' }
  );
  const { window } = dom;
  let fetchedUrl = null;
  window.fetch = async (u) => {
    fetchedUrl = String(u);
    return {
      ok: true,
      json: async () => ({
        q: 'deniz',
        users: [{ username: 'denizci', avatarUrl: null, count: 2 }],
        tags: [{ tag: 'deniz', count: 4 }],
        items: [{ id: 'm1', type: 'image', thumbUrl: 'https://res.cloudinary.com/c/image/upload/1.jpg', uploaderName: 'denizci', caption: 'Sahil günü', likes: 8 }],
      }),
    };
  };

  try {
    window.eval(src);
    if (window.document.readyState === 'loading') {
      await new Promise((r) => window.document.addEventListener('DOMContentLoaded', r, { once: true }));
    }

    const searchBox = window.document.getElementById('instantSearch');
    assert.ok(searchBox, 'instantSearch mount edilmiş olmalı');
    assert.equal(window.document.querySelector('.nav-cluster').children.length, 3, 'nav-cluster çocuk sayısı değişmemeli');

    const input = window.document.getElementById('instantSearchInput');
    input.value = 'deniz';
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 310));

    assert.equal(fetchedUrl, '/api/search/instant?q=deniz');
    const pop = window.document.getElementById('instantSearchPop');
    assert.equal(pop.hidden, false);
    const opts = pop.querySelectorAll('.is-item');
    assert.equal(opts.length, 4, '1 kullanıcı + 1 etiket + 1 anı + 1 tüm sonuçlar bağlantısı');

    input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    assert.ok(opts[0].classList.contains('is-active'));
    input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    assert.equal(pop.hidden, true);
  } finally {
    window.close();
  }
});

// ===================== HTTP Rota Entegrasyon Testleri (Items 1, 3, 4, 5, 6, 7) =====================
const core = require('../src/core');
const db = require('../db');
const users = require('../users');
const likes = require('../likes');
const social = require('../social');
const viewsStore = require('../views_store');
const collections = require('../collections');
const blocks = require('../blocks');
const stories = require('../stories');
const awards = require('../awards');
const notifications = require('../notifications');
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

const sidOf = (r) =>
  (r.headers.getSetCookie ? r.headers.getSetCookie() : [r.headers.get('set-cookie')])
    .filter(Boolean)
    .map((c) => c.split(';')[0])
    .find((c) => c.startsWith('croshy.sid=')) || '';

async function loginAs(username, password) {
  const r = await fetch(base + '/login', {
    method: 'POST',
    redirect: 'manual',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ username, password }),
  });
  return sidOf(r);
}

test('HTTP Entegrasyon: Collab, Edit, Yorum Kapatma, Insights, Stories (Herkese Açık), Profil Sosyal & Instant Search', async () => {
  const pw = 'TestPass123!';
  const pwHash = core.hashPassword(pw);

  const userMap = {
    u1: { id: 'u1', username: 'ali', passwordHash: pwHash, banned: false, badges: ['member'], badgeExpiry: {}, bio: '', avatarUrl: null, socialLinks: {}, favoriteSong: null, createdAt: 1000 },
    u2: { id: 'u2', username: 'ayse', passwordHash: pwHash, banned: false, badges: ['member'], badgeExpiry: {}, bio: '', avatarUrl: null, socialLinks: {}, favoriteSong: null, createdAt: 1000 },
    u3: { id: 'u3', username: 'veli', passwordHash: pwHash, banned: false, badges: ['member'], badgeExpiry: {}, bio: '', avatarUrl: null, socialLinks: {}, favoriteSong: null, createdAt: 1000 },
  };
  const byName = { ali: userMap.u1, ayse: userMap.u2, veli: userMap.u3 };

  const itemState = {
    id: 'mem-1',
    url: 'https://res.cloudinary.com/c/image/upload/m1.jpg',
    publicId: 'm1',
    type: 'image',
    mediaItems: [{ url: 'https://res.cloudinary.com/c/image/upload/m1.jpg', type: 'image' }],
    uploaderName: 'ali',
    userId: 'u1',
    collaboratorId: 'u2',
    collabStatus: 'pending',
    commentsDisabled: false,
    shareCount: 3,
    caption: 'İlk açıklama #deniz',
    tags: ['deniz'],
    status: 'approved',
    createdAt: Date.now() - 5000,
  };

  const extraItems = [
    itemState,
    { id: 'mem-2', url: 'https://res.cloudinary.com/c/image/upload/m2.jpg', type: 'image', uploaderName: 'ayse', userId: 'u2', caption: 'Deniz kenarı gün batımı', tags: ['deniz', 'yaz'], status: 'approved', createdAt: Date.now() - 4000 },
    { id: 'mem-3', url: 'https://res.cloudinary.com/c/video/upload/m3.mp4', type: 'video', uploaderName: 'veli', userId: 'u3', caption: 'Deniz videosu', tags: ['deniz', 'video'], status: 'approved', createdAt: Date.now() - 3000 },
    { id: 'mem-4', url: 'https://res.cloudinary.com/c/image/upload/m4.jpg', type: 'image', uploaderName: 'ali', userId: 'u1', caption: 'Deniz manzarası 4', tags: ['deniz'], status: 'approved', createdAt: Date.now() - 2000 },
    { id: 'mem-5', url: 'https://res.cloudinary.com/c/image/upload/m5.jpg', type: 'image', uploaderName: 'ayse', userId: 'u2', caption: 'Deniz manzarası 5', tags: ['deniz'], status: 'approved', createdAt: Date.now() - 1000 },
  ];

  // Mocklar
  users.findUserById = async (id) => userMap[id] || null;
  users.findUserByUsername = async (n) => byName[String(n || '').toLowerCase()] || null;
  users.getUsersByIds = async (ids) => {
    const out = {};
    for (const id of ids) if (userMap[id]) out[id] = userMap[id];
    return out;
  };
  users.getAllAvatars = async () => ({});
  users.getNameChangeInfo = async () => ({ used: 0, remaining: 2, nextAt: null });
  users.updateProfileExtras = async (uid, { socialLinks, favoriteSong }) => {
    userMap[uid].socialLinks = socialLinks;
    userMap[uid].favoriteSong = favoriteSong;
  };
  awards.getRewardExpiry = async () => null;
  notifications.create = async () => {};

  db.getApprovedItems = async () => extraItems;
  db.getItemsByUserOrCollab = async (uid) => extraItems.filter((i) => i.userId === uid || (i.collaboratorId === uid && i.collabStatus === 'accepted'));
  db.getItemById = async (id) => extraItems.find((i) => i.id === id) || null;
  db.updateMemoryDetails = async (id, uid, { caption, tags }) => {
    if (id !== 'mem-1' || itemState.userId !== uid) return null;
    itemState.caption = caption;
    itemState.tags = tags;
    return itemState;
  };
  db.setCommentsDisabled = async (id, disabled) => {
    if (id !== 'mem-1') return null;
    itemState.commentsDisabled = !!disabled;
    return itemState;
  };
  db.respondCollab = async (id, uid, accept) => {
    if (id !== 'mem-1' || itemState.collaboratorId !== uid) return null;
    itemState.collabStatus = accept ? 'accepted' : 'declined';
    return itemState;
  };
  db.incrementShareCount = async (id) => {
    if (id !== 'mem-1') return 0;
    itemState.shareCount += 1;
    return itemState.shareCount;
  };

  likes.getAllCounts = async () => ({ 'mem-1': 11, 'mem-2': 7, 'mem-3': 4, 'mem-4': 2, 'mem-5': 1 });
  likes.countLikes = async () => 11;
  likes.listLikedItemsForIp = async () => [];
  social.commentCountsAll = async () => ({ 'mem-1': 4 });
  social.reactionCountsAll = async () => ({});
  social.countCommentsForItem = async () => 4;
  social.countReactionsForItem = async () => 6;
  viewsStore.getSeenSetForIp = async () => new Set();
  viewsStore.markSeen = async () => {};
  viewsStore.countUniqueViews = async () => 42;
  collections.countSavesForItem = async () => 5;

  const blockedByAli = new Set(['u3']);
  blocks.getBlockedIds = async (uid) => (uid === 'u1' ? new Set(blockedByAli) : new Set());
  blocks.isBlocked = async (a, b) => a === 'u1' && blockedByAli.has(b);

  // Stories bellek deposu mock
  const storyStore = [];
  const storyViewMap = new Map();
  stories.listActive = async () => storyStore.filter((s) => s.expiresAt > Date.now());
  stories.getById = async (id) => storyStore.find((s) => s.id === id) || null;
  stories.countActiveForUser = async (uid) => storyStore.filter((s) => s.userId === uid && s.expiresAt > Date.now()).length;
  stories.create = async (s) => {
    storyStore.push(s);
    return s;
  };
  stories.remove = async (id) => {
    const idx = storyStore.findIndex((s) => s.id === id);
    if (idx >= 0) storyStore.splice(idx, 1);
  };
  stories.markViewed = async (sid, uid) => {
    const list = storyViewMap.get(sid) || [];
    if (!list.some((x) => x.viewerId === uid)) list.push({ viewerId: uid, viewedAt: Date.now() });
    storyViewMap.set(sid, list);
  };
  stories.getViewedSet = async (uid) => {
    const out = new Set();
    for (const [sid, arr] of storyViewMap.entries()) {
      if (arr.some((x) => x.viewerId === uid)) out.add(sid);
    }
    return out;
  };
  stories.listViewers = async (sid) => storyViewMap.get(sid) || [];
  snapshotMod.invalidateSnapshot();

  const ckAli = await loginAs('ali', pw);
  const ckAyse = await loginAs('ayse', pw);
  const ckVeli = await loginAs('veli', pw);
  assert.ok(ckAli && ckAyse && ckVeli, '3 kullanıcı giriş yapabilmeli');

  // --- Item 5: Share Track & Insights ---
  assert.equal((await fetch(base + '/api/memory/mem-1/insights')).status, 401);
  assert.equal((await fetch(base + '/api/memory/mem-1/insights', { headers: { Cookie: ckVeli } })).status, 403);

  const trRes = await fetch(base + '/api/memory/mem-1/share-track', { method: 'POST' });
  assert.equal(trRes.status, 200);
  assert.equal((await trRes.json()).shares, 4);

  const insRes = await fetch(base + '/api/memory/mem-1/insights', { headers: { Cookie: ckAli } });
  assert.equal(insRes.status, 200);
  assert.deepEqual(await insRes.json(), { ok: true, views: 42, likes: 11, comments: 4, reactions: 6, saves: 5, shares: 4 });

  // --- Item 1: Edit & Yorum Kapatma ---
  assert.equal((await fetch(base + '/api/memory/mem-1/edit', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: ckVeli }, body: JSON.stringify({ caption: 'hack', tags: ['a'] }) })).status, 403);
  const editOk = await fetch(base + '/api/memory/mem-1/edit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: ckAli },
    body: JSON.stringify({ caption: 'Güncel açıklama', tags: ['deniz', 'yaz'] }),
  });
  assert.equal(editOk.status, 200);
  assert.equal((await editOk.json()).caption, 'Güncel açıklama');

  const togOn = await fetch(base + '/api/memory/mem-1/comments-toggle', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: ckAli },
    body: JSON.stringify({ disabled: true }),
  });
  assert.equal(togOn.status, 200);
  assert.equal((await togOn.json()).commentsDisabled, true);

  // Yorumlar kapalıyken yorum yazma 403 döner
  const blockedComment = await fetch(base + '/api/memory/mem-1/comments', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: ckAyse },
    body: JSON.stringify({ body: 'Deneme yorum' }),
  });
  assert.equal(blockedComment.status, 403);

  // --- Item 3: Collab Davet Onayı ---
  assert.equal((await fetch(base + '/api/memory/mem-1/collab/respond', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: ckVeli }, body: JSON.stringify({ action: 'accept' }) })).status, 403);
  const colOk = await fetch(base + '/api/memory/mem-1/collab/respond', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: ckAyse },
    body: JSON.stringify({ action: 'accept' }),
  });
  assert.equal(colOk.status, 200);
  assert.equal((await colOk.json()).status, 'accepted');
  // Kabul edilen ortak artık istatistikleri de görebilir
  assert.equal((await fetch(base + '/api/memory/mem-1/insights', { headers: { Cookie: ckAyse } })).status, 200);

  // --- Item 4: 24 Saatlik Anlık / Stories (Herkese Açık) ---
  assert.equal((await fetch(base + '/api/stories', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 401);
  // Geçersiz kaynak reddedilir
  assert.equal((await fetch(base + '/api/stories', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: ckAyse },
    body: JSON.stringify({ url: 'https://evil.com/x.jpg', publicId: 'x', type: 'image' }),
  })).status, 400);
  // 45 saniyeden uzun video reddedilir
  assert.equal((await fetch(base + '/api/stories', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: ckAyse },
    body: JSON.stringify({ url: 'https://res.cloudinary.com/c/video/upload/s.mp4', publicId: 's', type: 'video', durationSec: 60 }),
  })).status, 400);
  // Normal (member) üye kısıtsız anlık paylaşabilir
  const stCreate = await fetch(base + '/api/stories', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: ckAyse },
    body: JSON.stringify({ url: 'https://res.cloudinary.com/c/image/upload/st1.jpg', publicId: 'st1', type: 'image', caption: 'Selam!' }),
  });
  assert.equal(stCreate.status, 201);
  const stBody = await stCreate.json();
  const sid = stBody.story.id;
  assert.ok(stBody.story.expiresAt > Date.now());

  // Liste: Ali izlemediği için hasUnseen=true
  const stList1 = await (await fetch(base + '/api/stories', { headers: { Cookie: ckAli } })).json();
  assert.equal(stList1.groups.length, 1);
  assert.equal(stList1.groups[0].username, 'ayse');
  assert.equal(stList1.groups[0].hasUnseen, true);

  // Ali izler -> Ayşe izleyenlerde Ali'yi görür, Veli 403 alır
  assert.equal((await fetch(base + '/api/stories/' + sid + '/view', { method: 'POST', headers: { Cookie: ckAli } })).status, 200);
  assert.equal((await fetch(base + '/api/stories/' + sid + '/views', { headers: { Cookie: ckVeli } })).status, 403);
  const viewers = await (await fetch(base + '/api/stories/' + sid + '/views', { headers: { Cookie: ckAyse } })).json();
  assert.equal(viewers.total, 1);
  assert.equal(viewers.viewers[0].username, 'ali');

  // Ali tekrar listeyi alınca hasUnseen=false
  const stList2 = await (await fetch(base + '/api/stories', { headers: { Cookie: ckAli } })).json();
  assert.equal(stList2.groups[0].hasUnseen, false);

  // Sahibi silebilir, başkası silemez
  assert.equal((await fetch(base + '/api/stories/' + sid + '/delete', { method: 'POST', headers: { Cookie: ckVeli } })).status, 403);
  assert.equal((await fetch(base + '/api/stories/' + sid + '/delete', { method: 'POST', headers: { Cookie: ckAyse } })).status, 200);

  // --- Item 6: POST /profile/update-socials ---
  const badSoc = await fetch(base + '/profile/update-socials', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: ckAli },
    body: new URLSearchParams({ favoriteSongUrl: 'https://evil.com/song' }),
  });
  assert.equal(badSoc.status, 200);
  assert.ok((await badSoc.text()).includes('Spotify veya YouTube'));

  const okSoc = await fetch(base + '/profile/update-socials', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: ckAli },
    body: new URLSearchParams({
      discord: 'ali_dc',
      twitch: 'https://twitch.tv/alitv',
      kick: 'alikick',
      instagram: '@aliig',
      favoriteSongUrl: 'https://youtu.be/dQw4w9WgXcQ',
      favoriteSongTitle: 'Favorim',
    }),
  });
  assert.equal(okSoc.status, 200);
  assert.equal(userMap.u1.socialLinks.discord, 'ali_dc');
  assert.equal(userMap.u1.favoriteSong.provider, 'youtube');
  assert.equal(userMap.u1.favoriteSong.id, 'dQw4w9WgXcQ');

  // --- Item 7: GET /api/search/instant ---
  snapshotMod.invalidateSnapshot();
  const isGuest = await (await fetch(base + '/api/search/instant?q=deniz')).json();
  assert.ok(isGuest.users.length <= 4 && isGuest.tags.length <= 4 && isGuest.items.length <= 4);
  assert.equal(isGuest.items.length, 4, 'en fazla 4 anı dönmeli');
  assert.ok(isGuest.tags.some((t) => t.tag === 'deniz'));
  assert.ok(isGuest.items.every((it) => typeof it.thumbUrl === 'string' && it.thumbUrl.length > 0));

  // Engellenen kullanıcı (u3/veli) Ali'nin anlık aramasından filtrelenir
  const isAli = await (await fetch(base + '/api/search/instant?q=deniz', { headers: { Cookie: ckAli } })).json();
  assert.ok(!isAli.items.some((it) => it.uploaderName === 'veli'), 'engellenen kullanıcının anısı çıkmamalı');

  // # öneki yalnızca etiket ve anı döner, kullanıcı dönmez
  const isHash = await (await fetch(base + '/api/search/instant?q=%23deniz')).json();
  assert.equal(isHash.users.length, 0);
  assert.ok(isHash.tags.length >= 1);
});

// ===================== v2.0 Dev Güncelleme & Hata Düzeltme Testleri =====================
test('v2.0 release: LATEST.id === 2026-12-v2.0, 6 farklı auralı slayt ve admin metni yok', () => {
  const { LATEST, AURAS } = require('../src/releases');
  assert.equal(LATEST.id, '2026-12-v2.0');
  assert.equal(LATEST.slides.length, 6);
  const auras = LATEST.slides.map((s) => s.aura);
  assert.equal(new Set(auras).size, 6, 'her slayt farklı aura kullanmalı');
  for (const a of auras) assert.ok(AURAS.includes(a));
  const serialized = JSON.stringify(LATEST);
  assert.ok(!/\badmin\b/i.test(serialized), 'Neler Yeni içinde admin metni olmamalı');
  assert.ok(!/ai\s*slop|oval\s*buton/i.test(serialized), 'Neler Yeni içinde tasarım temizlik notu olmamalı');
});

test('v2.0 memory-page.js: karusel aktif slayt senkronu, yorum sıralama ve Ctrl+Enter mevcut', () => {
  const mp = fs.readFileSync(path.join(root, 'public', 'js', 'memory-page.js'), 'utf8');
  assert.ok(mp.includes('root.dataset.current = String(current)'), 'karusel aktif slayt dataset.current güncellenmeli');
  assert.ok(mp.includes('commentSortBar') && mp.includes('sortComments'), 'yorum sıralama mevcut olmalı');
  assert.ok(mp.includes('closeReplyForms()'), 'yorumlar kapatılınca açık yanıt formları kapanmalı');
  assert.ok(mp.includes('requestSubmit'), 'Ctrl+Enter hızlı gönderim mevcut olmalı');
  assert.ok(mp.includes("getElementById('instantSearchInput')"), '/ kısayolu önce anlık arama kutusuna odaklanmalı');

  const ma = fs.readFileSync(path.join(root, 'public', 'js', 'mention-autocomplete.js'), 'utf8');
  assert.ok(ma.includes('#editMemoryCaption'), 'düzenleme modalında @/# otomatik tamamlama çalışmalı');
});

test('v2.0 lightbox.js: çift dönüşüm yok, /cdn/ korunur, video pause, lbClearTimer, swipe & 2x zoom var', () => {
  const lb = fs.readFileSync(path.join(root, 'public', 'js', 'lightbox.js'), 'utf8');
  assert.ok(lb.includes("startsWith('/cdn/')"), '/cdn/ URL dokunulmamalı');
  assert.ok(lb.includes('f_auto|q_auto'), 'zaten dönüştürülmüş Cloudinary URL tekrar dönüştürülmemeli');
  assert.ok(lb.includes('lbClearTimer') && lb.includes('playingVid.pause()'), 'kapanışta video durdurulmalı ve zamanlayıcı temizlenmeli');
  assert.ok(lb.includes('is-zoomed') && lb.includes('touchstart') && lb.includes('touchend'), '2x zoom ve touch swipe mevcut olmalı');
  assert.ok(lb.includes('lightbox-open-orig'), 'orijinali yeni sekmede aç bağlantısı olmalı');

  // lbCloudImg davranış testi
  const fn = new Function(lb + '\nreturn lbCloudImg;');
  const lbCloudImg = fn();
  assert.equal(lbCloudImg('/cdn/c/image/upload/a.jpg', 1600), '/cdn/c/image/upload/a.jpg');
  const already = 'https://res.cloudinary.com/c/image/upload/f_auto,q_auto,w_800,c_limit/a.jpg';
  assert.equal(lbCloudImg(already, 1600), already);
  const plain = 'https://res.cloudinary.com/c/image/upload/a.jpg';
  assert.equal(lbCloudImg(plain, 1600), 'https://res.cloudinary.com/c/image/upload/f_auto,q_auto,w_1600,c_limit/a.jpg');
});

test('v2.0 command-palette.js: JSDOM Ctrl+K açılır, filtreler, Escape ile kapanır ve alert() yok', async () => {
  const src = fs.readFileSync(path.join(root, 'public', 'js', 'command-palette.js'), 'utf8');
  assert.ok(!/\balert\s*\(/.test(src), 'alert() olmamalı');

  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', runScripts: 'dangerously' });
  const { window } = dom;
  window.fetch = async () => ({ ok: true, json: async () => ({ users: [], tags: [], items: [] }) });

  try {
    window.eval(src);
    window.document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
    const ov = window.document.querySelector('.cmd-palette-overlay');
    assert.ok(ov, 'Ctrl+K komut paletini açmalı');
    const inp = ov.querySelector('.cmd-palette-input');
    inp.value = 'lider';
    inp.dispatchEvent(new window.Event('input', { bubbles: true }));
    const opts = ov.querySelectorAll('.cmd-item');
    assert.ok([...opts].some((n) => n.textContent.includes('Liderlik Tablosu')));

    window.document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    assert.equal(window.document.querySelector('.cmd-palette-overlay'), null, 'Escape paleti kapatmalı');
  } finally {
    window.close();
  }
});

test('v2.0 instant-search.js: son aramalar localStorage\'dan gösterilir ve / kısayolu odaklanır', async () => {
  const src = fs.readFileSync(path.join(root, 'public', 'js', 'instant-search.js'), 'utf8');
  const dom = new JSDOM(
    '<!doctype html><html><body><header class="site"><a class="brand" href="/">CroShy</a><nav class="site-nav"><div class="nav-cluster"></div></nav></header></body></html>',
    { url: 'http://localhost/', runScripts: 'dangerously' }
  );
  const { window } = dom;
  try {
    window.localStorage.setItem('croshy_recent_searches', JSON.stringify(['yaz tatili', 'croshy']));
    window.eval(src);
    if (window.document.readyState === 'loading') {
      await new Promise((r) => window.document.addEventListener('DOMContentLoaded', r, { once: true }));
    }
    const inp = window.document.getElementById('instantSearchInput');
    window.document.dispatchEvent(new window.KeyboardEvent('keydown', { key: '/', bubbles: true }));
    assert.equal(window.document.activeElement, inp, '/ kısayolu arama kutusuna odaklanmalı');
    const pop = window.document.getElementById('instantSearchPop');
    assert.equal(pop.hidden, false);
    assert.ok(pop.textContent.includes('Son Aramalar') && pop.textContent.includes('yaz tatili'));
    const clr = pop.querySelector('.is-recent-clear');
    assert.ok(clr, 'Temizle düğmesi olmalı');
    clr.click();
    assert.equal(JSON.parse(window.localStorage.getItem('croshy_recent_searches')).length, 0);
  } finally {
    window.close();
  }
});

test('v2.0 profile.ejs: ortak anıda silme butonu yok, 🤝 Ortak rozeti ve 5 akordiyon korunur', async () => {
  const html = await ejs.renderFile(path.join(root, 'views', 'profile.ejs'), {
    userId: 'u-collab',
    username: 'ayse',
    bio: '',
    badges: ['member'],
    BADGE_INFO: { member: { icon: '🌱', label: 'Üye', className: 'b-member' } },
    BADGE_ORDER: ['member'],
    createdAt: Date.now(),
    approvedCount: 1,
    pendingCount: 0,
    totalLikes: 5,
    limits: { unlimited: false, imageBytes: 5 * 1024 * 1024, videoBytes: 25 * 1024 * 1024, videoDurationSec: 60 },
    hasCustomLimits: false,
    items: [
      { id: 'shared-1', url: 'https://res.cloudinary.com/c/image/upload/s.jpg', type: 'image', status: 'approved', likes: 5, isCollab: true, isOwnedByMe: false },
    ],
    likedItems: [],
    theme: null,
    allowedThemes: [],
    canThemes: false,
    nameChange: { remaining: 2, nextAt: null },
    recoveryUnused: 5,
    pinnedItemId: null,
    socialLinks: {},
    favoriteSong: null,
    error: null,
    success: null,
    renderName: (n) => n,
  });
  assert.ok(html.includes('profile-item-collab') && html.includes('Ortak'), 'Ortak rozeti görünmeli');
  assert.ok(!html.includes('/profile/delete/shared-1'), 'ortak anıda başkasının sahibi olduğu gönderinin silme butonu olmamalı');
  assert.ok(html.includes('/m/shared-1'), 'onaylı anıya tıklayınca /m/:id açılmalı');
  const accIds = [...html.matchAll(/<details class="acc" id="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(accIds, ['acc-sinirlar', 'acc-animlar', 'acc-gorunum', 'acc-hesap']);
  assert.ok(html.includes('data-profile-tab="drafts"') && html.includes('id="profileTabDrafts"'));
});

test('v2.0 GET /random engellenen kullanıcıları atlar ve ortak gönderide yorum/tepki bildirimi ortağa da gider', async () => {
  const pw = 'TestPass123!';
  const pwHash = core.hashPassword(pw);
  const u1 = { id: 'u-r1', username: 'bir', passwordHash: pwHash, banned: false, badges: ['member'], badgeExpiry: {}, bio: '', avatarUrl: null, socialLinks: {}, favoriteSong: null, createdAt: 1000 };
  const u2 = { id: 'u-r2', username: 'iki', passwordHash: pwHash, banned: false, badges: ['member'], badgeExpiry: {}, bio: '', avatarUrl: null, socialLinks: {}, favoriteSong: null, createdAt: 1000 };
  const u3 = { id: 'u-r3', username: 'uc', passwordHash: pwHash, banned: false, badges: ['member'], badgeExpiry: {}, bio: '', avatarUrl: null, socialLinks: {}, favoriteSong: null, createdAt: 1000 };
  const uMap = { 'u-r1': u1, 'u-r2': u2, 'u-r3': u3 };

  const sharedItem = {
    id: 'rand-ok',
    url: 'https://res.cloudinary.com/c/image/upload/ok.jpg',
    type: 'image',
    uploaderName: 'bir',
    userId: 'u-r1',
    collaboratorId: 'u-r2',
    collabStatus: 'accepted',
    caption: 'Ortak anı',
    tags: ['test'],
    status: 'approved',
    createdAt: Date.now() - 1000,
  };
  const blockedItem = {
    id: 'rand-bad',
    url: 'https://res.cloudinary.com/c/image/upload/bad.jpg',
    type: 'image',
    uploaderName: 'uc',
    userId: 'u-r3',
    caption: 'Engelli anı',
    tags: ['test'],
    status: 'approved',
    createdAt: Date.now() - 2000,
  };

  const sentNotifs = [];
  notifications.create = async (n) => sentNotifs.push(n);
  users.findUserById = async (id) => uMap[id] || null;
  users.findUserByUsername = async (n) => Object.values(uMap).find((u) => u.username === String(n).toLowerCase()) || null;
  users.getUsersByIds = async (ids) => {
    const out = {};
    for (const id of ids) if (uMap[id]) out[id] = uMap[id];
    return out;
  };
  users.getAllAvatars = async () => ({});
  users.findUsersByUsernames = async () => [];
  db.getApprovedItems = async () => [sharedItem, blockedItem];
  db.getItemById = async (id) => (id === 'rand-ok' ? sharedItem : id === 'rand-bad' ? blockedItem : null);
  likes.getAllCounts = async () => ({ 'rand-ok': 1, 'rand-bad': 1 });
  social.commentCountsAll = async () => ({});
  social.reactionCountsAll = async () => ({});
  social.addComment = async ({ itemId, userId, body, parentId }) => ({ id: 99, itemId, userId, body, parentId, createdAt: Date.now() });
  social.toggleReaction = async () => ({ active: true });
  social.reactionSummary = async () => ({ counts: { '🔥': 1 }, mine: ['🔥'] });
  blocks.getBlockedIds = async (uid) => (uid === 'u-r1' ? new Set(['u-r3']) : new Set());
  blocks.isBlocked = async (a, b) => a === 'u-r1' && b === 'u-r3';
  snapshotMod.invalidateSnapshot();

  const ck1 = await loginAs('bir', pw);
  const ck3 = await loginAs('uc', pw);

  // /random: u-r1 için engellenen u-r3'ün anısına asla yönlendirmemeli
  for (let i = 0; i < 6; i++) {
    const rr = await fetch(base + '/random', { redirect: 'manual', headers: { Cookie: ck1 } });
    assert.equal(rr.status, 302);
    assert.equal(rr.headers.get('location'), '/m/rand-ok');
  }

  // u-r3 ortak anıya yorum & tepki verdiğinde hem u-r1 hem kabul edilmiş ortak u-r2 bildirim almalı
  sentNotifs.length = 0;
  const cm = await fetch(base + '/api/memory/rand-ok/comments', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: ck3 },
    body: JSON.stringify({ body: 'Harika ortak anı!' }),
  });
  assert.equal(cm.status, 200);
  const rx = await fetch(base + '/api/memory/rand-ok/react', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: ck3 },
    body: JSON.stringify({ emoji: '🔥' }),
  });
  assert.equal(rx.status, 200);
  await new Promise((r) => setTimeout(r, 80));

  const targets = sentNotifs.map((n) => n.userId);
  assert.ok(targets.includes('u-r1'), 'sahibi bildirim almalı');
  assert.ok(targets.includes('u-r2'), 'kabul edilmiş ortak da bildirim almalı');
});

// ===================== Nitro Tarzı Profil Stüdyosu & SVG İkon Testleri =====================
test('017 migration ve profileCustomization doğrulayıcı: geçerli/geçersiz banner, hex, enum, XSS', () => {
  const m17 = fs.readFileSync(path.join(root, 'migrations', '017_profile_customization.sql'), 'utf8');
  const schema = fs.readFileSync(path.join(root, 'supabase-schema.sql'), 'utf8');
  assert.ok(m17.includes('profile_customization') && schema.includes('profile_customization'));

  const pc = require('../src/lib/profileCustomization');
  assert.equal(pc.DECORATION_CATALOG.length, 9);
  assert.equal(pc.EFFECT_CATALOG.length, 7);
  assert.equal(pc.NAMEPLATE_CATALOG.length, 7);
  assert.equal(pc.FRAME_CATALOG.length, 5);
  assert.equal(pc.FONT_CATALOG.length, 5);
  assert.equal(pc.NAME_EFFECT_CATALOG.length, 5);
  assert.equal(pc.STATUS_CATALOG.length, 7);
  assert.equal(pc.THEME_PRESETS.length, 8);

  const ok = pc.sanitizeProfileCustomization(
    {
      displayName: 'CroShy <Pro>',
      pronouns: 'oyuncu',
      bannerUrl: 'https://res.cloudinary.com/c/image/upload/v1/banner.gif',
      bannerPublicId: 'croshy/banners/b1',
      bannerColor: '#1B1438',
      themePrimary: '#1b1438',
      themeAccent: '#7C3AED',
      avatarDecoration: 'neon-ring',
      profileEffect: 'stardust',
      nameplate: 'cosmic',
      cardFrame: 'corner-brackets',
      nameFont: 'mono',
      nameEffect: 'shimmer',
      statusState: 'gaming',
      statusText: 'Yeni klip <script>x</script>',
    },
    { cloudName: 'c' }
  );
  assert.equal(ok.ok, true);
  assert.equal(ok.customization.bannerColor, '#1b1438');
  assert.equal(ok.customization.avatarDecoration, 'neon-ring');
  assert.ok(!ok.customization.displayName.includes('<'));
  assert.ok(!ok.customization.statusText.includes('<'));

  assert.equal(pc.sanitizeProfileCustomization({ bannerUrl: 'https://evil.com/x.png' }, { cloudName: 'c' }).ok, false);
  assert.equal(pc.sanitizeProfileCustomization({ bannerUrl: 'https://res.cloudinary.com/other/image/upload/x.png' }, { cloudName: 'c' }).ok, false);
  assert.equal(pc.sanitizeProfileCustomization({ bannerColor: 'red' }).ok, false);
  assert.equal(pc.sanitizeProfileCustomization({ themePrimary: '#12345' }).ok, false);
  const badEnum = pc.sanitizeProfileCustomization({ avatarDecoration: 'hax', nameFont: 'comic' });
  assert.equal(badEnum.ok, true);
  assert.equal(badEnum.customization.avatarDecoration, 'none');
  assert.equal(badEnum.customization.nameFont, 'default');
});

test('POST /api/profile/customization ve /api/upload-signature (kind: banner) çalışır', async () => {
  const pw = 'TestPass123!';
  const pwHash = core.hashPassword(pw);
  const me = { id: 'u-st', username: 'stuser', passwordHash: pwHash, banned: false, badges: ['member'], badgeExpiry: {}, profileCustomization: {} };
  users.findUserById = async (id) => (id === 'u-st' ? me : null);
  users.findUserByUsername = async (n) => (String(n).toLowerCase() === 'stuser' ? me : null);
  users.updateProfileCustomization = async (uid, c) => {
    if (uid === 'u-st') me.profileCustomization = c;
  };
  snapshotMod.invalidateSnapshot();

  assert.equal((await fetch(base + '/api/profile/customization', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 401);

  const ck = await loginAs('stuser', pw);
  const bad = await fetch(base + '/api/profile/customization', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: ck },
    body: JSON.stringify({ themeAccent: 'not-a-hex' }),
  });
  assert.equal(bad.status, 400);

  const ok = await fetch(base + '/api/profile/customization', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: ck },
    body: JSON.stringify({
      displayName: 'Studio User',
      pronouns: 'dev',
      bannerUrl: 'https://res.cloudinary.com/c/image/upload/v1/b.png',
      bannerPublicId: 'croshy/banners/b',
      themePrimary: '#1b1438',
      themeAccent: '#7c3aed',
      avatarDecoration: 'aurora-halo',
      profileEffect: 'aurora-flow',
      nameplate: 'velvet',
      cardFrame: 'gradient-border',
      nameFont: 'display',
      nameEffect: 'glow',
      statusState: 'online',
      statusText: 'Profil testinde',
    }),
  });
  assert.equal(ok.status, 200);
  const okBody = await ok.json();
  assert.equal(okBody.customization.avatarDecoration, 'aurora-halo');
  assert.equal(me.profileCustomization.nameplate, 'velvet');

  // Banner upload signature: video reddedilir, image croshy/banners döner
  const badSig = await fetch(base + '/api/upload-signature', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: ck },
    body: JSON.stringify({ kind: 'banner', resourceType: 'video' }),
  });
  assert.equal(badSig.status, 400);

  const okSig = await fetch(base + '/api/upload-signature', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: ck },
    body: JSON.stringify({ kind: 'banner', resourceType: 'image' }),
  });
  assert.equal(okSig.status, 200);
  const sigBody = await okSig.json();
  assert.equal(sigBody.params.folder, 'croshy/banners');
});

test('public-profile.ejs Nitro tarzı özelleştirmeleri render eder ve icons.js + release v2.0 doğrulaması', async () => {
  const pcMod = require('../src/lib/profileCustomization');
  const html = await ejs.renderFile(path.join(root, 'views', 'public-profile.ejs'), {
    profileUsername: 'ayse',
    avatarUrl: null,
    nameStyle: null,
    bio: '',
    socialLinks: {},
    favoriteSong: null,
    profileCustomization: {
      displayName: 'Ayşe Pro',
      pronouns: 'she/her',
      bannerUrl: 'https://res.cloudinary.com/c/image/upload/v1/banner.png',
      bannerColor: '',
      themePrimary: '#2b0d1b',
      themeAccent: '#e11d48',
      avatarDecoration: 'crimson-pulse',
      profileEffect: 'stardust',
      nameplate: 'crimson',
      cardFrame: 'double-line',
      nameFont: 'serif',
      nameEffect: 'gradient',
      statusState: 'music',
      statusText: 'Gece modunda',
    },
    statusLabelFor: pcMod.statusLabelFor,
    badges: ['member'],
    BADGE_INFO: { member: { icon: '', label: 'Üye', className: 'b-member' } },
    BADGE_ORDER: ['member'],
    createdAt: Date.now(),
    approvedCount: 0,
    totalLikes: 0,
    profileLevel: null,
    items: [],
    pinned: null,
    isOwnProfile: false,
    loggedIn: false,
    isBlocked: false,
    renderName: (n) => n,
  });
  assert.ok(html.includes('data-effect="stardust"') && html.includes('data-frame="double-line"'));
  assert.ok(html.includes('data-deco="crimson-pulse"') && html.includes('data-nameplate="crimson"'));
  assert.ok(html.includes('data-font="serif"') && html.includes('data-neffect="gradient"'));
  assert.ok(html.includes('Ayşe Pro') && html.includes('she/her') && html.includes('Gece modunda'));
  assert.ok(html.includes('--pc-primary:#2b0d1b') && html.includes('--pc-accent:#e11d48'));

  const iconsSrc = fs.readFileSync(path.join(root, 'public', 'js', 'icons.js'), 'utf8');
  assert.ok(iconsSrc.includes('CroshyIcons') && !/\balert\s*\(/.test(iconsSrc));

  const { LATEST } = require('../src/releases');
  assert.equal(LATEST.id, '2026-12-v2.0');
  const txt = JSON.stringify(LATEST).toLocaleLowerCase('tr');
  assert.ok(txt.includes('profil stüdyosu') && txt.includes('avatar dekorasyonu') && txt.includes('isim plakası'));
  assert.ok(!/\badmin\b|\byönetim\b|ai slop|oval|border-radius/.test(txt));
});
