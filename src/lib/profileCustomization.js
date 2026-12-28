// Discord Nitro tarzı profil özelleştirme kataloğu, sıkı doğrulama ve XSS koruması.
// Not: Limit veya ücret kısıtı yoktur — mevcut tüm öğeler ücretsizdir, ekstra mağaza öğeleri ücretsiz CroShy Puanı ile açılır.
const { SHOP_DECORATIONS, SHOP_EFFECTS, SHOP_NAMEPLATES } = require('./points');
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const UNSAFE_TEXT_RE = /[<>"'`\x00-\x1f\x7f]/g;
const SAFE_BANNER_URL_RE = /^https:\/\/res\.cloudinary\.com\/[A-Za-z0-9_-]+\/image\/upload\/[^\s"'<>]+$/;

const DECORATION_CATALOG = [
  { id: 'none', label: 'Yok' },
  { id: 'neon-ring', label: 'Neon Halka' },
  { id: 'aurora-halo', label: 'Aurora Halesi' },
  { id: 'crimson-pulse', label: 'Kızıl Nabız' },
  { id: 'cyber-hex', label: 'Siber Çerçeve' },
  { id: 'gold-crest', label: 'Altın Taç' },
  { id: 'emerald-orbit', label: 'Zümrüt Yörünge' },
  { id: 'prism-edge', label: 'Prizma Kenar' },
  { id: 'frost-ring', label: 'Buz Halkası' },
];

const EFFECT_CATALOG = [
  { id: 'none', label: 'Yok' },
  { id: 'stardust', label: 'Yıldız Tozu' },
  { id: 'aurora-flow', label: 'Aurora Akışı' },
  { id: 'cyber-grid', label: 'Siber Izgara' },
  { id: 'ember-drift', label: 'Kor Işığı' },
  { id: 'neon-rain', label: 'Neon Yağmur' },
  { id: 'prism-sheen', label: 'Prizma Yansıma' },
];

const NAMEPLATE_CATALOG = [
  { id: 'none', label: 'Yok' },
  { id: 'cosmic', label: 'Kozmik' },
  { id: 'crimson', label: 'Kızıl' },
  { id: 'emerald', label: 'Zümrüt' },
  { id: 'amber', label: 'Kehribar' },
  { id: 'cyber', label: 'Siber' },
  { id: 'velvet', label: 'Kadife' },
];

const FRAME_CATALOG = [
  { id: 'none', label: 'Standart' },
  { id: 'subtle-glow', label: 'Yumuşak Parıltı' },
  { id: 'double-line', label: 'Çift Çizgi' },
  { id: 'corner-brackets', label: 'Köşe Çerçeve' },
  { id: 'gradient-border', label: 'Renkli Kenar' },
];

const FONT_CATALOG = [
  { id: 'default', label: 'Varsayılan' },
  { id: 'mono', label: 'Monospace' },
  { id: 'serif', label: 'Serif' },
  { id: 'display', label: 'Display' },
  { id: 'rounded', label: 'Yumuşak' },
];

const NAME_EFFECT_CATALOG = [
  { id: 'none', label: 'Yok' },
  { id: 'glow', label: 'Parıltı' },
  { id: 'gradient', label: 'Gradyan' },
  { id: 'outline', label: 'Kontur' },
  { id: 'shimmer', label: 'Işıltı' },
];

const STATUS_CATALOG = [
  { id: 'none', label: 'Gizli' },
  { id: 'online', label: 'Çevrimiçi' },
  { id: 'idle', label: 'Boşta' },
  { id: 'dnd', label: 'Rahatsız Etmeyin' },
  { id: 'focus', label: 'Odakta' },
  { id: 'gaming', label: 'Oyunda' },
  { id: 'music', label: 'Müzikte' },
];

const THEME_PRESETS = [
  { id: 'night-violet', label: 'Gece Moru', primary: '#1b1438', accent: '#7c3aed' },
  { id: 'crimson-neon', label: 'Kızıl Neon', primary: '#2b0d1b', accent: '#e11d48' },
  { id: 'deep-ocean', label: 'Okyanus Derini', primary: '#0b2239', accent: '#0ea5e9' },
  { id: 'emerald-mist', label: 'Zümrüt Sis', primary: '#07261e', accent: '#10b981' },
  { id: 'amber-gold', label: 'Altın Kehribar', primary: '#291a07', accent: '#f59e0b' },
  { id: 'carbon-slate', label: 'Karbon Gri', primary: '#18181b', accent: '#71717a' },
  { id: 'cyber-pink', label: 'Siber Pembe', primary: '#2a1033', accent: '#ec4899' },
  { id: 'arctic-teal', label: 'Kutup Işığı', primary: '#0b2629', accent: '#2dd4bf' },
];

const AVATAR_DECORATIONS = [...DECORATION_CATALOG.map((x) => x.id), ...SHOP_DECORATIONS.map((x) => x.id)];
const PROFILE_EFFECTS = [...EFFECT_CATALOG.map((x) => x.id), ...SHOP_EFFECTS.map((x) => x.id)];
const NAMEPLATES = [...NAMEPLATE_CATALOG.map((x) => x.id), ...SHOP_NAMEPLATES.map((x) => x.id)];
const CARD_FRAMES = FRAME_CATALOG.map((x) => x.id);
const NAME_FONTS = FONT_CATALOG.map((x) => x.id);
const NAME_EFFECTS = NAME_EFFECT_CATALOG.map((x) => x.id);
const STATUS_STATES = STATUS_CATALOG.map((x) => x.id);

const PROFILE_STUDIO_CATALOG = {
  decorations: DECORATION_CATALOG,
  shopDecorations: SHOP_DECORATIONS,
  effects: EFFECT_CATALOG,
  shopEffects: SHOP_EFFECTS,
  nameplates: NAMEPLATE_CATALOG,
  shopNameplates: SHOP_NAMEPLATES,
  frames: FRAME_CATALOG,
  fonts: FONT_CATALOG,
  nameEffects: NAME_EFFECT_CATALOG,
  statuses: STATUS_CATALOG,
  themePresets: THEME_PRESETS,
};

function cleanText(raw, maxLen) {
  return String(raw == null ? '' : raw)
    .replace(UNSAFE_TEXT_RE, '')
    .trim()
    .slice(0, maxLen);
}

function pickEnum(val, allowed, fallback) {
  const s = String(val == null ? '' : val).trim();
  return allowed.includes(s) ? s : fallback;
}

function clampInt(raw, min, max, fallback) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  if (typeof raw === 'boolean') return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function parseBoundedInt(raw, min, max, fallback, label) {
  if (raw === undefined || raw === null || raw === '') return { ok: true, value: fallback };
  if (typeof raw === 'boolean') return { ok: false, error: `${label} geçerli bir sayı olmalı.` };
  const n = Number(raw);
  if (!Number.isFinite(n)) return { ok: false, error: `${label} geçerli bir sayı olmalı.` };
  return { ok: true, value: Math.max(min, Math.min(max, Math.round(n))) };
}

function bannerImgStyle(pc) {
  const zoom = clampInt(pc && pc.bannerZoom, 100, 250, 100);
  const posX = clampInt(pc && pc.bannerPosX, 0, 100, 50);
  const posY = clampInt(pc && pc.bannerPosY, 0, 100, 50);
  const scale = Number((zoom / 100).toFixed(3));
  return `object-position:${posX}% ${posY}%;transform:scale(${scale});transform-origin:${posX}% ${posY}%;`;
}

const ALLOWED_STATUS_STATES = [...STATUS_STATES, 'hidden'];

function normalizeCustomization(raw) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const bannerUrl = typeof obj.bannerUrl === 'string' && SAFE_BANNER_URL_RE.test(obj.bannerUrl) ? obj.bannerUrl : '';
  return {
    displayName: cleanText(obj.displayName, 24),
    pronouns: cleanText(obj.pronouns, 24),
    bannerUrl,
    bannerPublicId: bannerUrl ? cleanText(obj.bannerPublicId, 200) : '',
    bannerColor: typeof obj.bannerColor === 'string' && HEX_COLOR_RE.test(obj.bannerColor) ? obj.bannerColor.toLowerCase() : '',
    bannerZoom: clampInt(obj.bannerZoom, 100, 250, 100),
    bannerPosX: clampInt(obj.bannerPosX, 0, 100, 50),
    bannerPosY: clampInt(obj.bannerPosY, 0, 100, 50),
    themePrimary: typeof obj.themePrimary === 'string' && HEX_COLOR_RE.test(obj.themePrimary) ? obj.themePrimary.toLowerCase() : '',
    themeAccent: typeof obj.themeAccent === 'string' && HEX_COLOR_RE.test(obj.themeAccent) ? obj.themeAccent.toLowerCase() : '',
    avatarDecoration: pickEnum(obj.avatarDecoration, AVATAR_DECORATIONS, 'none'),
    profileEffect: pickEnum(obj.profileEffect, PROFILE_EFFECTS, 'none'),
    nameplate: pickEnum(obj.nameplate, NAMEPLATES, 'none'),
    cardFrame: pickEnum(obj.cardFrame, CARD_FRAMES, 'none'),
    nameFont: pickEnum(obj.nameFont, NAME_FONTS, 'default'),
    nameEffect: pickEnum(obj.nameEffect, NAME_EFFECTS, 'none'),
    statusState: pickEnum(obj.statusState, ALLOWED_STATUS_STATES, 'none'),
    statusText: cleanText(obj.statusText, 60),
  };
}

function sanitizeProfileCustomization(input, { cloudName = '' } = {}) {
  if (!input || typeof input !== 'object') {
    return { ok: false, error: 'Geçersiz profil özelleştirme verisi.' };
  }

  const rawBannerUrl = String(input.bannerUrl == null ? '' : input.bannerUrl).trim();
  let bannerUrl = '';
  let bannerPublicId = '';
  if (rawBannerUrl) {
    if (!SAFE_BANNER_URL_RE.test(rawBannerUrl)) {
      return { ok: false, error: 'Geçersiz afiş görseli kaynağı.' };
    }
    if (cloudName && !rawBannerUrl.startsWith(`https://res.cloudinary.com/${cloudName}/`)) {
      return { ok: false, error: 'Afiş görseli yalnızca site depolamasından yüklenebilir.' };
    }
    bannerUrl = rawBannerUrl;
    bannerPublicId = String(input.bannerPublicId || '').replace(/[^A-Za-z0-9_/\-.]/g, '').slice(0, 200);
  }

  const checkHex = (val, label) => {
    const s = String(val == null ? '' : val).trim();
    if (!s) return { ok: true, value: '' };
    if (!HEX_COLOR_RE.test(s)) {
      return { ok: false, error: `${label} geçerli bir hex renk kodu olmalı (ör. #7c3aed).` };
    }
    return { ok: true, value: s.toLowerCase() };
  };

  const bCol = checkHex(input.bannerColor, 'Afiş rengi');
  if (!bCol.ok) return bCol;
  const bZoom = parseBoundedInt(input.bannerZoom, 100, 250, 100, 'Afiş yakınlaştırma');
  if (!bZoom.ok) return bZoom;
  const bPosX = parseBoundedInt(input.bannerPosX, 0, 100, 50, 'Afiş yatay konumu');
  if (!bPosX.ok) return bPosX;
  const bPosY = parseBoundedInt(input.bannerPosY, 0, 100, 50, 'Afiş dikey konumu');
  if (!bPosY.ok) return bPosY;
  const tPri = checkHex(input.themePrimary, 'Ana tema rengi');
  if (!tPri.ok) return tPri;
  const tAcc = checkHex(input.themeAccent, 'Vurgu tema rengi');
  if (!tAcc.ok) return tAcc;

  return {
    ok: true,
    customization: {
      displayName: cleanText(input.displayName, 24),
      pronouns: cleanText(input.pronouns, 24),
      bannerUrl,
      bannerPublicId,
      bannerColor: bCol.value,
      bannerZoom: bZoom.value,
      bannerPosX: bPosX.value,
      bannerPosY: bPosY.value,
      themePrimary: tPri.value,
      themeAccent: tAcc.value,
      avatarDecoration: pickEnum(input.avatarDecoration, AVATAR_DECORATIONS, 'none'),
      profileEffect: pickEnum(input.profileEffect, PROFILE_EFFECTS, 'none'),
      nameplate: pickEnum(input.nameplate, NAMEPLATES, 'none'),
      cardFrame: pickEnum(input.cardFrame, CARD_FRAMES, 'none'),
      nameFont: pickEnum(input.nameFont, NAME_FONTS, 'default'),
      nameEffect: pickEnum(input.nameEffect, NAME_EFFECTS, 'none'),
      statusState: pickEnum(input.statusState, ALLOWED_STATUS_STATES, 'none'),
      statusText: cleanText(input.statusText, 60),
    },
  };
}

function statusLabelFor(state) {
  const hit = STATUS_CATALOG.find((s) => s.id === state);
  return hit && hit.id !== 'none' ? hit.label : '';
}

module.exports = {
  AVATAR_DECORATIONS,
  PROFILE_EFFECTS,
  NAMEPLATES,
  CARD_FRAMES,
  NAME_FONTS,
  NAME_EFFECTS,
  STATUS_STATES,
  THEME_PRESETS,
  DECORATION_CATALOG,
  SHOP_DECORATIONS,
  EFFECT_CATALOG,
  SHOP_EFFECTS,
  NAMEPLATE_CATALOG,
  SHOP_NAMEPLATES,
  FRAME_CATALOG,
  FONT_CATALOG,
  NAME_EFFECT_CATALOG,
  STATUS_CATALOG,
  PROFILE_STUDIO_CATALOG,
  sanitizeProfileCustomization,
  normalizeCustomization,
  statusLabelFor,
  bannerImgStyle,
  clampInt,
};
