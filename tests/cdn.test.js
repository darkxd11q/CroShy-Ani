require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const app = require('../src/app');

let server; let base; let upstream;
const realFetch = global.fetch;
const calls = [];
// Cloudinary'ye giden istekleri sahte yanıtla; sitenin kendi istekleri gerçek kalır
global.fetch = (url, opts = {}) => {
  if (String(url).startsWith('https://res.cloudinary.com/')) {
    calls.push({ url: String(url), method: opts.method || 'GET', headers: opts.headers || {} });
    return upstream(String(url), opts);
  }
  return realFetch(url, opts);
};
test.before(async () => { await new Promise((r) => { server = app.listen(0, () => { base = 'http://127.0.0.1:' + server.address().port; r(); }); }); });
test.after(() => { global.fetch = realFetch; server && server.close(); });
const IMG = 'https://res.cloudinary.com/';
const get = (p, o) => realFetch(base + p, o);

test('medya vekili: izinli yol 200 döner, içerik ve başlıklar aktarılır, sürümlü adres uzun önbelleklenir', async () => {
  upstream = async () => new Response('PNGDATA', { status: 200, headers: { 'content-type': 'image/png', 'content-length': '7', etag: '"abc"' } });
  calls.length = 0;
  const r = await get('/cdn/c/image/upload/f_auto,q_auto,w_720,c_limit/v1/croshy/media/a.jpg?x=1');
  assert.equal(r.status, 200);
  assert.equal(await r.text(), 'PNGDATA');
  assert.equal(r.headers.get('content-type'), 'image/png');
  assert.equal(r.headers.get('etag'), '"abc"');
  assert.match(r.headers.get('cache-control'), /immutable/);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(calls[0].url, IMG + 'c/image/upload/f_auto,q_auto,w_720,c_limit/v1/croshy/media/a.jpg'); // sorgu dizesi atılır
  assert.equal(r.headers.get('set-cookie'), null, 'oturum çerezi verilmemeli (oturum ara katmanından önce)');
});

test('medya vekili: video için Range (ileri sarma) kaynağa iletilir, 206 + Content-Range döner', async () => {
  upstream = async (url, opts) => new Response('1234', { status: 206, headers: { 'content-type': 'video/mp4', 'content-range': 'bytes 0-3/1000', 'content-length': '4', 'accept-ranges': 'bytes' } });
  calls.length = 0;
  const r = await get('/cdn/c/video/upload/v1/croshy/media/v.mp4', { headers: { Range: 'bytes=0-3' } });
  assert.equal(r.status, 206);
  assert.equal(r.headers.get('content-range'), 'bytes 0-3/1000');
  assert.equal(await r.text(), '1234');
  assert.equal(calls[0].headers.range, 'bytes=0-3');
});

test('medya vekili: HEAD çalışır, 404 olduğu gibi aktarılır ve önbelleğe alınmaz', async () => {
  upstream = async () => new Response(null, { status: 200, headers: { 'content-type': 'image/jpeg', 'content-length': '5' } });
  const h = await get('/cdn/c/image/upload/v1/a.jpg', { method: 'HEAD' });
  assert.equal(h.status, 200);
  assert.equal(h.headers.get('content-type'), 'image/jpeg');
  upstream = async () => new Response('yok', { status: 404, headers: { 'content-type': 'text/plain' } });
  const nf = await get('/cdn/c/image/upload/v1/yok.jpg');
  assert.equal(nf.status, 404);
  assert.equal(nf.headers.get('cache-control'), 'no-store');
});

test('medya vekili: açık proxy DEĞİL — başka bulut, raw/başka tür, .., POST ve başka adresler reddedilir', async () => {
  calls.length = 0;
  upstream = async () => new Response('x', { status: 200, headers: { 'content-type': 'image/png' } });
  for (const p of ['/cdn/baska-bulut/image/upload/v1/a.jpg', '/cdn/c/raw/upload/v1/a.zip', '/cdn/c/image/fetch/https://evil.example/x.png', '/cdn/c/image/upload/../../x', '/cdn/c/image/upload//evil', '/cdn/', '/cdn/c/image/upload/v1/a b.jpg', '/cdn/c/image/upload/%2e%2e/%2e%2e/x/image/upload/a.jpg', '/cdn/c/image/upload/v1/a%2Fb.jpg', '/cdn/c/image/upload/v1/a%00b.jpg', '/cdn/c/image/upload/v1/a%3Cb.jpg', '/cdn/c/image/upload/v1/%E0%A4%A']) {
    const r = await get(p);
    assert.equal(r.status, 403, p);
  }
  assert.equal((await get('/cdn/c/image/upload/v1/a.jpg', { method: 'POST' })).status, 405);
  assert.equal(calls.length, 0, 'reddedilen isteklerde Cloudinary\'ye gidilmemeli');
});

test('medya vekili: kaynak ulaşılamazsa 502; görsel/video olmayan içerik 502', async () => {
  upstream = async () => { throw new Error('ağ hatası'); };
  assert.equal((await get('/cdn/c/image/upload/v1/a.jpg')).status, 502);
  upstream = async () => new Response('<html>engellendi</html>', { status: 200, headers: { 'content-type': 'text/html' } });
  assert.equal((await get('/cdn/c/image/upload/v1/b.jpg')).status, 502);
});

test('her sayfada cdn-fallback.js, pwa.js\'ten ÖNCE ve engelleyici (defer\'siz) yükleniyor', () => {
  const root = path.join(__dirname, '..');
  const files = [
    ...fs.readdirSync(path.join(root, 'views')).filter((f) => f.endsWith('.ejs')).map((f) => path.join('views', f)),
    'public/index.html', 'public/404.html', 'protected/upload.html',
  ];
  for (const f of files) {
    const h = fs.readFileSync(path.join(root, f), 'utf8');
    const i = h.indexOf('<script src="/js/cdn-fallback.js"></script>');
    assert.ok(i >= 0 && i < h.indexOf('/js/pwa.js'), 'cdn-fallback eksik/sırasız: ' + f);
  }
});
