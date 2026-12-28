// Yorumlarda GIF desteği: sıkı URL beyaz listesi + Tenor/Giphy proxy + anahtarsız yerleşik koleksiyon.
const ALLOWED_GIF_HOSTS = new Set([
  'media.tenor.com',
  'c.tenor.com',
  'media1.tenor.com',
  'media.giphy.com',
  'media0.giphy.com',
  'media1.giphy.com',
  'media2.giphy.com',
  'media3.giphy.com',
  'media4.giphy.com',
  'i.giphy.com',
  'res.cloudinary.com',
]);

// API anahtarı tanımlı olmasa bile sıfır hatayla çalışan yerleşik güvenli tepki GIF koleksiyonu
const FALLBACK_GIFS = [
  {
    id: 'builtin-clap',
    title: 'Alkış / Bravo',
    tags: ['alkis', 'alkış', 'bravo', 'clap', 'tebrik', 'harika'],
    url: 'https://media.giphy.com/media/l4q8cJzGdR9J8w3hS/giphy.gif',
    previewUrl: 'https://media.giphy.com/media/l4q8cJzGdR9J8w3hS/200w.gif',
  },
  {
    id: 'builtin-laugh',
    title: 'Kahkaha',
    tags: ['gulme', 'gülme', 'kahkaha', 'haha', 'lol', 'komik', 'funny'],
    url: 'https://media.giphy.com/media/10JhviFuU2gWD6/giphy.gif',
    previewUrl: 'https://media.giphy.com/media/10JhviFuU2gWD6/200w.gif',
  },
  {
    id: 'builtin-heart',
    title: 'Kalp / Sevgi',
    tags: ['kalp', 'sevgi', 'love', 'heart', 'ask', 'aşk', 'tatli'],
    url: 'https://media.giphy.com/media/26BRv0ThflsHCqDrG/giphy.gif',
    previewUrl: 'https://media.giphy.com/media/26BRv0ThflsHCqDrG/200w.gif',
  },
  {
    id: 'builtin-wow',
    title: 'Vay Be / Şaşkın',
    tags: ['wow', 'vay', 'saskin', 'şaşkın', 'omg', 'incredible', 'efsane'],
    url: 'https://media.giphy.com/media/5VKbvrjxpVJCM/giphy.gif',
    previewUrl: 'https://media.giphy.com/media/5VKbvrjxpVJCM/200w.gif',
  },
  {
    id: 'builtin-fire',
    title: 'Alev / Hype',
    tags: ['alev', 'fire', 'hype', 'lit', 'ates', 'ateş', 'super', 'süper'],
    url: 'https://media.giphy.com/media/nrXif9YExO9EI/giphy.gif',
    previewUrl: 'https://media.giphy.com/media/nrXif9YExO9EI/200w.gif',
  },
  {
    id: 'builtin-thumbsup',
    title: 'Onay / Süper',
    tags: ['ok', 'tamam', 'onay', 'thumbs', 'super', 'süper', 'guzel', 'güzel'],
    url: 'https://media.giphy.com/media/111ebonMs90YLu/giphy.gif',
    previewUrl: 'https://media.giphy.com/media/111ebonMs90YLu/200w.gif',
  },
  {
    id: 'builtin-party',
    title: 'Kutlama / Parti',
    tags: ['parti', 'kutlama', 'party', 'celebrate', 'konfeti', 'tebrik'],
    url: 'https://media.giphy.com/media/artj92V8o75VPL7AeQ/giphy.gif',
    previewUrl: 'https://media.giphy.com/media/artj92V8o75VPL7AeQ/200w.gif',
  },
  {
    id: 'builtin-cat-vibe',
    title: 'Kedi Ritmi',
    tags: ['kedi', 'cat', 'vibe', 'muzik', 'müzik', 'dans', 'dance'],
    url: 'https://media.giphy.com/media/GeimqsH0TLDt4tScGw/giphy.gif',
    previewUrl: 'https://media.giphy.com/media/GeimqsH0TLDt4tScGw/200w.gif',
  },
  {
    id: 'builtin-gg',
    title: 'GG / Oyun',
    tags: ['gg', 'oyun', 'game', 'win', 'kazandik', 'zafer', 'gamer'],
    url: 'https://media.giphy.com/media/3o7abKhOpu0NwenH3O/giphy.gif',
    previewUrl: 'https://media.giphy.com/media/3o7abKhOpu0NwenH3O/200w.gif',
  },
  {
    id: 'builtin-mindblown',
    title: 'Efsane / Akıl Almaz',
    tags: ['efsane', 'mindblown', 'beyin', 'oha', 'epic', 'cool'],
    url: 'https://media.giphy.com/media/xT0xeJpnrWC4XWblEk/giphy.gif',
    previewUrl: 'https://media.giphy.com/media/xT0xeJpnrWC4XWblEk/200w.gif',
  },
  {
    id: 'builtin-hug',
    title: 'Sarılma',
    tags: ['saril', 'sarıl', 'hug', 'dost', 'arkadas', 'sevgi'],
    url: 'https://media.giphy.com/media/3M4NpbLCTxBqU/giphy.gif',
    previewUrl: 'https://media.giphy.com/media/3M4NpbLCTxBqU/200w.gif',
  },
  {
    id: 'builtin-salute',
    title: 'Selam / Saygı',
    tags: ['selam', 'saygi', 'saygı', 'respect', 'o7', 'salute', 'merhaba'],
    url: 'https://media.giphy.com/media/3osxYrgM8gi9CDjcPu/giphy.gif',
    previewUrl: 'https://media.giphy.com/media/3osxYrgM8gi9CDjcPu/200w.gif',
  },
  {
    id: 'builtin-cry-laugh',
    title: 'Gözden Yaş Geldi',
    tags: ['agla', 'ağla', 'gulme', 'komik', 'haha', 'cry'],
    url: 'https://media.giphy.com/media/Z9OGuQyrfHAE8/giphy.gif',
    previewUrl: 'https://media.giphy.com/media/Z9OGuQyrfHAE8/200w.gif',
  },
  {
    id: 'builtin-dance',
    title: 'Mutlu Dans',
    tags: ['dans', 'dance', 'mutlu', 'happy', 'sevinc', 'sevinç'],
    url: 'https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif',
    previewUrl: 'https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/200w.gif',
  },
  {
    id: 'builtin-popcorn',
    title: 'Patlamış Mısır',
    tags: ['misir', 'mısır', 'popcorn', 'izle', 'drama', 'sinema'],
    url: 'https://media.giphy.com/media/guufsF0Az3Lpu/giphy.gif',
    previewUrl: 'https://media.giphy.com/media/guufsF0Az3Lpu/200w.gif',
  },
  {
    id: 'builtin-cool',
    title: 'Havalı',
    tags: ['havali', 'havalı', 'cool', 'gozluk', 'karizma', 'pro'],
    url: 'https://media.giphy.com/media/xoHntNXFYkfzGAftEv/giphy.gif',
    previewUrl: 'https://media.giphy.com/media/xoHntNXFYkfzGAftEv/200w.gif',
  },
];

