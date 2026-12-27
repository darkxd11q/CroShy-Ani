require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const ejs = require('ejs');
const { JSDOM } = require('jsdom');
const app = require('../src/app');
const activeUsers = require('../src/activeUsers');
const { RELEASES, LATEST } = require('../src/releases');

const ROOT = path.join(__dirname, '..');

let server;
let base;
test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      base = 'http://127.0.0.1:' + server.address().port;
      resolve();
    });
  });
});
test.after(() => server && server.close());

async function adminLogin(u, p) {
  const r = await fetch(base + '/admin/login', {
    method: 'POST',
    redirect: 'manual',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ username: u, password: p }),
  });
  const cookie = (r.headers.getSetCookie ? r.headers.getSetCookie() : [r.headers.get('set-cookie')])
    .filter(Boolean)
    .map((c) => c.split(';')[0])
    .join('; ');
  return { status: r.status, cookie };
}

test('canlı aktif kullanıcı takibi: misafir ve girişli ayrımı, girişte tekilleştirme, süre dolumu ve admin hariç tutma', () => {
  activeUsers._resetForTests();
  const t0 = 1_700_000_000_000;

  // Statik dosya ve admin paneli istekleri sayılmaz
  activeUsers.touchVisitor({ path: '/css/style.css', ip: '1.1.1.1', headers: { 'user-agent': 'UA1' } }, t0);
  activeUsers.touchVisitor({ path: '/admin', ip: '1.1.1.1', headers: { 'user-agent': 'UA1' } }, t0);
  activeUsers.touchVisitor({ path: '/api/admin/active-users', ip: '1.1.1.1', headers: { 'user-agent': 'UA1' } }, t0);
  assert.equal(activeUsers.getActiveSummary(t0).total, 0);

  // 2 farklı misafir + 1 girişli kullanıcı
  activeUsers.touchVisitor({ path: '/', ip: '10.0.0.1', headers: { 'user-agent': 'Chrome' } }, t0);
  activeUsers.touchVisitor({ path: '/ara', ip: '10.0.0.2', headers: { 'user-agent': 'Firefox' } }, t0 + 1000);
  activeUsers.touchVisitor(
    { path: '/profile', ip: '10.0.0.3', headers: { 'user-agent': 'Safari' }, session: { userId: 'u1', username: 'ayse' } },
    t0 + 2000
  );

  let s = activeUsers.getActiveSummary(t0 + 3000);
  assert.equal(s.total, 3);
  assert.equal(s.loggedInCount, 1);
  assert.equal(s.guestCount, 2);
  assert.deepEqual(s.users.map((u) => u.username), ['ayse']);

  // 10.0.0.1 misafiri giriş yapınca eski misafir kaydı düşmeli (çift sayım olmamalı)
  activeUsers.touchVisitor(
    { path: '/', ip: '10.0.0.1', headers: { 'user-agent': 'Chrome' }, session: { userId: 'u2', username: 'mehmet' } },
    t0 + 4000
  );
  s = activeUsers.getActiveSummary(t0 + 5000);
  assert.equal(s.total, 3);
  assert.equal(s.loggedInCount, 2);
  assert.equal(s.guestCount, 1);
  assert.deepEqual(s.users.map((u) => u.username), ['mehmet', 'ayse']);

  // 90 saniyeden eski kayıtlar otomatik düşer
  const expiredAt = t0 + activeUsers.ACTIVE_WINDOW_MS + 5000;
  s = activeUsers.getActiveSummary(expiredAt);
  assert.equal(s.total, 0);
  assert.equal(s.loggedInCount, 0);
  assert.equal(s.guestCount, 0);
  assert.deepEqual(s.users, []);
});

