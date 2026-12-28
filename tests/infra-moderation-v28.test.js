require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const http = require('http');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

const core = require('../src/core');
const db = require('../db');
const users = require('../users');
const logs = require('../logs');
const notifications = require('../notifications');
const notifyMod = require('../src/notify');
const pushMod = require('../src/push');
const notifPrefs = require('../src/lib/notificationPrefs');
const moderation = require('../src/lib/moderation');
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

// ==================== 1. Migrations 029-030 & Schema ====================
test('1. Migrations 029, 030 ve supabase-schema.sql senkron', () => {
  const m29 = read('migrations/029_notification_prefs.sql');
  const m30 = read('migrations/030_media_hash_moderation.sql');
  const schema = read('supabase-schema.sql');

  assert.ok(m29.includes('notification_prefs'));
  assert.ok(m30.includes('media_hash') && m30.includes('mod_flags'));
  assert.ok(schema.includes('notification_prefs'));
  assert.ok(schema.includes('media_hash') && schema.includes('mod_flags'));
});

// ==================== 2. İnce Bildirim Tercihleri & Sessiz Saatler (Unit + notify + push) ====================
test('2. Bildirim tercihleri doğrulama, TR sessiz saatler ve notify/push filtreleme', async () => {
  assert.equal(notifPrefs.PREF_KEYS.length, 10);
  const def = notifPrefs.normalizeNotificationPrefs({});
  for (const k of notifPrefs.PREF_KEYS) assert.equal(def[k], true);
  assert.equal(def.quiet_enabled, false);
  assert.equal(def.quiet_start, '00:00');
  assert.equal(def.quiet_end, '09:00');

  assert.equal(notifPrefs.sanitizeNotificationPrefs({ quiet_enabled: true, quiet_start: '23:30', quiet_end: '08:00', likes: false }).ok, true);
  assert.equal(notifPrefs.sanitizeNotificationPrefs({ quiet_start: '25:99' }).ok, false);

  // TR saati (UTC+3): 2026-06-15T00:30:00Z = TR 03:30 (00:00-09:00 sessiz aralığında)
  const tr0330 = Date.parse('2026-06-15T00:30:00Z');
  // 2026-06-15T11:00:00Z = TR 14:00 (sessiz aralık dışında)
  const tr1400 = Date.parse('2026-06-15T11:00:00Z');
  // 2026-06-15T20:30:00Z = TR 23:30 (23:00-08:00 gece yarısı saran aralıkta)
  const tr2330 = Date.parse('2026-06-15T20:30:00Z');

  assert.equal(notifPrefs.isInQuietHours({ quiet_enabled: true, quiet_start: '00:00', quiet_end: '09:00' }, tr0330), true);
  assert.equal(notifPrefs.isInQuietHours({ quiet_enabled: true, quiet_start: '00:00', quiet_end: '09:00' }, tr1400), false);
  assert.equal(notifPrefs.isInQuietHours({ quiet_enabled: true, quiet_start: '23:00', quiet_end: '08:00' }, tr2330), true);
  assert.equal(notifPrefs.isInQuietHours({ quiet_enabled: false, quiet_start: '00:00', quiet_end: '09:00' }, tr0330), false);

  // notify + push entegrasyonu:
  const origCreate = notifications.create;
  const origFind = users.findUserById;
  const origPub = process.env.VAPID_PUBLIC_KEY;
  const origPriv = process.env.VAPID_PRIVATE_KEY;

  const createdBell = [];
  const sentPushes = [];
  try {
    process.env.VAPID_PUBLIC_KEY = 'pub-test';
    process.env.VAPID_PRIVATE_KEY = 'priv-test';
    pushMod.__setDeps({
      webpush: {
        setVapidDetails: () => {},
        sendNotification: async (sub, payload) => {
          sentPushes.push(JSON.parse(payload));
        },
      },
      store: {
        listForUser: async () => [{ endpoint: 'https://push.test/1', p256dh: 'a', auth: 'b' }],
        removeByEndpoint: async () => {},
      },
    });
    notifications.create = async (p) => {
      createdBell.push(p);
      return true;
    };

    // a) Yorum bildirimi kapalıysa ne çana ne push'a gitmeli
    users.findUserById = async () => ({
      id: 'u-np-1',
      notificationPrefs: { comments: false, quiet_enabled: false },
    });
    await notifyMod.notify('u-np-1', { type: 'comment', text: 'Yeni yorum', link: '/m/1', dedupeKey: 'comment:1', now: tr1400 });
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(createdBell.length, 0);
    assert.equal(sentPushes.length, 0);

    // b) Sessiz saatler içindeyken (TR 03:30) çana sessizce düşmeli, push GÖNDERİLMEMELİ
    users.findUserById = async () => ({
      id: 'u-np-1',
      notificationPrefs: { comments: true, quiet_enabled: true, quiet_start: '00:00', quiet_end: '09:00' },
    });
    await notifyMod.notify('u-np-1', { type: 'comment', text: 'Gece yorumu', link: '/m/1', dedupeKey: 'comment:2', now: tr0330 });
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(createdBell.length, 1, 'Sessiz saatte site içi bildirim çanına düşmeli');
    assert.equal(sentPushes.length, 0, 'Sessiz saatte telefona push gitmemeli');

    // c) Sessiz saatler dışındayken (TR 14:00) hem çana hem push'a gitmeli
    await notifyMod.notify('u-np-1', { type: 'comment', text: 'Gündüz yorumu', link: '/m/1', dedupeKey: 'comment:3', now: tr1400 });
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(createdBell.length, 2);
    assert.equal(sentPushes.length, 1);
  } finally {
    notifications.create = origCreate;
    users.findUserById = origFind;
    if (origPub == null) delete process.env.VAPID_PUBLIC_KEY;
    else process.env.VAPID_PUBLIC_KEY = origPub;
    if (origPriv == null) delete process.env.VAPID_PRIVATE_KEY;
    else process.env.VAPID_PRIVATE_KEY = origPriv;
    pushMod.__setDeps({ store: require('../pushSubs') });
  }
});

