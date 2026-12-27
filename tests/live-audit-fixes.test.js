const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const { possessiveTr } = require('../src/lib/turkish');

test('possessiveTr: Türkçe iyelik ekini ünlü uyumuna göre doğru üretir', () => {
  assert.equal(possessiveTr('dark'), "dark'ın");
  assert.equal(possessiveTr('cro'), "cro'nun");
  assert.equal(possessiveTr('ahmet'), "ahmet'in");
  assert.equal(possessiveTr('ayşe'), "ayşe'nin");
  assert.equal(possessiveTr('ömer'), "ömer'in");
  assert.equal(possessiveTr('gül'), "gül'ün");
  assert.equal(possessiveTr('yusuf'), "yusuf'un");
  assert.equal(possessiveTr('ali'), "ali'nin");
  assert.equal(possessiveTr('kisi1'), "kisi1'in");
  assert.equal(possessiveTr('kisi2'), "kisi2'nin");
  assert.equal(possessiveTr('kisi6'), "kisi6'nın");
  assert.ok(possessiveTr('kisi10') === "kisi10'un");
  assert.equal(possessiveTr('kisi20'), "kisi20'nin");
  assert.equal(possessiveTr('kisi100'), "kisi100'ün");
  assert.equal(possessiveTr(''), '');
});

test('Derin denetim regresyonları: tüm sayfalarda icons.js, /tag/:tag tıklama, loadMore ve karusel genişliği', () => {
  const pagesWithIcons = [
    'public/index.html', 'public/404.html', 'protected/upload.html',
    'views/admin.ejs', 'views/admin-login.ejs', 'views/login.ejs',
    'views/register.ejs', 'views/forgot-password.ejs', 'views/redeem.ejs',
    'views/legal.ejs', 'views/search.ejs', 'views/leaderboard.ejs',
    'views/memory.ejs', 'views/profile.ejs', 'views/public-profile.ejs',
    'views/collections.ejs', 'views/collection.ejs', 'views/tag.ejs',
    'views/wrapped.ejs', 'views/recovery-codes.ejs',
  ];
  for (const p of pagesWithIcons) {
    assert.ok(read(p).includes('/js/icons.js'), `${p} icons.js yüklemeli`);
  }

  const mainJs = read('public/js/main.js');
  assert.ok(mainJs.includes('if (tagParam)'), 'Ana sayfa kartlarındaki /tag/:tag linkleri normal gezinmeye izin vermeli');
  assert.ok(mainJs.includes('hasMore = !!data.hasMore && items.length < total'), 'loadMore toplam yüklenen öğe sayısına göre hasMore hesaplamalı');

  const memJs = read('public/js/memory-page.js');
  assert.ok(memJs.includes('href="/tag/${encodeURIComponent(tag.toLowerCase())}"'), 'İyimser yorumlar /tag/:tag linki üretmeli');

  const fbJs = read('public/js/feedback-widget.js');
  assert.ok(fbJs.includes("CroshyIcons.svg('messageCircle'") && fbJs.includes("e.key === 'Escape'"));

  const css = read('public/css/style.css');
  assert.ok(css.includes('.memory-media:has(.memory-carousel)'));
  assert.ok(css.includes('body.has-cookie-bar .fb-panel'));
  assert.ok(css.includes('rgba(var(--p2-rgb, 139, 92, 246), 0.32)'));
});

test('Genel CSS & Layout: [hidden], sticky footer, Neler Yeni z-index ve çerez bandı boşluğu', () => {
  const css = read('public/css/style.css');
  assert.ok(css.includes('[hidden] { display: none !important; }'));
  assert.ok(/body\s*\{[^}]*min-height:\s*100vh[^}]*display:\s*flex[^}]*flex-direction:\s*column/s.test(css));
  assert.ok(/footer\.site\s*\{[^}]*margin-top:\s*auto/s.test(css));
  assert.ok(css.includes('body.has-cookie-bar'));
  assert.ok(css.includes('.cookie-dismiss'));
  assert.ok(/\.wn-aura\s*\{[^}]*z-index:\s*0;\s*pointer-events:\s*none/s.test(css));
  assert.ok(/\.wn-card\s*>\s*\.wn-skip[\s\S]*?z-index:\s*10/s.test(css));
  assert.ok(/\.wn-head\s*\{[^}]*pointer-events:\s*none/s.test(css));
});

