require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const ejs = require('ejs');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('1. /redeem kutlama modalı: opak koyu arka plan, blur ve halka çakışma önlemi', () => {
  const css = read('public/css/style.css');
  assert.ok(/\.reveal-card\s*\{[^}]*backdrop-filter:\s*blur\(12px\)/s.test(css));
  assert.ok(/\.reveal-card\s*\{[^}]*background:\s*rgba\(16,\s*13,\s*28,\s*0\.92\)/s.test(css));
  assert.ok(/\.reveal-plus\s+\.reveal-card\s*\{[^}]*background:\s*rgba\(10,\s*20,\s*42,\s*0\.92\)/s.test(css));
  assert.ok(/\.reveal-rings\s*\{[^}]*pointer-events:\s*none;\s*z-index:\s*0/s.test(css));
  assert.ok(/\.reveal-kicker\s*\{[^}]*position:\s*relative;\s*z-index:\s*2;\s*margin-top:\s*26px/s.test(css));
  assert.ok(/@keyframes ringOut[\s\S]*?scale\(1\.75\)/.test(css));
});

test('2 & 5 & 6. /profile: ÖZEL/Plus sınır metni, günlük hak, GIF notu, ortalı HESABIM rozeti ve temiz header', () => {
  const tpl = read('views/profile.ejs');
  const file = path.join(ROOT, 'views', 'profile.ejs');
  const baseData = {
    username: 'dark',
    bio: '',
    badges: ['member'],
    BADGE_ORDER: ['special', 'plus', 'member'],
    BADGE_INFO: {
      special: { label: 'ÖZEL', className: 'badge-special', icon: '💜' },
      plus: { label: 'Plus', className: 'badge-plus', icon: '💠' },
      member: { label: 'Üye', className: 'badge-member', icon: '•' },
    },
    createdAt: Date.now(),
    approvedCount: 2,
    pendingCount: 0,
    totalLikes: 5,
    items: [],
    likedItems: [],
    limits: { unlimited: false, premium: false, imageBytes: 10 * 1024 * 1024, videoBytes: 50 * 1024 * 1024, videoDurationSec: 120, dailyLimit: 2 },
    todayCount: 1,
    remainingToday: 1,
    theme: '',
    allowedThemes: [],
    canThemes: false,
    canGif: false,
    canStyleName: false,
    hasCustomLimits: false,
    error: null,
    success: null,
    renderName: (u) => u,
    PROFILE_STUDIO_CATALOG: require('../src/lib/profileCustomization').PROFILE_STUDIO_CATALOG,
    profileCustomization: {
      displayName: '', pronouns: '', bannerColor: '', bannerUrl: '',
      themePrimary: '', themeAccent: '', avatarDecoration: 'none', profileEffect: 'none',
      nameplate: 'none', cardFrame: 'none', nameFont: 'default', nameEffect: 'none',
      statusState: 'none', statusText: '',
    },
    statusLabelFor: () => '',
  };

  // Normal üye
  const regularHtml = ejs.render(tpl, baseData, { filename: file });
  assert.ok(regularHtml.includes('Site genelindeki varsayılan sınırlar geçerli.'));
  assert.ok(regularHtml.includes('Günlük hak: <strong>1/2</strong>'));
  assert.ok(!regularHtml.includes('GIF profil fotoğrafı desteklenir.'));
  assert.ok(regularHtml.includes('class="profile-eyebrow-wrap"><span class="eyebrow">Hesabım</span>'));
  assert.ok(!regularHtml.includes('<a href="/upload" class="btn small">Anı Ekle</a>'));

  // ÖZEL üye
  const specialHtml = ejs.render(tpl, {
    ...baseData,
    badges: ['special', 'member'],
    canGif: true,
    limits: { ...baseData.limits, premium: true, dailyLimit: 3 },
    todayCount: 0,
    remainingToday: 3,
  }, { filename: file });
  assert.ok(specialHtml.includes('ÖZEL üyelik sınırların geçerli (varsayılanın %50 üzerinde).'));
  assert.ok(specialHtml.includes('Günlük hak: <strong>3/3</strong>'));
  assert.ok(specialHtml.includes('GIF profil fotoğrafı desteklenir.'));
  assert.ok(!specialHtml.includes('Site genelindeki varsayılan sınırlar geçerli.'));

  // Upload static fallback buttons temiz + auth-nav +Anı Ekle gizlenmiyor
  const upHtml = read('protected/upload.html');
  assert.ok(!upHtml.includes('<a href="/profile" class="btn small">Profilim</a>'));
  assert.ok(!upHtml.includes('← Ana Sayfa'));
  const authNav = read('public/js/auth-nav.js');
  assert.ok(!authNav.includes("location.pathname === '/upload'"));

  // core.js buildOwnProfileData todayCount ve remainingToday döndürür
  const coreSrc = read('src/core.js');
  assert.ok(coreSrc.includes("logs.countToday('u:' + userId)"));
  assert.ok(coreSrc.includes('remainingToday,'));
});

