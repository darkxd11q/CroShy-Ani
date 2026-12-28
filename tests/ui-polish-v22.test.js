require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const http = require('http');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

const { SupabaseSessionStore, sessionStore, opaqueSessionId } = require('../src/sessionStore');
const rememberTokens = require('../rememberTokens');
const core = require('../src/core');
const admins = require('../admins');
const users = require('../users');
const identityLinks = require('../identityLinks');
const app = require('../src/app');

test('1 & 2. Profil Stüdyosu üstte sabit önizleme, dinamik kategori atlama, geniş /profile ve 4 akordeon + Taslaklar sekmesi', () => {
  const ejs = read('views/profile.ejs');
  const css = read('public/css/style.css');
  const studioJs = read('public/js/profile-studio.js');

  const accCount = (ejs.match(/<details class="acc"/g) || []).length;
  assert.equal(accCount, 4, 'profile.ejs 4 <details class="acc"> içermeli (Taslaklarım sekmeye taşındı)');
  assert.ok(ejs.includes('class="upload-wrap profile-page-wrap"'));
  assert.ok(ejs.includes('id="studioStickyPreview"') && ejs.includes('data-studio-jump="st-sec-afis"'));
  assert.ok(ejs.includes('id="profileSaveAllBtn"') && ejs.includes('id="studioResetBtn"'));
  assert.ok(studioJs.includes('jumpToSection') && studioJs.includes('computeStickyClearance'));

  assert.ok(css.includes('.studio-sticky-preview') && css.includes('position: sticky;') && css.includes('top: 76px;'));
  assert.ok(css.includes('#acc-gorunum { overflow: clip; }'));
  assert.ok(css.includes('.upload-wrap.profile-page-wrap') && css.includes('max-width: 920px;'));

  // Stüdyo kategori çipleri tıklandığında dinamik scroll + 1.8 sn vurgu animasyonu çalışmalı
  let scrolledTo = null;
  const dom = new JSDOM(`<!DOCTYPE html><body>
    <header class="site"></header>
    <div id="profileStudio" data-username="dark" data-initial="{}">
      <div id="studioStickyPreview">
        <button class="studio-jump-chip active" data-studio-jump="st-sec-afis">Afiş</button>
        <button class="studio-jump-chip" data-studio-jump="st-sec-tema">Tema</button>
        <button class="studio-jump-chip" data-studio-jump="st-sec-deko">Dekorasyon</button>
      </div>
      <div class="studio-section" id="st-sec-afis"></div>
      <div class="studio-section" id="st-sec-tema"></div>
      <div class="studio-section" id="st-sec-deko"></div>
    </div>
  </body>`, { runScripts: 'outside-only' });
  const doc = dom.window.document;
  doc.querySelector('header.site').getBoundingClientRect = () => ({ top: 0, height: 64 });
  doc.getElementById('studioStickyPreview').getBoundingClientRect = () => ({ top: 76, height: 180 });
  doc.getElementById('st-sec-deko').getBoundingClientRect = () => ({ top: 620, height: 120 });
  dom.window.scrollTo = (arg) => { scrolledTo = arg; };
  dom.window.eval(studioJs);

  doc.querySelector('[data-studio-jump="st-sec-deko"]').click();
  assert.equal(doc.querySelector('[data-studio-jump="st-sec-deko"]').classList.contains('active'), true);
  assert.equal(doc.getElementById('st-sec-deko').classList.contains('is-highlighted'), true);
  // clearance = max(64, 76) + 180 + 16 = 272 -> targetY = 620 - 272 = 348
  assert.equal(doc.getElementById('st-sec-deko').style.scrollMarginTop, '272px');
  assert.equal(scrolledTo && scrolledTo.top, 348);
  dom.window.close();

  // /upload odak & medya önizleme kartı geniş (145px dar grid yok, tam genişlik + .media-q-stage)
  const upJs = read('public/js/upload.js');
  assert.ok(!css.includes('minmax(145px, 1fr)'), 'dar 145px medya gridi kaldırılmış olmalı');
  assert.ok(upJs.includes('media-q-stage') && upJs.includes('media-q-focal-readout') && upJs.includes('pointerdown'));
});