// ==================== 3. Profil Bildirim Tercihleri HTTP (Tekil & Birleşik save-all) ====================
test('3. GET/POST /api/profile/notification-prefs ve POST /api/profile/save-all entegrasyonu', async () => {
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;

  const orig = {
    findUserById: users.findUserById,
    findUserByUsername: users.findUserByUsername,
    updateNotificationPrefs: users.updateNotificationPrefs,
  };

  try {
    const pw = 'TestPass123!';
    const me = {
      id: 'u-np-http',
      username: 'bildirimci',
      passwordHash: core.hashPassword(pw),
      banned: false,
      badges: ['member'],
      badgeExpiry: {},
      profileCustomization: {},
      notificationPrefs: {},
    };
    users.findUserById = async (id) => (id === 'u-np-http' ? me : null);
    users.findUserByUsername = async (n) => (String(n).toLowerCase() === 'bildirimci' ? me : null);
    users.updateNotificationPrefs = async (uid, p) => {
      if (uid === 'u-np-http') me.notificationPrefs = p;
    };

    const ck = await loginAsUser(base, 'bildirimci', pw);
    assert.ok(ck);

    const rBad = await fetch(base + '/api/profile/notification-prefs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ck },
      body: JSON.stringify({ quiet_start: '99:99' }),
    });
    assert.equal(rBad.status, 400);

    const rSave = await fetch(base + '/api/profile/save-all', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ck },
      body: JSON.stringify({
        notificationPrefs: { likes: false, replies: true, quiet_enabled: true, quiet_start: '01:00', quiet_end: '08:30' },
      }),
    });
    assert.equal(rSave.status, 200);
    const dSave = await rSave.json();
    assert.equal(dSave.notificationPrefs.likes, false);
    assert.equal(dSave.notificationPrefs.quiet_enabled, true);
    assert.equal(dSave.notificationPrefs.quiet_start, '01:00');
    assert.equal(dSave.notificationPrefs.quiet_end, '08:30');

    const rGet = await fetch(base + '/api/profile/notification-prefs', { headers: { Cookie: ck } });
    assert.equal(rGet.status, 200);
    const dGet = await rGet.json();
    assert.equal(dGet.notificationPrefs.likes, false);
  } finally {
    Object.assign(users, orig);
    server.close();
  }
});

