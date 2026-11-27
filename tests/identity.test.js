require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../src/core');
const admins = require('../admins');
const users = require('../users');
const totp = require('../src/lib/totp');
const identityLinks = require('../identityLinks');
const app = require('../src/app');

const hash = core.hashPassword('Sifre12345!');
const adminRow = { id: 'a1', username: 'zeynep', role: 'moderator', passwordHash: hash, totpEnabled: false, totpSecret: null, disabled: false, mustChangePassword: false };
const userRow = { id: 'u1', username: 'ayse', passwordHash: hash, banned: false, theme: null, badges: ['member'], badgeExpiry: {} };
const store = new Map(); // adminKey -> userId
const log = [];
admins.findByUsername = async (n) => (String(n).toLowerCase() === 'zeynep' ? adminRow : null);
admins.findById = async (id) => (id === 'a1' ? adminRow : null);
admins.touchLogin = async () => {};
identityLinks.findByUser = async (uid) => { for (const [k, v] of store) if (v === uid) return { adminKey: k }; return null; };
identityLinks.findByAdmin = async (k) => (store.has(k) ? { userId: store.get(k) } : null);
identityLinks.link = async (k, uid) => { for (const [kk, v] of [...store]) if (kk === k || v === uid) store.delete(kk); store.set(k, uid); log.push([k, uid]); };
identityLinks.unlink = async (k) => { store.delete(k); log.push([k, null]); };
users.findUserById = async (id) => (id === 'u1' ? userRow : null);
users.findUserByUsername = async (n) => (String(n).toLowerCase() === 'ayse' ? userRow : null);

let server; let base;
test.before(async () => { await new Promise((r) => { server = app.listen(0, () => { base = 'http://127.0.0.1:' + server.address().port; r(); }); }); });
test.after(() => server && server.close());

const cookieOf = (r) => (r.headers.getSetCookie ? r.headers.getSetCookie() : [r.headers.get('set-cookie')]).filter(Boolean).map((c) => c.split(';')[0]).find((c) => c.startsWith('croshy.sid=')) || '';
const post = (p, cookie, body) => fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie || '' }, body: JSON.stringify(body || {}) });
const status = async (cookie) => (await fetch(base + '/api/session-status', { headers: { Cookie: cookie } })).json();
async function adminLogin(u, p) {
  const r = await fetch(base + '/admin/login', { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ username: u, password: p }) });
  return cookieOf(r);
}
const reset = () => { store.clear(); log.length = 0; adminRow.disabled = false; adminRow.totpEnabled = false; adminRow.totpSecret = null; };

test('şifresiz geçiş (kişisel yönetici hesabı): yönetici -> normal hesap -> yönetici; eski oturum kapanır', async () => {
  reset(); store.set('db:a1', 'u1');
  const A = await adminLogin('zeynep', 'Sifre12345!');
  assert.ok(A, 'admin girişi çalışmadı');
  let s = await status(A);
  assert.deepEqual([s.isAdmin, s.username, s.canSwitch], [true, 'zeynep', 'user']);

  const r1 = await post('/api/identity/switch', A, { to: 'user' });
  assert.equal(r1.status, 200);
  assert.equal((await r1.json()).redirect, '/');
  const B = cookieOf(r1);
  assert.ok(B && B !== A);
  s = await status(B);
  assert.deepEqual([s.loggedIn, s.isAdmin, s.username, s.canSwitch], [true, false, 'ayse', 'admin']);
  assert.equal((await status(A)).loggedIn, false);

  const r2 = await post('/api/identity/switch', B, { to: 'admin' });
  assert.equal(r2.status, 200);
  assert.equal((await r2.json()).redirect, '/admin');
  const C = cookieOf(r2);
  s = await status(C);
  assert.deepEqual([s.isAdmin, s.username, s.canSwitch], [true, 'zeynep', 'user']);
  assert.equal((await fetch(base + '/api/admin/approved', { headers: { Cookie: C } })).status, 403); // moderatör: oturum geçerli ama süper admin değil
});

