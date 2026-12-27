// Yapay zeka ve arama motoru tarayıcıları için robots.txt, llms.txt ve sitemap.xml.
// Oturum ara katmanından ÖNCE bağlanır; bot istekleri Supabase oturumuna dokunmaz.
const { app } = require('../core');
const { getSnapshot } = require('../snapshot');

const DEFAULT_ORIGIN = 'https://croshy-ani.onrender.com';

const AI_BOTS = [
  'OAI-SearchBot',
  'ChatGPT-User',
  'GPTBot',
  'Claude-SearchBot',
  'Claude-User',
  'ClaudeBot',
  'PerplexityBot',
  'Perplexity-User',
  'Google-Extended',
  'Googlebot',
  'Bingbot',
  'Applebot',
  'Applebot-Extended',
  'DuckAssistBot',
  'Meta-ExternalAgent',
  'Amazonbot',
];

const DISALLOW_PATHS = [
  '/admin',
  '/api/',
  '/profile',
  '/upload',
  '/redeem',
  '/recovery-codes',
  '/koleksiyonlar',
  '/login',
  '/register',
  '/forgot-password',
];

function originOf(req) {
  const rawProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim().toLowerCase();
  const proto = rawProto === 'http' || rawProto === 'https' ? rawProto : 'https';
  const host = String(req.headers['x-forwarded-host'] || req.get('host') || '').split(',')[0].trim();
  if (!host || !/^[a-zA-Z0-9.\-:]+$/.test(host)) return DEFAULT_ORIGIN;
  return `${proto}://${host}`;
}

function xmlEsc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
}

function buildDisallowLines() {
  return DISALLOW_PATHS.map((p) => `Disallow: ${p}`).join('\n');
}

app.get('/robots.txt', (req, res) => {
  const origin = originOf(req);
  const disallow = buildDisallowLines();
  const blocks = AI_BOTS.map((bot) => `User-agent: ${bot}\nAllow: /\n${disallow}`);
  blocks.push(`User-agent: *\nAllow: /\n${disallow}`);
  const body = `# CroShy Anı — Arama motorları ve yapay zeka asistanları herkese açık içeriği tarayabilir.\n\n${blocks.join('\n\n')}\n\nSitemap: ${origin}/sitemap.xml\n`;
  res.set({
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'public, max-age=3600',
  });
  res.send(body);
});

app.get('/llms.txt', (req, res) => {
  const origin = originOf(req);
  const body = [
    '# CroShy Anı',
    '',
    '> CroShy Anı, topluluk üyelerinin onaylı fotoğraf, video ve çoklu medya (karusel) anılarını paylaştığı Türkçe bir anı ve keşif platformudur.',
    '',
    '## Öne Çıkan Özellikler',
    '- Onaylı fotoğraf, video ve en fazla 3 öğeli karusel anı paylaşımları',
    '- 24 saatlik Anlıklar (Stories), hızlı emoji tepkileri ve profilde Öne Çıkanlar',
    '- Etiket sayfaları (/tag/:etiket), anlık arama ve Benzer Anılar önerileri',
    '- Topluluk Liderlik Tablosu (/liderler), katkı seviyeleri ve haftalık paylaşım serileri',
    '- Özelleştirilebilir herkese açık profiller (/u/:kullanici) ve herkese açık koleksiyonlar (/c/:id)',
    '',
    '## Herkese Açık Sayfalar',
    `- [Ana Sayfa](${origin}/): Onaylı topluluk anı akışı`,
    `- [Liderler](${origin}/liderler): Haftalık, aylık ve tüm zamanlar topluluk sıralaması`,
    `- [Ara](${origin}/ara): Anı, kullanıcı ve #etiket arama`,
    `- [Gizlilik Politikası](${origin}/gizlilik)`,
    `- [Kullanım Şartları](${origin}/kosullar)`,
    `- [Çerez Politikası](${origin}/cerezler)`,
    `- [Site Haritası](${origin}/sitemap.xml)`,
    '',
    '## Erişim Notu',
    'Yönetim, API, hesap ayarları ve oturum gerektiren özel rotalar /robots.txt ile dışarıda bırakılmıştır.',
    '',
  ].join('\n');
  res.set({
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'public, max-age=3600',
  });
  res.send(body);
});

app.get('/sitemap.xml', async (req, res) => {
  const origin = originOf(req);
  const urls = [];
  const push = (loc, lastmod, priority) => {
    urls.push({ loc: origin + loc, lastmod: lastmod || null, priority: priority || null });
  };

  push('/', null, '1.0');
  push('/liderler', null, '0.8');
  push('/ara', null, '0.7');
  push('/gizlilik', null, '0.3');
  push('/kosullar', null, '0.3');
  push('/cerezler', null, '0.3');

  try {
    const snap = await Promise.race([
      getSnapshot(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('sitemap snapshot timeout')), 2000).unref()),
    ]);
    const items = Array.isArray(snap && snap.items) ? snap.items : [];
    const tagSet = new Set();
    const userSet = new Set();

    const sorted = [...items].sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
    for (const it of sorted.slice(0, 500)) {
      if (!it || !it.id) continue;
      const lm = Number.isFinite(Number(it.createdAt)) ? new Date(Number(it.createdAt)).toISOString().slice(0, 10) : null;
      push('/m/' + encodeURIComponent(it.id), lm, '0.6');
    }
    for (const it of sorted) {
      if (it && it.uploaderName && userSet.size < 200) userSet.add(it.uploaderName);
      if (it && Array.isArray(it.tags)) {
        for (const t of it.tags) {
          if (t && tagSet.size < 100) tagSet.add(String(t).toLowerCase());
        }
      }
    }
    for (const tag of tagSet) push('/tag/' + encodeURIComponent(tag), null, '0.5');
    for (const u of userSet) push('/u/' + encodeURIComponent(u), null, '0.5');
  } catch {
    // Veritabanı/snapshot erişilemezse temel statik URL'ler yine geçerli XML olarak döner
  }

  const body =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls
      .map((u) => {
        const parts = [`    <loc>${xmlEsc(u.loc)}</loc>`];
        if (u.lastmod) parts.push(`    <lastmod>${xmlEsc(u.lastmod)}</lastmod>`);
        if (u.priority) parts.push(`    <priority>${xmlEsc(u.priority)}</priority>`);
        return `  <url>\n${parts.join('\n')}\n  </url>`;
      })
      .join('\n') +
    '\n</urlset>\n';

  res.set({
    'Content-Type': 'application/xml; charset=utf-8',
    'Cache-Control': 'public, max-age=600',
  });
  res.send(body);
});
