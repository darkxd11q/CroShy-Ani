// ---------- Açılış animasyonu ----------
// Not: logo yazısı CSS ile başta gizli (#introLogo { visibility: hidden }).
// Font yüklenip harfler hazırlanınca görünür yapılıyor — böylece sayfa
// açılırken beyaz/düz bir "CroShy Anı" yazısı çakılıp sonra renklenmiyor.
function splitIntroLetters() {
  const el = document.getElementById('introLogo');
  if (!el) return;
  const text = el.textContent;
  el.textContent = '';
  let letterIndex = 0;
  [...text].forEach((ch) => {
    const span = document.createElement('span');
    if (ch === ' ') {
      span.className = 'space';
      span.textContent = '\u00A0';
    } else {
      span.className = 'letter';
      span.textContent = ch;
      span.style.animationDelay = letterIndex * 0.035 + 's';
      letterIndex++;
    }
    el.appendChild(span);
  });
  el.classList.add('ready');
}

let introHidden = false;
function hideIntro() {
  if (introHidden) return;
  introHidden = true;
  const intro = document.getElementById('intro');
  document.body.classList.remove('no-scroll');
  if (!intro) return;
  intro.classList.add('hide');
  setTimeout(() => intro.remove(), 800);
}

if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
  document.body.classList.remove('no-scroll'); // hareketi azalt: animasyon yok
}

(function startIntro() {
  let seenBefore = false;
  try {
    seenBefore = sessionStorage.getItem('croshy_intro_seen') === '1';
    sessionStorage.setItem('croshy_intro_seen', '1');
  } catch {}
  if (seenBefore) {
    hideIntro();
    return;
  }
  const fontsReady = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
  Promise.race([fontsReady, new Promise((r) => setTimeout(r, 250))]).then(() => {
    splitIntroLetters();
    setTimeout(hideIntro, 650);
  });
  setTimeout(hideIntro, 1400); // ne olursa olsun takılı kalmasın
})();

// ---------- Çapraz kaydırmalı anı zaman çizgisi (sayfalı / sonsuz kaydırma) ----------
const TIMELINE = document.getElementById('memory-timeline');
const COUNT_EL = document.getElementById('gallery-count');
const SORT_CONTROLS = document.getElementById('sortControls');
const MEDIA_FILTER = document.getElementById('mediaFilter');
const TAG_FILTER = document.getElementById('tagFilter');
const LOAD_BTN = document.getElementById('loadMoreBtn');
const SENTINEL = document.getElementById('loadSentinel');

const PAGE_SIZE = 12;
let items = []; // ekrandaki tüm anılar (sıralı)
let currentSort = 'algorithm';
let currentMedia = 'all';
let currentTag = normalizeTag(new URLSearchParams(location.search).get('tag'));
let token = null; // sunucunun verdiği gezinme belirteci (sıralama sayfalar arasında kaymasın)
let total = 0;
let hasMore = false;
let loading = false;
let loadId = 0;

