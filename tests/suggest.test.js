require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../src/core');
const admins = require('../admins');
const users = require('../users');
const identityLinks = require('../identityLinks');
const db = require('../db');
const likes = require('../likes');
const snapshotMod = require('../src/snapshot');
const { suggestUsers, suggestTags } = require('../src/lib/search');
const app = require('../src/app');

const it = (uploaderName, extra) => ({ uploaderName, tags: [], ...extra });

test('@kullanıcı önerisi: tam > önek > içinde geçen; her grupta çok anılı önde; en fazla 6; @ ve harf büyüklüğü fark etmez', () => {
  const items = [
    ...Array(2).fill(0).map(() => it('halil')),                        // "al" içinde geçer (2 anı)
    ...Array(5).fill(0).map(() => it('alice', { uploaderAvatar: 'https://x/a.jpg' })), // önek (5 anı)
    ...Array(3).fill(0).map(() => it('ali')),                          // önek (3 anı)
    it('Balım'),                                                        // içinde geçer (1 anı, büyük harf)
    it('mehmet'),
  ];
  assert.deepEqual(suggestUsers(items, 'al').map((u) => u.username), ['alice', 'ali', 'halil', 'Balım']);
  assert.deepEqual(suggestUsers(items, '@ALI').map((u) => u.username), ['ali', 'alice', 'halil', 'Balım']); // tam > önek > içinde geçen; büyük "I" Türkçe "ı"ya dönse de bulunur
  assert.deepEqual(suggestUsers([it('isik'), it('ısıl')], 'ISIK').map((u) => u.username), ['isik']);
  assert.deepEqual(suggestUsers([it('kiz')], 'KIZ').map((u) => u.username), ['kiz']);
  assert.deepEqual(suggestUsers(items, 'al')[0], { username: 'alice', avatarUrl: 'https://x/a.jpg', count: 5 });
  assert.deepEqual(suggestUsers(items, 'yok'), []);
});

test('@kullanıcı önerisi: boş sorguda en aktif kişiler; Türkçe harfler (İ/ı); 6 sınırı', () => {
  const many = Array.from({ length: 10 }, (_, i) => it('kisi' + i, { createdAt: i })).flatMap((x, i) => Array(10 - i).fill(x));
  const r = suggestUsers(many, '');
  assert.equal(r.length, 6);
  assert.deepEqual(r.map((u) => u.username), ['kisi0', 'kisi1', 'kisi2', 'kisi3', 'kisi4', 'kisi5']);
  assert.deepEqual(suggestUsers([it('İpek')], 'ip').map((u) => u.username), ['İpek']);
  assert.deepEqual(suggestUsers([], 'a'), []);
  assert.equal(suggestUsers([it('a'.repeat(30))], 'a'.repeat(40)).length, 1, 'çok uzun sorgu 24 karaktere kırpılır (önek eşleşir), çökmez');
});

test('#etiket önerisi: önek önde; # ve büyük harf temizlenir; "croshy" ASLA önerilmez; boş sorguda en popüler', () => {
  const t = (tags) => it('x', { tags });
  const items = [t(['yaz', 'yazilim']), t(['yaz']), t(['yaz', 'kayak']), t(['yazilim']), t(['croshy', 'komik']), t(['Cro_Shy'.toLowerCase()])];
  assert.deepEqual(suggestTags(items, '#ya').map((x) => x.tag), ['yaz', 'yazilim', 'kayak']); // önek önde, "kayak" içinde geçtiği için sonda
  assert.deepEqual(suggestTags(items, 'YA'), [{ tag: 'yaz', count: 3 }, { tag: 'yazilim', count: 2 }, { tag: 'kayak', count: 1 }]);
  assert.deepEqual(suggestTags([t(['isik'])], 'ISIK'), [{ tag: 'isik', count: 1 }]);
  assert.deepEqual(suggestTags(items, 'az').map((x) => x.tag), ['yaz', 'yazilim']); // içinde geçenler
  assert.ok(!suggestTags(items, 'cro').some((x) => /cro/.test(x.tag)));
  assert.ok(!suggestTags(items, '').some((x) => x.tag === 'croshy'));
  assert.deepEqual(suggestTags(items, '').map((x) => x.tag), ['yaz', 'yazilim', 'kayak', 'komik']);
  assert.equal(suggestTags(Array(10).fill(0).map((_, i) => t(['t' + i])), '').length, 6);
  assert.deepEqual(suggestTags([it('x')], 'a'), []);
});