test('3. Tekil oturum kapatma: SupabaseSessionStore.destroyOneForUser kuralları', async () => {
  const store = new SupabaseSessionStore();
  const future = new Date(Date.now() + 3600_000).toISOString();
  store.cache.set('sid-current-abc', { sess: { userId: 'u1', device: 'Chrome / Windows', cookie: { expires: future } }, at: Date.now(), dbAt: Date.now() });
  store.cache.set('sid-other-xyz', { sess: { userId: 'u1', device: 'Safari / iPhone', cookie: { expires: future } }, at: Date.now(), dbAt: Date.now() });
  store.cache.set('sid-stranger-1', { sess: { userId: 'u2', device: 'Firefox / Linux', cookie: { expires: future } }, at: Date.now(), dbAt: Date.now() });

  // Mevcut aktif oturumu kapatmaya izin vermez
  const curRes = await store.destroyOneForUser('u1', opaqueSessionId('sid-current-abc'), 'sid-current-abc');
  assert.deepEqual(curRes, { removed: false, isCurrent: true });
  assert.ok(store.cache.has('sid-current-abc'));

  // Başka kullanıcının oturumunu kapatamaz
  const otherUserRes = await store.destroyOneForUser('u1', opaqueSessionId('sid-stranger-1'), 'sid-current-abc');
  assert.deepEqual(otherUserRes, { removed: false, isCurrent: false });
  assert.ok(store.cache.has('sid-stranger-1'));

  // Kendi diğer cihazının oturumunu kapatır
  const okRes = await store.destroyOneForUser('u1', opaqueSessionId('sid-other-xyz'), 'sid-current-abc');
  assert.deepEqual(okRes, { removed: true, isCurrent: false });
  assert.ok(!store.cache.has('sid-other-xyz'));
  assert.ok(store.cache.has('sid-current-abc'));
});

test('3. POST /api/profile/sessions/:id/revoke HTTP güvenlik ve tekil kapatma akışı', async () => {
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;

  const origDestroyOne = sessionStore.destroyOneForUser.bind(sessionStore);
  const origRemOne = rememberTokens.removeOneForSubject;
  try {
    // Misafir -> 401
    const guest = await fetch(base + '/api/profile/sessions/s-1234/revoke', { method: 'POST' });
    assert.equal(guest.status, 401);

    // Kullanıcı oturumu aç
    const pwHash = core.hashPassword('Sifre12345!');
    const adminRec = { id: 'adm-sess', username: 'modsess', role: 'moderator', passwordHash: pwHash, totpEnabled: false, totpSecret: null, disabled: false };
    const uMe = { id: 'u-sess', username: 'sessuser', passwordHash: pwHash, banned: false, theme: null, badges: ['member'], badgeExpiry: {} };
    admins.findByUsername = async (n) => (String(n).toLowerCase() === 'modsess' ? adminRec : null);
    admins.findById = async (id) => (id === 'adm-sess' ? adminRec : null);
    admins.touchLogin = async () => {};
    identityLinks.findByUser = async (uid) => (uid === 'u-sess' ? { adminKey: 'db:adm-sess' } : null);
    identityLinks.findByAdmin = async (k) => (k === 'db:adm-sess' ? { userId: 'u-sess' } : null);
    users.findUserById = async (id) => (id === 'u-sess' ? uMe : null);

    const sidOf = (r) =>
      (r.headers.getSetCookie ? r.headers.getSetCookie() : [r.headers.get('set-cookie')])
        .filter(Boolean)
        .map((c) => c.split(';')[0])
        .find((c) => c.startsWith('croshy.sid=')) || '';

    const login = await fetch(base + '/admin/login', {
      method: 'POST',
      redirect: 'manual',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ username: 'modsess', password: 'Sifre12345!' }),
    });
    const sw = await fetch(base + '/api/identity/switch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sidOf(login) },
      body: JSON.stringify({ to: 'user' }),
    });
    const ck = sidOf(sw);

    sessionStore.destroyOneForUser = async (_uid, id) => {
      if (id === 's-current') return { removed: false, isCurrent: true };
      if (id === 's-other') return { removed: true, isCurrent: false };
      return { removed: false, isCurrent: false };
    };
    rememberTokens.removeOneForSubject = async () => ({ removed: false, isCurrent: false });

    const rCur = await fetch(base + '/api/profile/sessions/s-current/revoke', { method: 'POST', headers: { Cookie: ck } });
    assert.equal(rCur.status, 400);

    const rMiss = await fetch(base + '/api/profile/sessions/s-missing/revoke', { method: 'POST', headers: { Cookie: ck } });
    assert.equal(rMiss.status, 404);

    const rOk = await fetch(base + '/api/profile/sessions/s-other/revoke', { method: 'POST', headers: { Cookie: ck } });
    assert.equal(rOk.status, 200);
    assert.deepEqual(await rOk.json(), { ok: true, id: 's-other' });

    const pv2 = read('public/js/profile-v2.js');
    assert.ok(pv2.includes('/api/profile/sessions/') && pv2.includes('data-revoke-session') || pv2.includes('revokeSession'));
  } finally {
    sessionStore.destroyOneForUser = origDestroyOne;
    rememberTokens.removeOneForSubject = origRemOne;
    if (server.closeAllConnections) server.closeAllConnections();
    await new Promise((r) => server.close(r));
  }
});