// ==================== 4. Kopya Görsel Tespiti (dHash) & Akıllı Moderasyon ====================
test('4. dHash Hamming mesafesi, kopya kontrolü, metin moderasyonu ve /api/submit modFlags', async () => {
  assert.equal(moderation.hammingDistance('0000000000000000', '0000000000000000'), 0);
  assert.equal(moderation.hammingDistance('0000000000000000', '000000000000000f'), 4);
  assert.equal(moderation.hammingDistance('0000000000000000', 'ffffffffffffffff'), 64);

  const dup = moderation.findDuplicateMatch('0000000000000003', [
    { id: 'mem-1', uploaderName: 'ali', mediaHash: '0000000000000000' },
  ]);
  assert.ok(dup && dup.itemId === 'mem-1' && dup.distance === 2);
  assert.equal(
    moderation.findDuplicateMatch('ffffffffffffffff', [{ id: 'mem-1', uploaderName: 'ali', mediaHash: '0000000000000000' }]),
    null
  );

  // Temiz açıklama -> 0 uyarı
  assert.equal(moderation.analyzeText('Arkadaşlarla harika bir yaz akşamı anısı!').length, 0);

  // Küfür + link spam + aşırı büyük harf
  const badFlags = moderation.analyzeText('AMK BEDAVA NITRO ICIN HEMEN HTTPS://EVIL.COM TIKLAYIN HARIKA FIRSAT');
  const codes = badFlags.map((f) => f.code);
  assert.ok(codes.includes('profanity'));
  assert.ok(codes.includes('link_spam'));
  assert.ok(codes.includes('excessive_caps'));

  // HTTP: POST /api/media/check-duplicate ve POST /api/submit (reddetmeden modFlags ekler)
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;

  const orig = {
    findUserById: users.findUserById,
    findUserByUsername: users.findUserByUsername,
    getApprovedItems: db.getApprovedItems,
    insertItem: db.insertItem,
    countToday: logs.countToday,
    recordSubmission: logs.recordSubmission,
  };

  try {
    const pw = 'TestPass123!';
    const me = { id: 'u-mod-1', username: 'yukleyici', passwordHash: core.hashPassword(pw), banned: false, badges: ['member'], badgeExpiry: {}, profileCustomization: {} };
    let inserted = null;

    users.findUserById = async (id) => (id === 'u-mod-1' ? me : null);
    users.findUserByUsername = async (n) => (String(n).toLowerCase() === 'yukleyici' ? me : null);
    logs.countToday = async () => 0;
    logs.recordSubmission = async () => {};
    db.getApprovedItems = async () => [
      { id: 'prev-1', status: 'approved', uploaderName: 'eskikisi', url: 'https://res.cloudinary.com/c/image/upload/v1/old.jpg', type: 'image', mediaHash: 'aabbccddeeff0011', createdAt: Date.now() - 10000 },
    ];
    db.insertItem = async (it) => {
      inserted = it;
    };
    snapshotMod.invalidateSnapshot();

    const ck = await loginAsUser(base, 'yukleyici', pw);

    // Yakın dHash (mesafe 1) -> duplicate: true
    const rChk = await fetch(base + '/api/media/check-duplicate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ck },
      body: JSON.stringify({ mediaHash: 'aabbccddeeff0010' }),
    });
    assert.equal(rChk.status, 200);
    const dChk = await rChk.json();
    assert.equal(dChk.duplicate, true);
    assert.equal(dChk.match.itemId, 'prev-1');

    // Gönderim: reddedilmeden modFlags ile kaydedilir
    const rSub = await fetch(base + '/api/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ck },
      body: JSON.stringify({
        url: 'https://res.cloudinary.com/c/image/upload/v1/new.jpg',
        publicId: 'croshy/media/new',
        type: 'image',
        bytes: 100000,
        mediaHash: 'aabbccddeeff0010',
        caption: 'HEMEN TIKLA https://spam.example.com',
        tags: ['test'],
      }),
    });
    assert.equal(rSub.status, 200);
    assert.ok(inserted);
    assert.equal(inserted.mediaHash, 'aabbccddeeff0010');
    const flagCodes = (inserted.modFlags || []).map((f) => f.code);
    assert.ok(flagCodes.includes('duplicate_suspected'));
    assert.ok(flagCodes.includes('link_spam'));
  } finally {
    Object.assign(users, { findUserById: orig.findUserById, findUserByUsername: orig.findUserByUsername });
    Object.assign(db, { getApprovedItems: orig.getApprovedItems, insertItem: orig.insertItem });
    Object.assign(logs, { countToday: orig.countToday, recordSubmission: orig.recordSubmission });
    snapshotMod.invalidateSnapshot();
    server.close();
  }
});

