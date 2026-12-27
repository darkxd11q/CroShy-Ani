require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const app = require('../src/app');

function rawGet(port, reqPath, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: reqPath, method: 'GET', headers: { Connection: 'close', ...headers } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('SEO & AI tarayıcıları: /robots.txt, /llms.txt, /sitemap.xml ve zlib sıkıştırma + önbellek başlıkları', async () => {
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;

  try {
    // robots.txt
    const robots = await rawGet(port, '/robots.txt');
    assert.equal(robots.status, 200);
    assert.match(String(robots.headers['content-type']), /text\/plain/i);
    const rText = robots.body.toString('utf8');
    for (const bot of ['OAI-SearchBot', 'ChatGPT-User', 'GPTBot', 'Claude-SearchBot', 'ClaudeBot', 'PerplexityBot', 'Google-Extended']) {
      assert.ok(rText.includes(`User-agent: ${bot}`), 'robots.txt eksik bot: ' + bot);
    }
    assert.ok(rText.includes('Allow: /'));
    assert.ok(rText.includes('Disallow: /admin'));
    assert.ok(rText.includes('Disallow: /api/'));
    assert.ok(rText.includes(`Sitemap: http://127.0.0.1:${port}/sitemap.xml`));

    // llms.txt
    const llms = await rawGet(port, '/llms.txt');
    assert.equal(llms.status, 200);
    assert.match(String(llms.headers['content-type']), /text\/plain/i);
    const lText = llms.body.toString('utf8');
    assert.ok(lText.includes('# CroShy Anı'));
    assert.ok(lText.includes('/liderler') && lText.includes('/ara'));

    // sitemap.xml
    const sm = await rawGet(port, '/sitemap.xml');
    assert.equal(sm.status, 200);
    assert.match(String(sm.headers['content-type']), /xml/i);
    const sText = sm.body.toString('utf8');
    assert.ok(sText.includes('<urlset'));
    assert.ok(sText.includes(`<loc>http://127.0.0.1:${port}/</loc>`));

    // Brotli sıkıştırma + static Cache-Control (/css/style.css)
    const rawCss = fs.readFileSync(path.join(__dirname, '..', 'public', 'css', 'style.css'));
    const brRes = await rawGet(port, '/css/style.css', { 'Accept-Encoding': 'br, gzip' });
    assert.equal(brRes.status, 200);
    assert.equal(brRes.headers['content-encoding'], 'br');
    assert.match(String(brRes.headers['vary']), /accept-encoding/i);
    assert.match(String(brRes.headers['cache-control']), /max-age=300/);
    assert.ok(brRes.body.length < rawCss.length * 0.25, 'Brotli boyutu beklenenden büyük: ' + brRes.body.length);
    assert.equal(zlib.brotliDecompressSync(brRes.body).toString('utf8'), rawCss.toString('utf8'));

    // Gzip sıkıştırma fallback
    const gzRes = await rawGet(port, '/css/style.css', { 'Accept-Encoding': 'gzip' });
    assert.equal(gzRes.status, 200);
    assert.equal(gzRes.headers['content-encoding'], 'gzip');
    assert.equal(zlib.gunzipSync(gzRes.body).toString('utf8'), rawCss.toString('utf8'));

    // Küçük JSON (<1024 B) sıkıştırılmaz
    const tiny = await rawGet(port, '/api/session-status', { 'Accept-Encoding': 'br, gzip' });
    assert.equal(tiny.status, 200);
    assert.equal(tiny.headers['content-encoding'], undefined);

    // Görseller uzun önbellek alır ve sıkıştırılmaz
    const img = await rawGet(port, '/img/logo-64.png', { 'Accept-Encoding': 'br, gzip' });
    assert.equal(img.status, 200);
    assert.equal(img.headers['content-encoding'], undefined);
    assert.match(String(img.headers['cache-control']), /max-age=604800/);
  } finally {
    if (server.closeAllConnections) server.closeAllConnections();
    await new Promise((r) => server.close(r));
  }
});