test('Genel Şablonlar: tüm sayfalarda ortak footer linkleri, karanlık ByNoGame ikonu ve ayırt edilebilir Instagram etiketleri', () => {
  const pages = [
    'public/index.html',
    'protected/upload.html',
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
  for (const p of pages) {
    const html = read(p);
    assert.ok(!html.includes('social-bynogame.png'), `${p} içinde eski beyaz ByNoGame logosu kalmamalı`);
    assert.ok(!html.includes('Instagram 2'), `${p} içinde "Instagram 2" etiketi kalmamalı`);
    assert.ok(html.includes('Instagram (@croshymc)'), `${p} içinde Instagram (@croshymc) olmalı`);
    assert.ok(html.includes('Instagram (@crofasulye)'), `${p} içinde Instagram (@crofasulye) olmalı`);
    assert.ok(html.includes('/gizlilik') && html.includes('/kosullar') && html.includes('/cerezler'), `${p} footer yasal linkleri içermeli`);
  }
  const legal = read('views/legal.ejs');
  assert.ok(legal.includes('/js/icons.js') && legal.includes('/js/auth-nav.js') && legal.includes('/js/instant-search.js'));
});

test('Çerez bandı & Neler Yeni JS: /cerezler metin uyumu, kapatma düğmesi ve SVG x ikonu', () => {
  const cb = read('public/js/cookie-banner.js');
  assert.ok(cb.includes('zorunlu ve tercih çerezleri'));
  assert.ok(cb.includes('cookie-dismiss'));
  assert.ok(cb.includes('has-cookie-bar'));

  const wn = read('public/js/whats-new.js');
  assert.ok(wn.includes("CroshyIcons.svg('x'"));
  assert.ok(wn.includes("e.key === 'Escape'"));
});

test('Ana Sayfa: ayrı card-media/card-footer, tek 1/3 karusel rozeti, yatay kart butonları ve dengeli grid', () => {
  const mainJs = read('public/js/main.js');
  const css = read('public/css/style.css');
  assert.ok(mainJs.includes('<div class="card-media">'));
  assert.ok(mainJs.includes('card-footer-actions'));
  assert.ok(!mainJs.includes('Medya</span>'));
  assert.ok(mainJs.includes('hasMore = !!data.hasMore && data.items.length < total'));
  assert.ok(/\.memory-timeline\s*\{[^}]*display:\s*grid;\s*grid-template-columns:\s*repeat\(2/s.test(css));
  assert.ok(/\.memory-card\s+\.card-footer-actions\s*\{[^}]*flex-direction:\s*row/s.test(css));
  assert.ok(/\.card-tools\s*\{[^}]*flex-direction:\s*row/s.test(css));
  assert.ok(/\.memory-card\s+\.carousel-counter\s*\{[^}]*top:\s*12px;\s*right:\s*12px/s.test(css));
});

test('Anı Detay Sayfası: 3 sütunlu komşu barı, sabit yorum beğeni hizası, dar medya kenarlıksız görünüm', () => {
  const css = read('public/css/style.css');
  const mem = read('views/memory.ejs');
  const cmt = read('views/partials/comment.ejs');
  assert.ok(/\.memory-neighbors\s*\{[^}]*display:\s*grid;\s*grid-template-columns:\s*1fr auto 1fr/s.test(css));
  assert.ok(/\.comment\s*\{[^}]*display:\s*grid;\s*grid-template-columns:\s*auto minmax\(0, 1fr\) 36px/s.test(css));
  assert.ok(/\.comment\.is-pinned\s*\{[^}]*border-color:/s.test(css));
  assert.ok(/\.memory-media\s*\{[^}]*width:\s*fit-content/s.test(css));
  assert.ok(!mem.includes('Rastgele Anı') && !mem.includes('← Tüm Anılar'));
  // ul.replies must be a direct child of .comment (after .comment-like) for right-edge alignment
  assert.ok(cmt.indexOf('comment-like') < cmt.indexOf('ul class="replies"'));
});

test('Profil, Arama, Liderler, Yükleme ve Kurtarma Kodları düzeltmeleri', () => {
  const pub = read('views/public-profile.ejs');
  const searchJs = read('public/js/search-page.js');
  const lbJs = read('public/js/leaderboard.js');
  const upHtml = read('protected/upload.html');
  const upJs = read('public/js/upload.js');
  const authNav = read('public/js/auth-nav.js');
  const recEjs = read('views/recovery-codes.ejs');
  const css = read('public/css/style.css');

  // Profil
  assert.ok(pub.includes('_hasElevatedBadge') && pub.includes('_possTr(profileUsername)'));
  assert.ok(pub.includes('public-play-corner'));
  assert.ok(/\.pinned-card img\s*\{[^}]*aspect-ratio:\s*16 \/ 10/s.test(css));
  assert.ok(css.includes('.public-tabs .profile-tab') && css.includes('text-transform: none'));

  // Arama
  assert.ok(searchJs.includes('is-searching') && searchJs.includes('Filtreyi temizle') && searchJs.includes('Popüler etiketler'));

  // Liderler
  assert.ok(lbJs.includes('URLSearchParams') && lbJs.includes('history.replaceState'));
  assert.ok(/\.lb-podium\s*\{[^}]*display:\s*flex;[\s\S]*?justify-content:\s*center/s.test(css));

  // Yükleme
  const uploadMentions = (upHtml.match(/en fazla 3 medya/gi) || []).length + (upJs.match(/en fazla 3 medya/gi) || []).length;
  assert.equal(uploadMentions, 1, 'Upload ekranında "en fazla 3 medya" yalnızca bir kez geçmeli');
  assert.ok(upHtml.includes('Fotoğraf veya Video <span style="color:var(--accent-2);">*</span>'));
  assert.ok(css.includes('.upload-wrap.upload-page-wrap') && css.includes('.field .tag-input input[type="text"]'));
  assert.ok(!authNav.includes("location.pathname === '/upload'"));

  // Kurtarma kodları
  assert.ok(recEjs.includes('recovery-eyebrow-wrap') && recEjs.includes('recovery-checkbox') && recEjs.includes('recovery-continue'));
  assert.ok(css.includes('accent-color: var(--accent-1)'));
});