// ==================== 5. Arayüz Kontratları & "Neler Yeni?" Güncellemesi ====================
test('5. Profil 4 akordeon, upload dHash uyarısı, admin Otomatik Uyarı ve src/releases.js tam kapsamı', () => {
  const profileEjs = read('views/profile.ejs');
  assert.equal((profileEjs.match(/<details class="acc"/g) || []).length, 4);
  assert.ok(profileEjs.includes('notifPrefsBox') && profileEjs.includes('notifQuietEnabled'));

  const uploadHtml = read('protected/upload.html');
  assert.ok(uploadHtml.includes('duplicateWarningBox') && uploadHtml.includes('duplicateConfirmCheck'));

  const uploadJs = read('public/js/upload.js');
  assert.ok(uploadJs.includes('computeImageDHash') && uploadJs.includes('/api/media/check-duplicate'));

  const adminEjs = read('views/admin.ejs');
  assert.ok(adminEjs.includes('Otomatik Uyarı') && adminEjs.includes('mod-flags-bar'));

  const { LATEST, AURAS } = require('../src/releases');
  assert.equal(LATEST.id, '2026-12-v2.0');
  assert.equal(LATEST.slides.length, 6);
  assert.equal(new Set(LATEST.slides.map((s) => s.aura)).size, 6);
  for (const s of LATEST.slides) assert.ok(AURAS.includes(s.aura));

  const txt = JSON.stringify(LATEST).toLocaleLowerCase('tr');
  const txtAscii = JSON.stringify(LATEST).toLowerCase();
  for (const needle of [
    'kapak karesi seçici',
    'spoiler',
    'önce/sonra',
    'sticker editörü',
    'anı ile yanıt',
    'şu an aktif',
    'ambiyans ışığı',
    'anı takvimi',
    'croshy puanı',
    'stüdyo mağazası',
    'topluluk emojileri',
    'ince bildirim',
    'sessiz saatler',
  ]) {
    assert.ok(txt.includes(needle), 'Neler Yeni eksik: ' + needle);
  }
  assert.ok(txtAscii.includes('gif'), 'Neler Yeni eksik: gif');
  for (const bad of ['admin', 'yönetim', 'moderasyon', 'ai slop', 'oval', 'border-radius', 'elips', 'hap şekl']) {
    assert.ok(!txt.includes(bad), 'Yasaklı ifade: ' + bad);
  }
});
