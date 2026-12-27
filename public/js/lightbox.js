// Anıyı büyütür. Erişilebilir: odak yönetimi, Esc ile kapanma, Tab tuzağı, ARIA, swipe, 2x yakınlaştırma.
let lastFocus = null;
let lbSlides = [];
let lbIndex = 0;
let lbCaption = '';
let lbClearTimer = null;

function lbCloudImg(url, width) {
  const s = String(url || '');
  if (!s || s.startsWith('/cdn/')) return s;
  const m = '/upload/';
  const i = s.indexOf(m);
  if (i < 0 || !/\/image\/upload\//.test(s) || /\.gif($|\?)/i.test(s)) return s;
  const after = s.slice(i + m.length);
  if (/^(?:f_auto|q_auto)[^/]*\//.test(after)) return s;
  return s.slice(0, i + m.length) + 'f_auto,q_auto,w_' + width + ',c_limit/' + after;
}

function ensureLightbox() {
  if (document.getElementById('lightbox')) return document.getElementById('lightbox');

  const overlay = document.createElement('div');
  overlay.id = 'lightbox';
  overlay.className = 'lightbox-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Anı görüntüleyici');
  overlay.innerHTML = `
    <div class="lightbox-content">
      <div class="lightbox-tools">
        <button type="button" class="lightbox-tool-btn lightbox-zoom" aria-label="Yakınlaştır" title="2x Yakınlaştır"><svg class="ui-ico" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5M11 8v6M8 11h6"/></svg></button>
        <a class="lightbox-tool-btn lightbox-open-orig" target="_blank" rel="noopener noreferrer" aria-label="Orijinali yeni sekmede aç" title="Orijinali aç">↗</a>
        <button type="button" class="lightbox-close" aria-label="Kapat">✕</button>
      </div>
      <button type="button" class="lightbox-nav lightbox-prev" aria-label="Önceki medya" hidden>‹</button>
      <button type="button" class="lightbox-nav lightbox-next" aria-label="Sonraki medya" hidden>›</button>
      <span class="lightbox-counter" hidden></span>
      <div class="lightbox-media"></div>
      <div class="lightbox-meta"></div>
    </div>
  `;
  document.body.appendChild(overlay);

  const content = overlay.querySelector('.lightbox-content');
  const zoomBtn = overlay.querySelector('.lightbox-zoom');
  const toggleZoom = () => {
    const img = overlay.querySelector('.lightbox-media img');
    if (!img) return;
    const zoomed = img.classList.toggle('is-zoomed');
    if (zoomBtn) {
      zoomBtn.setAttribute('aria-pressed', zoomed ? 'true' : 'false');
      zoomBtn.title = zoomed ? 'Küçült' : '2x Yakınlaştır';
    }
  };
  if (zoomBtn) zoomBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleZoom(); });
  overlay.querySelector('.lightbox-media').addEventListener('dblclick', (e) => {
    if (e.target && e.target.tagName === 'IMG') toggleZoom();
  });

  // Dokunmatik kaydırma (swipe) ile karusel slayt geçişi
  let touchStartX = 0;
  let touchStartY = 0;
  content.addEventListener('touchstart', (e) => {
    if (e.touches && e.touches[0]) {
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
    }
  }, { passive: true });
  content.addEventListener('touchend', (e) => {
    if (lbSlides.length <= 1 || !e.changedTouches || !e.changedTouches[0]) return;
    const img = overlay.querySelector('.lightbox-media img');
    if (img && img.classList.contains('is-zoomed')) return;
    const dx = e.changedTouches[0].clientX - touchStartX;
    const dy = e.changedTouches[0].clientY - touchStartY;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) {
      stepLightbox(dx < 0 ? 1 : -1);
    }
  }, { passive: true });

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeLightbox();
  });
  overlay.querySelector('.lightbox-close').addEventListener('click', closeLightbox);
  overlay.querySelector('.lightbox-prev').addEventListener('click', (e) => {
    e.stopPropagation();
    stepLightbox(-1);
  });
  overlay.querySelector('.lightbox-next').addEventListener('click', (e) => {
    e.stopPropagation();
    stepLightbox(1);
  });
  document.addEventListener('keydown', (e) => {
    if (!overlay.classList.contains('open')) return;
    if (e.key === 'Escape') return closeLightbox();
    if (e.key === 'ArrowLeft' && lbSlides.length > 1) {
      e.preventDefault();
      return stepLightbox(-1);
    }
    if (e.key === 'ArrowRight' && lbSlides.length > 1) {
      e.preventDefault();
      return stepLightbox(1);
    }
    if (e.key === 'Tab') {
      const f = [...overlay.querySelectorAll('button, a[href]')];
      if (!f.length) return;
      const first = f[0];
      const last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  return overlay;
}

function paintLightboxSlide(overlay) {
  const media = overlay.querySelector('.lightbox-media');
  const prevBtn = overlay.querySelector('.lightbox-prev');
  const nextBtn = overlay.querySelector('.lightbox-next');
  const counter = overlay.querySelector('.lightbox-counter');
  const zoomBtn = overlay.querySelector('.lightbox-zoom');
  const openOrig = overlay.querySelector('.lightbox-open-orig');
  const cur = lbSlides[lbIndex] || lbSlides[0];
  if (!cur) return;

  media.textContent = '';
  if (zoomBtn) {
    zoomBtn.hidden = cur.type === 'video';
    zoomBtn.setAttribute('aria-pressed', 'false');
    zoomBtn.title = '2x Yakınlaştır';
  }
  if (openOrig) {
    const okHref = typeof cur.url === 'string' && /^(?:https?:\/\/|\/)/.test(cur.url);
    openOrig.hidden = !okHref;
    if (okHref) openOrig.href = cur.url;
  }

  if (cur.type === 'video') {
    const v = document.createElement('video');
    v.src = cur.url;
    v.controls = true;
    v.autoplay = true;
    v.playsInline = true;
    media.appendChild(v);
  } else {
    const img = document.createElement('img');
    img.src = lbCloudImg(cur.url, 1600);
    img.alt = lbCaption || 'Paylaşılan anı';
    media.appendChild(img);
  }

  const multi = lbSlides.length > 1;
  if (prevBtn) prevBtn.hidden = !multi || lbIndex <= 0;
  if (nextBtn) nextBtn.hidden = !multi || lbIndex >= lbSlides.length - 1;
  if (counter) {
    counter.hidden = !multi;
    if (multi) counter.textContent = lbIndex + 1 + ' / ' + lbSlides.length;
  }
}

function stepLightbox(delta) {
  const overlay = document.getElementById('lightbox');
  if (!overlay || lbSlides.length <= 1) return;
  const next = Math.max(0, Math.min(lbSlides.length - 1, lbIndex + delta));
  if (next === lbIndex) return;
  lbIndex = next;
  paintLightboxSlide(overlay);
}

function openLightbox({ id, url, type, uploaderName, caption, slides, index }, opener) {
  if (lbClearTimer) {
    clearTimeout(lbClearTimer);
    lbClearTimer = null;
  }
  const overlay = ensureLightbox();
  const meta = overlay.querySelector('.lightbox-meta');
  lastFocus = opener || document.activeElement;
  lbCaption = caption || '';
  lbSlides = Array.isArray(slides) && slides.length > 0 ? slides : [{ url, type }];
  lbIndex = Math.max(0, Math.min(lbSlides.length - 1, Number(index) || 0));

  paintLightboxSlide(overlay);

  meta.textContent = [uploaderName, caption].filter(Boolean).join(' — ');
  if (id) {
    const link = document.createElement('a');
    link.href = '/m/' + encodeURIComponent(id);
    link.className = 'lightbox-link';
    link.textContent = '💬 Yorumlar, tepkiler ve paylaş →';
    meta.appendChild(link);
  }

  overlay.classList.add('open');
  document.body.classList.add('lb-lock');
  overlay.querySelector('.lightbox-close').focus();
}

function closeLightbox() {
  const overlay = document.getElementById('lightbox');
  if (!overlay) return;
  const playingVid = overlay.querySelector('.lightbox-media video');
  if (playingVid) {
    try { playingVid.pause(); } catch {}
  }
  const zoomedImg = overlay.querySelector('.lightbox-media img.is-zoomed');
  if (zoomedImg) zoomedImg.classList.remove('is-zoomed');
  overlay.classList.remove('open');
  document.body.classList.remove('lb-lock');
  if (lbClearTimer) clearTimeout(lbClearTimer);
  lbClearTimer = setTimeout(() => {
    lbClearTimer = null;
    if (overlay.classList.contains('open')) return;
    const media = overlay.querySelector('.lightbox-media');
    if (media) media.textContent = '';
  }, 300);
  if (lastFocus && lastFocus.focus) lastFocus.focus();
}