test('/api/ping ve /api/admin/active-users yetkilendirme ve yanıt doğrulaması', async () => {
  activeUsers._resetForTests();

  // Girişsiz kullanıcı admin aktif-kullanıcı ucuna erişemez
  const unauth = await fetch(base + '/api/admin/active-users');
  assert.equal(unauth.status, 401);

  // Ziyaretçi kalp atışı 204 döner ve aktif listeye kaydeder
  const ping = await fetch(base + '/api/ping', {
    method: 'POST',
    headers: { 'User-Agent': 'CroShyTestAgent/1.0' },
  });
  assert.equal(ping.status, 204);

  // Hem moderatör hem süper admin canlı özeti okuyabilir
  const { cookie } = await adminLogin('testmod', 'testpass');
  const res = await fetch(base + '/api/admin/active-users', { headers: { Cookie: cookie } });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(data.total >= 1);
  assert.equal(data.total, data.loggedInCount + data.guestCount);
  assert.ok(Array.isArray(data.users));
});

test('admin paneli: onay bekleyen karusel gönderisinin TÜM fotoğrafları görünür ve lightbox slaytlar arasında gezer', () => {
  const adminTpl = fs.readFileSync(path.join(ROOT, 'views', 'admin.ejs'), 'utf8');
  const html = ejs.render(
    adminTpl,
    {
      activeUsers: { total: 4, loggedInCount: 2, guestCount: 2, users: [{ username: 'ayse', lastSeen: Date.now() }, { username: 'can', lastSeen: Date.now() }] },
      pending: [
        {
          id: 'car-1',
          url: 'https://res.cloudinary.com/c/image/upload/v1/p1.jpg',
          type: 'image',
          mediaItems: [
            { url: 'https://res.cloudinary.com/c/image/upload/v1/p1.jpg', publicId: 'p1', type: 'image' },
            { url: 'https://res.cloudinary.com/c/image/upload/v1/p2.jpg', publicId: 'p2', type: 'image' },
            { url: 'https://res.cloudinary.com/c/video/upload/v1/v3.mp4', publicId: 'v3', type: 'video' },
          ],
          uploaderName: 'ayse',
          caption: 'Karusel test',
          createdAt: Date.now(),
        },
      ],
      approvedCount: 0,
      approvedItems: [],
      approvedTotal: 0,
      deletedItems: [],
      deleteRetentionMs: 86400000,
      username: 'dxrks91',
      adminRole: 'superadmin',
      bans: [],
      customLimitUsers: [],
      settings: { dailySubmitLimit: 2, maxImageBytes: 1, maxVideoBytes: 1, maxVideoDurationSec: 150 },
      badgeUsers: [],
      weeklyLeaderboard: { topSubmitters: [], topLiked: [] },
      BADGE_INFO: { special: { label: 'ÖZEL', icon: '💜', className: 'badge-special' } },
      BADGE_ORDER: ['special'],
      redeemCodeList: [],
      feedbackList: [],
      bannedUsers: [],
      reportGroups: [],
      adminList: [],
      auditList: [],
      reasonLabels: { spam: 'Spam' },
      myAdmin: { isDb: false, totpEnabled: false, mustChange: false, canLink: false, linkedUser: null },
    },
    { filename: path.join(ROOT, 'views', 'admin.ejs') }
  );

  const stripped = html.replace(/<script[^>]*src=[^>]*><\/script>/g, '');
  const dom = new JSDOM(stripped, { url: 'http://localhost/admin', pretendToBeVisual: true, runScripts: 'outside-only' });
  const w = dom.window;
  const doc = w.document;
  w.HTMLMediaElement.prototype.play = () => Promise.resolve();
  w.HTMLMediaElement.prototype.pause = () => {};
  w.fetch = async () => ({ ok: true, status: 200, json: async () => ({ total: 4, loggedInCount: 2, guestCount: 2, users: [] }) });

  // Canlı aktif kullanıcı kartı
  assert.equal(doc.getElementById('activeTotalCount').textContent, '4');
  assert.equal(doc.getElementById('activeLoggedCount').textContent, '2');
  assert.equal(doc.getElementById('activeGuestCount').textContent, '2');
  assert.match(doc.getElementById('activeUsersList').textContent, /@ayse/);
  assert.match(doc.getElementById('activeUsersList').textContent, /@can/);

  // Karusel onay satırında 3 medyanın hepsi çizilmiş olmalı
  const row = doc.querySelector('#pending-list .pending-item[data-id="car-1"]');
  assert.ok(row, 'bekleyen karusel satırı bulunamadı');
  const thumbs = [...row.querySelectorAll('.pending-media-strip.is-multi .thumb')];
  assert.equal(thumbs.length, 3, 'karuseldeki 3 medya öğesinin tamamı görünmeli');
  assert.deepEqual(
    thumbs.map((t) => t.querySelector('.pending-slide-badge').textContent.trim()),
    ['1/3', '2/3', '3/3']
  );
  assert.match(row.querySelector('.info .name').textContent, /karusel · 1 video \+ 2 fotoğraf/);

  // Lightbox + admin.js: 2. fotoğrafa tıklayınca 2/3 açılır ve sonrakiyle 3/3 (video) gösterilir
  w.eval(fs.readFileSync(path.join(ROOT, 'public/js/lightbox.js'), 'utf8') + '\n' + fs.readFileSync(path.join(ROOT, 'public/js/admin.js'), 'utf8'));
  thumbs[1].click();
  const lb = doc.getElementById('lightbox');
  assert.ok(lb && lb.classList.contains('open'));
  assert.equal(lb.querySelector('.lightbox-counter').textContent, '2 / 3');
  assert.match(lb.querySelector('.lightbox-media img').src, /p2\.jpg/);
  lb.querySelector('.lightbox-next').click();
  assert.equal(lb.querySelector('.lightbox-counter').textContent, '3 / 3');
  assert.ok(lb.querySelector('.lightbox-media video'), '3. slayt video olarak açılmalı');
  w.close();
});