function normalizeTag(q) {
  return String(q || '').toLowerCase().replace(/^#/, '').replace(/[^\p{L}\p{N}_]/gu, '').slice(0, 24);
}

// Tüm metin ve öznitelikler kaçışlanır (tırnak dahil)
function escapeHtml(str) {
  return String(str == null ? '' : str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Veri Tasarrufu Modu (profil ayarlarından açılabilir: localStorage + çerez)
function isDataSaverMode() {
  try {
    if (localStorage.getItem('croshy_data_saver') === '1') return true;
  } catch {}
  return /(?:^|; )croshy_data_saver=1(?:;|$)/.test(document.cookie || '');
}

// Cloudinary görsellerini sunucuda küçült + en uygun biçime çevir (GIF hariç)
function optimizeImg(url, width) {
  const m = '/upload/';
  const i = url.indexOf(m);
  if (i < 0 || !/\/image\/upload\//.test(url) || /\.gif($|\?)/i.test(url)) return url;
  const eco = isDataSaverMode();
  const w = eco ? Math.max(120, Math.round(Number(width || 720) * 0.6)) : width;
  const prefix = eco ? 'f_auto,q_auto:eco,w_' : 'f_auto,q_auto,w_';
  return url.slice(0, i + m.length) + prefix + w + ',c_limit/' + url.slice(i + m.length);
}

const REDUCED_MOTION = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
const SAVE_DATA = !!(navigator.connection && navigator.connection.saveData);

// ---- Video ses tercihi (kullanıcı sesi açarsa diğer videolar için hatırla) ----
const MUTE_KEY = 'croshy_video_muted';
function isVideoMuted() {
  try {
    const v = localStorage.getItem(MUTE_KEY);
    return v === null ? true : v !== '0';
  } catch {
    return true;
  }
}
function setVideoMutedPref(muted) {
  try {
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch {}
  // Ekrandaki tüm video ses düğmelerini ve oynayan videoları eşitle
  TIMELINE.querySelectorAll('.video-mute-btn').forEach((b) => {
    b.innerHTML = muted ? uiIco('volumeX', 15, '🔇') : uiIco('volume2', 15, '🔊');
    b.setAttribute('aria-pressed', muted ? 'false' : 'true');
    b.setAttribute('aria-label', muted ? 'Sesi aç' : 'Sesi kapat');
  });
  TIMELINE.querySelectorAll('video').forEach((v) => {
    v.muted = muted;
  });
}

function getMediaList(item) {
  if (Array.isArray(item.mediaItems) && item.mediaItems.length > 0) return item.mediaItems;
  return [{ url: item.url, type: item.type }];
}

function videoPosterUrl(url, width) {
  const m = '/upload/';
  const s = String(url || '');
  const i = s.indexOf(m);
  if (i < 0 || !/\/video\/upload\//.test(s)) return '';
  let rest = s.slice(i + m.length);
  let start = 0;
  const t = rest.match(/^so_(\d+),du_\d+\//);
  if (t) {
    start = Number(t[1]);
    rest = rest.slice(t[0].length);
  }
  rest = rest.replace(/\.[a-z0-9]+($|\?)/i, '.jpg$1');
  return s.slice(0, i + m.length) + 'so_' + start + ',f_jpg,q_auto,w_' + width + ',c_limit/' + rest;
}

function uiIco(name, size, fallback) {
  return window.CroshyIcons ? window.CroshyIcons.svg(name, size || 14) : fallback || '';
}
function renderSingleMediaEl(media, label, rootThumb) {
  const muted = isVideoMuted();
  const fx = Number.isFinite(Number(media.focalX)) ? Math.min(100, Math.max(0, Number(media.focalX))) : 50;
  const fy = Number.isFinite(Number(media.focalY)) ? Math.min(100, Math.max(0, Number(media.focalY))) : 50;
  const posStyle = fx !== 50 || fy !== 50 ? ` style="object-position:${fx}% ${fy}%;"` : '';
  const alt = escapeHtml(media.altText || '') || label;
  if (media.type === 'video') {
    const customThumb = media.thumbnailUrl || rootThumb || '';
    const poster = customThumb ? optimizeImg(customThumb, 720) : videoPosterUrl(media.url, 720);
    const posterAttr = poster ? ` poster="${escapeHtml(poster)}"` : '';
    const dsCls = isDataSaverMode() ? ' data-saver-video' : '';
    return `
      <div class="video-wrap${dsCls}">
        <video data-src="${escapeHtml(media.url)}"${posterAttr}${posStyle} muted loop playsinline preload="none" aria-label="${alt}"></video>
        <div class="play-icon">▶</div>
        <button type="button" class="video-mute-btn" aria-pressed="${muted ? 'false' : 'true'}" aria-label="${muted ? 'Sesi aç' : 'Sesi kapat'}" title="Ses aç/kapat">${muted ? uiIco('volumeX', 15, '🔇') : uiIco('volume2', 15, '🔊')}</button>
      </div>
    `;
  }
  return `<img data-src="${escapeHtml(optimizeImg(media.url, 720))}" alt="${alt}"${posStyle} decoding="async" />`;
}

function renderCompareMedia(list, labels, fallbackLabel) {
  const left = list[0];
  const right = list[1];
  const lblL = escapeHtml((Array.isArray(labels) && labels[0]) || 'Önce');
  const lblR = escapeHtml((Array.isArray(labels) && labels[1]) || 'Sonra');
  const fxL = Number.isFinite(Number(left.focalX)) ? left.focalX : 50;
  const fyL = Number.isFinite(Number(left.focalY)) ? left.focalY : 50;
  const fxR = Number.isFinite(Number(right.focalX)) ? right.focalX : 50;
  const fyR = Number.isFinite(Number(right.focalY)) ? right.focalY : 50;
  return `
    <div class="ba-compare" style="--ba-pos:50%;" data-ba-pos="50">
      <img class="ba-img ba-after" data-src="${escapeHtml(optimizeImg(right.url, 720))}" alt="${escapeHtml(right.altText || '') || fallbackLabel}" style="object-position:${fxR}% ${fyR}%;" decoding="async" draggable="false" />
      <img class="ba-img ba-before" data-src="${escapeHtml(optimizeImg(left.url, 720))}" alt="${escapeHtml(left.altText || '') || fallbackLabel}" style="object-position:${fxL}% ${fyL}%;" decoding="async" draggable="false" />
      <span class="ba-label ba-label-left">${lblL}</span>
      <span class="ba-label ba-label-right">${lblR}</span>
      <div class="ba-divider" aria-hidden="true"></div>
      <button type="button" class="ba-handle" role="slider" aria-label="Önce ve sonra karşılaştırma sürgüsü" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 7-5 5 5 5"/><path d="m15 7 5 5-5 5"/></svg>
      </button>
    </div>
  `;
}

function renderMedia(item) {
  const label = escapeHtml(item.caption || 'Paylaşılan anı');
  const list = getMediaList(item);
  if (item.displayMode === 'compare' && list.length === 2 && list.every((m) => m.type === 'image')) {
    return renderCompareMedia(list, item.compareLabels, label);
  }
  if (list.length <= 1) {
    return renderSingleMediaEl(list[0], label, item.thumbnailUrl);
  }
  const slides = list
    .map((m, idx) => `<div class="carousel-slide" data-slide="${idx}">${renderSingleMediaEl(m, label, item.thumbnailUrl)}</div>`)
    .join('');
  const dots = list
    .map((_, idx) => `<button type="button" class="carousel-dot${idx === 0 ? ' active' : ''}" data-dot="${idx}" aria-label="${idx + 1}. medya" aria-current="${idx === 0 ? 'true' : 'false'}"></button>`)
    .join('');
  return `
    <div class="carousel" data-count="${list.length}" data-current="0">
      <div class="carousel-track">${slides}</div>
      <span class="carousel-counter" aria-live="polite">1/${list.length}</span>
      <button type="button" class="carousel-nav carousel-prev" aria-label="Önceki medya" hidden>‹</button>
      <button type="button" class="carousel-nav carousel-next" aria-label="Sonraki medya">›</button>
      <div class="carousel-dots">${dots}</div>
    </div>
  `;
}

function renderSpoilerCurtain(item) {
  if (!item || !item.isSpoiler) return '';
  const lbl = item.spoilerLabel ? `<strong class="spoiler-curtain-tag">${escapeHtml(item.spoilerLabel)}</strong>` : '';
  return `
    <button type="button" class="spoiler-curtain" aria-label="Spoiler içeriği görmek için tıkla">
      <span class="spoiler-curtain-ico">${uiIco('eye', 22, '')}</span>
      ${lbl}
      <span class="spoiler-curtain-msg">Spoiler — Görmek için tıkla</span>
    </button>
  `;
}

const NAME_PRESETS = {
  sunrise: 'linear-gradient(90deg,#f97316,#ec4899,#a855f7)',
  ocean: 'linear-gradient(90deg,#22d3ee,#3b82f6,#8b5cf6)',
  mint: 'linear-gradient(90deg,#34d399,#a3e635,#fde047)',
};
function styledName(name, style) {
  if (!style) return escapeHtml(name);
  if (style.type === 'preset' && NAME_PRESETS[style.id]) {
    return '<span class="name-grad" style="background-image:' + NAME_PRESETS[style.id] + '">' + escapeHtml(name) + '</span>';
  }
  if (style.type === 'letters' && Array.isArray(style.colors)) {
    return [...name]
      .map((ch, i) => {
        const c = style.colors[i];
        return /^#[0-9a-fA-F]{6}$/.test(c || '') ? '<span style="color:' + c + '">' + escapeHtml(ch) + '</span>' : escapeHtml(ch);
      })
      .join('');
  }
  return escapeHtml(name);
}

// :özel_emoji:, #etiket ve @kullanıcı bağlantıları (önce kaçış, sonra bağlantı)
function richCaption(text) {
  let out = escapeHtml(text);
  if (window.CroshyReact && window.CroshyReact.replaceCustomEmojisInEscaped) {
    out = window.CroshyReact.replaceCustomEmojisInEscaped(out);
  }
  return out
    .replace(/(^|[\s(])#([\p{L}\p{N}_]{2,24})/gu, (m, pre, tag) => `${pre}<a class="tag-link" href="/tag/${encodeURIComponent(tag.toLowerCase())}">#${tag}</a>`)
    .replace(/(^|[\s(])@([\p{L}\p{N}_.\-]{3,10})/gu, (m, pre, name) => {
      const clean = name.replace(/[.\-]+$/, '');
      return `${pre}<a class="mention-link" href="/u/${encodeURIComponent(clean)}">@${clean}</a>${name.slice(clean.length)}`;
    });
}

// Kartın köşesinde en çok verilen 2 emoji (küçük)
function renderTop(tops) {
  if (!tops || tops.length === 0) return '';
  const fmt = (em) => (window.CroshyReact && window.CroshyReact.renderTokenHtml ? window.CroshyReact.renderTokenHtml(em) : escapeHtml(em));
  return '<span class="top-reactions" aria-label="En çok verilen tepkiler">' + tops.map((t) => `<span>${fmt(t.emoji)}<b>${t.count}</b></span>`).join('') + '</span>';
}

function renderFeedQuoteRef(qm) {
  if (!qm) return '';
  if (!qm.available) {
    return `<div class="feed-quote-ref is-unavailable">${uiIco('messageCircle', 13, '')} <span>Bu anı artık görüntülenemiyor</span></div>`;
  }
  const thumbHtml = qm.thumbUrl
    ? `<img class="feed-quote-thumb" src="${escapeHtml(qm.thumbUrl)}" alt="" loading="lazy" />`
    : `<span class="feed-quote-thumb feed-quote-thumb-fb">${uiIco(qm.isSpoiler ? 'eye' : 'image', 14, '')}</span>`;
  const capTxt = qm.isSpoiler
    ? (qm.spoilerLabel ? `Spoiler: ${qm.spoilerLabel}` : 'Spoiler içerik')
    : (qm.caption || 'Alıntılanan anı');
  return `
    <a class="feed-quote-ref" href="/m/${encodeURIComponent(qm.id)}" aria-label="${escapeHtml(qm.uploaderName)} anısına yanıt">
      ${thumbHtml}
      <span class="feed-quote-meta">
        <strong>@${escapeHtml(qm.uploaderName)}</strong>
        <span>${escapeHtml(capTxt)}</span>
      </span>
    </a>
  `;
}

function renderRow(item, index) {
  const side = index % 2 === 0 ? 'left' : 'right';
  const collab = item.collaborator && item.collaborator.username ? item.collaborator : null;
  let uploaderHtml;
  if (collab) {
    const av1 = item.uploaderAvatar
      ? '<img class="card-avatar" src="' + escapeHtml(item.uploaderAvatar) + '" alt="" />'
      : '<span class="card-avatar card-avatar-fb">' + escapeHtml(String(item.uploaderName || '?').charAt(0).toUpperCase()) + '</span>';
    const av2 = collab.avatarUrl
      ? '<img class="card-avatar collab-second" src="' + escapeHtml(collab.avatarUrl) + '" alt="" />'
      : '<span class="card-avatar card-avatar-fb collab-second">' + escapeHtml(String(collab.username || '?').charAt(0).toUpperCase()) + '</span>';
    uploaderHtml =
      '<span class="card-avatars-collab">' + av1 + av2 + '</span>' +
      '<a href="/u/' + encodeURIComponent(item.uploaderName) + '" class="uploader-link">' + styledName(item.uploaderName, item.uploaderStyle) + '</a>' +
      '<span class="collab-and">ve</span>' +
      '<a href="/u/' + encodeURIComponent(collab.username) + '" class="uploader-link">' + styledName(collab.username, collab.nameStyle) + '</a>';
  } else {
    const avatarHtml = item.uploaderAvatar
      ? '<img class="card-avatar" src="' + escapeHtml(item.uploaderAvatar) + '" alt="" />'
      : '';
    uploaderHtml = avatarHtml + '<a href="/u/' + encodeURIComponent(item.uploaderName) + '" class="uploader-link">' + styledName(item.uploaderName, item.uploaderStyle) + '</a>';
  }
  const mediaList = getMediaList(item);
  const isCarousel = mediaList.length > 1;
  const isCompare = item.displayMode === 'compare' && mediaList.length === 2 && mediaList.every((m) => m.type === 'image');
  const badgeHtml = isCarousel || isCompare
    ? ''
    : item.type === 'video'
      ? `<span class="badge">${uiIco('video', 13, '')} Video</span>`
      : `<span class="badge">${uiIco('image', 13, '')} Fotoğraf</span>`;
  return `
    <div class="memory-row ${side}">
      <span class="dot-marker"></span>
      <div class="memory-card${item.isSpoiler ? ' is-spoiler' : ''}" data-index="${index}" data-id="${escapeHtml(item.id)}" tabindex="0" role="button" aria-label="${escapeHtml(item.uploaderName)} anısını büyüt">
        <div class="card-media">
          ${renderMedia(item)}
          ${renderSpoilerCurtain(item)}
          ${badgeHtml}
          ${renderTop(item.topReactions)}
        </div>
        <div class="overlay card-footer">
          <div class="meta">
            <div class="name card-uploader">${uploaderHtml}${renderTime(item.createdAt)}</div>
            ${renderFeedQuoteRef(item.quotedMemory)}
            ${item.caption ? `<div class="caption">${richCaption(item.caption)}</div>` : ''}
            <a class="comment-chip" href="/m/${encodeURIComponent(item.id)}#comments" aria-label="Yorumlar">${uiIco('messageCircle', 12, '💬')} ${item.commentCount || 0}</a>
          </div>
          <div class="card-footer-actions">
            <div class="card-tools">
              <button type="button" class="card-tool react-open" aria-haspopup="true" aria-label="Tepki ver" title="Tepki ver">${uiIco('smilePlus', 15, '😊')}</button>
              <button type="button" class="card-tool save-open ${item.savedByMe ? 'saved' : ''}" aria-haspopup="true" aria-label="Listeye kaydet" title="Listeye kaydet">${uiIco('bookmark', 15, '🔖')}</button>
            </div>
            <button type="button" class="like-btn ${item.likedByMe ? 'liked' : ''}" data-id="${escapeHtml(item.id)}" aria-pressed="${item.likedByMe ? 'true' : 'false'}" aria-label="Beğen">
              <span class="heart">${item.likedByMe ? '❤️' : '🤍'}</span>
              <span class="like-count">${item.likes || 0}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  `;
}

// Kartın üst kısmındaki göreceli zaman ("2s", "3g", "12 Kas"); üzerine gelince tam tarih-saat
function renderTime(ts) {
  const T = window.CroshyTime;
  if (!T || !Number.isFinite(Number(ts))) return '';
  return `<time class="card-time" datetime="${escapeHtml(new Date(ts).toISOString())}" title="${escapeHtml(T.formatFullDate(ts))}" data-ts="${Number(ts)}">${escapeHtml(T.formatRelativeTime(ts))}</time>`;
}

// ---- Karusel etkileşimi (oklar, noktalar, scroll-snap senkronizasyonu) ----
function syncCarousel(carousel, idx) {
  const track = carousel.querySelector('.carousel-track');
  if (!track) return;
  const slides = [...track.querySelectorAll('.carousel-slide')];
  const current = Math.max(0, Math.min(slides.length - 1, idx));
  carousel.dataset.current = String(current);
  const counter = carousel.querySelector('.carousel-counter');
  if (counter) counter.textContent = current + 1 + '/' + slides.length;
  carousel.querySelectorAll('.carousel-dot').forEach((d, i) => {
    d.classList.toggle('active', i === current);
    d.setAttribute('aria-current', i === current ? 'true' : 'false');
  });
  const prevBtn = carousel.querySelector('.carousel-prev');
  const nextBtn = carousel.querySelector('.carousel-next');
  if (prevBtn) prevBtn.hidden = current === 0;
  if (nextBtn) nextBtn.hidden = current === slides.length - 1;

  // Aktif olmayan slaytlardaki videoları duraklat, aktif slayttakini oynat
  slides.forEach((s, i) => {
    const v = s.querySelector('video');
    if (!v) return;
    if (i === current) tryPlayVideo(v);
    else v.pause();
  });
}

function goToCarouselSlide(carousel, idx) {
  const track = carousel.querySelector('.carousel-track');
  if (!track) return;
  const count = Number(carousel.dataset.count) || 1;
  const target = Math.max(0, Math.min(count - 1, idx));
  track.scrollTo({ left: target * track.clientWidth, behavior: REDUCED_MOTION ? 'auto' : 'smooth' });
  syncCarousel(carousel, target);
}

function bindCarousel(carousel) {
  const track = carousel.querySelector('.carousel-track');
  if (!track) return;
  let scrollTimer = null;
  track.addEventListener(
    'scroll',
    () => {
      clearTimeout(scrollTimer);
      scrollTimer = setTimeout(() => {
        const w = track.clientWidth || 1;
        syncCarousel(carousel, Math.round(track.scrollLeft / w));
      }, 60);
    },
    { passive: true }
  );
}

// ---- Prefetch: kartın üzerine gelince veya dokununca /m/:id sayfasını hafifçe önceden getir ----
const prefetchedIds = new Set();
function prefetchMemory(id) {
  if (!id || SAVE_DATA || prefetchedIds.has(id)) return;
  prefetchedIds.add(id);
  const href = '/m/' + encodeURIComponent(id);
  const link = document.createElement('link');
  link.rel = 'prefetch';
  link.as = 'document';
  link.href = href;
  document.head.appendChild(link);
}

TIMELINE.addEventListener(
  'mouseenter',
  (e) => {
    const card = e.target.closest && e.target.closest('.memory-card');
    if (card && card.dataset.id) prefetchMemory(card.dataset.id);
  },
  true
);
TIMELINE.addEventListener(
  'touchstart',
  (e) => {
    const card = e.target.closest && e.target.closest('.memory-card');
    if (card && card.dataset.id) prefetchMemory(card.dataset.id);
  },
  { passive: true }
);

// ---- Çift tıkla / çift dokun = beğen (Instagram gibi) ----
const HEART_SVG = '<svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true"><defs><linearGradient id="dtg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fb7185"/><stop offset="1" stop-color="#ec4899"/></linearGradient></defs><path fill="url(#dtg)" d="M12 21s-7.5-4.7-10-9.5C.4 8 2.4 4.5 6 4.5c2 0 3.4 1 4 2.2.6-1.2 2-2.2 4-2.2 3.6 0 5.6 3.5 4 7C19.5 16.3 12 21 12 21z"/></svg>';
function showHeart(container) {
  const h = document.createElement('span');
  h.className = 'dt-heart';
  h.setAttribute('aria-hidden', 'true');
  h.innerHTML = HEART_SVG;
  container.appendChild(h);
  setTimeout(() => h.remove(), 1000);
}
// Tek tıklama (anı sayfasını açar) çift tıklamayla karışmasın diye ~300 ms beklenir
const DOUBLE_TAP_MS = 300;
let tapTimer = null;
let lastTap = { card: null, at: 0 };
function cardTap(card, e) {
  const item = items[Number(card.dataset.index)];
  if (!item) return;
  if (e && (e.ctrlKey || e.metaKey || e.button === 1)) return goMemory(item, e); // yeni sekmede aç: gecikmesiz
  const now = Date.now();
  if (tapTimer && lastTap.card === card && now - lastTap.at <= DOUBLE_TAP_MS) {
    clearTimeout(tapTimer);
    tapTimer = null;
    lastTap = { card: null, at: 0 };
    return doubleTapLike(card, item);
  }
  clearTimeout(tapTimer);
  lastTap = { card, at: now };
  tapTimer = setTimeout(() => {
    tapTimer = null;
    goMemory(item, null);
  }, DOUBLE_TAP_MS);
}
function doubleTapLike(card, item) {
  showHeart(card.querySelector('.card-media') || card);
  if (item.likedByMe) return; // zaten beğenilmiş: beğeniyi KALDIRMA, yalnızca animasyon
  const btn = card.querySelector('.like-btn');
  if (btn) handleLike(btn);
}

// Karta tıklayınca yorumların ve tepkilerin olduğu anı sayfası AÇILIR (doğrudan o bölüme kaydırılır)
function goMemory(item, e) {
  const url = '/m/' + encodeURIComponent(item.id) + '#tepkiler';
  if (e && (e.ctrlKey || e.metaKey || e.button === 1)) return window.open(url, '_blank');
  if (window.CROSHY_NAVIGATE) return window.CROSHY_NAVIGATE(url);
  location.assign(url);
}

// ---- Olay yönetimi (tek yerden; sonradan eklenen kartlar da çalışır) ----
function setBaPos(box, pct) {
  const v = Math.max(0, Math.min(100, Math.round(pct)));
  box.style.setProperty('--ba-pos', v + '%');
  box.dataset.baPos = String(v);
  const h = box.querySelector('.ba-handle');
  if (h) h.setAttribute('aria-valuenow', String(v));
}

let activeBa = null;
let baDraggedAt = 0;
TIMELINE.addEventListener('pointerdown', (e) => {
  const cmp = e.target && e.target.closest ? e.target.closest('.ba-compare') : null;
  if (!cmp) return;
  const memCard = cmp.closest('.memory-card');
  if (memCard && memCard.classList.contains('is-spoiler')) return;
  if (e.button !== undefined && e.button !== 0) return;
  activeBa = cmp;
  cmp.classList.add('is-dragging');
  if (cmp.setPointerCapture && e.pointerId != null) {
    try { cmp.setPointerCapture(e.pointerId); } catch {}
  }
  const r = cmp.getBoundingClientRect();
  if (r.width > 0) setBaPos(cmp, ((e.clientX - r.left) / r.width) * 100);
  baDraggedAt = Date.now();
  e.preventDefault();
  e.stopPropagation();
});
TIMELINE.addEventListener('pointermove', (e) => {
  if (!activeBa) return;
  const r = activeBa.getBoundingClientRect();
  if (r.width > 0) setBaPos(activeBa, ((e.clientX - r.left) / r.width) * 100);
  baDraggedAt = Date.now();
});
const stopBaDrag = () => {
  if (!activeBa) return;
  activeBa.classList.remove('is-dragging');
  activeBa = null;
  baDraggedAt = Date.now();
};
TIMELINE.addEventListener('pointerup', stopBaDrag);
TIMELINE.addEventListener('pointercancel', stopBaDrag);

TIMELINE.addEventListener('keydown', (e) => {
  const handle = e.target && e.target.closest ? e.target.closest('.ba-handle') : null;
  if (!handle) return;
  const cmp = handle.closest('.ba-compare');
  if (!cmp) return;
  const cur = Number(cmp.dataset.baPos || 50);
  const step = e.shiftKey ? 15 : 5;
  if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); setBaPos(cmp, cur - step); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); setBaPos(cmp, cur + step); }
  else if (e.key === 'Home') { e.preventDefault(); e.stopPropagation(); setBaPos(cmp, 0); }
  else if (e.key === 'End') { e.preventDefault(); e.stopPropagation(); setBaPos(cmp, 100); }
});

TIMELINE.addEventListener('click', (e) => {
  const spoilerBtn = e.target.closest('.spoiler-curtain');
  if (spoilerBtn) {
    e.preventDefault();
    e.stopPropagation();
    const card = spoilerBtn.closest('.memory-card');
    if (card) {
      card.classList.remove('is-spoiler');
      card.classList.add('spoiler-revealed');
    }
    spoilerBtn.remove();
    return;
  }
  if (e.target.closest('.ba-compare') && (e.target.closest('.ba-handle') || Date.now() - baDraggedAt < 260)) {
    e.stopPropagation();
    return;
  }
  const muteBtn = e.target.closest('.video-mute-btn');
  if (muteBtn) {
    e.stopPropagation();
    const nextMuted = !isVideoMuted();
    setVideoMutedPref(nextMuted);
    const wrap = muteBtn.closest('.video-wrap');
    const vid = wrap && wrap.querySelector('video');
    if (vid && vid.paused) tryPlayVideo(vid);
    return;
  }
  const prevBtn = e.target.closest('.carousel-prev');
  if (prevBtn) {
    e.stopPropagation();
    const car = prevBtn.closest('.carousel');
    if (car) goToCarouselSlide(car, (Number(car.dataset.current) || 0) - 1);
    return;
  }
  const nextBtn = e.target.closest('.carousel-next');
  if (nextBtn) {
    e.stopPropagation();
    const car = nextBtn.closest('.carousel');
    if (car) goToCarouselSlide(car, (Number(car.dataset.current) || 0) + 1);
    return;
  }
  const dotBtn = e.target.closest('.carousel-dot');
  if (dotBtn) {
    e.stopPropagation();
    const car = dotBtn.closest('.carousel');
    if (car) goToCarouselSlide(car, Number(dotBtn.dataset.dot) || 0);
    return;
  }
  const reactBtn = e.target.closest('.react-open');
  if (reactBtn) {
    e.stopPropagation();
    return openReact(reactBtn);
  }
  const saveBtn = e.target.closest('.save-open');
  if (saveBtn) {
    e.stopPropagation();
    return openSave(saveBtn);
  }
  const likeBtn = e.target.closest('.like-btn');
  if (likeBtn) {
    e.stopPropagation();
    return handleLike(likeBtn);
  }
  const tagLink = e.target.closest('a.tag-link');
  if (tagLink) {
    const tagParam = new URL(tagLink.href).searchParams.get('tag');
    if (tagParam) {
      e.preventDefault();
      return setTag(normalizeTag(tagParam), true);
    }
    return;
  }
  if (e.target.closest('a')) return; // gönderen profili / yorumlar: normal gezinme
  const card = e.target.closest('.memory-card');
  if (card && items[Number(card.dataset.index)]) cardTap(card, e);
});
TIMELINE.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('memory-card')) {
    e.preventDefault();
    const it = items[Number(e.target.dataset.index)];
    if (it) goMemory(it, e);
  }
});

function paintTop(card, tops) {
  const old = card.querySelector('.top-reactions');
  if (old) old.remove();
  const html = renderTop(tops);
  if (!html) return;
  const mediaBox = card.querySelector('.card-media') || card;
  const badge = mediaBox.querySelector('.badge');
  if (badge) badge.insertAdjacentHTML('afterend', html);
  else mediaBox.insertAdjacentHTML('beforeend', html);
}
function cardItem(btn) {
  const card = btn.closest('.memory-card');
  return { card, item: card && items[Number(card.dataset.index)] };
}
function openReact(btn) {
  const { card, item } = cardItem(btn);
  if (!item || !window.CroshyReact) return;
  window.CroshyReact.open(btn, item.id, {
    onSummary: (s) => {
      item.topReactions = window.CroshyReact.top2(s.counts);
      paintTop(card, item.topReactions);
    },
  });
}
function openSave(btn) {
  const { item } = cardItem(btn);
  if (!item || !window.CroshySave) return;
  window.CroshySave.open(btn, item.id, {
    onChange: ({ saved }) => {
      item.savedByMe = saved;
      btn.classList.toggle('saved', saved);
    },
  });
}

// ---- Beğeni: 0 ms iyimser arayüz + son-istek koruması + 401/hata rollback ----
const likeSeqMap = new Map();
function paintLikeBtn(btn, liked, count) {
  btn.classList.toggle('liked', !!liked);
  btn.setAttribute('aria-pressed', liked ? 'true' : 'false');
  btn.querySelector('.heart').textContent = liked ? '❤️' : '🤍';
  btn.querySelector('.like-count').textContent = String(Math.max(0, count));
}

async function handleLike(btn) {
  const id = btn.dataset.id;
  const item = items.find((i) => i.id === id);
  const prevLiked = item ? !!item.likedByMe : btn.classList.contains('liked');
  const prevCount = item ? Number(item.likes || 0) : Number(btn.querySelector('.like-count')?.textContent || 0);
  const nextLiked = !prevLiked;
  const nextCount = Math.max(0, prevCount + (nextLiked ? 1 : -1));
  const mySeq = (likeSeqMap.get(id) || 0) + 1;
  likeSeqMap.set(id, mySeq);

  // Anında (0 ms) arayüzü güncelle
  if (item) {
    item.likedByMe = nextLiked;
    item.likes = nextCount;
  }
  paintLikeBtn(btn, nextLiked, nextCount);
  btn.classList.add('pulse');
  setTimeout(() => btn.classList.remove('pulse'), 400);

  try {
    const res = await fetch(`/api/like/${encodeURIComponent(id)}`, { method: 'POST' });
    if ((likeSeqMap.get(id) || 0) !== mySeq) return;
    if (res.status === 401) {
      if (item) {
        item.likedByMe = prevLiked;
        item.likes = prevCount;
      }
      paintLikeBtn(btn, prevLiked, prevCount);
      const card = btn.closest('.memory-card');
      if (card) card.querySelectorAll('.dt-heart').forEach((h) => h.remove());
      if (window.openAuthModal) window.openAuthModal('login');
      else location.href = '/login?next=/';
      return;
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'İşlem başarısız.');

    if (item) {
      item.likes = data.count;
      item.likedByMe = data.liked;
    }
    paintLikeBtn(btn, data.liked, data.count);
  } catch (e) {
    if ((likeSeqMap.get(id) || 0) !== mySeq) return;
    if (item) {
      item.likedByMe = prevLiked;
      item.likes = prevCount;
    }
    paintLikeBtn(btn, prevLiked, prevCount);
    if (window.showToast) window.showToast(e.message || 'Beğeni güncellenemedi.', 'err');
  }
}

// ---- Kartların görünür olunca belirmesi + videoların sessiz otomatik oynatılması ----
const revealIO = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('in-view');
        revealIO.unobserve(entry.target);
      }
    });
  },
  { threshold: 0.18 }
);

