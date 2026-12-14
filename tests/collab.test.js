require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { buildThread, countThread } = require('../src/lib/threads');
const { topReactions } = require('../src/lib/reactions');
const { checkMedia } = require('../src/lib/mediaChecks');
const social = require('../social');
const root = path.join(__dirname, '..');

test('yorum zinciri: sabitlenen yorum en üstte, yanıtlar üst yorumun altında ve kronolojik', () => {
  const rows = [
    { id: 1, parentId: null, pinnedAt: null, createdAt: 10 },
    { id: 2, parentId: 1, pinnedAt: null, createdAt: 30 },
    { id: 3, parentId: null, pinnedAt: 500, createdAt: 20 }, // sabit
    { id: 4, parentId: 1, pinnedAt: null, createdAt: 25 },
    { id: 5, parentId: 99, pinnedAt: null, createdAt: 40 }, // ebeveyni silinmiş yetim yanıt → görünmez
    { id: 6, parentId: null, pinnedAt: null, createdAt: 5 },
  ];
  const t = buildThread(rows);
  assert.deepEqual(t.map((r) => r.id), [3, 6, 1]); // sabit, sonra eskiden yeniye
  assert.deepEqual(t[2].replies.map((r) => r.id), [4, 2]);
  assert.equal(countThread(t), 5);
  assert.deepEqual(buildThread([]), []);
});

test('en çok verilen 2 emoji: sayıya göre, beraberlikte emoji listesi sırası, 0 olanlar elenir', () => {
  const order = social.EMOJIS;
  assert.deepEqual(topReactions({ '😂': 12, '🔥': 5, '👏': 1 }, 2, order), [{ emoji: '😂', count: 12 }, { emoji: '🔥', count: 5 }]);
  assert.deepEqual(topReactions({ '🔥': 3, '😂': 3, '🎉': 3 }, 2, order).map((t) => t.emoji), ['😂', '🔥']);
  assert.deepEqual(topReactions({ '😂': 0 }, 2, order), []);
  assert.deepEqual(topReactions(undefined, 2, order), []);
  assert.deepEqual(topReactions({ '😂': 4 }, 2, order), [{ emoji: '😂', count: 4 }]);
});

