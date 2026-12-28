require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const { parseUserAgent } = require('../src/lib/deviceUa');
const photoTags = require('../photoTags');
const db = require('../db');
const { cloudImg } = require('../src/lib/cloud');
const app = require('../src/app');
const snapshotMod = require('../src/snapshot');

test('migrasyonlar 018, 019, 020 ve supabase-schema.sql senkron', () => {
  const m18 = fs.readFileSync(path.join(root, 'migrations', '018_follows_story_highlights.sql'), 'utf8');
  const m19 = fs.readFileSync(path.join(root, 'migrations', '019_collections_tags_schedule.sql'), 'utf8');
  const m20 = fs.readFileSync(path.join(root, 'migrations', '020_session_devices.sql'), 'utf8');
  const schema = fs.readFileSync(path.join(root, 'supabase-schema.sql'), 'utf8');
  for (const token of ['user_follows', 'story_reactions', 'story_highlights', 'story_highlight_items']) {
    assert.ok(m18.includes(token) && schema.includes(token), 'Eksik: ' + token);
  }
  for (const token of ['is_public', 'memory_photo_tags', 'focal_x', 'focal_y', 'alt_text', 'scheduled_at']) {
    assert.ok(m19.includes(token) && schema.includes(token), 'Eksik: ' + token);
  }
  for (const token of ['device_info', 'last_used_at']) {
    assert.ok(m20.includes(token) && schema.includes(token), 'Eksik: ' + token);
  }
});

