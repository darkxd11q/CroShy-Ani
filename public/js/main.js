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
  const fontsReady = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
  Promise.race([fontsReady, new Promise((r) => setTimeout(r, 450))]).then(() => {
    splitIntroLetters();
    setTimeout(hideIntro, 1400);
  });
  setTimeout(hideIntro, 3500); // ne olursa olsun takılı kalmasın
})();

// ---------- Çapraz kaydırmalı anı zaman çizgisi (sayfalı / sonsuz kaydırma) ----------
const TIMELINE = document.getElementById('memory-timeline');
const COUNT_EL = document.getElementById('gallery-count');
const SORT_CONTROLS = document.getElementById('sortControls');
const TAG_FILTER = document.getElementById('tagFilter');
const LOAD_BTN = document.getElementById('loadMoreBtn');
const SENTINEL = document.getElementById('loadSentinel');

const PAGE_SIZE = 12;
let items = []; // ekrandaki tüm anılar (sıralı)
let currentSort = 'algorithm';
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

// Cloudinary görsellerini sunucuda küçült + en uygun biçime çevir (GIF hariç)
function optimizeImg(url, width) {
  const m = '/upload/';
  const i = url.indexOf(m);
  if (i < 0 || !/\/image\/upload\//.test(url) || /\.gif($|\?)/i.test(url)) return url;
  return url.slice(0, i + m.length) + 'f_auto,q_auto,w_' + width + ',c_limit/' + url.slice(i + m.length);
}

const REDUCED_MOTION = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
const SAVE_DATA = !!(navigator.connection && navigator.connection.saveData);

function renderMedia(item) {
  const label = escapeHtml(item.caption || 'Paylaşılan anı');
  // Videolar ekrana girince yüklenir/oynar (mobil veri ve pil tasarrufu)
  return item.type === 'video'
    ? `<video data-src="${escapeHtml(item.url)}" muted loop playsinline preload="none" aria-label="${label}"></video>`
    : `<img data-src="${escapeHtml(optimizeImg(item.url, 720))}" alt="${label}" decoding="async" />`;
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

// #etiket ve @kullanıcı bağlantıları (önce kaçış, sonra bağlantı)
function richCaption(text) {
  return escapeHtml(text)
    .replace(/(^|[\s(])#([\p{L}\p{N}_]{2,24})/gu, (m, pre, tag) => `${pre}<a class="tag-link" href="/?tag=${encodeURIComponent(tag.toLowerCase())}">#${tag}</a>`)
    .replace(/(^|[\s(])@([\p{L}\p{N}_.\-]{3,10})/gu, (m, pre, name) => {
      const clean = name.replace(/[.\-]+$/, '');
      return `${pre}<a class="mention-link" href="/u/${encodeURIComponent(clean)}">@${clean}</a>${name.slice(clean.length)}`;
    });
}

// Kartın köşesinde en çok verilen 2 emoji (küçük)
function renderTop(tops) {
  if (!tops || tops.length === 0) return '';
  return '<span class="top-reactions" aria-label="En çok verilen tepkiler">' + tops.map((t) => `<span>${escapeHtml(t.emoji)}<b>${t.count}</b></span>`).join('') + '</span>';
}

function renderRow(item, index) {
  const side = index % 2 === 0 ? 'left' : 'right';
  const avatarHtml = item.uploaderAvatar
    ? '<img class="card-avatar" src="' + escapeHtml(item.uploaderAvatar) + '" alt="" />'
    : '';
  return `
    <div class="memory-row ${side}">
      <span class="dot-marker"></span>
      <div class="memory-card" data-index="${index}" tabindex="0" role="button" aria-label="${escapeHtml(item.uploaderName)} anısını büyüt">
        ${renderMedia(item)}
        ${item.type === 'video' ? '<div class="play-icon">▶</div>' : ''}
        <span class="badge">${item.type === 'video' ? '🎬 Video' : '📷 Fotoğraf'}</span>
        ${renderTop(item.topReactions)}
        <div class="card-tools">
          <button type="button" class="card-tool react-open" aria-haspopup="true" aria-label="Tepki ver" title="Tepki ver">😊</button>
          <button type="button" class="card-tool save-open ${item.savedByMe ? 'saved' : ''}" aria-haspopup="true" aria-label="Listeye kaydet" title="Listeye kaydet">🔖</button>
        </div>
        <button type="button" class="like-btn ${item.likedByMe ? 'liked' : ''}" data-id="${escapeHtml(item.id)}" aria-pressed="${item.likedByMe ? 'true' : 'false'}" aria-label="Beğen">
          <span class="heart">${item.likedByMe ? '❤️' : '🤍'}</span>
          <span class="like-count">${item.likes || 0}</span>
        </button>
        <div class="overlay">
          <div class="meta">
            <div class="name card-uploader">${avatarHtml}<a href="/u/${encodeURIComponent(item.uploaderName)}" class="uploader-link">${styledName(item.uploaderName, item.uploaderStyle)}</a>${renderTime(item.createdAt)}</div>
            ${item.caption ? `<div class="caption">${richCaption(item.caption)}</div>` : ''}
            <a class="comment-chip" href="/m/${encodeURIComponent(item.id)}#comments" aria-label="Yorumlar">💬 ${item.commentCount || 0}</a>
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
async function doubleTapLike(card, item) {
  if (item.likedByMe) return showHeart(card); // zaten beğenilmiş: beğeniyi KALDIRMA, yalnızca animasyon
  const btn = card.querySelector('.like-btn');
  if (!btn || btn.disabled) return;
  await handleLike(btn); // giriş yoksa giriş penceresi açılır
  if (item.likedByMe) showHeart(card);
}

// Karta tıklayınca yorumların ve tepkilerin olduğu anı sayfası AÇILIR (doğrudan o bölüme kaydırılır)
function goMemory(item, e) {
  const url = '/m/' + encodeURIComponent(item.id) + '#tepkiler';
  if (e && (e.ctrlKey || e.metaKey || e.button === 1)) return window.open(url, '_blank');
  if (window.CROSHY_NAVIGATE) return window.CROSHY_NAVIGATE(url);
  location.assign(url);
}

// ---- Olay yönetimi (tek yerden; sonradan eklenen kartlar da çalışır) ----
TIMELINE.addEventListener('click', (e) => {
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
    e.preventDefault();
    return setTag(normalizeTag(new URL(tagLink.href).searchParams.get('tag')), true);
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
  if (html) card.querySelector('.badge').insertAdjacentHTML('afterend', html);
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

async function handleLike(btn) {
  const id = btn.dataset.id;
  btn.disabled = true;
  try {
    const res = await fetch(`/api/like/${encodeURIComponent(id)}`, { method: 'POST' });
    if (res.status === 401) {
      // beğenmek için giriş gerekir (hesap başına 1 beğeni)
      if (window.openAuthModal) window.openAuthModal('login');
      else location.href = '/login?next=/';
      return;
    }
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'İşlem başarısız.');

    const item = items.find((i) => i.id === id);
    if (item) {
      item.likes = data.count;
      item.likedByMe = data.liked;
    }
    btn.classList.toggle('liked', data.liked);
    btn.setAttribute('aria-pressed', data.liked ? 'true' : 'false');
    btn.querySelector('.heart').textContent = data.liked ? '❤️' : '🤍';
    btn.querySelector('.like-count').textContent = data.count;
    btn.classList.add('pulse');
    setTimeout(() => btn.classList.remove('pulse'), 400);
  } catch (e) {
    // sessizce yut, kritik değil
  } finally {
    btn.disabled = false;
  }
}

// ---- Kartların görünür olunca belirmesi + videoların tembel oynatılması ----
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

const videoIO = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry) => {
      const v = entry.target;
      if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
        if (!v.getAttribute('src')) v.src = v.dataset.src + '#t=0.1';
        if (!REDUCED_MOTION && !SAVE_DATA) {
          const p = v.play();
          if (p && p.catch) p.catch(() => {}); // eski tarayıcılarda play() söz döndürmeyebilir
        }
      } else {
        v.pause();
      }
    });
  },
  { threshold: [0, 0.5] }
);

// ---- Yükleme ----
function updateHeader() {
  if (total === 0 && !loading) COUNT_EL.textContent = currentTag ? `#${currentTag} etiketli anı yok` : 'Henüz anı eklenmedi';
  else COUNT_EL.textContent = `${total} anı ${currentTag ? 'bulundu' : 'paylaşıldı'}`;

  TAG_FILTER.textContent = '';
  TAG_FILTER.hidden = !currentTag;
  if (currentTag) {
    const chip = document.createElement('span');
    chip.className = 'tag-chip';
    chip.textContent = '#' + currentTag;
    const clear = document.createElement('button');
    clear.type = 'button';
    clear.setAttribute('aria-label', 'Etiket filtresini temizle');
    clear.textContent = '✕';
    clear.addEventListener('click', () => setTag('', true));
    chip.appendChild(clear);
    TAG_FILTER.appendChild(chip);
  }
}

async function fetchPage(offset) {
  const params = new URLSearchParams({ sort: currentSort, limit: PAGE_SIZE, offset });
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
    // ölçülemiyorsa (ya da hiç kart görünmüyorsa) ekrana en yakın kartı baz al
    let nearest = 0;
    if (measured) {
      nearest = cards.length - 1;
      for (let i = 0; i < cards.length; i++) if (cards[i].getBoundingClientRect().top >= 0) { nearest = i; break; }
    }
    first = last = nearest;
  }
  const load = MW.compute(items.map((it) => it.type), first, last);
  cards.forEach((card, i) => {
    const img = card.querySelector('img[data-src]');
    const vid = card.querySelector('video[data-src]');
    if (load.has(i)) {
      if (img && !img.getAttribute('src')) img.src = img.dataset.src;
      if (vid && !vid.getAttribute('src')) {
        vid.preload = 'metadata';
        vid.src = vid.dataset.src + '#t=0.1';
      }
    } else if (vid && vid.getAttribute('src')) {
      // pencerenin dışında kalan videonun belleği boşaltılır
      vid.pause();
      vid.removeAttribute('src');
      vid.load();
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
    row.querySelectorAll('video[data-src]').forEach((v) => videoIO.observe(v));
  });
  scheduleMedia();
}

async function loadGallery() {
  const myLoad = ++loadId;
  items = [];
  token = null;
  total = 0;
  hasMore = false;
  TIMELINE.innerHTML = '<div class="empty-state">Anılar yükleniyor…</div>';
  LOAD_BTN.hidden = true;
  loading = true;
  try {
    const data = await fetchPage(0);
    if (myLoad !== loadId) return;
    token = data.token;
    total = data.total;
    hasMore = data.hasMore;
    TIMELINE.innerHTML = '';
    if (data.items.length === 0) {
      TIMELINE.innerHTML = currentTag
        ? '<div class="empty-state">Bu etikete ait onaylı anı yok.</div>'
        : '<div class="empty-state">Henüz onaylanmış bir anı yok. İlk anıyı sen ekle! 🌱</div>';
    } else {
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
    hasMore = data.hasMore;
    appendItems(data.items);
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

loadGallery();