test('emoji listesi sunucu ve tarayıcıda AYNI (seçici ile doğrulama aynı küme)', () => {
  const js = fs.readFileSync(path.join(root, 'public', 'js', 'reaction-picker.js'), 'utf8');
  const m = js.match(/const EMOJIS = \[(.*?)\];/s);
  const client = [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
  assert.deepEqual(client, social.EMOJIS);
  assert.equal(new Set(social.EMOJIS).size, social.EMOJIS.length);
  assert.ok(!social.EMOJIS.includes('❤️'), 'beğeni (❤️) tepki listesinde olmamalı');
});

test('ortak medya doğrulaması: boyut/süre/kaynak ihlalinde dosya silinir', async () => {
  const destroyed = [];
  const cloudinary = { uploader: { destroy: async (id, o) => destroyed.push([id, o.resource_type]) } };
  const base = { limits: { unlimited: false, imageBytes: 1000, videoBytes: 5000, videoDurationSec: 60 }, cloudinary, formatDuration: (s) => s + ' sn', ceilingBytes: 20000, safeUrl: /^https:\/\/res\.cloudinary\.com\// };
  const ok = { url: 'https://res.cloudinary.com/c/image/upload/a.jpg', publicId: 'p1', type: 'image', bytes: 900 };
  assert.equal(await checkMedia({ ...base, body: ok }), null);
  assert.equal((await checkMedia({ ...base, body: { ...ok, type: 'gif' } })).status, 400);
  assert.equal((await checkMedia({ ...base, body: { ...ok, url: 'https://evil.example/x.jpg' } })).status, 400);
  assert.equal((await checkMedia({ ...base, body: { ...ok, publicId: '' } })).status, 400);
  assert.equal(destroyed.length, 0); // geçersiz kaynakta silme denenmez
  assert.equal((await checkMedia({ ...base, body: { ...ok, bytes: 5000 } })).status, 413);
  assert.deepEqual(destroyed[0], ['p1', 'image']);
  const vid = { url: 'https://res.cloudinary.com/c/video/upload/a.mp4', publicId: 'v1', type: 'video', bytes: 4000, durationSec: 30 };
  assert.equal(await checkMedia({ ...base, body: vid }), null);
  assert.equal((await checkMedia({ ...base, body: { ...vid, durationSec: 90 } })).status, 413);
  assert.equal(await checkMedia({ ...base, body: { ...vid, bytes: 15000, trimmed: true } }), null); // kırpılmışta orijinal boyut sayılmaz
  assert.equal((await checkMedia({ ...base, body: { ...vid, bytes: 25000, trimmed: true } })).status, 413); // ama üst tavan var
  assert.equal(await checkMedia({ ...base, limits: { ...base.limits, unlimited: true }, body: { ...vid, bytes: 25000, trimmed: true } }), null);
});

test('migration 008: taslak durumu, zincir/sabitleme, vitrin, koleksiyon ve tepki özeti', () => {
  const sql = fs.readFileSync(path.join(root, 'migrations', '008_collections_drafts_threads.sql'), 'utf8');
  for (const needle of ["'draft'", 'pg_constraint', 'parent_id', 'pinned_at', 'pinned_item_id', 'create table if not exists collections', 'collection_items', 'on delete cascade', 'reaction_counts']) {
    assert.ok(sql.includes(needle), 'migration eksik: ' + needle);
  }
  assert.ok(!/drop table|truncate/i.test(sql), 'yıkıcı SQL olmamalı');
  assert.ok(fs.readFileSync(path.join(root, 'supabase-schema.sql'), 'utf8').includes('008_collections_drafts_threads.sql'));
});

test('yükleme sayfası: etiket alanı + taslak düğmesi; betik taslak ve etiketleri gönderiyor', () => {
  const html = fs.readFileSync(path.join(root, 'protected', 'upload.html'), 'utf8');
  assert.ok(html.includes('id="tagInput"') && html.includes('id="draftBtn"'));
  assert.ok(html.indexOf('/js/tag-input.js') < html.indexOf('/js/upload.js'), 'tag-input.js upload.js\'ten önce yüklenmeli');
  const js = fs.readFileSync(path.join(root, 'public', 'js', 'upload.js'), 'utf8');
  assert.ok(js.includes("'/api/drafts'") && js.includes('tags: tagList') && js.includes("handleSubmit('draft')"));
  assert.ok(js.includes('tagList.length < 1'), 'istemcide en az 1 etiket kontrolü yok');
});

test('gönderme rotası etiketi ZORUNLU tutuyor ve taslakla ortak doğrulamayı kullanıyor', () => {
  const media = fs.readFileSync(path.join(root, 'src', 'routes', 'media.js'), 'utf8');
  assert.ok(media.includes('collectTags({ tagsInput: req.body.tags') && media.includes('required: true'));
  assert.ok(media.includes('checkMedia('));
  const drafts = fs.readFileSync(path.join(root, 'src', 'routes', 'drafts.js'), 'utf8');
  assert.ok(drafts.includes('checkMedia(') && drafts.includes('countToday') && drafts.includes('required: true'));
  assert.ok(drafts.includes("status: 'draft'"));
});

test('yeni uçlar giriş ister (koleksiyon, taslak, sabitleme)', async () => {
  const app = require('../src/app');
  const server = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  const base = 'http://127.0.0.1:' + server.address().port;
  try {
    const post = (p) => fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    for (const p of ['/api/collections', '/api/collections/1/toggle', '/api/collections/1/rename', '/api/collections/1/delete', '/api/collections/1/items/x/remove', '/api/memory/x/quick-save', '/api/drafts', '/api/drafts/x/update', '/api/drafts/x/publish', '/api/drafts/x/delete', '/api/profile/pin', '/api/profile/unpin', '/api/comments/1/pin', '/api/comments/1/like', '/api/comments/1/edit']) {
      assert.equal((await post(p)).status, 401, p);
    }
    assert.equal((await fetch(base + '/api/collections')).status, 401);
    assert.equal((await fetch(base + '/api/drafts')).status, 401);
    assert.equal((await fetch(base + '/koleksiyonlar', { redirect: 'manual' })).status, 302);
    assert.equal((await fetch(base + '/koleksiyonlar/1', { redirect: 'manual' })).status, 302);
  } finally {
    server.close();
  }
});


// ===================== yorum beğenme / düzenleme / katlanabilir yanıtlar =====================
const ejsC = require('ejs');
const coreC = require('../src/core');
const adminsC = require('../admins');
const usersC = require('../users');
const identityLinksC = require('../identityLinks');
const dbC = require('../db');
const appC = require('../src/app');

const pwHash = coreC.hashPassword('Sifre12345!');
const adminRowC = { id: 'a1', username: 'zeynep', role: 'moderator', passwordHash: pwHash, totpEnabled: false, totpSecret: null, disabled: false };
const userRowC = { id: 'u1', username: 'ayse', passwordHash: pwHash, banned: false, theme: null, badges: ['member'], badgeExpiry: {} };
adminsC.findByUsername = async (n) => (String(n).toLowerCase() === 'zeynep' ? adminRowC : null);
adminsC.findById = async (id) => (id === 'a1' ? adminRowC : null);
adminsC.touchLogin = async () => {};
identityLinksC.findByUser = async (uid) => (uid === 'u1' ? { adminKey: 'db:a1' } : null);
identityLinksC.findByAdmin = async (k) => (k === 'db:a1' ? { userId: 'u1' } : null);
usersC.findUserById = async (id) => (id === 'u1' ? userRowC : null);
usersC.findUsersByUsernames = async () => [];
dbC.getItemById = async (id) => (id === 'i1' ? { id: 'i1', status: 'approved', userId: 'u9' } : id === 'p1' ? { id: 'p1', status: 'pending', userId: 'u9' } : null);

const mem = { comments: new Map(), likes: new Set(), editCalls: 0 };
function seed() {
  mem.comments = new Map([
    [1, { id: 1, itemId: 'i1', userId: 'u1', body: 'merhaba', createdAt: 1000, parentId: null, pinnedAt: null, editedAt: null }], // kendi yorumum
    [2, { id: 2, itemId: 'i1', userId: 'u2', body: 'başkasının yorumu', createdAt: 1001, parentId: null, pinnedAt: null, editedAt: null }],
    [3, { id: 3, itemId: 'p1', userId: 'u1', body: 'onaysız anıda', createdAt: 1002, parentId: null, pinnedAt: null, editedAt: null }],
  ]);
  mem.likes = new Set();
  mem.editCalls = 0;
  userRowC.banned = false;
}
social.getComment = async (id) => { const c = mem.comments.get(Number(id)); return c ? { ...c } : null; };
social.toggleCommentLike = async (cid, uid) => {
  const k = cid + ':' + uid;
  const liked = !mem.likes.has(k);
  if (liked) mem.likes.add(k); else mem.likes.delete(k);
  return { liked, count: [...mem.likes].filter((x) => x.startsWith(cid + ':')).length };
};
social.editComment = async (id, uid, body) => {
  mem.editCalls++;
  const c = mem.comments.get(Number(id));
  if (!c || c.userId !== uid) return null;
  c.body = body; c.editedAt = 777000;
  return { ...c };
};

let serverC; let baseC;
test.before(async () => { await new Promise((r) => { serverC = appC.listen(0, () => { baseC = 'http://127.0.0.1:' + serverC.address().port; r(); }); }); });
test.after(() => serverC && serverC.close());
const sidOf = (r) => (r.headers.getSetCookie ? r.headers.getSetCookie() : [r.headers.get('set-cookie')]).filter(Boolean).map((c) => c.split(';')[0]).find((c) => c.startsWith('croshy.sid=')) || '';
const postC = (p, cookie, body) => fetch(baseC + p, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie || '' }, body: JSON.stringify(body || {}) });
// Normal (ayse / u1) kullanıcı oturumu: sahte yönetici hesabıyla girip bağlı normal hesaba geçilir
async function userCookie() {
  const login = await fetch(baseC + '/admin/login', { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ username: 'zeynep', password: 'Sifre12345!' }) });
  const sw = await postC('/api/identity/switch', sidOf(login), { to: 'user' });
  assert.equal(sw.status, 200);
  return sidOf(sw);
}