test('şifresiz geçiş: .env\'deki ana (acil durum) admin hesabı da bağlanabilir ve geçiş yapabilir', async () => {
  reset();
  const A = await adminLogin('testmod', 'testpass'); // .env moderatör hesabı: veritabanı kaydı YOK
  assert.deepEqual([(await status(A)).isAdmin, (await status(A)).canSwitch], [true, null]);
  assert.equal((await post('/api/identity/link-user', A, { username: 'ayse', password: 'yanlis' })).status, 400);
  const ok = await post('/api/identity/link-user', A, { username: 'ayse', password: 'Sifre12345!' });
  assert.equal(ok.status, 200);
  assert.deepEqual(log[0], ['env:testmod', 'u1']);
  const A2 = await adminLogin('testmod', 'testpass');
  assert.equal((await status(A2)).canSwitch, 'user');

  const r1 = await post('/api/identity/switch', A2, { to: 'user' });
  assert.equal(r1.status, 200);
  const B = cookieOf(r1);
  let s = await status(B);
  assert.deepEqual([s.loggedIn, s.isAdmin, s.username, s.canSwitch], [true, false, 'ayse', 'admin']);
  const r2 = await post('/api/identity/switch', B, { to: 'admin' });
  assert.equal(r2.status, 200);
  const C = cookieOf(r2);
  s = await status(C);
  assert.deepEqual([s.isAdmin, s.username, s.canSwitch], [true, 'testmod', 'user']);
  assert.equal((await fetch(base + '/api/admin/approved', { headers: { Cookie: C } })).status, 403);
  assert.equal((await post('/api/identity/unlink', C)).status, 200);
  assert.equal(store.size, 0);
});

test('şifresiz geçiş: 2 adımlı doğrulama AÇIKSA admin\'e geçerken kod ister (yanlış kod reddedilir)', async () => {
  reset(); store.set('db:a1', 'u1');
  const A = await adminLogin('zeynep', 'Sifre12345!');
  const B = cookieOf(await post('/api/identity/switch', A, { to: 'user' }));
  const secret = totp.generateSecret();
  adminRow.totpEnabled = true; adminRow.totpSecret = totp.encryptSecret(secret);
  const none = await post('/api/identity/switch', B, { to: 'admin' });
  assert.equal(none.status, 401); assert.equal((await none.json()).needTotp, true);
  assert.equal((await post('/api/identity/switch', B, { to: 'admin', totp: '000000' })).status, 401);
  const good = totp.hotp(totp.base32Decode(secret), Math.floor(Date.now() / 1000 / 30));
  assert.equal((await post('/api/identity/switch', B, { to: 'admin', totp: good })).status, 200);
});

test('şifresiz geçiş: bağ yoksa / yönetici devre dışıysa geçilemez; oturumsuz geçemez', async () => {
  reset(); store.set('db:a1', 'u1');
  const A = await adminLogin('zeynep', 'Sifre12345!');
  const B = cookieOf(await post('/api/identity/switch', A, { to: 'user' }));
  store.clear();
  assert.equal((await status(B)).canSwitch, null);
  assert.equal((await post('/api/identity/switch', B, { to: 'admin' })).status, 404);
  store.set('db:a1', 'u1'); adminRow.disabled = true;
  assert.equal((await post('/api/identity/switch', B, { to: 'admin' })).status, 403);
  adminRow.disabled = false; store.clear();
  const D = await adminLogin('zeynep', 'Sifre12345!');
  assert.equal((await post('/api/identity/switch', D, { to: 'user' })).status, 404);
  assert.equal((await post('/api/identity/switch', '', { to: 'admin' })).status, 401);
  assert.equal((await post('/api/identity/switch', '', { to: 'user' })).status, 400);
  assert.equal((await post('/api/identity/link-user', '', { username: 'ayse', password: 'x' })).status, 401);
});