// ---------- uçlar (oturum: sahte yönetici hesabıyla girip bağlı normal hesaba geçilir) ----------
const pw = core.hashPassword('Sifre12345!');
const adminRow = { id: 'a1', username: 'zeynep', role: 'moderator', passwordHash: pw, totpEnabled: false, totpSecret: null, disabled: false };
const userRow = { id: 'u1', username: 'ayse', passwordHash: pw, banned: false, theme: null, badges: ['member'], badgeExpiry: {} };
admins.findByUsername = async (n) => (String(n).toLowerCase() === 'zeynep' ? adminRow : null);
admins.findById = async (id) => (id === 'a1' ? adminRow : null);
admins.touchLogin = async () => {};
identityLinks.findByUser = async (uid) => (uid === 'u1' ? { adminKey: 'db:a1' } : null);
identityLinks.findByAdmin = async (k) => (k === 'db:a1' ? { userId: 'u1' } : null);
users.findUserById = async (id) => (id === 'u1' ? userRow : null);
let snapshotCalls = 0;
snapshotMod.getSnapshot = async () => {
  snapshotCalls++;
  return { items: [it('alice', { tags: ['yaz'], uploaderAvatar: 'https://x/a.jpg' }), it('alice', { tags: ['yaz', 'croshy'] }), it('ali', { tags: ['yazilim'] }), ...Array.from({ length: 8 }, (_, i) => it('al' + i, { tags: ['t' + i] }))] };
};

let server; let base;
test.before(async () => { await new Promise((r) => { server = app.listen(0, () => { base = 'http://127.0.0.1:' + server.address().port; r(); }); }); });
test.after(() => server && server.close());
const sidOf = (r) => (r.headers.getSetCookie ? r.headers.getSetCookie() : [r.headers.get('set-cookie')]).filter(Boolean).map((c) => c.split(';')[0]).find((c) => c.startsWith('croshy.sid=')) || '';
const post = (p, cookie, body) => fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie || '' }, body: JSON.stringify(body || {}) });
async function userCookie() {
  const login = await fetch(base + '/admin/login', { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ username: 'zeynep', password: 'Sifre12345!' }) });
  const sw = await post('/api/identity/switch', sidOf(login), { to: 'user' });
  assert.equal(sw.status, 200);
  return sidOf(sw);
}

test('öneri uçları giriş ister (401)', async () => {
  assert.equal((await fetch(base + '/api/suggest/users?q=al')).status, 401);
  assert.equal((await fetch(base + '/api/suggest/tags?q=ya')).status, 401);
});

test('GET /api/suggest/users: en fazla 6 sonuç; kullanıcı adı, avatar ve anı sayısı; önek önde', async () => {
  const ck = await userCookie();
  const r = await fetch(base + '/api/suggest/users?q=al', { headers: { Cookie: ck } });
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.equal(d.users.length, 6);
  assert.deepEqual(d.users[0], { username: 'alice', avatarUrl: 'https://x/a.jpg', count: 2 });
  assert.deepEqual(d.users.map((u) => u.username), ['alice', 'al0', 'al1', 'al2', 'al3', 'al4']); // çok anılı önde, eşitlikte alfabetik, 6 ile sınırlı
  for (const u of d.users) assert.deepEqual(Object.keys(u).sort(), ['avatarUrl', 'count', 'username']);
  const empty = await (await fetch(base + '/api/suggest/users?q=', { headers: { Cookie: ck } })).json();
  assert.equal(empty.users.length, 6); // boş sorgu: en aktif kişiler
  const junk = await fetch(base + '/api/suggest/users?q=' + encodeURIComponent('<script>' + 'x'.repeat(200)), { headers: { Cookie: ck } });
  assert.equal(junk.status, 200);
  assert.deepEqual((await junk.json()).users, []);
});