function isActiveCarouselSlide(videoEl) {
  const slide = videoEl.closest('.carousel-slide');
  if (!slide) return true;
  const car = slide.closest('.carousel');
  if (!car) return true;
  return Number(slide.dataset.slide) === (Number(car.dataset.current) || 0);
}

function tryPlayVideo(v, forceManual) {
  if (!v || REDUCED_MOTION || SAVE_DATA) return;
  if (isDataSaverMode() && !forceManual) return;
  if (!isActiveCarouselSlide(v)) return;
  if (!v.getAttribute('src') && v.dataset.src) v.src = v.dataset.src + '#t=0.1';
  v.muted = isVideoMuted();
  const p = v.play();
  if (p && p.catch) {
    p.catch(() => {
      // Tarayıcı sesli otomatik oynatmayı engellerse sessize alıp tekrar başlat ve ses ikonunu güncelle
      if (!v.muted) {
        v.muted = true;
        const wrap = v.closest('.video-wrap');
        const mbtn = wrap && wrap.querySelector('.video-mute-btn');
        if (mbtn) {
          mbtn.innerHTML = uiIco('volumeX', 15, '🔇');
          mbtn.setAttribute('aria-pressed', 'false');
          mbtn.setAttribute('aria-label', 'Sesi aç');
        }
        const p2 = v.play();
        if (p2 && p2.catch) p2.catch(() => {});
      }
    });
  }
}

