// Kopya Görsel Tespiti (64-bit algısal dHash) & Akıllı Metin Moderasyonu.
// Anıyı otomatik reddetmez; admin onay kuyruğunda yüksek görünürlüklü uyarı rozetleri üretir.

const DHASH_RE = /^[0-9a-f]{16}$/i;
const DUPLICATE_MAX_DISTANCE = 5;

const POPCOUNT_NIBBLE = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4];

function normalizeMediaHash(raw) {
  if (raw == null) return null;
  const s = String(raw).trim().toLowerCase();
  return DHASH_RE.test(s) ? s : null;
}

function hammingDistance(a, b) {
  const ha = normalizeMediaHash(a);
  const hb = normalizeMediaHash(b);
  if (!ha || !hb) return Infinity;
  let dist = 0;
  for (let i = 0; i < 16; i++) {
    const x = parseInt(ha[i], 16) ^ parseInt(hb[i], 16);
    dist += POPCOUNT_NIBBLE[x];
  }
  return dist;
}

function findDuplicateMatch(mediaHash, approvedItems, { maxDistance = DUPLICATE_MAX_DISTANCE, excludeId = null } = {}) {
  const target = normalizeMediaHash(mediaHash);
  if (!target || !Array.isArray(approvedItems) || approvedItems.length === 0) return null;
  let best = null;
  for (const it of approvedItems) {
    if (!it || (excludeId && it.id === excludeId)) continue;
    const h = normalizeMediaHash(it.mediaHash || it.media_hash);
    if (!h) continue;
    const distance = hammingDistance(target, h);
    if (distance <= maxDistance && (!best || distance < best.distance)) {
      best = {
        itemId: it.id,
        uploaderName: it.uploaderName || it.uploader_name || '',
        distance,
        url: it.url || '',
        createdAt: it.createdAt || it.created_at || 0,
      };
      if (distance === 0) break;
    }
  }
  return best;
}

// Türkçe & İngilizce ağır küfür/hakaret kökleri (yanlış pozitifleri azaltmak için kelime sınırı tabanlı)
const PROFANITY_WORDS = [
  'amk', 'aq', 'amq', 'orospu', 'orspu', 'oç', 'oc', 'piç', 'pic', 'siktir', 'sikik', 'sikerim', 'sikim', 'siktiğim',
  'yarrak', 'yarak', 'götveren', 'gotveren', 'ibne', 'pezevenk', 'kahpe', 'kaltak', 'puşt', 'pust', 'boktan',
  'ananı', 'anani', 'ananın', 'ananin', 'sokayım', 'sokayim', 'sktr', 'sg',
  'fuck', 'fucking', 'fucker', 'motherfucker', 'shit', 'bullshit', 'bitch', 'asshole', 'bastard', 'dickhead', 'cunt', 'whore', 'slut', 'nigger', 'faggot',
];

const SPAM_URL_RE = /(?:https?:\/\/|www\.|discord\.gg\/|t\.me\/|wa\.me\/|bit\.ly\/|tinyurl\.com\/|[a-z0-9-]{2,}\.(?:com|net|org|xyz|ru|tk|gg|me|io|shop|site|online)(?:\/|\b))/i;
const SPAM_PHRASE_RE = /\b(bedava\s+nitro|ücretsiz\s+nitro|bedava\s+robux|takipçi\s+kazan|para\s+kazan|bahis|casino|slot\s+bonus|tıkla\s+kazan|free\s+nitro|free\s+robux|crypto\s+giveaway)\b/iu;

function foldForProfanity(text) {
  return String(text || '')
    .toLocaleLowerCase('tr')
    .replace(/[@4]/g, 'a')
    .replace(/[3]/g, 'e')
    .replace(/[1!]/g, 'i')
    .replace(/[0]/g, 'o')
    .replace(/[5$]/g, 's')
    .replace(/(.)\1{2,}/gu, '$1$1');
}

function analyzeText(caption, tags = []) {
  const flags = [];
  const rawCaption = String(caption || '').trim();
  const combined = [rawCaption, ...(Array.isArray(tags) ? tags : [])].filter(Boolean).join(' ');
  if (!combined) return flags;

  // 1) Küfür / Hakaret kontrolü
  const folded = foldForProfanity(combined);
  const tokens = folded.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const matchedProfanity = [];
  for (const tok of tokens) {
    const collapsed = tok.replace(/(.)\1+/gu, '$1');
    if (PROFANITY_WORDS.includes(tok) || PROFANITY_WORDS.includes(collapsed)) {
      if (!matchedProfanity.includes(tok)) matchedProfanity.push(tok);
    }
  }
  if (matchedProfanity.length > 0) {
    flags.push({
      code: 'profanity',
      severity: 'high',
      label: 'Şüpheli küfür / argo',
      detail: `${matchedProfanity.length} eşleşme tespit edildi`,
    });
  }

  // 2) Reklam / Link Spam kontrolü
  if (SPAM_URL_RE.test(combined) || SPAM_PHRASE_RE.test(combined)) {
    flags.push({
      code: 'link_spam',
      severity: 'medium',
      label: 'Link / reklam spam şüphesi',
      detail: 'Açıklamada harici bağlantı veya reklam ifadesi bulundu',
    });
  }

  // 3) Aşırı büyük harf kontrolü (yalnızca açıklama üzerinde, en az 12 harf ve >= %75 büyük harf)
  if (rawCaption.length >= 12) {
    const uppers = (rawCaption.match(/\p{Lu}/gu) || []).length;
    const lowers = (rawCaption.match(/\p{Ll}/gu) || []).length;
    const totalLetters = uppers + lowers;
    if (totalLetters >= 12 && uppers / totalLetters >= 0.75) {
      flags.push({
        code: 'excessive_caps',
        severity: 'low',
        label: 'Aşırı büyük harf',
        detail: `Metnin %${Math.round((uppers / totalLetters) * 100)}'i büyük harf`,
      });
    }
  }

  return flags;
}

function buildModFlags({ caption = '', tags = [], mediaHash = null, approvedItems = [] } = {}) {
  const flags = [];
  const dup = findDuplicateMatch(mediaHash, approvedItems);
  if (dup) {
    flags.push({
      code: 'duplicate_suspected',
      severity: 'high',
      label: 'Kopya görsel şüphesi',
      detail: dup.distance === 0
        ? `Birebir aynı görsel (@${dup.uploaderName || 'üye'})`
        : `Çok benzer görsel (mesafe: ${dup.distance}, @${dup.uploaderName || 'üye'})`,
      matchId: dup.itemId,
      distance: dup.distance,
    });
  }
  flags.push(...analyzeText(caption, tags));
  return flags.slice(0, 10);
}

function sanitizeModFlags(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((f) => f && typeof f === 'object' && typeof f.code === 'string')
    .slice(0, 10)
    .map((f) => ({
      code: String(f.code).slice(0, 40),
      severity: ['high', 'medium', 'low'].includes(f.severity) ? f.severity : 'medium',
      label: String(f.label || f.code).slice(0, 80),
      detail: String(f.detail || '').slice(0, 140),
      ...(f.matchId ? { matchId: String(f.matchId).slice(0, 64) } : {}),
      ...(f.distance != null && Number.isFinite(Number(f.distance)) ? { distance: Number(f.distance) } : {}),
    }));
}

module.exports = {
  DHASH_RE,
  DUPLICATE_MAX_DISTANCE,
  normalizeMediaHash,
  hammingDistance,
  findDuplicateMatch,
  analyzeText,
  buildModFlags,
  sanitizeModFlags,
};