test('GET /api/suggest/tags: en fazla 6; "croshy" asla yok; # işareti kabul edilir', async () => {
  const ck = await userCookie();
  const d = await (await fetch(base + '/api/suggest/tags?q=' + encodeURIComponent('#ya'), { headers: { Cookie: ck } })).json();
  assert.deepEqual(d.tags, [{ tag: 'yaz', count: 2 }, { tag: 'yazilim', count: 1 }]);
  const all = await (await fetch(base + '/api/suggest/tags?q=', { headers: { Cookie: ck } })).json();
  assert.ok(all.tags.length <= 6 && !all.tags.some((t) => t.tag === 'croshy'));
  assert.deepEqual((await (await fetch(base + '/api/suggest/tags?q=cro', { headers: { Cookie: ck } })).json()).tags, []);
});

// ---------- beğenenler ----------
let likerCall = null;
db.getItemById = async (id) => (id === 'i1' ? { id: 'i1', status: 'approved', userId: 'u9' } : id === 'p1' ? { id: 'p1', status: 'pending', userId: 'u9' } : null);
likes.listLikerIds = async (id, limit) => { likerCall = [id, limit]; return ['u2', 'uSilinmis', 'u3']; };
let likeTotal = 5;
likes.countLikesForItemIds = async () => likeTotal;
users.getUsersByIds = async (ids) => {
  const all = { u2: { id: 'u2', username: 'ali', avatarUrl: 'https://x/ali.jpg', nameStyle: null }, u3: { id: 'u3', username: 'a<b', avatarUrl: null, nameStyle: null } };
  return Object.fromEntries(ids.filter((i) => all[i]).map((i) => [i, all[i]]));
};

test('GET /api/memory/:id/likes: kullanıcı adı, avatar, nameHtml; sıra korunur; silinmiş hesap atlanır; "others" doğru; herkese açık', async () => {
  likeTotal = 5;
  const r = await fetch(base + '/api/memory/i1/likes'); // giriş gerekmez
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.deepEqual(likerCall, ['i1', 200]);
  assert.equal(d.total, 5);
  assert.deepEqual(d.users.map((u) => u.username), ['ali', 'a<b']); // silinmiş hesap yok, sıra korunmuş
  assert.deepEqual(Object.keys(d.users[0]).sort(), ['avatarUrl', 'nameHtml', 'username']);
  assert.equal(d.users[0].avatarUrl, 'https://x/ali.jpg');
  assert.equal(d.users[1].avatarUrl, null);
  assert.ok(d.users[1].nameHtml.includes('a&lt;b') && !d.users[1].nameHtml.includes('a<b'), 'nameHtml kaçışlı olmalı');
  assert.equal(d.others, 3); // 5 beğeni - 2 gösterilen (eski anonim beğeniler / silinen hesap)
  assert.equal(r.headers.get('cache-control'), 'no-store');
});

test('GET /api/memory/:id/likes: hiç beğeni yoksa boş liste; toplam listeden azsa others 0; olmayan/onaysız anı 404', async () => {
  likes.listLikerIds = async () => [];
  likeTotal = 0;
  assert.deepEqual(await (await fetch(base + '/api/memory/i1/likes')).json(), { total: 0, users: [], others: 0 });
  likes.listLikerIds = async () => ['u2', 'u3'];
  likeTotal = 1; // tutarsız anlık görüntü: negatif çıkmamalı
  assert.equal((await (await fetch(base + '/api/memory/i1/likes')).json()).others, 0);
  assert.equal((await fetch(base + '/api/memory/yok/likes')).status, 404);
  assert.equal((await fetch(base + '/api/memory/p1/likes')).status, 404);
});
