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

const pcMod = require('../src/lib/profileCustomization');
const core = require('../src/core');
const users = require('../users');
const admins = require('../admins');
const identityLinks = require('../identityLinks');
const follows = require('../follows');
const blocks = require('../blocks');
const snapshotMod = require('../src/snapshot');
const app = require('../src/app');

function renderProfileEjs(extra = {}) {
  return ejs.renderFile(path.join(ROOT, 'views', 'profile.ejs'), {
    username: 'dark',
    bio: 'Oyun & klip',
    badges: ['special'],
    BADGE_INFO: core.BADGE_INFO,
    BADGE_ORDER: core.BADGE_ORDER,
    createdAt: Date.now() - 100000,
    approvedCount: 7,
    pendingCount: 0,
    totalLikes: 42,
    items: [],
    likedItems: [],
    archivedItems: [],
    limits: { unlimited: false, imageBytes: 10e6, videoBytes: 50e6, videoDurationSec: 120, dailyLimit: 3 },
    remainingToday: 3,
    premium: true,
    theme: null,
    allowedThemes: ['gta', 'ocean'],
    canThemes: true,
    avatarUrl: 'https://res.cloudinary.com/demo/image/upload/v1/a.png',
    canGif: true,
    canStyleName: true,
    nameStyle: { type: 'preset', id: 'sunrise' },
    socialLinks: { discord: 'dark' },
    favoriteSong: null,
    PROFILE_STUDIO_CATALOG: pcMod.PROFILE_STUDIO_CATALOG,
    profileCustomization: pcMod.normalizeCustomization({
      displayName: '',
      pronouns: 'editör',
      bannerUrl: 'https://res.cloudinary.com/demo/image/upload/v1/banner.gif',
      bannerZoom: 165,
      bannerPosX: 28,
      bannerPosY: 72,
      themePrimary: '#1b1438',
      themeAccent: '#7c3aed',
      avatarDecoration: 'aurora-halo',
      profileEffect: 'stardust',
      nameplate: 'cosmic',
      cardFrame: 'double-line',
      nameFont: 'display',
      nameEffect: 'glow',
      statusState: 'gaming',
      statusText: 'Yayında',
    }),
    statusLabelFor: pcMod.statusLabelFor,
    hasCustomLimits: false,
    error: null,
    success: null,
    renderName: core.renderNameHtml,
    ...extra,
  });
}

// ==================== 2. Banner Zoom & Position Backend Validation & Rendering ====================
test('2. profileCustomization bannerZoom (100-250), bannerPosX/Y (0-100) doğrulama, clamp ve GIF uyumu', () => {
  // Varsayılanlar
  const def = pcMod.normalizeCustomization({});
  assert.equal(def.bannerZoom, 100);
  assert.equal(def.bannerPosX, 50);
  assert.equal(def.bannerPosY, 50);

  // Geçerli değerler + GIF afiş
  const ok = pcMod.sanitizeProfileCustomization(
    {
      bannerUrl: 'https://res.cloudinary.com/demo/image/upload/v1/anim.gif',
      bannerPublicId: 'croshy/banners/anim',
      bannerZoom: 185,
      bannerPosX: 22,
      bannerPosY: 84,
    },
    { cloudName: 'demo' }
  );
  assert.equal(ok.ok, true);
  assert.equal(ok.customization.bannerUrl, 'https://res.cloudinary.com/demo/image/upload/v1/anim.gif');
  assert.equal(ok.customization.bannerZoom, 185);
  assert.equal(ok.customization.bannerPosX, 22);
  assert.equal(ok.customization.bannerPosY, 84);

  // Sınır aşımı güvenli clamp edilir
  const clamped = pcMod.sanitizeProfileCustomization({ bannerZoom: 999, bannerPosX: -50, bannerPosY: 250 });
  assert.equal(clamped.ok, true);
  assert.equal(clamped.customization.bannerZoom, 250);
  assert.equal(clamped.customization.bannerPosX, 0);
  assert.equal(clamped.customization.bannerPosY, 100);

  const clampedLow = pcMod.sanitizeProfileCustomization({ bannerZoom: 10 });
  assert.equal(clampedLow.ok, true);
  assert.equal(clampedLow.customization.bannerZoom, 100);

  // Sayısal olmayan / bozuk değerler reddedilir
  assert.equal(pcMod.sanitizeProfileCustomization({ bannerZoom: 'abc' }).ok, false);
  assert.equal(pcMod.sanitizeProfileCustomization({ bannerPosX: true }).ok, false);
  assert.equal(pcMod.sanitizeProfileCustomization({ bannerPosY: NaN }).ok, false);

  // CSS dönüşüm çıktısı
  const style = pcMod.bannerImgStyle({ bannerZoom: 150, bannerPosX: 20, bannerPosY: 80 });
  assert.equal(style, 'object-position:20% 80%;transform:scale(1.5);transform-origin:20% 80%;');
});