const videoIO = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry) => {
      const v = entry.target;
      if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
        tryPlayVideo(v, false);
      } else {
        v.pause();
      }
    });
  },
  { threshold: [0, 0.5] }
);

// Veri Tasarrufu Modu açıkken video üzerine tıklayınca manuel oynat
TIMELINE.addEventListener('click', (e) => {
  const wrap = e.target && e.target.closest ? e.target.closest('.video-wrap.data-saver-video') : null;
  if (!wrap || e.target.closest('.video-mute-btn')) return;
  const v = wrap.querySelector('video');
  if (!v) return;
  e.preventDefault();
  e.stopPropagation();
  if (v.paused) {
    wrap.classList.add('playing-manual');
    tryPlayVideo(v, true);
  } else {
    wrap.classList.remove('playing-manual');
    v.pause();
  }
});

// ---- Canlı "Şu An Aktif" Şeridi (son 5 dk; sekme görünürken 60 sn'de bir güncellenir) ----
(function initActivePresence() {
  const bar = document.getElementById('presenceBar');
  if (!bar) return;

  function renderPresence(list) {
    if (!Array.isArray(list) || list.length === 0) {
      bar.hidden = true;
      bar.textContent = '';
      return;
    }
    bar.textContent = '';
    const inner = document.createElement('div');
    inner.className = 'presence-inner';

    const label = document.createElement('span');
    label.className = 'presence-label';
    const dot = document.createElement('span');
    dot.className = 'presence-live-dot';
    dot.setAttribute('aria-hidden', 'true');
    const txt = document.createElement('span');
    txt.textContent = `Şu An Aktif (${list.length})`;
    label.append(dot, txt);

    const track = document.createElement('div');
    track.className = 'presence-track';
    list.forEach((u) => {
      const a = document.createElement('a');
      a.className = 'presence-pill';
      a.href = '/u/' + encodeURIComponent(u.username);
      a.title = (u.displayName || u.username) + (u.statusText ? ' · ' + u.statusText : u.statusLabel ? ' · ' + u.statusLabel : '');

      const avWrap = document.createElement('span');
      avWrap.className = 'presence-avatar-wrap';
      if (u.avatarUrl) {
        const img = document.createElement('img');
        img.className = 'presence-avatar';
        img.src = u.avatarUrl;
        img.alt = '';
        img.loading = 'lazy';
        avWrap.appendChild(img);
      } else {
        const fb = document.createElement('span');
        fb.className = 'presence-avatar presence-avatar-fb';
        fb.textContent = (u.username || '?').charAt(0).toUpperCase();
        avWrap.appendChild(fb);
      }
      const stDot = document.createElement('span');
      stDot.className = 'presence-status-dot';
      stDot.dataset.status = u.statusState || 'online';
      avWrap.appendChild(stDot);

      const nm = document.createElement('span');
      nm.className = 'presence-name';
      nm.textContent = u.displayName || u.username;

      a.append(avWrap, nm);
      track.appendChild(a);
    });

    inner.append(label, track);
    bar.appendChild(inner);
    bar.hidden = false;
  }

  async function refreshPresence() {
    if (document.hidden) return;
    try {
      const r = await fetch('/api/presence/active', { credentials: 'same-origin' });
      if (!r.ok) return;
      const d = await r.json().catch(() => ({}));
      renderPresence(d.users || []);
    } catch {}
  }

  setTimeout(refreshPresence, 180);
  setInterval(refreshPresence, 60 * 1000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshPresence();
  });
})();

