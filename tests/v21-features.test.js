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

const db = require('../db');
const { createTypingStore } = require('../src/lib/typing');
const { rpConfigFor } = require('../src/routes/passkeys');
const app = require('../src/app');

function reqJson(port, method, reqPath, body) {
  return new Promise((resolve, reject) => {
    const payload = body != null ? JSON.stringify(body) : null;
    const headers = { Connection: 'close' };
    if (payload) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(payload);
    }
    const req = http.request({ host: '127.0.0.1', port, path: reqPath, method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        let json = null;
        try { json = JSON.parse(buf.toString('utf8')); } catch {}
        resolve({ status: res.statusCode, headers: res.headers, buf, json });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test('Migrasyonlar 021, 022, 023 ve supabase-schema.sql senkron', () => {
  const m21 = read('migrations/021_memory_archive.sql');
  const m22 = read('migrations/022_user_passkeys.sql');
  const m23 = read('migrations/023_voice_comments.sql');
  const schema = read('supabase-schema.sql');

  for (const token of ['archived_at', 'idx_items_archived_at']) {
    assert.ok(m21.includes(token) && schema.includes(token), '021 eksik: ' + token);
  }
  for (const token of ['user_passkeys', 'credential_id', 'public_key', 'device_name', 'last_used_at']) {
    assert.ok(m22.includes(token) && schema.includes(token), '022 eksik: ' + token);
  }
  for (const token of ['audio_url', 'audio_duration_sec']) {
    assert.ok(m23.includes(token) && schema.includes(token), '023 eksik: ' + token);
  }
});

test('1. Anı arşivleme: db.isArchived, snapshot filtresi, /profile 5 akordeon + Arşivlenenler sekmesi', () => {
  assert.equal(db.isArchived(null), false);
  assert.equal(db.isArchived({ archivedAt: null }), false);
  assert.equal(db.isArchived({ archivedAt: Date.now() }), true);

  const snapSrc = read('src/snapshot.js');
  assert.ok(snapSrc.includes('!db.isArchived(i)'), 'snapshot arşivli anıları elemeli');

  const pagesSrc = read('src/routes/pages.js');
  assert.ok(pagesSrc.includes('!db.isArchived(i)'), 'herkese açık profil arşivli anıları elemeli');

  const profileEjs = read('views/profile.ejs');
  const accCount = (profileEjs.match(/<details class="acc"/g) || []).length;
  assert.equal(accCount, 4, 'profile.ejs 4 <details class="acc"> içermeli (Taslaklarım sekmeye taşındı)');
  assert.ok(profileEjs.includes('data-profile-tab="drafts"') && profileEjs.includes('id="profileTabDrafts"'));
  assert.ok(profileEjs.includes('data-profile-tab="archived"') && profileEjs.includes('id="profileTabArchived"'));
  assert.ok(profileEjs.includes('id="passkeysList"') && profileEjs.includes('id="addPasskeyBtn"'));
  assert.ok(profileEjs.includes('id="exportMemoriesZipBtn"'));

  const memEjs = read('views/memory.ejs');
  assert.ok(memEjs.includes('id="archiveMemoryBtn"') && memEjs.includes('id="archivedBadge"'));
});

test('2. Canlı "yorum yazılıyor…": TTL, kendi/engellenen filtresi ve temizleme', () => {
  const store = createTypingStore({ ttlMs: 6000 });
  const t0 = 100000;
  store.markTyping('m1', 'u1', 'ali', true, t0);
  store.markTyping('m1', 'u2', 'veli', true, t0 + 1000);
  store.markTyping('m1', 'u3', 'ayse', true, t0 + 2000);

  // Kendisi ve engellediği kullanıcı hariç tutulur
  const seenByU1 = store.getTyping('m1', { excludeUserId: 'u1', blockedIds: new Set(['u2']), now: t0 + 3000 });
  assert.deepEqual(seenByU1, ['ayse']);

  // TTL (6 sn) dolunca otomatik düşer
  const afterExpiry = store.getTyping('m1', { now: t0 + 6500 });
  assert.deepEqual(afterExpiry, ['veli', 'ayse']);

  // clearTyping hemen siler
  store.clearTyping('m1', 'u2');
  assert.deepEqual(store.getTyping('m1', { now: t0 + 6500 }), ['ayse']);

  // active=false ile durdurma
  store.markTyping('m1', 'u3', 'ayse', false, t0 + 6600);
  assert.deepEqual(store.getTyping('m1', { now: t0 + 6600 }), []);
});

test('3. Passkey (WebAuthn): rpConfigFor, auth-card butonu ve passkey.js', () => {
  const cfgLocal = rpConfigFor({
    protocol: 'http',
    headers: {},
    get: () => 'localhost:3000',
  });
  assert.equal(cfgLocal.rpID, 'localhost');
  assert.equal(cfgLocal.expectedOrigin, 'http://localhost:3000');

  const cfgRender = rpConfigFor({
    protocol: 'http',
    headers: { 'x-forwarded-proto': 'https', 'x-forwarded-host': 'croshy-ani.onrender.com' },
    get: () => 'croshy-ani.onrender.com',
  });
  assert.equal(cfgRender.rpID, 'croshy-ani.onrender.com');
  assert.equal(cfgRender.expectedOrigin, 'https://croshy-ani.onrender.com');

  const authCard = read('views/partials/auth-card.ejs');
  assert.ok(authCard.includes('data-passkey-login') && authCard.includes('Passkey ile Giriş Yap'));

  const pkJs = read('public/js/passkey.js');
  assert.ok(pkJs.includes('/api/auth/passkey/login/options') && pkJs.includes('/api/passkeys/register/verify'));
  assert.ok(!/\balert\s*\(/.test(pkJs));
});

test('5. Kısa sesli yorum: partial render, tek aktif oynatıcı ve 15 sn doğrulaması', () => {
  const tpl = read('views/partials/comment.ejs');
  const html = ejs.render(
    tpl,
    {
      c: {
        id: 77,
        username: 'dark',
        avatarUrl: null,
        nameHtml: 'dark',
        body: '',
        bodyHtml: '',
        audioUrl: 'https://res.cloudinary.com/demo/video/upload/v1/croshy/voice/v1.webm',
        audioDurationSec: 8,
        createdAt: Date.now(),
        likes: 1,
        likedByMe: false,
        byOwner: false,
        isMine: false,
        canEdit: false,
        canDelete: false,
        canPin: false,
        replies: [],
      },
      isReply: false,
      loggedIn: true,
      canInteract: true,
    },
    { filename: path.join(ROOT, 'views', 'partials', 'comment.ejs') }
  );
  assert.ok(html.includes('class="voice-player"'));
  assert.ok(html.includes('0:08'));
  assert.ok(!html.includes('class="comment-body"'), 'yalnızca sesli yorumda boş metin kutusu basılmamalı');

  // Tek aktif oynatıcı testi (jsdom)
  const dom = new JSDOM(
    `<!DOCTYPE html><body>
      <div class="voice-player" id="vp1" data-voice-dur="5"><button class="voice-play-btn"></button><audio></audio></div>
      <div class="voice-player" id="vp2" data-voice-dur="9"><button class="voice-play-btn"></button><audio></audio></div>
    </body>`,
    { runScripts: 'dangerously' }
  );
  const { window } = dom;
  const audios = [...window.document.querySelectorAll('audio')];
  audios.forEach((a) => {
    let paused = true;
    Object.defineProperty(a, 'paused', { get: () => paused });
    a.play = () => { paused = false; return Promise.resolve(); };
    a.pause = () => { paused = true; a.dispatchEvent(new window.Event('pause')); };
  });
  window.eval(read('public/js/voice-comment.js'));
  window.document.querySelector('#vp1 .voice-play-btn').click();
  assert.equal(audios[0].paused, false);
  assert.equal(audios[1].paused, true);
  // İkincisi başlayınca birincisi otomatik durmalı
  window.document.querySelector('#vp2 .voice-play-btn').click();
  assert.equal(audios[0].paused, true);
  assert.equal(audios[1].paused, false);
  window.close();
});

test('Rota güvenlik korumaları: arşiv, yazıyor, passkey ve .zip yedek uçları doğru yanıt verir', async () => {
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  try {
    const rArchive = await reqJson(port, 'POST', '/api/memory/m1/archive', { archived: true });
    assert.equal(rArchive.status, 401);

    const rTypingPost = await reqJson(port, 'POST', '/api/memory/m1/typing', { typing: true });
    assert.equal(rTypingPost.status, 401);

    const rTypingGet = await reqJson(port, 'GET', '/api/memory/m1/typing');
    assert.equal(rTypingGet.status, 200);
    assert.deepEqual(rTypingGet.json, { users: [] });

    const rPkList = await reqJson(port, 'GET', '/api/passkeys');
    assert.equal(rPkList.status, 401);

    const rPkReg = await reqJson(port, 'POST', '/api/passkeys/register/options', {});
    assert.equal(rPkReg.status, 401);

    const rPkVerify = await reqJson(port, 'POST', '/api/auth/passkey/login/verify', { challengeId: 'bad', response: {} });
    assert.equal(rPkVerify.status, 400);

    const rZip = await reqJson(port, 'GET', '/api/profile/export-memories');
    assert.equal(rZip.status, 401);
  } finally {
    if (server.closeAllConnections) server.closeAllConnections();
    await new Promise((r) => server.close(r));
  }
});

test('Neler Yeni (src/releases.js): 5 yeni özellik kapsanır, 6 benzersiz aura korunur, admin notu yoktur', () => {
  const { LATEST, AURAS } = require('../src/releases');
  assert.equal(LATEST.id, '2026-12-v2.0');
  assert.equal(LATEST.slides.length, 6);
  assert.equal(new Set(LATEST.slides.map((s) => s.aura)).size, 6);
  for (const s of LATEST.slides) assert.ok(AURAS.includes(s.aura));
  const txt = JSON.stringify(LATEST).toLocaleLowerCase('tr');
  for (const needle of ['arşivleme', 'yorum yazıyor', 'passkey', '.zip', 'sesli yorum']) {
    assert.ok(txt.includes(needle), 'Neler Yeni eksik: ' + needle);
  }
  for (const bad of ['admin', 'yönetim', 'ai slop', 'oval', 'border-radius']) {
    assert.ok(!txt.includes(bad), 'Yasaklı ifade: ' + bad);
  }
});