test('2. /profile, /u/:username ve hover-card.js bannerZoom/PosX/PosY değerlerini eksiksiz uygular', async () => {
  const profileHtml = await renderProfileEjs();
  assert.ok(profileHtml.includes('object-position:28% 72%;transform:scale(1.65);transform-origin:28% 72%;'));
  assert.ok(profileHtml.includes('id="stBannerEditor"') && profileHtml.includes('id="stBannerStage"'));
  assert.ok(profileHtml.includes('id="stBannerZoom"') && profileHtml.includes('min="100" max="250"'));
  assert.ok(profileHtml.includes('id="stBannerPosX"') && profileHtml.includes('id="stBannerPosY"'));

  const pubHtml = await ejs.renderFile(path.join(ROOT, 'views', 'public-profile.ejs'), {
    profileUsername: 'dark',
    avatarUrl: null,
    nameStyle: null,
    bio: '',
    socialLinks: {},
    favoriteSong: null,
    profileCustomization: pcMod.normalizeCustomization({
      bannerUrl: 'https://res.cloudinary.com/demo/image/upload/v1/anim.gif',
      bannerZoom: 210,
      bannerPosX: 15,
      bannerPosY: 90,
    }),
    statusLabelFor: pcMod.statusLabelFor,
    badges: ['member'],
    BADGE_INFO: core.BADGE_INFO,
    BADGE_ORDER: core.BADGE_ORDER,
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
  assert.ok(pubHtml.includes('object-position:15% 90%;transform:scale(2.1);transform-origin:15% 90%;'));

  const hcJs = read('public/js/hover-card.js');
  assert.ok(hcJs.includes('bannerZoom') && hcJs.includes('bannerPosX') && hcJs.includes('bannerPosY') && hcJs.includes('transform-origin:'));
});

// ==================== 1, 3, 4. Split Düzen, Görsel Kartlar, Tüm Kategori Vurguları & Discord Alt Çubuğu ====================
test('4. Discord 2 sütunlu split düzen, sol canlı önizleme ve 5 kategoride büyük görsel mini profil kartları', async () => {
  const html = await renderProfileEjs();
  const css = read('public/css/style.css');

  // 2 sütun split düzen & max-width: 1160px & top: 84px + sticky üst kapsayıcı koruması
  assert.ok(html.includes('class="studio-split"') && html.includes('studio-left-col') && html.includes('studio-options-col'));
  assert.ok(html.includes('Profilde Nasıl Görünür'));
  assert.ok(css.includes('@media (min-width: 960px)') && css.includes('max-width: 1160px;') && css.includes('top: 84px;'));
  assert.ok(css.includes('@media (max-width: 959px)'));
  assert.ok(/html,\s*body\s*\{[^}]*overflow-x:\s*clip;/.test(css), 'html, body sticky bozan overflow-x: hidden yerine clip kullanmalı');
  assert.ok(/\.studio-sticky-preview\.studio-left-col\s*\{[^}]*position:\s*sticky;[^}]*top:\s*84px;[^}]*align-self:\s*start;/s.test(css));
  assert.ok(/\.studio-split\s*\{[^}]*align-items:\s*start;/s.test(css));

  // 5 görsel önizleme kart kategorisinde .studio-visual-card + .studio-mini-card + .mini-prof-avatar + .mini-bar bulunur
  const dom = new JSDOM(html);
  const doc = dom.window.document;
  for (const secId of ['st-sec-tema', 'st-sec-deko', 'st-sec-efekt', 'st-sec-plaka', 'st-sec-cerceve']) {
    const sec = doc.getElementById(secId);
    assert.ok(sec, 'Bölüm mevcut olmalı: ' + secId);
    const cards = sec.querySelectorAll('.studio-visual-card');
    assert.ok(cards.length >= 4, secId + ' içinde büyük görsel kartlar olmalı');
    for (const c of cards) {
      assert.ok(c.querySelector('.studio-mini-card'), secId + ' kartında mini profil silüeti olmalı');
      assert.ok(c.querySelector('.mini-prof-avatar'), secId + ' kartında yuvarlak avatar silüeti olmalı');
      assert.ok(c.querySelectorAll('.mini-bar').length >= 2, secId + ' kartında isim/bio çubukları olmalı');
    }
  }
  dom.window.close();
});

