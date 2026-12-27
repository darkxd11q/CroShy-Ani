// Profil sosyal bağlantıları ve Favori Şarkı (Spotify / YouTube) sıkı doğrulama ve XSS koruması.
const DISCORD_RE = /^(?:[a-z0-9._]{2,32}|[A-Za-z0-9_.\-]{2,32}#[0-9]{4})$/;
const TWITCH_HANDLE_RE = /^[A-Za-z0-9_]{3,25}$/;
const KICK_HANDLE_RE = /^[A-Za-z0-9_-]{2,25}$/;
const IG_HANDLE_RE = /^[A-Za-z0-9](?:[A-Za-z0-9._]{0,28}[A-Za-z0-9_])?$/;
const IG_RESERVED = new Set(['p', 'reel', 'reels', 'stories', 'explore', 'accounts', 'direct', 'about']);
const UNSAFE_CHARS_RE = /[<>"'`\x00-\x1f\x7f]/;
const SPOTIFY_PATH_RE = /^(?:\/intl-[a-z]{2}(?:-[a-z]{2})?)?\/(track|album|playlist)\/([A-Za-z0-9]{22})\/?$/;
const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;

function cleanStr(v, maxLen = 200) {
  return String(v == null ? '' : v).trim().slice(0, maxLen);
}

function extractPlatformHandle(raw, hosts, handleRe, { reserved } = {}) {
  const s = cleanStr(raw, 160);
  if (!s) return { ok: true, value: '' };
  if (UNSAFE_CHARS_RE.test(s) || /^javascript:/i.test(s) || /^data:/i.test(s)) {
    return { ok: false };
  }

  let candidate = s;
  if (/^https?:\/\//i.test(s) || /^(?:www\.|m\.)?[a-z0-9-]+\.[a-z]{2,}\//i.test(s)) {
    let parsed;
    try {
      parsed = new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s);
    } catch {
      return { ok: false };
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return { ok: false };
    const host = parsed.hostname.toLowerCase().replace(/^(?:www\.|m\.)/, '');
    if (!hosts.includes(host)) return { ok: false };
    const segs = parsed.pathname.split('/').filter(Boolean);
    if (segs.length !== 1) return { ok: false };
    candidate = segs[0];
  } else {
    candidate = candidate.replace(/^@+/, '');
  }

  if (!handleRe.test(candidate)) return { ok: false };
  if (candidate.includes('..')) return { ok: false };
  if (reserved && reserved.has(candidate.toLowerCase())) return { ok: false };
  return { ok: true, value: candidate };
}

function sanitizeDiscord(raw) {
  const s = cleanStr(raw, 40).replace(/^@+/, '');
  if (!s) return { ok: true, value: '' };
  if (UNSAFE_CHARS_RE.test(s) || s.includes('..') || /^javascript:/i.test(s) || /^https?:/i.test(s)) {
    return { ok: false };
  }
  const normalized = s.includes('#') ? s : s.toLowerCase();
  if (!DISCORD_RE.test(normalized)) return { ok: false };
  return { ok: true, value: normalized };
}

function sanitizeSocialLinks(input) {
  const body = input && typeof input === 'object' ? input : {};
  const out = {};

  const discord = sanitizeDiscord(body.discord);
  if (!discord.ok) return { ok: false, error: 'Geçersiz Discord kullanıcı adı (ör. croshy veya isim#1234).' };
  if (discord.value) out.discord = discord.value;

  const twitch = extractPlatformHandle(body.twitch, ['twitch.tv'], TWITCH_HANDLE_RE);
  if (!twitch.ok) return { ok: false, error: 'Geçersiz Twitch kullanıcı adı veya bağlantısı.' };
  if (twitch.value) out.twitch = twitch.value;

  const kick = extractPlatformHandle(body.kick, ['kick.com'], KICK_HANDLE_RE);
  if (!kick.ok) return { ok: false, error: 'Geçersiz Kick kullanıcı adı veya bağlantısı.' };
  if (kick.value) out.kick = kick.value;

  const instagram = extractPlatformHandle(body.instagram, ['instagram.com'], IG_HANDLE_RE, { reserved: IG_RESERVED });
  if (!instagram.ok) return { ok: false, error: 'Geçersiz Instagram kullanıcı adı veya bağlantısı.' };
  if (instagram.value) out.instagram = instagram.value;

  return { ok: true, socialLinks: out };
}

function sanitizeFavoriteSong(input) {
  const rawUrl = typeof input === 'string' ? input : input && input.url;
  const rawTitle = typeof input === 'object' && input ? input.title : '';
  const urlStr = cleanStr(rawUrl, 300);
  if (!urlStr) return { ok: true, favoriteSong: null };

  if (UNSAFE_CHARS_RE.test(urlStr)) {
    return { ok: false, error: 'Favori şarkı bağlantısında geçersiz karakter var.' };
  }

  let parsed;
  try {
    parsed = new URL(/^https?:\/\//i.test(urlStr) ? urlStr : 'https://' + urlStr);
  } catch {
    return { ok: false, error: 'Favori şarkı için geçerli bir Spotify veya YouTube bağlantısı gir.' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'Favori şarkı bağlantısı yalnızca https olabilir.' };
  }

  const title = cleanStr(rawTitle, 80).replace(/[<>"'`\x00-\x1f\x7f]/g, '').trim();
  const host = parsed.hostname.toLowerCase();

  if (host === 'open.spotify.com') {
    const m = parsed.pathname.match(SPOTIFY_PATH_RE);
    if (!m) {
      return { ok: false, error: 'Spotify bağlantısı bir şarkı, albüm veya çalma listesi olmalı (open.spotify.com/track/...).' };
    }
    const kind = m[1];
    const id = m[2];
    return {
      ok: true,
      favoriteSong: {
        provider: 'spotify',
        kind,
        id,
        url: `https://open.spotify.com/${kind}/${id}`,
        embedUrl: `https://open.spotify.com/embed/${kind}/${id}?utm_source=generator&theme=0`,
        title,
      },
    };
  }

  if (host === 'youtu.be' || host === 'youtube.com' || host === 'www.youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
    let vid = '';
    if (host === 'youtu.be') {
      const segs = parsed.pathname.split('/').filter(Boolean);
      if (segs.length === 1) vid = segs[0];
    } else if (parsed.pathname === '/watch') {
      vid = parsed.searchParams.get('v') || '';
    } else {
      const m = parsed.pathname.match(/^\/(?:shorts|embed)\/([A-Za-z0-9_-]{11})\/?$/);
      if (m) vid = m[1];
    }
    if (!YT_ID_RE.test(vid)) {
      return { ok: false, error: 'Geçerli bir YouTube video veya Shorts bağlantısı gir.' };
    }
    return {
      ok: true,
      favoriteSong: {
        provider: 'youtube',
        kind: 'video',
        id: vid,
        url: `https://www.youtube.com/watch?v=${vid}`,
        embedUrl: `https://www.youtube-nocookie.com/embed/${vid}`,
        thumbUrl: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
        title,
      },
    };
  }

  return { ok: false, error: 'Favori şarkı yalnızca Spotify veya YouTube bağlantısı olabilir.' };
}

module.exports = { sanitizeSocialLinks, sanitizeFavoriteSong };