test('Neler Yeni (src/releases.js): kullanıcıya yönelik yenilikler yer alır; admin ve tasarım/AI slop değişikliği yazılmaz', () => {
  const relB = RELEASES.find((r) => r.id === '2026-12-b');
  assert.ok(relB, '2026-12-b sürüm notu korunmalı');
  const fullTextOf = (rel) =>
    [rel.title, rel.subtitle, ...rel.slides.flatMap((s) => [s.title, s.text, ...(s.bullets || [])])]
      .join(' ')
      .toLocaleLowerCase('tr');

  const fullText = fullTextOf(relB);
  const required = [
    'liderlik tablosu',
    '/liderler',
    'kısayol',
    'hikâye kartı',
    '1080×1920',
    'medya türü filtresi',
    'yukarı çık',
    'benzer anılar',
    'profil katkı seviyesi',
    'haftalık seri',
    'hız ve sayfa geçiş optimizasyonu',
  ];
  for (const needle of required) {
    assert.ok(fullText.includes(needle), 'Neler Yeni eksik madde: ' + needle);
  }

  // Tasarım / AI slop ve admin paneli güncellemeleri Neler Yeni'de yer almamalı (eski ve güncel sürümde)
  const forbidden = ['ai slop', 'oval', 'elips', 'border-radius', 'hap şekl', 'admin', 'yönetim'];
  for (const target of [fullText, fullTextOf(LATEST)]) {
    for (const bad of forbidden) {
      assert.ok(!target.includes(bad), 'Neler Yeni bu ifadeyi içermemeli: ' + bad);
    }
  }
});

test('CSS: keskin border-radius (--radius: 8px) ve yeni bileşen stilleri mevcut', () => {
  const css = fs.readFileSync(path.join(ROOT, 'public/css/style.css'), 'utf8');
  assert.match(css, /--radius:\s*8px/);
  assert.match(css, /\.live-active-card\s*\{/);
  assert.match(css, /\.pending-media-strip\s*\{/);
  assert.match(css, /\.nav-progress\s*\{/);
  assert.match(css, /\.memory-skeleton-grid\s*\{/);
});