test('1, 2 & 3. Tüm 9 kategori çipi eşleşir, tekrar tıklamada vurgular; Afiş Zoom/Sürükle ve Discord Alt Çubuğu + Sıfırla tam çalışır', async () => {
  const html = await renderProfileEjs();
  const stripped = html.replace(/<script[^>]*src=[^>]*><\/script>/g, '');
  const dom = new JSDOM(stripped, { url: 'http://localhost/profile', runScripts: 'outside-only' });
  const { window } = dom;
  const doc = window.document;

  const toasts = [];
  window.showToast = (m, t) => toasts.push({ m, t });
  const scrolls = [];
  window.scrollTo = (arg) => scrolls.push(arg);

  // Masaüstü 2 sütun yerleşimi simüle et (sticky sol sütun sağ sütunun solunda)
  doc.querySelector('header.site').getBoundingClientRect = () => ({ top: 0, height: 64, left: 0, right: 1200, width: 1200 });
  doc.getElementById('studioStickyPreview').getBoundingClientRect = () => ({ top: 84, height: 420, left: 40, right: 372, width: 332 });

  const allChips = [...doc.querySelectorAll('.studio-jump-chip')];
  assert.equal(allChips.length, 9, '9 kategori çipi bulunmalı (Yazı & İsim + İsim Rengi dahil)');
  allChips.forEach((chip, i) => {
    const id = chip.dataset.target;
    assert.equal(id, chip.dataset.studioJump, 'data-target ve data-studio-jump eşleşmeli');
    const sec = doc.getElementById(id);
    assert.ok(sec, 'Hedef bölüm DOM içinde olmalı: ' + id);
    sec.getBoundingClientRect = () => ({ top: 300 + i * 240, height: 180, left: 396, right: 1120, width: 724 });
  });

  window.eval(read('public/js/name-style-editor.js'));
  window.eval(read('public/js/profile-studio.js'));

  // 3) Her kategori çipi (özellikle Yazı & İsim ve İsim Rengi) tıklanınca hedef satır vurgulanır ve 2 sütun ofseti (84px) uygulanır
  for (const targetId of ['st-sec-yazi', 'st-sec-isim-rengi', 'st-sec-afis', 'st-sec-tema', 'st-sec-deko', 'st-sec-efekt', 'st-sec-plaka', 'st-sec-cerceve', 'st-sec-durum']) {
    const chip = doc.querySelector(`.studio-jump-chip[data-target="${targetId}"]`);
    chip.click();
    const sec = doc.getElementById(targetId);
    assert.equal(chip.classList.contains('active'), true, targetId + ' çipi aktif olmalı');
    assert.equal(sec.classList.contains('is-highlighted'), true, targetId + ' bölümü vurgulanmalı');
    assert.equal(sec.style.scrollMarginTop, '84px', '2 sütun masaüstünde ofset header + 20 = 84px olmalı');
  }

  // Aynı kategoriye (Yazı & İsim) ardışık ikinci kez tıklandığında vurgu sınıfı reflow sonrası tekrar aktif kalır
  const yaziChip = doc.querySelector('.studio-jump-chip[data-target="st-sec-yazi"]');
  const yaziSec = doc.getElementById('st-sec-yazi');
  yaziChip.click();
  yaziChip.click();
  assert.equal(yaziSec.classList.contains('is-highlighted'), true);

  // 2) Afiş zoom & X/Y kaydırıcıları ve sürükleme canlı önizlemeyi günceller ve alt çubuğu açar
  const bar = doc.getElementById('profileUnsavedBar');
  assert.equal(bar.hidden, true);
  assert.ok(bar.textContent.includes('Dikkat — kaydedilmemiş değişikliklerin var!'));
  assert.equal(doc.getElementById('profileDiscardBtn').textContent.trim(), 'Sıfırla');
  assert.equal(doc.getElementById('profileSaveAllBtn').textContent.trim(), 'Kaydet');

  const zoomInp = doc.getElementById('stBannerZoom');
  zoomInp.value = '200';
  zoomInp.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.equal(bar.hidden, false, 'zoom değişince alt çubuk açılmalı');
  assert.equal(doc.getElementById('stBannerZoomVal').textContent, '%200');
  const prevBannerImg = doc.querySelector('#studioPreviewBanner img');
  assert.ok(prevBannerImg.style.transform.includes('scale(2)'), 'canlı önizleme bannerı anında zoomlanmalı');

  // Sürükle-konumlandır testi
  const stage = doc.getElementById('stBannerStage');
  stage.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 120 });
  stage.dispatchEvent(new window.MouseEvent('pointerdown', { clientX: 200, clientY: 60, button: 0, bubbles: true }));
  stage.dispatchEvent(new window.MouseEvent('pointermove', { clientX: 160, clientY: 48, bubbles: true }));
  stage.dispatchEvent(new window.MouseEvent('pointerup', { clientX: 160, clientY: 48, bubbles: true }));
  // dx = -40 / 400 -> +10% (28 -> 38), dy = -12 / 120 -> +10% (72 -> 82)
  assert.equal(doc.getElementById('stBannerPosX').value, '38');
  assert.equal(doc.getElementById('stBannerPosY').value, '82');
  assert.equal(prevBannerImg.style.objectPosition, '38% 82%');

  // 1) "Sıfırla" butonu tüm değişiklikleri son kayıtlı haline geri alır, canlı önizlemeyi düzeltir ve çubuğu gizler
  doc.getElementById('profileDiscardBtn').click();
  assert.equal(bar.hidden, true, 'Sıfırla sonrası alt çubuk gizlenmeli');
  assert.equal(doc.getElementById('stBannerZoom').value, '165');
  assert.equal(doc.getElementById('stBannerPosX').value, '28');
  assert.equal(doc.getElementById('stBannerPosY').value, '72');
  assert.ok(prevBannerImg.style.transform.includes('scale(1.65)'));

  // CSS z-index: 90 & @keyframes studioHighlight kontrolü
  const css = read('public/css/style.css');
  assert.ok(css.includes('@keyframes studioHighlight'));
  assert.ok(/\.unsaved-bar\s*\{[^}]*z-index:\s*90;/.test(css));

  window.close();
});

