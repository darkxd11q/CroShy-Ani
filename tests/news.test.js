require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const MW = require('../public/js/media-window.js');
const { RELEASES, LATEST, AURAS } = require('../src/releases');
const core = require('../src/core');
const admins = require('../admins');
const users = require('../users');
const totp = require('../src/lib/totp');
const app = require('../src/app');

test('duyuru verisi: sürüm kimlikleri benzersiz, her slaytta aura/başlık/metin var', () => {
  assert.equal(new Set(RELEASES.map((r) => r.id)).size, RELEASES.length);
  assert.equal(LATEST, RELEASES[RELEASES.length - 1]);
  assert.ok(LATEST.slides.length >= 3 && LATEST.slides.length <= 7);
  const ids = new Set();
  for (const s of LATEST.slides) {
    assert.ok(AURAS.includes(s.aura), 'bilinmeyen aura: ' + s.aura);
    assert.ok(s.title && s.text && s.emoji && s.short, 'eksik alan: ' + s.id);
    assert.ok(Array.isArray(s.particles) && s.particles.length > 0);
    assert.ok(!ids.has(s.id)); ids.add(s.id);
  }
  // her slayt FARKLI aura (özelliğe özgü animasyon)
  assert.equal(new Set(LATEST.slides.map((s) => s.aura)).size, LATEST.slides.length);
});

test('medya ön yükleme: 2. videoya kadar (aradaki fotoğraflar dahil), sonrası yüklenmez', () => {
  const t = (spec) => [...spec].map((c) => (c === 'v' ? 'video' : 'image'));
  const sorted = (set) => [...set].sort((a, b) => a - b);
  // p p p p v p p v p p p  (görünen: 0-1)
  assert.deepEqual(sorted(MW.compute(t('ppppvppvppp'), 0, 1)), [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.equal(MW.MAX_VIDEOS, 2);
  assert.equal(MW.MAX_PHOTOS, 20);
});

test('medya ön yükleme: video gelmezse en fazla 20 fotoğraf; 1 video + fotoğraflarda da 20 sınırı', () => {
  const photos = Array(40).fill('image');
  assert.equal(Math.max(...MW.compute(photos, 0, 1)), 21); // 0,1 görünen + 20 fotoğraf (2..21)
  const one = ['image', 'image', 'video', ...Array(30).fill('image')];
  assert.equal(Math.max(...MW.compute(one, 0, 1)), 22); // video + 20 fotoğraf
});

test('medya ön yükleme: görünenin hemen üstündeki 2 kart yüklü kalır, sınırlar taşmaz', () => {
  const types = Array(30).fill('image');
  const set = MW.compute(types, 10, 11);
  assert.ok(set.has(8) && set.has(9) && !set.has(7));
  assert.deepEqual([...MW.compute([], 0, 0)], []);
  assert.deepEqual([...MW.compute(['image'], 5, 9)], [0]);
});

let server; let base;
test.before(async () => { await new Promise((r) => { server = app.listen(0, () => { base = 'http://127.0.0.1:' + server.address().port; r(); }); }); });
test.after(() => server && server.close());
const j = async (p, o) => (await fetch(base + p, o)).json();

test('"Neler yeni?" API: kaydı olmayan ve eski sürümü gören herkes görür; güncel olan görmez; önizleme', async () => {
  const first = await j('/api/whats-new'); // hiç kaydı olmayan HERKES (misafir/admin dahil) duyuruyu görür
  assert.equal(first.release.id, LATEST.id); assert.equal(first.firstVisit, undefined);
  const old = await j('/api/whats-new?seen=eski-surum');
  assert.equal(old.release.id, LATEST.id); assert.equal(old.release.slides.length, LATEST.slides.length);
  assert.equal((await j('/api/whats-new?seen=' + LATEST.id)).release, null);
  assert.equal((await j('/api/whats-new?force=1&seen=' + LATEST.id)).release.id, LATEST.id);
  const bad = await fetch(base + '/api/whats-new/seen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: 'uydurma' }) });
  assert.equal(bad.status, 400);
  const ok = await fetch(base + '/api/whats-new/seen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: LATEST.id }) });
  assert.equal(ok.status, 200);
});