test('3. POST /profile/update-theme yönlendirmesi ve GET /profile mesajları', () => {
  const src = read('src/routes/profile.js');
  assert.ok(src.includes("res.redirect('/profile?theme_ok='"));
  assert.ok(src.includes("res.redirect('/profile?theme_err='"));
  assert.ok(src.includes("req.query.theme_ok === '1'"));
  assert.ok(src.includes("req.query.theme_err === 'reward'"));
});

test('4. İsim rengi editörü: hazır gradyan preset seçimi harf renk kutularını senkronize eder', () => {
  const js = read('public/js/name-style-editor.js');
  const dom = new JSDOM(`
    <div id="nameStyleEditor" data-name="dark" data-style="null">
      <div id="namePreview"></div>
      <button type="button" class="name-preset" data-preset="sunrise">Gün Doğumu</button>
      <button type="button" class="name-preset" data-preset="ocean">Okyanus</button>
      <button type="button" class="name-preset" data-preset="mint">Nane</button>
      <button type="button" class="name-preset clear" data-preset="none">Düz</button>
      <div id="nameLetters"></div>
      <button type="button" id="nameStyleSave">Kaydet</button>
      <span id="nameStyleStatus"></span>
    </div>
  `, { runScripts: 'dangerously' });
  dom.window.eval(js);
  const doc = dom.window.document;
  const inputs = () => [...doc.querySelectorAll('#nameLetters input[type="color"]')];
  assert.equal(inputs().length, 4);

  doc.querySelector('[data-preset="sunrise"]').click();
  const s = inputs().map((i) => i.value.toLowerCase());
  assert.equal(s[0], '#f97316');
  assert.equal(s[3], '#a855f7');
  assert.notEqual(s[1], s[2]);

  doc.querySelector('[data-preset="ocean"]').click();
  const o = inputs().map((i) => i.value.toLowerCase());
  assert.equal(o[0], '#22d3ee');
  assert.equal(o[3], '#8b5cf6');

  doc.querySelector('[data-preset="mint"]').click();
  const m = inputs().map((i) => i.value.toLowerCase());
  assert.equal(m[0], '#34d399');
  assert.equal(m[3], '#fde047');

  doc.querySelector('[data-preset="none"]').click();
  assert.deepEqual(inputs().map((i) => i.value.toLowerCase()), ['#ffffff', '#ffffff', '#ffffff', '#ffffff']);
});

test('7. Neler Yeni (src/releases.js): 2026-12-v2.0 tüm istenen kullanıcı özelliklerini kapsar, admin notu yoktur', () => {
  const { LATEST, AURAS } = require('../src/releases');
  assert.equal(LATEST.id, '2026-12-v2.0');
  assert.equal(LATEST.slides.length, 6);
  assert.equal(new Set(LATEST.slides.map((s) => s.aura)).size, 6);
  for (const s of LATEST.slides) assert.ok(AURAS.includes(s.aura));
  const txt = JSON.stringify(LATEST).toLocaleLowerCase('tr');
  for (const needle of [
    'hover mini profil kartı',
    'öne çıkanlar',
    'herkese açık koleksiyonlar',
    'canlı akış',
    'kişi etiketleme',
    'odak noktası',
    'renk filtresi',
    '/tag/:tag',
    'benzer anılar',
    'zamanlanmış paylaşım',
    'aktif oturumlar',
    'veri tasarrufu modu',
    'alt metni',
    'hızlı erişim menüsü',
    'arama',
  ]) {
    assert.ok(txt.includes(needle), 'Eksik Neler Yeni maddesi: ' + needle);
  }
  for (const bad of ['admin', 'yönetim', 'ai slop', 'oval', 'border-radius']) {
    assert.ok(!txt.includes(bad), 'Yasaklı ifade bulundu: ' + bad);
  }
});