test('2 HTTP: /api/profile/save-all ve /api/users/:username/card bannerZoom/PosX/PosY alanlarını kaydeder ve döner', async () => {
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
    findUserByUsername: users.findUserByUsername,
    updateProfileCustomization: users.updateProfileCustomization,
    countFollowers: follows.countFollowers,
    isFollowing: follows.isFollowing,
    isBlocked: blocks.isBlocked,
  };

  try {
    const pwHash = core.hashPassword('Sifre12345!');
    const uMe = {
      id: 'u-bnr-1',
      username: 'bnruser',
      passwordHash: pwHash,
      banned: false,
      badges: ['member'],
      badgeExpiry: {},
      bio: '',
      socialLinks: {},
      favoriteSong: null,
      profileCustomization: {},
      nameStyle: null,
    };
    const adm = { id: 'a-bnr-1', username: 'admbnr', role: 'moderator', passwordHash: pwHash, totpEnabled: false, disabled: false };
    admins.findByUsername = async (n) => (String(n).toLowerCase() === 'admbnr' ? adm : null);
    admins.findById = async (id) => (id === 'a-bnr-1' ? adm : null);
    admins.touchLogin = async () => {};
    identityLinks.findByUser = async (uid) => (uid === 'u-bnr-1' ? { adminKey: 'db:a-bnr-1' } : null);
    identityLinks.findByAdmin = async (k) => (k === 'db:a-bnr-1' ? { userId: 'u-bnr-1' } : null);
    users.findUserById = async (id) => (id === 'u-bnr-1' ? uMe : null);
    users.findUserByUsername = async (n) => (String(n).toLowerCase() === 'bnruser' ? uMe : null);
    users.updateProfileCustomization = async (_id, c) => { uMe.profileCustomization = c; };
    follows.countFollowers = async () => 3;
    follows.isFollowing = async () => false;
    blocks.isBlocked = async () => false;
    snapshotMod.invalidateSnapshot();

    const sidOf = (r) =>
      (r.headers.getSetCookie ? r.headers.getSetCookie() : [r.headers.get('set-cookie')])
        .filter(Boolean)
        .map((c) => c.split(';')[0])
        .find((c) => c.startsWith('croshy.sid=')) || '';

    const r1 = await fetch(base + '/admin/login', {
      method: 'POST',
      redirect: 'manual',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ username: 'admbnr', password: 'Sifre12345!' }),
    });
    const r2 = await fetch(base + '/api/identity/switch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sidOf(r1) },
      body: JSON.stringify({ to: 'user' }),
    });
    const ck = sidOf(r2);

    const badRes = await fetch(base + '/api/profile/save-all', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ck },
      body: JSON.stringify({
        customization: {
          bannerUrl: 'https://res.cloudinary.com/c/image/upload/v1/anim.gif',
          bannerZoom: 'hack',
        },
      }),
    });
    assert.equal(badRes.status, 400);

    const saveRes = await fetch(base + '/api/profile/save-all', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ck },
      body: JSON.stringify({
        customization: {
          bannerUrl: 'https://res.cloudinary.com/c/image/upload/v1/anim.gif',
          bannerZoom: 175,
          bannerPosX: 33,
          bannerPosY: 66,
          profileEffect: 'stardust',
        },
      }),
    });
    assert.equal(saveRes.status, 200);
    const saved = await saveRes.json();
    assert.equal(saved.customization.bannerZoom, 175);
    assert.equal(saved.customization.bannerPosX, 33);
    assert.equal(saved.customization.bannerPosY, 66);

    const cardRes = await fetch(base + '/api/users/bnruser/card');
    assert.equal(cardRes.status, 200);
    const card = await cardRes.json();
    assert.equal(card.profileCustomization.bannerZoom, 175);
    assert.equal(card.profileCustomization.bannerPosX, 33);
    assert.equal(card.profileCustomization.bannerPosY, 66);
  } finally {
    admins.findByUsername = orig.findByUsernameAdm;
    admins.findById = orig.findByIdAdm;
    admins.touchLogin = orig.touchLogin;
    identityLinks.findByUser = orig.findByUser;
    identityLinks.findByAdmin = orig.findByAdmin;
    users.findUserById = orig.findUserById;
    users.findUserByUsername = orig.findUserByUsername;
    users.updateProfileCustomization = orig.updateProfileCustomization;
    follows.countFollowers = orig.countFollowers;
    follows.isFollowing = orig.isFollowing;
    blocks.isBlocked = orig.isBlocked;
    snapshotMod.invalidateSnapshot();
    if (server.closeAllConnections) server.closeAllConnections();
    await new Promise((r) => server.close(r));
  }
});
