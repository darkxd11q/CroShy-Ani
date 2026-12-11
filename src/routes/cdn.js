// Medya vekili: Cloudinary'ye ulaşamayan ağlar (yurt, okul, bazı operatör/filtreler) için fotoğraf ve videoları
// SİTENİN KENDİ ADRESİ üzerinden iletir:  /cdn/<bulut>/<image|video>/upload/...  ->  https://res.cloudinary.com/<bulut>/...
// Yalnızca bu sitenin Cloudinary bulutundaki "upload" medyası vekillenir (açık proxy DEĞİL). Video için Range (ileri sarma) desteklenir.
// Bu uç, oturum ara katmanından ÖNCE kaydedilir: medya istekleri oturum/veritabanına hiç dokunmaz.
const { Readable } = require('stream');
const core = require('../core');
const { app, createRateLimiter } = core;

const limiter = createRateLimiter({ name: 'cdnLimiter', windowMs: 60 * 1000, max: 1500, message: 'Çok fazla medya isteği. Biraz bekle.' });
const SAFE_PATH = /^[\w\-.,%:/@+=()!~*']+$/;
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PASS = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'etag', 'last-modified'];

function allowed(rest) {
  const cloud = process.env.CLOUDINARY_CLOUD_NAME;
  if (!cloud || !rest || rest.length > 600) return false;
  if (!SAFE_PATH.test(rest) || /%2f|%5c/i.test(rest)) return false; // kodlanmış eğik çizgiler yasak
  // Yüzde-kodlu hileler (%2e%2e, %00...) için YOL ÇÖZÜLÜP yeniden denetlenir
  let decoded;
  try {
    decoded = decodeURIComponent(rest);
  } catch (e) {
    return false;
  }
  if (!SAFE_PATH.test(decoded) || decoded.includes('..') || decoded.includes('//')) return false;
  return new RegExp('^' + escapeRe(cloud) + '/(image|video)/upload/').test(decoded);
}

app.use('/cdn', limiter, async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(405).set('Allow', 'GET, HEAD').type('text/plain').send('Yöntem desteklenmiyor');
  const rest = req.path.replace(/^\//, ''); // sorgu dizesi (?...) bilerek yok sayılır: önbellek delme / kötüye kullanım olmasın
  if (!allowed(rest)) return res.status(403).type('text/plain').send('Yasak');

  const headers = { 'User-Agent': 'CroShy-Media-Proxy', Accept: req.get('accept') || '*/*' };
  for (const h of ['range', 'if-none-match', 'if-modified-since']) if (req.get(h)) headers[h] = req.get(h);

  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 20000);
  let up;
  try {
    up = await fetch('https://res.cloudinary.com/' + rest, { method: req.method, headers, signal: ac.signal, redirect: 'follow' });
  } catch (e) {
    clearTimeout(timer);
    return res.status(502).type('text/plain').send('Medya kaynağına ulaşılamadı');
  }
  clearTimeout(timer);

  const type = up.headers.get('content-type') || '';
  if (up.ok && !/^(image|video)\//i.test(type)) {
    if (up.body) up.body.cancel().catch(() => {});
    return res.status(502).type('text/plain').send('Beklenmeyen içerik türü');
  }

  res.status(up.status);
  for (const h of PASS) {
    const v = up.headers.get(h);
    if (v) res.setHeader(h, v);
  }
  if (!up.headers.get('accept-ranges')) res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  // sürümlü adresler (/v123/) değişmez: uzun süre önbellek; sürümsüzler kısa
  res.setHeader('Cache-Control', up.ok || up.status === 304 ? (/\/v\d+\//.test(rest) ? 'public, max-age=604800, immutable' : 'public, max-age=3600') : 'no-store');

  if (req.method === 'HEAD' || !up.body || up.status === 304 || up.status === 204) {
    if (up.body) up.body.cancel().catch(() => {});
    return res.end();
  }
  const stream = Readable.fromWeb(up.body);
  stream.on('error', () => res.destroy());
  res.on('close', () => stream.destroy()); // tarayıcı vazgeçerse (video atlama vb.) kaynak akışı da kesilir
  stream.pipe(res);
});