test('yorum beğenme: giriş şart; beğen / geri al ve güncel sayı; olmayan ve onaysız anıdaki yorum 404', async () => {
  seed();
  assert.equal((await postC('/api/comments/2/like', '')).status, 401);
  const ck = await userCookie();
  let r = await postC('/api/comments/2/like', ck);
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true, liked: true, count: 1 });
  r = await postC('/api/comments/2/like', ck);
  assert.deepEqual(await r.json(), { ok: true, liked: false, count: 0 });
  assert.equal((await postC('/api/comments/999/like', ck)).status, 404);
  assert.equal((await postC('/api/comments/3/like', ck)).status, 404); // onaysız anının yorumu
});

test('yorum beğenme: yasaklı hesap beğenemez; kendi yorumunu beğenebilir', async () => {
  seed();
  const ck = await userCookie();
  assert.equal((await (await postC('/api/comments/1/like', ck)).json()).liked, true); // kendi yorumu
  userRowC.banned = true;
  assert.equal((await postC('/api/comments/2/like', ck)).status, 403);
  userRowC.banned = false;
});

test('yorum düzenleme: yalnızca sahibi; metin kaçışlanır, #etiket bağlantıya döner; edited_at gelir', async () => {
  seed();
  assert.equal((await postC('/api/comments/1/edit', '', { body: 'x' })).status, 401);
  const ck = await userCookie();
  const r = await postC('/api/comments/1/edit', ck, { body: '  <img src=x onerror=1> #yaz  ' });
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.equal(d.ok, true);
  assert.equal(d.comment.body, '<img src=x onerror=1> #yaz'); // kırpılmış ham metin
  assert.ok(!d.comment.bodyHtml.includes('<img') && d.comment.bodyHtml.includes('&lt;img'), 'HTML kaçışlanmalı');
  assert.ok(d.comment.bodyHtml.includes('href="/?tag=yaz"'));
  assert.equal(d.comment.editedAt, 777000);
  assert.equal(mem.comments.get(1).body, '<img src=x onerror=1> #yaz');
});