test('parseUserAgent kısa ve doğru cihaz özeti üretir', () => {
  assert.equal(parseUserAgent('Mozilla/5.0 (Windows NT 10.0) Chrome/120.0'), 'Chrome · Windows');
  assert.equal(parseUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Safari/604.1'), 'Safari · iPhone');
  assert.equal(parseUserAgent('Mozilla/5.0 (X11; Linux x86_64) Firefox/122.0'), 'Firefox · Linux');
  assert.equal(parseUserAgent(''), 'Bilinmeyen Cihaz');
});

test('photoTags.sanitizeTags sınırı, clamp ve tekilleştirmeyi uygular', () => {
  const out = photoTags.sanitizeTags([
    { mediaIndex: 0, username: '@ali', xPct: -10, yPct: 140 },
    { mediaIndex: 0, username: 'ali', xPct: 50, yPct: 50 }, // mükerrer
    { mediaIndex: 0, username: 'u2', xPct: 10, yPct: 10 },
    { mediaIndex: 0, username: 'u3', xPct: 20, yPct: 20 },
    { mediaIndex: 0, username: 'u4', xPct: 30, yPct: 30 },
    { mediaIndex: 0, username: 'u5', xPct: 40, yPct: 40 },
    { mediaIndex: 0, username: 'u6', xPct: 50, yPct: 50 }, // 6. kişi -> kırpılır
    { mediaIndex: 1, username: 'u7', xPct: 60, yPct: 70 },
  ]);
  const m0 = out.filter((t) => t.mediaIndex === 0);
  const m1 = out.filter((t) => t.mediaIndex === 1);
  assert.equal(m0.length, 5);
  assert.equal(m0[0].username, 'ali');
  assert.equal(m0[0].xPct, 0);
  assert.equal(m0[0].yPct, 100);
  assert.equal(m1.length, 1);
});

test('db.isPublishedNow ve normalizeMediaItems odak/alt metni destekler', () => {
  const now = Date.now();
  assert.equal(db.isPublishedNow({ scheduledAt: null }, now), true);
  assert.equal(db.isPublishedNow({ scheduledAt: now - 1000 }, now), true);
  assert.equal(db.isPublishedNow({ scheduledAt: now + 60000 }, now), false);

  const arr = db.normalizeMediaItems({
    url: 'https://res.cloudinary.com/c/image/upload/a.jpg',
    type: 'image',
    focal_x: 120,
    focal_y: -5,
    alt_text: 'açıklama '.repeat(30),
  });
  assert.equal(arr.length, 1);
  assert.equal(arr[0].focalX, 100);
  assert.equal(arr[0].focalY, 0);
  assert.equal(arr[0].altText.length, 150);
});

test('cloudImg Veri Tasarrufu (eco) modunda q_auto:eco ve küçük genişlik kullanır', () => {
  const url = 'https://res.cloudinary.com/c/image/upload/v1/croshy/a.jpg';
  const eco = cloudImg(url, 1000, { eco: true });
  assert.ok(eco.includes('q_auto:eco'));
  assert.ok(eco.includes('w_650'));
});

test('yapısal UI sözleşmeleri: hero sade, navMoreDropdown dışarıda, profile 5 akordeon, tag.ejs güvenli', () => {
  const idx = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8');
  assert.ok(!idx.includes('Bir Anı Paylaş'));
  assert.ok(!idx.includes('Anıları Gör'));
  assert.ok(idx.includes('id="navMoreDropdown"'));
  assert.ok(idx.includes('id="newFeedBanner"'));
  assert.ok(idx.includes('hover-card.js'));

  const prof = fs.readFileSync(path.join(root, 'views', 'profile.ejs'), 'utf8');
  const accCount = (prof.match(/<details class="acc"/g) || []).length;
  assert.equal(accCount, 4);
  assert.ok(prof.includes('data-profile-tab="drafts"') && prof.includes('id="profileTabDrafts"'));
  assert.ok(prof.includes('dataSaverToggle'));
  assert.ok(prof.includes('activeSessionsList'));
  assert.ok(prof.includes('highlightsManager'));

  const tagView = fs.readFileSync(path.join(root, 'views', 'tag.ejs'), 'utf8');
  assert.ok(tagView.indexOf('cdn-fallback.js') > -1 && tagView.indexOf('cdn-fallback.js') < tagView.indexOf('pwa.js'));
  assert.ok(tagView.includes('toast.js'));
  assert.ok(tagView.includes('hover-card.js'));
});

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

test('v2.0 yeni rotalar: /leaderboard, /tag/:tag, /api/feed/check ve auth guard', async () => {
  const origGetApproved = db.getApprovedItems;
  const likes = require('../likes');
  const users = require('../users');
  const social = require('../social');
  const origLikes = likes.getAllCounts;
  const origAv = users.getAllAvatars;
  const origCC = social.commentCountsAll;
  const origRC = social.reactionCountsAll;
  const now = Date.now();
  db.getApprovedItems = async () => [
    { id: 't1', url: 'https://res.cloudinary.com/c/image/upload/t1.jpg', publicId: 't1', type: 'image', mediaItems: [{ url: 'https://res.cloudinary.com/c/image/upload/t1.jpg', type: 'image', focalX: 40, focalY: 60, altText: 'güneşli gün' }], uploaderName: 'ali', userId: 'u1', caption: 'merhaba #yaz', tags: ['yaz'], status: 'approved', createdAt: now - 1000 },
    { id: 'fut1', url: 'https://res.cloudinary.com/c/image/upload/f.jpg', publicId: 'f', type: 'image', mediaItems: [{ url: 'https://res.cloudinary.com/c/image/upload/f.jpg', type: 'image' }], uploaderName: 'ali', userId: 'u1', caption: 'gelecek', tags: ['yaz'], status: 'approved', createdAt: now - 500, scheduledAt: now + 86400000 },
  ];
  likes.getAllCounts = async () => ({ t1: 7 });
  users.getAllAvatars = async () => ({});
  social.commentCountsAll = async () => ({});
  social.reactionCountsAll = async () => ({});
  snapshotMod.invalidateSnapshot();

  try {
    const lb = await fetch(base + '/leaderboard');
    assert.equal(lb.status, 200);

    const tagRes = await fetch(base + '/tag/yaz');
    assert.equal(tagRes.status, 200);
    const tagHtml = await tagRes.text();
    assert.ok(tagHtml.includes('#yaz') && tagHtml.includes('1 anı'));
    assert.ok(tagHtml.includes('object-position:40% 60%'));
    assert.ok(!tagHtml.includes('fut1')); // zamanlanmış gelecekteki anı gizli

    const chk = await (await fetch(base + '/api/feed/check?since=' + (now - 5000))).json();
    assert.equal(chk.count, 1);

    // Auth korumaları (401)
    assert.equal((await fetch(base + '/api/users/ali/follow', { method: 'POST' })).status, 401);
    assert.equal((await fetch(base + '/api/stories/s1/react', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ emoji: '❤️' }) })).status, 401);
    assert.equal((await fetch(base + '/api/profile/sessions')).status, 401);
    assert.equal((await fetch(base + '/api/profile/sessions/revoke-others', { method: 'POST' })).status, 401);
  } finally {
    db.getApprovedItems = origGetApproved;
    likes.getAllCounts = origLikes;
    users.getAllAvatars = origAv;
    social.commentCountsAll = origCC;
    social.reactionCountsAll = origRC;
    snapshotMod.invalidateSnapshot();
  }
});