// ---- Yükleme ----
function updateHeader() {
  if (total === 0 && !loading) COUNT_EL.textContent = currentTag ? `#${currentTag} etiketli anı yok` : 'Henüz anı eklenmedi';
  else COUNT_EL.textContent = `${total} anı ${currentTag ? 'bulundu' : 'paylaşıldı'}`;

  TAG_FILTER.textContent = '';
  const hasAnyFilter = !!(currentTag || (currentMedia && currentMedia !== 'all'));
  TAG_FILTER.hidden = !hasAnyFilter;
  if (currentTag) {
    const chip = document.createElement('span');
    chip.className = 'tag-chip';
    chip.textContent = '#' + currentTag;
    const clear = document.createElement('button');
    clear.type = 'button';
    clear.setAttribute('aria-label', 'Etiket filtresini temizle');
    if (window.CroshyIcons) clear.innerHTML = window.CroshyIcons.svg('x', 12);
    else clear.textContent = '×';
    clear.addEventListener('click', () => setTag('', true));
    chip.appendChild(clear);
    TAG_FILTER.appendChild(chip);
  }
  if (hasAnyFilter) {
    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'filter-reset-btn';
    resetBtn.textContent = 'Filtreleri temizle';
    resetBtn.addEventListener('click', () => {
      currentMedia = 'all';
      if (MEDIA_FILTER) {
        MEDIA_FILTER.querySelectorAll('.media-pill').forEach((b) => {
          const on = b.dataset.media === 'all';
          b.classList.toggle('active', on);
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
      }
      setTag('', true);
    });
    TAG_FILTER.appendChild(resetBtn);
  }
}

async function fetchPage(offset) {
  const params = new URLSearchParams({ sort: currentSort, limit: PAGE_SIZE, offset });
  if (currentMedia && currentMedia !== 'all') params.set('media', currentMedia);
  if (currentTag) params.set('tag', currentTag);
  if (token) params.set('token', token);
  const res = await fetch('/api/approved?' + params.toString());
  if (!res.ok) throw new Error('yüklenemedi');
  return res.json();
}

// ---- Medya ön yükleme sınırı: ekranın önünde en fazla 2. videoya kadar (arası fotoğraflar dahil), video yoksa 20 fotoğraf ----
let mediaRaf = 0;
function scheduleMedia() {
  if (mediaRaf) return;
  mediaRaf = requestAnimationFrame(() => {
    mediaRaf = 0;
    applyMediaWindow();
  });
}
function applyMediaWindow() {
  const MW = window.CroshyMediaWindow;
  const cards = TIMELINE.querySelectorAll('.memory-card');
  if (!MW || cards.length === 0) return;
  const vh = window.innerHeight || 800;
  let first = -1;
  let last = -1;
  let measured = false;
  for (let i = 0; i < cards.length; i++) {
    const r = cards[i].getBoundingClientRect();
    if (r.top !== 0 || r.bottom !== 0) measured = true;
    if (r.bottom > 0 && r.top < vh) {
      if (first < 0) first = i;
      last = i;
    } else if (first >= 0 && r.top >= vh) break;
  }
  if (!measured || first < 0) {
    let nearest = 0;
    if (measured) {
      nearest = cards.length - 1;
      for (let i = 0; i < cards.length; i++) if (cards[i].getBoundingClientRect().top >= 0) { nearest = i; break; }
    }
    first = last = nearest;
  }
  const load = MW.compute(items.map((it) => it.type), first, last);
  cards.forEach((card, i) => {
    const imgs = card.querySelectorAll('img[data-src]');
    const vids = card.querySelectorAll('video[data-src]');
    if (load.has(i)) {
      imgs.forEach((img) => {
        if (!img.getAttribute('src')) img.src = img.dataset.src;
      });
      vids.forEach((vid) => {
        if (!vid.getAttribute('src')) {
          vid.preload = 'metadata';
          vid.src = vid.dataset.src + '#t=0.1';
        }
      });
    } else {
      vids.forEach((vid) => {
        if (vid.getAttribute('src')) {
          vid.pause();
          vid.removeAttribute('src');
          vid.load();
        }
      });
    }
  });
}
window.addEventListener('scroll', scheduleMedia, { passive: true });
window.addEventListener('resize', scheduleMedia);

function appendItems(newItems) {
  const start = items.length;
  items.push(...newItems);
  const wrap = document.createElement('div');
  wrap.innerHTML = newItems.map((it, i) => renderRow(it, start + i)).join('');
  [...wrap.children].forEach((row) => {
    TIMELINE.appendChild(row);
    revealIO.observe(row);
    row.querySelectorAll('.carousel').forEach(bindCarousel);
    row.querySelectorAll('video[data-src]').forEach((v) => videoIO.observe(v));
  });
  scheduleMedia();
}

function skeletonTimelineHtml() {
  const count = TIMELINE.classList.contains('is-grid') ? 6 : 4;
  let cards = '';
  for (let i = 0; i < count; i++) {
    const w = i % 2 === 0 ? 'sk-w60' : 'sk-w70';
    cards += `<div class="memory-skeleton-card"><div class="sk-media"></div><div class="sk-line ${w}"></div><div class="sk-line sk-w40"></div></div>`;
  }
  return '<div class="memory-skeleton-grid" aria-busy="true" aria-label="Anılar yükleniyor…">' + cards + '</div>';
}

async function loadGallery() {
  const myLoad = ++loadId;
  items = [];
  token = null;
  total = 0;
  hasMore = false;
  TIMELINE.innerHTML = skeletonTimelineHtml();
  LOAD_BTN.hidden = true;
  loading = true;
  try {
    const data = await fetchPage(0);
    if (myLoad !== loadId) return;
    token = data.token;
    total = data.total;
    hasMore = !!data.hasMore && data.items.length < total;
    TIMELINE.innerHTML = '';
    if (data.items.length === 0) {
      TIMELINE.innerHTML = currentTag
        ? '<div class="empty-state">Bu etikete ait onaylı anı yok.</div>'
        : '<div class="empty-state">Henüz onaylanmış bir anı yok. İlk anıyı sen ekle!</div>';
    } else {
      trackLatestTs(data.items);
      if (NEW_FEED_BANNER) NEW_FEED_BANNER.hidden = true;
      appendItems(data.items);
    }
  } catch (e) {
    if (myLoad !== loadId) return;
    TIMELINE.innerHTML = '<div class="empty-state">Anılar yüklenemedi. Sayfayı yenile.</div>';
  } finally {
    if (myLoad === loadId) {
      loading = false;
      updateHeader();
      LOAD_BTN.hidden = !hasMore;
    }
  }
}

async function loadMore() {
  if (loading || !hasMore) return;
  const myLoad = loadId;
  loading = true;
  LOAD_BTN.disabled = true;
  try {
    const data = await fetchPage(items.length);
    if (myLoad !== loadId) return;
    token = data.token;
    total = data.total;
    appendItems(data.items);
    hasMore = !!data.hasMore && items.length < total;
  } catch (e) {
    // bir sonraki kaydırmada tekrar denenir
  } finally {
    loading = false;
    LOAD_BTN.disabled = false;
    LOAD_BTN.hidden = !hasMore;
    updateHeader();
  }
}

// Sayfanın sonuna yaklaşınca otomatik sonraki sayfayı getir
new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && loadMore(), { rootMargin: '700px 0px' }).observe(SENTINEL);
LOAD_BTN.addEventListener('click', loadMore);

function setTag(tag, push) {
  currentTag = tag;
  if (push) history.pushState({ tag }, '', tag ? '/?tag=' + encodeURIComponent(tag) : '/');
  loadGallery();
  document.getElementById('galeri').scrollIntoView({ behavior: REDUCED_MOTION ? 'auto' : 'smooth' });
}
window.addEventListener('popstate', () => {
  currentTag = normalizeTag(new URLSearchParams(location.search).get('tag'));
  loadGallery();
});

if (SORT_CONTROLS) {
  SORT_CONTROLS.querySelectorAll('.sort-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.sort === currentSort) return;
      currentSort = btn.dataset.sort;
      SORT_CONTROLS.querySelectorAll('.sort-btn').forEach((b) => {
        b.classList.toggle('active', b === btn);
        b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
      });
      loadGallery();
    });
  });
}