test('yorum düzenleme: başkasının yorumu 403, boş 400, 300+ karakter 400, olmayan 404, yasaklı 403', async () => {
  seed();
  const ck = await userCookie();
  assert.equal((await postC('/api/comments/2/edit', ck, { body: 'ele geçirme' })).status, 403);
  assert.equal(mem.comments.get(2).body, 'başkasının yorumu');
  assert.equal((await postC('/api/comments/1/edit', ck, { body: '   ' })).status, 400);
  assert.equal((await postC('/api/comments/1/edit', ck, {})).status, 400);
  assert.equal((await postC('/api/comments/1/edit', ck, { body: 'a'.repeat(300) })).status, 200); // tam sınır serbest
  assert.equal((await postC('/api/comments/1/edit', ck, { body: 'a'.repeat(301) })).status, 400);
  assert.equal((await postC('/api/comments/999/edit', ck, { body: 'x' })).status, 404);
  assert.equal((await postC('/api/comments/3/edit', ck, { body: 'x' })).status, 404); // onaysız anı
  userRowC.banned = true;
  assert.equal((await postC('/api/comments/1/edit', ck, { body: 'yasaklıyım' })).status, 403);
  userRowC.banned = false;
});

test('yorum düzenleme: metin DEĞİŞMEDİYSE güncelleme yapılmaz ("düzenlendi" işaretlenmez)', async () => {
  seed();
  const ck = await userCookie();
  const r = await postC('/api/comments/1/edit', ck, { body: 'merhaba' });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).comment.editedAt, null);
  assert.equal(mem.editCalls, 0);
});

test('yorum listesi: beğeni sayısı, "ben beğendim", düzenleme yetkisi ve düzenlendi bilgisi gelir; beğeni tablosu yoksa yorumlar yine görünür', async () => {
  seed();
  social.listComments = async () => [
    { id: 1, itemId: 'i1', userId: 'u1', body: 'merhaba', createdAt: 1000, parentId: null, pinnedAt: null, editedAt: 2000 },
    { id: 2, itemId: 'i1', userId: 'u2', body: 'yanıt', createdAt: 1100, parentId: 1, pinnedAt: null, editedAt: null },
  ];
  usersC.getUsersByIds = async (ids) => Object.fromEntries(ids.map((id) => [id, { id, username: 'k' + id, avatarUrl: null, nameStyle: null }]));
  social.commentLikes = async (ids, uid) => ({ counts: { 1: 3 }, mine: new Set(uid ? [1] : []) });
  const ck = await userCookie();
  const mine = await (await fetch(baseC + '/api/memory/i1/comments', { headers: { Cookie: ck } })).json();
  const root = mine.comments[0];
  assert.deepEqual([root.likes, root.likedByMe, root.canEdit, root.editedAt, root.body], [3, true, true, 2000, 'merhaba']);
  assert.deepEqual([root.replies[0].likes, root.replies[0].likedByMe, root.replies[0].canEdit], [0, false, false]);
  const guest = await (await fetch(baseC + '/api/memory/i1/comments')).json();
  assert.deepEqual([guest.comments[0].likedByMe, guest.comments[0].canEdit], [false, false]);

  social.commentLikes = async () => { throw new Error('relation "comment_likes" does not exist'); };
  const degraded = await (await fetch(baseC + '/api/memory/i1/comments', { headers: { Cookie: ck } })).json();
  assert.equal(degraded.comments.length, 1);
  assert.deepEqual([degraded.comments[0].likes, degraded.comments[0].likedByMe], [0, false]);
});