test('4 & 5. Arama Ctrl K taşma düzeltmesi, buton merkezleme ve canlı animasyonlar (reduced-motion uyumlu)', () => {
  const isJs = read('public/js/instant-search.js');
  const css = read('public/css/style.css');
  assert.ok(isJs.includes("document.createElement('kbd')"), 'Ctrl K rozeti semantik <kbd> olmalı');
  assert.ok(css.includes('overflow: hidden;') && css.includes('.is-kbd-hint kbd'));
  assert.ok(css.includes('justify-content: center;') && css.includes('scale(0.97)') && css.includes('translateY(-1px)'));
  assert.ok(css.includes('@keyframes menuPopIn') && css.includes('prefers-reduced-motion: reduce'));
});

test('6. Bağlantılar menüsü: 3 YouTube + 2 Instagram kanalı tüm şablonlarda açılır alt grup olarak bulunur ve etkileşim çalışır', () => {
  const templates = [
    'public/index.html',
    'protected/upload.html',
    'views/admin.ejs',
    'views/collection.ejs',
    'views/collections.ejs',
    'views/leaderboard.ejs',
    'views/legal.ejs',
    'views/memory.ejs',
    'views/profile.ejs',
    'views/public-profile.ejs',
    'views/recovery-codes.ejs',
    'views/redeem.ejs',
    'views/search.ejs',
    'views/tag.ejs',
    'views/wrapped.ejs',
  ];

  for (const f of templates) {
    const html = read(f);
    assert.ok(html.includes('data-social-group="youtube"'), 'YouTube alt grubu eksik: ' + f);
    assert.ok(html.includes('data-social-group="instagram"'), 'Instagram alt grubu eksik: ' + f);
    assert.ok(html.includes('https://youtube.com/CroShy'), 'Ana YouTube kanalı eksik: ' + f);
    assert.ok(html.includes('https://www.youtube.com/@croshy2'), 'CroShy 2 kanalı eksik: ' + f);
    assert.ok(html.includes('https://www.youtube.com/@croshyy'), 'CroShy Kesitleri kanalı eksik: ' + f);
    assert.ok(html.includes('https://www.instagram.com/croshymc/'), 'croshymc eksik: ' + f);
    assert.ok(html.includes('https://www.instagram.com/crofasulye/'), 'crofasulye eksik: ' + f);
  }

  // JSDOM ile açılır alt menü etkileşimini ve kapanınca sıfırlanmasını doğrula
  const indexHtml = read('public/index.html');
  const dom = new JSDOM(indexHtml, { runScripts: 'outside-only' });
  const { window } = dom;
  window.eval(read('public/js/social-menu.js'));

  const dd = window.document.querySelector('.social-dropdown');
  const trigger = dd.querySelector('.social-trigger');
  const ytGroup = dd.querySelector('[data-social-group="youtube"]');
  const igGroup = dd.querySelector('[data-social-group="instagram"]');
  const ytBtn = ytGroup.querySelector('.social-group-toggle');
  const igBtn = igGroup.querySelector('.social-group-toggle');
  const ytSub = ytGroup.querySelector('.social-submenu');
  const igSub = igGroup.querySelector('.social-submenu');

  // Başlangıçta her iki alt menü kapalı
  assert.equal(ytSub.hidden, true);
  assert.equal(igSub.hidden, true);
  assert.equal(ytSub.querySelectorAll('a').length, 3);
  assert.equal(igSub.querySelectorAll('a').length, 2);

  // Ana menüyü aç, YouTube alt menüsüne tıkla
  trigger.click();
  assert.equal(dd.classList.contains('open'), true);
  ytBtn.click();
  assert.equal(ytGroup.classList.contains('is-open'), true);
  assert.equal(ytSub.hidden, false);
  assert.equal(igSub.hidden, true);

  // Instagram'a tıklayınca YouTube kapanıp Instagram açılmalı
  igBtn.click();
  assert.equal(ytSub.hidden, true);
  assert.equal(igGroup.classList.contains('is-open'), true);
  assert.equal(igSub.hidden, false);

  // Escape ile ana menü kapanınca tüm alt gruplar sıfırlanmalı
  window.document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }));
  assert.equal(dd.classList.contains('open'), false);
  assert.equal(igGroup.classList.contains('is-open'), false);
  assert.equal(igSub.hidden, true);
  assert.equal(ytSub.hidden, true);
  window.close();
});