if (MEDIA_FILTER) {
  MEDIA_FILTER.querySelectorAll('.media-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.media === currentMedia) return;
      currentMedia = btn.dataset.media || 'all';
      MEDIA_FILTER.querySelectorAll('.media-pill').forEach((b) => {
        const on = b === btn;
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      loadGallery();
    });
  });
}

// ---- Görünüm modu: Zaman Tüneli / Kompakt Izgara ----
(function initViewToggle() {
  const vt = document.getElementById('viewToggle');
  if (!vt || !TIMELINE) return;
  const KEY = 'croshy_feed_view';
  const apply = (mode) => {
    const grid = mode === 'grid';
    TIMELINE.classList.toggle('is-grid', grid);
    vt.querySelectorAll('.view-btn').forEach((b) => {
      const on = (b.dataset.view === 'grid') === grid;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    scheduleMedia();
  };
  let saved = 'timeline';
  try { saved = localStorage.getItem(KEY) || 'timeline'; } catch {}
  apply(saved);
  vt.addEventListener('click', (e) => {
    const btn = e.target.closest('.view-btn');
    if (!btn) return;
    const mode = btn.dataset.view === 'grid' ? 'grid' : 'timeline';
    try { localStorage.setItem(KEY, mode); } catch {}
    apply(mode);
  });
})();

// ---- Topluluk canlı istatistik şeridi (ana akıştan sonra yüklenir: LCP önceliği) ----
function loadCommunityPulse() {
  const box = document.getElementById('communityPulse');
  if (!box) return;
  fetch('/api/community/stats')
    .then((r) => (r.ok ? r.json() : null))
    .then((s) => {
      if (!s || !s.totalMemories) return;
      const fmt = (n) => Number(n || 0).toLocaleString('tr-TR');
      box.textContent = '';
      const chips = [
        ['users', `${fmt(s.totalContributors)} paylaşımcı`],
        ['heart', `${fmt(s.totalLikes)} beğeni`],
      ];
      if (s.thisWeekMemories > 0) chips.push(['flame', `${fmt(s.thisWeekMemories)} bu hafta`]);
      chips.forEach(([iconName, txt]) => {
        const span = document.createElement('span');
        span.className = 'pulse-chip';
        if (window.CroshyIcons) span.innerHTML = window.CroshyIcons.svg(iconName, 13) + ' ';
        span.appendChild(document.createTextNode(txt));
        box.appendChild(span);
      });
      box.hidden = false;
    })
    .catch(() => {});
}

// ---- Yukarı çık (Back-to-Top) düğmesi ----
(function initScrollTop() {
  const btn = document.getElementById('scrollTopBtn');
  if (!btn) return;
  const sync = () => {
    btn.hidden = (window.scrollY || document.documentElement.scrollTop || 0) < 500;
  };
  window.addEventListener('scroll', sync, { passive: true });
  btn.addEventListener('click', () => window.scrollTo({ top: 0, behavior: REDUCED_MOTION ? 'auto' : 'smooth' }));
  sync();
})();

// ---- Canlı akış kontrolü (45 sn, sekme görünürken yeni onaylanmış anı bildirimi) ----
let latestFeedTs = 0;
const NEW_FEED_BANNER = document.getElementById('newFeedBanner');
function trackLatestTs(list) {
  for (const it of list || []) {
    const t = Number(it && it.createdAt) || 0;
    if (t > latestFeedTs) latestFeedTs = t;
  }
}
if (NEW_FEED_BANNER) {
  NEW_FEED_BANNER.addEventListener('click', () => {
    NEW_FEED_BANNER.hidden = true;
    loadGallery().then(() => {
      const g = document.getElementById('galeri');
      if (g) g.scrollIntoView({ behavior: REDUCED_MOTION ? 'auto' : 'smooth' });
    });
  });
}
function checkNewFeedItems() {
  if (document.visibilityState !== 'visible' || !latestFeedTs || !NEW_FEED_BANNER) return;
  if (currentSort !== 'newest' && currentSort !== 'algorithm') return;
  const params = new URLSearchParams({ since: String(latestFeedTs), media: currentMedia || 'all' });
  if (currentTag) params.set('tag', currentTag);
  fetch('/api/feed/check?' + params.toString(), { credentials: 'same-origin' })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (d && d.count > 0) {
        NEW_FEED_BANNER.textContent = `↑ ${d.count} yeni anı`;
        NEW_FEED_BANNER.hidden = false;
      }
    })
    .catch(() => {});
}
setInterval(checkNewFeedItems, 45 * 1000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') checkNewFeedItems();
});

loadGallery().finally(loadCommunityPulse);