const partial = (data) => ejsC.renderFile(path.join(root, 'views', 'partials', 'comment.ejs'), { isReply: false, loggedIn: true, canInteract: true, ...data });
const cmt = (id, extra) => ({ id, username: 'ali', nameHtml: 'ali', bodyHtml: 'yorum', body: 'yorum', createdAt: 1000 + id, replies: [], ...extra });

test('katlanabilir yanıtlar (şablon): 2\'den fazla yanıt gizli + "── X yanıtı gör"; 2 ve altında katlama yok', async () => {
  const three = await partial({ c: cmt(1, { replies: [cmt(2), cmt(3), cmt(4)] }) });
  assert.match(three, /<button type="button" class="replies-toggle" data-toggle-replies="1" data-count="3" aria-expanded="false">── 3 yanıtı gör<\/button>/);
  assert.match(three, /<ul class="replies" data-replies-of="1" hidden>/);
  assert.equal((three.match(/class="comment is-reply"/g) || []).length, 3, 'yanıtlar DOM\'da durur, sadece gizlidir');
  const two = await partial({ c: cmt(1, { replies: [cmt(2), cmt(3)] }) });
  assert.ok(!two.includes('replies-toggle') && /<ul class="replies" data-replies-of="1">/.test(two));
  const none = await partial({ c: cmt(1) });
  assert.ok(!none.includes('replies-toggle') && !none.includes(' hidden>'));
  const reply = await partial({ c: cmt(9), isReply: true });
  assert.ok(!reply.includes('replies-toggle') && !reply.includes('data-replies-of'));
});

test('yorum beğenme (şablon): kalp + sayı sağda; beğenilmişse dolu kalp ve aria-pressed', async () => {
  const off = await partial({ c: cmt(1, { likes: 7 }) });
  assert.match(off, /<button type="button" class="comment-like" data-like-comment="1" aria-pressed="false"[^>]*><span class="heart">🤍<\/span><span class="clike-count">7<\/span><\/button>/);
  const on = await partial({ c: cmt(1, { likes: 8, likedByMe: true }) });
  assert.match(on, /class="comment-like liked"[^>]*aria-pressed="true"[^>]*><span class="heart">❤️<\/span><span class="clike-count">8<\/span>/);
  assert.match(await partial({ c: cmt(1) }), /<span class="clike-count">0<\/span>/);
  assert.ok(off.indexOf('comment-like') > off.indexOf('comment-main'), 'kalp yorum gövdesinin SAĞINDA (sonra gelir)');
});

test('yorum düzenleme (şablon): Düzenle yalnızca sahibine; ham metin güvenle data-body\'de; "(düzenlendi)" yalnızca düzenlenmişte', async () => {
  const own = await partial({ c: cmt(1, { canEdit: true, body: '<b>"x"</b> & #y' }) });
  assert.match(own, /data-edit-comment="1"/);
  assert.ok(own.includes('data-body="&lt;b&gt;&#34;x&#34;&lt;/b&gt; &amp; #y"'), 'data-body kaçışlanmalı');
  assert.ok(!(await partial({ c: cmt(1, { canEdit: false }) })).includes('data-edit-comment'));
  assert.ok(!own.includes('(düzenlendi)'));
  const edited = await partial({ c: cmt(1, { editedAt: 5000 }) });
  assert.match(edited, /<span class="comment-edited" title="[^"]*">\(düzenlendi\)<\/span>/);
});

test('migration 011: comment_likes (benzersiz kısıt, CASCADE) ve comments.edited_at; şema dosyasına eklendi', () => {
  const sql = fs.readFileSync(path.join(root, 'migrations', '011_comment_likes_edit.sql'), 'utf8');
  for (const needle of ['create table if not exists comment_likes', 'comment_id bigint not null references comments (id) on delete cascade', 'user_id text not null', 'created_at bigint not null', 'unique (comment_id, user_id)', 'add column if not exists edited_at bigint']) {
    assert.ok(sql.includes(needle), 'migration eksik: ' + needle);
  }
  assert.ok(!/drop table|truncate/i.test(sql));
  assert.ok(fs.readFileSync(path.join(root, 'supabase-schema.sql'), 'utf8').includes('011_comment_likes_edit.sql'));
});