function sanitizeGifUrl(raw, { cloudName = '' } = {}) {
  if (raw == null || raw === '') return { ok: true, url: null };
  const s = String(raw).trim();
  if (!s) return { ok: true, url: null };
  if (s.length > 500 || /[\s"'<>\\]/.test(s)) {
    return { ok: false, error: 'Geçersiz GIF bağlantısı.' };
  }
  let parsed;
  try {
    parsed = new URL(s);
  } catch {
    return { ok: false, error: 'Geçersiz GIF bağlantısı.' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'GIF bağlantısı yalnızca HTTPS olabilir.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_GIF_HOSTS.has(host)) {
    return { ok: false, error: 'GIF yalnızca güvenilir kaynaklardan (Tenor, Giphy veya site depolaması) eklenebilir.' };
  }
  if (host === 'res.cloudinary.com') {
    if (!parsed.pathname.includes('/image/upload/')) {
      return { ok: false, error: 'Geçersiz Cloudinary GIF adresi.' };
    }
    if (cloudName && !parsed.pathname.startsWith(`/${cloudName}/`)) {
      return { ok: false, error: 'GIF yalnızca bu sitenin Cloudinary deposundan olabilir.' };
    }
  }
  return { ok: true, url: parsed.toString() };
}

function filterFallbackGifs(query, limit = 18) {
  const q = String(query || '').trim().toLocaleLowerCase('tr');
  const pool = !q
    ? FALLBACK_GIFS
    : FALLBACK_GIFS.filter((g) => {
        const hay = (g.title + ' ' + g.tags.join(' ')).toLocaleLowerCase('tr');
        return q.split(/\s+/).every((part) => hay.includes(part));
      });
  return pool.slice(0, limit).map(({ id, title, url, previewUrl }) => ({ id, title, url, previewUrl }));
}

async function fetchJsonWithTimeout(url, timeoutMs = 4000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

async function searchGifs(query, { limit = 18, env = process.env } = {}) {
  const safeLimit = Math.max(1, Math.min(24, Number(limit) || 18));
  const q = String(query || '').trim().slice(0, 60);

  if (env.TENOR_API_KEY) {
    const endpoint = q ? 'https://tenor.googleapis.com/v2/search' : 'https://tenor.googleapis.com/v2/featured';
    const params = new URLSearchParams({
      key: env.TENOR_API_KEY,
      limit: String(safeLimit),
      contentfilter: 'medium',
      media_filter: 'gif,tinygif',
      locale: 'tr_TR',
    });
    if (q) params.set('q', q);
    const data = await fetchJsonWithTimeout(`${endpoint}?${params.toString()}`);
    if (data && Array.isArray(data.results)) {
      const gifs = [];
      for (const item of data.results) {
        const full = item.media_formats && item.media_formats.gif && item.media_formats.gif.url;
        const tiny = item.media_formats && item.media_formats.tinygif && item.media_formats.tinygif.url;
        const chk = sanitizeGifUrl(full || tiny);
        if (!chk.ok || !chk.url) continue;
        const prevChk = sanitizeGifUrl(tiny || full);
        gifs.push({
          id: String(item.id || gifs.length),
          title: String(item.content_description || 'GIF').slice(0, 80),
          url: chk.url,
          previewUrl: (prevChk.ok && prevChk.url) || chk.url,
        });
      }
      if (gifs.length > 0 || q) return { source: 'tenor', gifs };
    }
  }

  if (env.GIPHY_API_KEY) {
    const endpoint = q ? 'https://api.giphy.com/v1/gifs/search' : 'https://api.giphy.com/v1/gifs/trending';
    const params = new URLSearchParams({
      api_key: env.GIPHY_API_KEY,
      limit: String(safeLimit),
      rating: 'pg-13',
      lang: 'tr',
    });
    if (q) params.set('q', q);
    const data = await fetchJsonWithTimeout(`${endpoint}?${params.toString()}`);
    if (data && Array.isArray(data.data)) {
      const gifs = [];
      for (const item of data.data) {
        const imgs = item.images || {};
        const full = (imgs.downsized_medium && imgs.downsized_medium.url) || (imgs.original && imgs.original.url);
        const tiny = (imgs.fixed_width_small && imgs.fixed_width_small.url) || (imgs.fixed_width && imgs.fixed_width.url) || full;
        const chk = sanitizeGifUrl(full || tiny);
        if (!chk.ok || !chk.url) continue;
        const prevChk = sanitizeGifUrl(tiny || full);
        gifs.push({
          id: String(item.id || gifs.length),
          title: String(item.title || 'GIF').slice(0, 80),
          url: chk.url,
          previewUrl: (prevChk.ok && prevChk.url) || chk.url,
        });
      }
      if (gifs.length > 0 || q) return { source: 'giphy', gifs };
    }
  }

  return { source: 'builtin', gifs: filterFallbackGifs(q, safeLimit) };
}

module.exports = {
  ALLOWED_GIF_HOSTS,
  FALLBACK_GIFS,
  sanitizeGifUrl,
  filterFallbackGifs,
  searchGifs,
};
