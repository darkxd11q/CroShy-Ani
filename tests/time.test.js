require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const { startOfTodayTR, nextMidnightTR, DAY_MS } = require('../src/lib/time');

test('günlük hak Türkiye saatiyle gece yarısı yenilenir (UTC değil)', () => {
  const t = (s) => Date.parse(s);
  // 23:59 TR (= 20:59 UTC) hâlâ "bugün"; başlangıç bir önceki gün 00:00 TR (= 21:00 UTC)
  assert.equal(startOfTodayTR(t('2026-10-09T20:59:59Z')), t('2026-10-08T21:00:00Z'));
  // 00:00 TR (= 21:00 UTC) yeni gün
  assert.equal(startOfTodayTR(t('2026-10-09T21:00:00Z')), t('2026-10-09T21:00:00Z'));
  // 03:00 TR (UTC gece yarısı): eski sistemde burada sıfırlanıyordu — artık sıfırlanmaz
  assert.equal(startOfTodayTR(t('2026-10-09T00:00:00Z')), t('2026-10-08T21:00:00Z'));
  assert.equal(nextMidnightTR(t('2026-10-09T10:00:00Z')), t('2026-10-09T21:00:00Z'));
  assert.equal(nextMidnightTR(t('2026-10-09T10:00:00Z')) - startOfTodayTR(t('2026-10-09T10:00:00Z')), DAY_MS);
});

const { formatRelativeTime: rel, formatFullDate } = require('../src/lib/time');
const clientTime = require('../public/js/time-ago.js');
const NOW = Date.parse('2026-11-26T12:00:00Z');
const ago = (ms) => NOW - ms;
const SEC = 1000; const MIN = 60 * SEC; const HOUR = 60 * MIN; const DAYMS = 24 * HOUR;

test('göreceli zaman: "az önce" / dakika "d" / saat "s" sınırları', () => {
  assert.equal(rel(ago(0), NOW), 'az önce');
  assert.equal(rel(ago(59 * SEC + 999), NOW), 'az önce');
  assert.equal(rel(ago(60 * SEC), NOW), '1d');
  assert.equal(rel(ago(59 * MIN + 59 * SEC), NOW), '59d');
  assert.equal(rel(ago(60 * MIN), NOW), '1s');
  assert.equal(rel(ago(23 * HOUR + 59 * MIN), NOW), '23s');
});

test('göreceli zaman: gün "g" (<7) ve hafta "hf" (<4 hafta) sınırları', () => {
  assert.equal(rel(ago(24 * HOUR), NOW), '1g');
  assert.equal(rel(ago(6 * DAYMS + 23 * HOUR), NOW), '6g');
  assert.equal(rel(ago(7 * DAYMS), NOW), '1 hf');
  assert.equal(rel(ago(14 * DAYMS), NOW), '2 hf');
  assert.equal(rel(ago(27 * DAYMS + 23 * HOUR), NOW), '3 hf');
});

test('göreceli zaman: 4 haftadan eskisi "12 Kas" (aynı yıl) ya da "12 Kas 2025" (farklı yıl)', () => {
  assert.equal(rel(ago(28 * DAYMS), NOW), '29 Eki');
  assert.equal(rel(Date.parse('2026-03-12T09:00:00Z'), NOW), '12 Mar');
  assert.equal(rel(Date.parse('2026-01-05T09:00:00Z'), NOW), '5 Oca');
  assert.equal(rel(Date.parse('2025-11-12T10:00:00Z'), NOW), '12 Kas 2025');
  assert.equal(rel(Date.parse('2024-08-01T10:00:00Z'), NOW), '1 Ağu 2024');
  for (const [m, name] of [[1, 'Oca'], [2, 'Şub'], [3, 'Mar'], [4, 'Nis'], [5, 'May'], [6, 'Haz'], [7, 'Tem'], [8, 'Ağu'], [9, 'Eyl'], [10, 'Eki'], [11, 'Kas'], [12, 'Ara']]) {
    assert.equal(rel(Date.parse(`2024-${String(m).padStart(2, '0')}-15T10:00:00Z`), NOW), `15 ${name} 2024`);
  }
});

test('göreceli zaman: gün/yıl Türkiye saatine göre (UTC gece yarısı sınırı yanıltmaz)', () => {
  // 31 Aralık 2025 22:00 UTC = 1 Ocak 2026 01:00 TR -> bu yıl içinde sayılır (yıl yazılmaz)
  assert.equal(rel(Date.parse('2025-12-31T22:00:00Z'), NOW), '1 Oca');
  // 31 Aralık 2025 20:59 UTC = 31 Aralık 23:59 TR -> geçen yıl
  assert.equal(rel(Date.parse('2025-12-31T20:59:00Z'), NOW), '31 Ara 2025');
});

test('göreceli zaman: Date / sayı / ISO metin kabul eder; gelecek ve geçersiz girdi güvenli', () => {
  const t = NOW - 2 * HOUR;
  assert.equal(rel(new Date(t), NOW), '2s');
  assert.equal(rel(t, NOW), '2s');
  assert.equal(rel(new Date(t).toISOString(), NOW), '2s');
  assert.equal(rel(NOW + 5 * MIN, NOW), 'az önce'); // saat farkı: gelecekteki tarih
  assert.equal(rel('geçersiz', NOW), '');
  assert.equal(rel(undefined, NOW), '');
  assert.equal(rel(null, NOW), '');
});

test('göreceli zaman: tarayıcı ve sunucu AYNI kodu kullanır; tam tarih Türkçe', () => {
  assert.equal(clientTime.formatRelativeTime, rel);
  const full = formatFullDate(Date.parse('2026-11-26T12:00:00Z')); // sunucu: Türkiye saati
  assert.match(full, /26\.11\.2026/);
  assert.match(full, /15:00/);
  assert.equal(formatFullDate('geçersiz'), '');
  assert.match(clientTime.formatFullDate(Date.parse('2026-11-26T12:00:00Z'), { timeZone: 'Europe/Istanbul' }), /26\.11\.2026.*15:00/);
});

test('şablonlar ve betikler göreceli zaman yardımcısını kullanıyor (yorum, anı sayfası, kartlar)', () => {
  const fs = require('fs'); const path = require('path');
  const r = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const partial = r('views/partials/comment.ejs');
  assert.ok(partial.includes('_rel(c.createdAt)') && partial.includes('title="<%= _full(c.createdAt) %>"') && partial.includes('data-ts'));
  assert.ok(!partial.includes("<time><%= new Date(c.createdAt).toLocaleString"), 'yorumda eski tam tarih gösterimi kalmamalı');
  const memory = r('views/memory.ejs');
  assert.ok(memory.includes('_rel(item.createdAt)') && memory.includes('title="<%= _full(item.createdAt) %>"') && memory.includes('/js/time-ago.js'));
  assert.ok(r('public/js/memory-page.js').includes('formatRelativeTime') && r('public/js/memory-page.js').includes('time.title'));
  assert.ok(r('public/js/main.js').includes('renderTime(item.createdAt)') && r('public/index.html').includes('/js/time-ago.js'));
});
