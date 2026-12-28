(function () {
  const page = document.querySelector('.memory-page');
  if (!page) return;
  const id = page.dataset.id;
  const canInteract = page.dataset.canInteract === '1';
  const loggedIn = page.dataset.loggedIn === '1';
  const isOwnerPage = page.dataset.isOwner === '1';
  const viewerName = page.dataset.viewerName || 'Sen';
  const viewerAvatar = page.dataset.viewerAvatar || '';
  const REDUCED_MOTION = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  const toast = (msg, type) => {
    if (window.showToast) window.showToast(msg, type);
  };

  function openLogin() {
    if (window.openAuthModal) window.openAuthModal('login');
    else location.href = '/login?next=' + encodeURIComponent(location.pathname + location.hash);
  }

  async function api(url, body) {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      openLogin();
      throw Object.assign(new Error('Giriş gerekli'), { auth: true });
    }
    if (!res.ok) throw new Error(data.error || 'İşlem başarısız.');
    return data;
  }
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const escHtml = (s) =>
    String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clientRich = (text) => {
    let out = escHtml(text);
    if (window.CroshyReact && window.CroshyReact.replaceCustomEmojisInEscaped) {
      out = window.CroshyReact.replaceCustomEmojisInEscaped(out);
    }
    return out
      .replace(/(^|[\s(])#([\p{L}\p{N}_]{2,24})/gu, (m, pre, tag) => `${pre}<a class="tag-link" href="/tag/${encodeURIComponent(tag.toLowerCase())}">#${tag}</a>`)
      .replace(/(^|[\s(])@([\p{L}\p{N}_.\-]{3,10})/gu, (m, pre, name) => {
        const clean = name.replace(/[.\-]+$/, '');
        return `${pre}<a class="mention-link" href="/u/${encodeURIComponent(clean)}">@${clean}</a>${name.slice(clean.length)}`;
      });
  };

  // ---- Karusel (birden fazla medya varsa: oklar, scroll-snap, noktalar, 1/3 sayacı) ----
  function initCarousel(root) {
    const track = root.querySelector('.carousel-track');
    if (!track) return;
    const slides = [...track.querySelectorAll('.carousel-slide')];
    if (slides.length <= 1) return;
    const counter = root.querySelector('.carousel-counter');
    const dots = [...root.querySelectorAll('.carousel-dot')];
    const prevBtn = root.querySelector('.carousel-prev');
    const nextBtn = root.querySelector('.carousel-next');
    let current = 0;

    function sync(idx) {
      current = Math.max(0, Math.min(slides.length - 1, idx));
      root.dataset.current = String(current);
      if (counter) counter.textContent = current + 1 + '/' + slides.length;
      dots.forEach((d, i) => {
        d.classList.toggle('active', i === current);
        d.setAttribute('aria-current', i === current ? 'true' : 'false');
      });
      if (prevBtn) prevBtn.hidden = current === 0;
      if (nextBtn) nextBtn.hidden = current === slides.length - 1;
      slides.forEach((s, i) => {
        const v = s.querySelector('video');
        if (v && i !== current) v.pause();
      });
      if (typeof updateAmbientForSlide === 'function') updateAmbientForSlide(slides[current]);
    }
    function goTo(idx) {
      const target = Math.max(0, Math.min(slides.length - 1, idx));
      track.scrollTo({ left: target * track.clientWidth, behavior: REDUCED_MOTION ? 'auto' : 'smooth' });
      sync(target);
    }
    if (prevBtn) prevBtn.addEventListener('click', (e) => { e.stopPropagation(); goTo(current - 1); });
    if (nextBtn) nextBtn.addEventListener('click', (e) => { e.stopPropagation(); goTo(current + 1); });
    dots.forEach((d, i) => d.addEventListener('click', (e) => { e.stopPropagation(); goTo(i); }));
    let scrollTimer = null;
    track.addEventListener(
      'scroll',
      () => {
        clearTimeout(scrollTimer);
        scrollTimer = setTimeout(() => {
          const w = track.clientWidth || 1;
          sync(Math.round(track.scrollLeft / w));
        }, 60);
      },
      { passive: true }
    );
    sync(0);
  }
  document.querySelectorAll('.memory-media .carousel').forEach(initCarousel);

  // ---- Sinematik Ambiyans Işığı (Ambient Glow) ----
  const ambientBg = document.getElementById('ambientGlowBg');
  function isDataSaverActive() {
    try {
      if (localStorage.getItem('croshy_data_saver') === '1') return true;
    } catch {}
    return /(?:^|; )croshy_data_saver=1(?:;|$)/.test(document.cookie || '');
  }

  function extractDominantColors(imgEl) {
    try {
      if (!imgEl || !imgEl.naturalWidth || !imgEl.naturalHeight) return null;
      const c = document.createElement('canvas');
      c.width = 24;
      c.height = 24;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      if (!ctx) return null;
      ctx.drawImage(imgEl, 0, 0, 24, 24);
      const data = ctx.getImageData(0, 0, 24, 24).data;
      const buckets = new Map();
      let sumR = 0, sumG = 0, sumB = 0, cnt = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 120) continue;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        sumR += r; sumG += g; sumB += b; cnt++;
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        if (max < 28 || min > 238) continue;
        const sat = max ? (max - min) / max : 0;
        const key = `${r >> 5},${g >> 5},${b >> 5}`;
        const cur = buckets.get(key) || { w: 0, r: 0, g: 0, b: 0 };
        const weight = 1 + sat * 2.5;
        cur.w += weight;
        cur.r += r * weight;
        cur.g += g * weight;
        cur.b += b * weight;
        buckets.set(key, cur);
      }
      const ranked = [...buckets.values()].sort((a, b) => b.w - a.w);
      const picked = [];
      for (const b of ranked) {
        const rgb = [Math.round(b.r / b.w), Math.round(b.g / b.w), Math.round(b.b / b.w)];
        const farEnough = picked.every((p) => Math.abs(p[0] - rgb[0]) + Math.abs(p[1] - rgb[1]) + Math.abs(p[2] - rgb[2]) > 75);
        if (farEnough) picked.push(rgb);
        if (picked.length >= 3) break;
      }
      if (picked.length === 0 && cnt > 0) {
        picked.push([Math.round(sumR / cnt), Math.round(sumG / cnt), Math.round(sumB / cnt)]);
      }
      if (picked.length === 0) return null;
      while (picked.length < 3) picked.push(picked[picked.length - 1]);
      return picked.map(([r, g, b]) => `rgb(${r}, ${g}, ${b})`);
    } catch {
      return null;
    }
  }

  function applyAmbientColors(colors) {
    if (!ambientBg) return;
    if (colors && colors.length >= 2) {
      ambientBg.style.setProperty('--amb-c1', colors[0]);
      ambientBg.style.setProperty('--amb-c2', colors[1]);
      ambientBg.style.setProperty('--amb-c3', colors[2] || colors[0]);
      ambientBg.classList.remove('is-fallback');
      ambientBg.classList.add('is-lit');
    } else {
      ambientBg.style.removeProperty('--amb-c1');
      ambientBg.style.removeProperty('--amb-c2');
      ambientBg.style.removeProperty('--amb-c3');
      ambientBg.classList.add('is-fallback', 'is-lit');
    }
  }

  function updateAmbientForSlide(container) {
    if (!ambientBg || REDUCED_MOTION || isDataSaverActive()) {
      if (ambientBg) ambientBg.hidden = true;
      return;
    }
    const scope = container || document.querySelector('.memory-media');
    if (!scope) return;
    const img = scope.querySelector('img');
    if (img) {
      const run = () => applyAmbientColors(extractDominantColors(img));
      if (img.complete && img.naturalWidth > 0) run();
      else {
        img.addEventListener('load', run, { once: true });
        img.addEventListener('error', () => applyAmbientColors(null), { once: true });
      }
      return;
    }
    const vid = scope.querySelector('video');
    const poster = vid && vid.getAttribute('poster');
    if (poster) {
      const pImg = new Image();
      pImg.crossOrigin = 'anonymous';
      pImg.onload = () => applyAmbientColors(extractDominantColors(pImg));
      pImg.onerror = () => applyAmbientColors(null);
      pImg.src = poster;
    } else {
      applyAmbientColors(null);
    }
  }

  const firstSlide = document.querySelector('.memory-media .carousel-slide[data-slide="0"]');
  updateAmbientForSlide(firstSlide || document.querySelector('.memory-media'));
  window.CroshyAmbient = { extractDominantColors, updateAmbientForSlide };

  // ---- Spoiler perdesi (anı detay sayfası) ----
  const memMedia = document.querySelector('.memory-media');
  function attachSpoilerReveal(curtainBtn) {
    if (!curtainBtn || !memMedia) return;
    curtainBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      memMedia.classList.remove('is-spoiler');
      memMedia.classList.add('spoiler-revealed');
      curtainBtn.remove();
    });
  }
  attachSpoilerReveal(document.getElementById('memorySpoilerCurtain'));

  // ---- Önce / Sonra Karşılaştırma Sürgüsü (pointer + klavye) ----
  const memCompare = document.getElementById('memoryCompare');
  if (memCompare) {
    const handle = memCompare.querySelector('.ba-handle');
    const setPos = (pct) => {
      const v = Math.max(0, Math.min(100, Math.round(pct)));
      memCompare.style.setProperty('--ba-pos', v + '%');
      memCompare.dataset.baPos = String(v);
      if (handle) handle.setAttribute('aria-valuenow', String(v));
    };
    let dragging = false;
    memCompare.addEventListener('pointerdown', (e) => {
      if (memMedia && memMedia.classList.contains('is-spoiler')) return;
      if (e.button !== undefined && e.button !== 0) return;
      dragging = true;
      memCompare.classList.add('is-dragging');
      if (memCompare.setPointerCapture && e.pointerId != null) {
        try { memCompare.setPointerCapture(e.pointerId); } catch {}
      }
      const r = memCompare.getBoundingClientRect();
      if (r.width > 0) setPos(((e.clientX - r.left) / r.width) * 100);
      e.preventDefault();
      e.stopPropagation();
    });
    memCompare.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const r = memCompare.getBoundingClientRect();
      if (r.width > 0) setPos(((e.clientX - r.left) / r.width) * 100);
    });
    const endCmp = () => {
      if (!dragging) return;
      dragging = false;
      memCompare.classList.remove('is-dragging');
    };
    memCompare.addEventListener('pointerup', endCmp);
    memCompare.addEventListener('pointercancel', endCmp);
    if (handle) {
      handle.addEventListener('keydown', (e) => {
        const cur = Number(memCompare.dataset.baPos || 50);
        const step = e.shiftKey ? 15 : 5;
        if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); setPos(cur - step); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); setPos(cur + step); }
        else if (e.key === 'Home') { e.preventDefault(); e.stopPropagation(); setPos(0); }
        else if (e.key === 'End') { e.preventDefault(); e.stopPropagation(); setPos(100); }
      });
    }
  }

  // Galeriden gelindiyse (#tepkiler) doğrudan tepki + yorum bölümüne kaydır; görsel yüklenince yer kaymasın diye tekrar hizala
  if (location.hash === '#tepkiler') {
    const info = document.getElementById('tepkiler');
    let userMoved = false;
    ['wheel', 'touchmove', 'keydown'].forEach((t) => window.addEventListener(t, () => (userMoved = true), { once: true, passive: true }));
    const align = () => !userMoved && info && info.scrollIntoView({ block: 'start' });
    align();
    const media = document.querySelector('.memory-media img, .memory-media video');
    if (media) {
      media.addEventListener('load', align, { once: true });
      media.addEventListener('loadedmetadata', align, { once: true });
    }
    setTimeout(align, 400);
  }

  // ---- Beğeni (0 ms iyimser güncelleme + son-istek koruması + rollback) ----
  const likeBtn = document.getElementById('memoryLike');
  const likeCountEl = document.getElementById('likeCount');
  let likeSeq = 0;

  function applyMemoryLikeUi(liked, count) {
    if (!likeBtn) return;
    likeBtn.classList.toggle('liked', liked);
    likeBtn.setAttribute('aria-pressed', liked ? 'true' : 'false');
    likeBtn.querySelector('.heart').textContent = liked ? '❤️' : '🤍';
    if (likeCountEl) likeCountEl.textContent = String(Math.max(0, count));
  }

  async function toggleLike() {
    if (!likeBtn) return null;
    const prevLiked = likeBtn.classList.contains('liked');
    const prevCount = Number(likeCountEl ? likeCountEl.textContent : 0) || 0;
    const nextLiked = !prevLiked;
    const nextCount = Math.max(0, prevCount + (nextLiked ? 1 : -1));
    const mySeq = ++likeSeq;

    // 0 ms iyimser arayüz
    applyMemoryLikeUi(nextLiked, nextCount);
    likeBtn.classList.add('pulse');
    setTimeout(() => likeBtn.classList.remove('pulse'), 380);

    try {
      const d = await api('/api/like/' + id);
      if (mySeq !== likeSeq) return nextLiked;
      applyMemoryLikeUi(d.liked, d.count);
      return d.liked;
    } catch (err) {
      if (mySeq !== likeSeq) return null;
      applyMemoryLikeUi(prevLiked, prevCount);
      if (!err.auth) toast(err.message || 'Beğeni güncellenemedi.', 'err');
      return null;
    }
  }
  if (likeBtn) likeBtn.addEventListener('click', () => toggleLike());

  // Fotoğrafa tek tıkla = büyüt (lightbox), çift tıkla / çift dokun = beğen (zaten beğenilmişse beğeniyi KALDIRMAZ, yalnızca kalp animasyonu)
  const HEART_SVG = '<svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true"><defs><linearGradient id="dtg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fb7185"/><stop offset="1" stop-color="#ec4899"/></linearGradient></defs><path fill="url(#dtg)" d="M12 21s-7.5-4.7-10-9.5C.4 8 2.4 4.5 6 4.5c2 0 3.4 1 4 2.2.6-1.2 2-2.2 4-2.2 3.6 0 5.6 3.5 4 7C19.5 16.3 12 21 12 21z"/></svg>';
  function showHeart(box) {
    const h = el('span', 'dt-heart');
    h.setAttribute('aria-hidden', 'true');
    h.innerHTML = HEART_SVG;
    box.appendChild(h);
    setTimeout(() => h.remove(), 1000);
  }
  function openMemoryLightbox(opener) {
    if (typeof window.openLightbox !== 'function') return;
    const car = document.querySelector('.memory-media .carousel');
    if (car) {
      const slideNodes = [...car.querySelectorAll('.carousel-slide')];
      const slides = slideNodes
        .map((s) => {
          const m = s.querySelector('img, video');
          return m ? { url: m.currentSrc || m.src, type: m.tagName === 'VIDEO' ? 'video' : 'image' } : null;
        })
        .filter(Boolean);
      const cur = Number(car.dataset.current) || 0;
      const active = slides[cur] || slides[0];
      if (!active) return;
      window.openLightbox(
        {
          id: null,
          url: active.url,
          type: active.type,
          slides,
          index: cur,
          uploaderName: page.dataset.ownerName || '',
          caption: page.dataset.caption || '',
        },
        opener
      );
      return;
    }
    const mediaEl = document.querySelector('.memory-media img, .memory-media video');
    if (!mediaEl) return;
    window.openLightbox(
      {
        id: null,
        url: mediaEl.currentSrc || mediaEl.src,
        type: mediaEl.tagName === 'VIDEO' ? 'video' : 'image',
        uploaderName: page.dataset.ownerName || '',
        caption: page.dataset.caption || '',
      },
      opener
    );
  }
  const photoBox = document.querySelector('.memory-media');
  if (photoBox && photoBox.querySelector('img')) {
    let lastTap = 0;
    let singleTapTimer = null;
    photoBox.addEventListener('click', (e) => {
      if (e.target.closest('button, video, .ba-compare, .spoiler-curtain')) return;
      if (photoBox.classList.contains('is-spoiler')) return;
      const now = Date.now();
      if (now - lastTap <= 300) {
        clearTimeout(singleTapTimer);
        singleTapTimer = null;
        lastTap = 0;
        showHeart(photoBox);
        if (likeBtn && !likeBtn.classList.contains('liked')) toggleLike();
        return;
      }
      lastTap = now;
      const clickedImg = e.target.closest('img');
      if (clickedImg && typeof window.openLightbox === 'function') {
        clearTimeout(singleTapTimer);
        singleTapTimer = setTimeout(() => {
          singleTapTimer = null;
          openMemoryLightbox(clickedImg);
        }, 280);
      }
    });
  }

  // ---- Beğenenler penceresi: beğeni sayısına tıklayınca (kalp düğmesinden AYRI) ----
  const likersModal = document.getElementById('likersModal');
  const likeCountBtn = document.getElementById('likeCount');
  if (likersModal && likeCountBtn) {
    const likersList = document.getElementById('likersList');
    const likersMore = document.getElementById('likersMore');
    const likersTitle = document.getElementById('likersTitle');
    const closeBtn = document.getElementById('likersClose');
    let reqSeq = 0;

    function onLikersKey(e) {
      if (e.key === 'Escape') return closeLikers();
      if (e.key === 'Tab') {
        const f = [...likersModal.querySelectorAll('button, a[href]')];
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
    }
    function closeLikers() {
      reqSeq++;
      likersModal.hidden = true;
      document.removeEventListener('keydown', onLikersKey);
      likeCountBtn.focus();
    }
    function likerRow(u) {
      const a = el('a', 'liker');
      a.href = '/u/' + encodeURIComponent(u.username);
      let av;
      if (u.avatarUrl) {
        av = el('img', 'liker-avatar');
        av.src = u.avatarUrl;
        av.alt = '';
      } else {
        av = el('span', 'liker-avatar fallback', u.username.charAt(0).toUpperCase());
      }
      const name = el('span', 'liker-name');
      name.innerHTML = u.nameHtml; // sunucu tarafında kaçışlanmış
      a.append(av, name);
      return a;
    }
    async function openLikers() {
      likersModal.hidden = false;
      likersList.textContent = '';
      likersMore.hidden = true;
      likersList.appendChild(el('p', 'likers-note', 'Yükleniyor…'));
      document.addEventListener('keydown', onLikersKey);
      closeBtn.focus();
      const my = ++reqSeq;
      try {
        const res = await fetch('/api/memory/' + encodeURIComponent(id) + '/likes');
        const d = await res.json().catch(() => ({}));
        if (my !== reqSeq) return;
        if (!res.ok) throw new Error(d.error || 'Beğenenler yüklenemedi.');
        likersTitle.textContent = 'Beğenenler (' + d.total + ')';
        likersList.textContent = '';
        d.users.forEach((u) => likersList.appendChild(likerRow(u)));
        if (d.users.length === 0) {
          likersList.appendChild(el('p', 'likers-note', d.total === 0 ? 'Henüz beğenen yok. İlk beğenen sen ol.' : d.total + ' kişi beğendi (hesapları gösterilemiyor).'));
        } else if (d.others > 0) {
          likersMore.textContent = 've ' + d.others + ' kişi daha';
          likersMore.hidden = false;
        }
      } catch (err) {
        if (my !== reqSeq) return;
        likersList.textContent = '';
        likersList.appendChild(el('p', 'likers-note err', err.message));
      }
    }
    likeCountBtn.addEventListener('click', openLikers);
    closeBtn.addEventListener('click', closeLikers);
    likersModal.addEventListener('click', (e) => e.target === likersModal && closeLikers());
  }

  // ---- Emoji tepkileri (0 ms iyimser çip güncellemesi + son-istek koruması + rollback) ----
  const chips = document.getElementById('reactChips');
  function readSummaryFromChips() {
    const counts = {};
    const mine = [];
    if (!chips) return { counts, mine };
    chips.querySelectorAll('.react-chip').forEach((b) => {
      const emoji = b.dataset.emoji;
      const n = Number(b.querySelector('.react-count')?.textContent || 0);
      if (emoji && n > 0) counts[emoji] = n;
      if (emoji && b.classList.contains('active')) mine.push(emoji);
    });
    return { counts, mine };
  }
  let currentSummary = readSummaryFromChips();
  if (window.CroshyReact && window.CroshyReact.setCache) window.CroshyReact.setCache(id, currentSummary);

  function paintChips(summary) {
    currentSummary = {
      counts: { ...((summary && summary.counts) || {}) },
      mine: [...((summary && summary.mine) || [])],
    };
    if (window.CroshyReact && window.CroshyReact.setCache) window.CroshyReact.setCache(id, currentSummary);
    if (!chips) return;
    chips.textContent = '';
    const order = window.CroshyReact ? window.CroshyReact.EMOJIS : [];
    Object.entries(currentSummary.counts)
      .filter(([, n]) => n > 0)
      .sort((a, b) => b[1] - a[1] || order.indexOf(a[0]) - order.indexOf(b[0]))
      .forEach(([emoji, n]) => {
        const active = currentSummary.mine.includes(emoji);
        const b = el('button', 'react-chip' + (active ? ' active' : ''));
        b.type = 'button';
        b.dataset.emoji = emoji;
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
        const glyph = window.CroshyReact && window.CroshyReact.renderTokenEl
          ? window.CroshyReact.renderTokenEl(emoji)
          : el('span', null, emoji);
        b.append(glyph, el('span', 'react-count', String(n)));
        chips.appendChild(b);
      });
  }
  if (window.CroshyReact && window.CroshyReact.loadCustomEmojis) {
    window.CroshyReact.loadCustomEmojis().then(() => {
      if (Object.keys(currentSummary.counts || {}).some((k) => /^:/.test(k))) paintChips(currentSummary);
    });
  }

  let reactSeq = 0;
  if (chips) {
    chips.addEventListener('click', async (e) => {
      const b = e.target.closest('.react-chip');
      if (!b) return;
      const emoji = b.dataset.emoji;
      const prev = { counts: { ...currentSummary.counts }, mine: [...currentSummary.mine] };
      const next = { counts: { ...currentSummary.counts }, mine: [...currentSummary.mine] };
      const idx = next.mine.indexOf(emoji);
      if (idx >= 0) {
        next.mine.splice(idx, 1);
        next.counts[emoji] = Math.max(0, (Number(next.counts[emoji]) || 1) - 1);
        if (next.counts[emoji] === 0) delete next.counts[emoji];
      } else {
        next.mine.push(emoji);
        next.counts[emoji] = (Number(next.counts[emoji]) || 0) + 1;
      }

      const mySeq = ++reactSeq;
      paintChips(next);

      try {
        const d = await api('/api/memory/' + id + '/react', { emoji });
        if (mySeq !== reactSeq) return;
        paintChips(d.summary);
      } catch (err) {
        if (mySeq !== reactSeq) return;
        paintChips(prev);
        if (!err.auth) toast(err.message || 'Tepki gönderilemedi.', 'err');
      }
    });
  }
  const reactOpen = document.getElementById('reactOpen');
  if (reactOpen) {
    reactOpen.addEventListener('click', () =>
      window.CroshyReact && window.CroshyReact.open(reactOpen, id, { initialSummary: currentSummary, onSummary: paintChips })
    );
  }

  // ---- Kaydet (koleksiyon) ----
  const saveBtn = document.getElementById('saveBtn');
  if (saveBtn) saveBtn.addEventListener('click', () => window.CroshySave && window.CroshySave.open(saveBtn, id, { onChange: ({ saved }) => saveBtn.classList.toggle('saved', saved) }));

  // ---- Profilimde sabitle (0 ms iyimser güncelleme + son-istek koruması + rollback) ----
  const pinBtn = document.getElementById('pinProfileBtn');
  if (pinBtn) {
    let pinSeq = 0;
    const applyPinBtn = (pinned) => {
      pinBtn.dataset.pinned = pinned ? '1' : '0';
      const lbl = pinBtn.querySelector('span');
      if (lbl) lbl.textContent = pinned ? 'Vitrinden kaldır' : 'Profilimde sabitle';
      else pinBtn.textContent = pinned ? 'Vitrinden kaldır' : 'Profilimde sabitle';
    };
    pinBtn.addEventListener('click', async () => {
      const wasPinned = pinBtn.dataset.pinned === '1';
      const mySeq = ++pinSeq;
      applyPinBtn(!wasPinned);
      try {
        await api(wasPinned ? '/api/profile/unpin' : '/api/profile/pin', { itemId: id });
        if (mySeq !== pinSeq) return;
        toast(wasPinned ? 'Vitrin anısı kaldırıldı.' : 'Profilinde vitrin anısı olarak sabitlendi.', 'ok');
      } catch (err) {
        if (mySeq !== pinSeq) return;
        applyPinBtn(wasPinned);
        if (!err.auth) toast(err.message || 'Sabitleme başarısız.', 'err');
      }
    });
  }

  // ---- Fotoğraf üzerindeki kişi etiketleri (göster/gizle + sahibi için hızlı ekle/sil) ----
  document.querySelectorAll('.photo-tag-toggle').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const slideIdx = btn.dataset.tagSlide;
      const scope = btn.closest('.carousel-slide') || btn.closest('.memory-media');
      const layer = scope && scope.querySelector(`[data-tag-layer="${slideIdx}"]`);
      if (layer) layer.hidden = !layer.hidden;
    });
  });

  const editPtBtn = document.getElementById('editPhotoTagsBtn');
  if (editPtBtn) {
    editPtBtn.addEventListener('click', async () => {
      const mm = document.querySelector('.memory-media');
      let current = [];
      try { current = JSON.parse((mm && mm.dataset.photoTags) || '[]'); } catch {}
      const initial = current.map((t) => `${t.username}@${t.xPct},${t.yPct}`).join('; ');
      const raw = prompt('Etiketlenecek kullanıcılar (ör: ahmet@40,50; mehmet@70,35 — en fazla 5):', initial);
      if (raw === null) return;
      const parsed = raw
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((part) => {
          const [namePart, coordPart] = part.split('@');
          const username = (namePart || '').trim().replace(/^@+/, '');
          const [xs, ys] = (coordPart || '50,50').split(',');
          return { mediaIndex: 0, username, xPct: Number(xs) || 50, yPct: Number(ys) || 50 };
        });
      try {
        await api('/api/memory/' + encodeURIComponent(id) + '/photo-tags', { tags: parsed });
        toast('Kişi etiketleri güncellendi.', 'ok');
        location.reload();
      } catch (err) {
        if (!err.auth) toast(err.message || 'Etiketler kaydedilemedi.', 'err');
      }
    });
  }

  // ---- Paylaş + paylaşım sayacı takibi ----
  const shareBtn = document.getElementById('shareBtn');
  if (shareBtn) {
    shareBtn.addEventListener('click', async () => {
      const url = shareBtn.dataset.url;
      const lbl = shareBtn.querySelector('.share-label');
      fetch('/api/memory/' + encodeURIComponent(id) + '/share-track', { method: 'POST', keepalive: true }).catch(() => {});
      try {
        if (navigator.share) await navigator.share({ title: document.title, url });
        else {
          await navigator.clipboard.writeText(url);
          if (lbl) {
            lbl.textContent = 'Bağlantı kopyalandı';
            setTimeout(() => (lbl.textContent = 'Paylaş'), 2000);
          } else {
            shareBtn.textContent = '✅ Bağlantı kopyalandı';
            setTimeout(() => (shareBtn.textContent = 'Paylaş'), 2000);
          }
          toast('Bağlantı panoya kopyalandı.', 'ok');
        }
      } catch {}
    });
  }

  // ---- Üç nokta (•••) açılır menüsü ----
  const moreBtn = document.getElementById('memoryMoreBtn');
  const moreMenu = document.getElementById('memoryMoreMenu');
  function closeMoreMenu(focusTrigger) {
    if (!moreMenu || moreMenu.hidden) return;
    moreMenu.hidden = true;
    if (moreBtn) {
      moreBtn.setAttribute('aria-expanded', 'false');
      if (focusTrigger) moreBtn.focus();
    }
  }
  if (moreBtn && moreMenu) {
    moreBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = moreMenu.hidden;
      moreMenu.hidden = !willOpen;
      moreBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    });
    moreMenu.addEventListener('click', (e) => {
      if (e.target.closest('.more-menu-item')) closeMoreMenu(false);
    });
    document.addEventListener('click', (e) => {
      if (!moreMenu.hidden && !moreMenu.contains(e.target) && !moreBtn.contains(e.target)) closeMoreMenu(false);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !moreMenu.hidden) closeMoreMenu(true);
    });
  }

  // ---- Ortak gönderi (Collab) davet yanıtı (anı sayfasındaki banner) ----
  const collabBanner = document.getElementById('collabInviteBanner');
  if (collabBanner) {
    const respondCollab = async (action) => {
      try {
        await api('/api/memory/' + encodeURIComponent(id) + '/collab/respond', { action });
        toast(action === 'accept' ? 'Ortak gönderi kabul edildi.' : 'Ortak gönderi daveti reddedildi.', action === 'accept' ? 'ok' : 'info');
        collabBanner.remove();
        if (action === 'accept') location.reload();
      } catch (err) {
        if (!err.auth) toast(err.message || 'İşlem başarısız.', 'err');
      }
    };
    const accBtn = document.getElementById('collabAcceptBtn');
    const decBtn = document.getElementById('collabDeclineBtn');
    if (accBtn) accBtn.addEventListener('click', () => respondCollab('accept'));
    if (decBtn) decBtn.addEventListener('click', () => respondCollab('decline'));
  }

  // ---- Anıyı düzenle (sahibi) ----
  const editMemBtn = document.getElementById('editMemoryBtn');
  const editMemModal = document.getElementById('editMemoryModal');
  if (editMemBtn && editMemModal) {
    const capInput = document.getElementById('editMemoryCaption');
    const tagsInput = document.getElementById('editMemoryTags');
    const spoilerChk = document.getElementById('editMemorySpoiler');
    const spoilerLblWrap = document.getElementById('editMemorySpoilerLabelWrap');
    const spoilerLblInput = document.getElementById('editMemorySpoilerLabel');
    const stEl = document.getElementById('editMemoryStatus');
    const saveEditBtn = document.getElementById('editMemorySave');
    const cancelEditBtn = document.getElementById('editMemoryCancel');
    const closeEdit = () => (editMemModal.hidden = true);

    if (spoilerChk && spoilerLblWrap) {
      spoilerChk.addEventListener('change', () => {
        spoilerLblWrap.hidden = !spoilerChk.checked;
      });
    }

    editMemBtn.addEventListener('click', () => {
      if (stEl) { stEl.textContent = ''; stEl.className = 'fb-status'; }
      if (capInput) capInput.value = page.dataset.caption || '';
      try {
        const curTags = JSON.parse(page.dataset.tags || '[]');
        if (tagsInput) tagsInput.value = curTags.join(', ');
      } catch {}
      if (spoilerChk && memMedia) {
        spoilerChk.checked = memMedia.dataset.isSpoiler === '1';
        if (spoilerLblWrap) spoilerLblWrap.hidden = !spoilerChk.checked;
        if (spoilerLblInput) spoilerLblInput.value = memMedia.dataset.spoilerLabel || '';
      }
      editMemModal.hidden = false;
      if (capInput) capInput.focus();
    });
    if (cancelEditBtn) cancelEditBtn.addEventListener('click', closeEdit);
    editMemModal.addEventListener('click', (e) => e.target === editMemModal && closeEdit());
    document.addEventListener('keydown', (e) => e.key === 'Escape' && !editMemModal.hidden && closeEdit());
    if (saveEditBtn) {
      saveEditBtn.addEventListener('click', async () => {
        const caption = capInput ? capInput.value.trim() : '';
        const tags = tagsInput ? tagsInput.value.split(/[,\s]+/).map((t) => t.replace(/^#/, '').trim()).filter(Boolean) : [];
        const isSpoiler = !!(spoilerChk && spoilerChk.checked);
        const spoilerLabel = isSpoiler && spoilerLblInput ? spoilerLblInput.value.trim().slice(0, 40) : '';
        if (!caption) {
          stEl.textContent = 'Açıklama boş olamaz.';
          stEl.className = 'fb-status err';
          return;
        }
        saveEditBtn.disabled = true;
        try {
          const d = await api('/api/memory/' + encodeURIComponent(id) + '/edit', { caption, tags, isSpoiler, spoilerLabel });
          page.dataset.caption = d.caption;
          page.dataset.tags = JSON.stringify(d.tags || []);
          const capEl = document.getElementById('memoryCaption');
          if (capEl) {
            capEl.innerHTML = d.captionHtml;
            capEl.hidden = !d.caption;
          }
          const tagsBox = document.getElementById('memoryTags');
          if (tagsBox) {
            tagsBox.textContent = '';
            (d.tags || []).forEach((t) => {
              const a = el('a', 'chip', '#' + t);
              a.href = '/tag/' + encodeURIComponent(t);
              tagsBox.appendChild(a);
            });
            tagsBox.hidden = !(d.tags && d.tags.length);
          }
          if (memMedia) {
            memMedia.dataset.isSpoiler = d.isSpoiler ? '1' : '0';
            memMedia.dataset.spoilerLabel = d.spoilerLabel || '';
            const oldCur = memMedia.querySelector('.spoiler-curtain');
            if (oldCur) oldCur.remove();
            if (d.isSpoiler) {
              memMedia.classList.add('is-spoiler');
              memMedia.classList.remove('spoiler-revealed');
              const cur = el('button', 'spoiler-curtain');
              cur.type = 'button';
              cur.id = 'memorySpoilerCurtain';
              cur.setAttribute('aria-label', 'Spoiler içeriği görmek için tıkla');
              const icoSpan = el('span', 'spoiler-curtain-ico');
              if (window.CroshyIcons) icoSpan.innerHTML = window.CroshyIcons.svg('eye', 24);
              cur.appendChild(icoSpan);
              if (d.spoilerLabel) cur.appendChild(el('strong', 'spoiler-curtain-tag', d.spoilerLabel));
              cur.appendChild(el('span', 'spoiler-curtain-msg', 'Spoiler — Görmek için tıkla'));
              memMedia.appendChild(cur);
              attachSpoilerReveal(cur);
            } else {
              memMedia.classList.remove('is-spoiler');
            }
          }
          toast('Anı güncellendi.', 'ok');
          closeEdit();
        } catch (err) {
          stEl.textContent = err.message;
          stEl.className = 'fb-status err';
        }
        saveEditBtn.disabled = false;
      });
    }
  }

  // ---- Yorumları kapat / aç (iyimser + rollback) ----
  const toggleCommentsBtn = document.getElementById('toggleCommentsBtn');
  if (toggleCommentsBtn) {
    let toggleSeq = 0;
    const applyCommentsState = (disabled) => {
      toggleCommentsBtn.dataset.disabled = disabled ? '1' : '0';
      const sp = toggleCommentsBtn.querySelector('span');
      if (sp) sp.textContent = disabled ? 'Yorumları Aç' : 'Yorumları Kapat';
      page.dataset.commentsDisabled = disabled ? '1' : '0';
      const cf = document.getElementById('commentForm');
      const note = document.getElementById('commentsDisabledNote');
      if (cf) cf.hidden = disabled;
      if (note) note.hidden = !disabled;
      if (disabled) closeReplyForms();
      if (list) list.querySelectorAll('[data-reply]').forEach((b) => (b.hidden = disabled));
    };
    toggleCommentsBtn.addEventListener('click', async () => {
      const prevDisabled = toggleCommentsBtn.dataset.disabled === '1';
      const nextDisabled = !prevDisabled;
      const mySeq = ++toggleSeq;
      applyCommentsState(nextDisabled);
      try {
        const d = await api('/api/memory/' + encodeURIComponent(id) + '/comments-toggle', { disabled: nextDisabled });
        if (mySeq !== toggleSeq) return;
        applyCommentsState(!!d.commentsDisabled);
        toast(d.commentsDisabled ? 'Yorumlar kapatıldı.' : 'Yorumlar açıldı.', 'ok');
      } catch (err) {
        if (mySeq !== toggleSeq) return;
        applyCommentsState(prevDisabled);
        if (!err.auth) toast(err.message || 'İşlem başarısız.', 'err');
      }
    });
  }

  // ---- Anı arşivleme / arşivden çıkarma (iyimser + rollback) ----
  const archiveBtn = document.getElementById('archiveMemoryBtn');
  const archivedBadge = document.getElementById('archivedBadge');
  if (archiveBtn) {
    let archSeq = 0;
    const applyArchiveState = (archived) => {
      archiveBtn.dataset.archived = archived ? '1' : '0';
      const sp = archiveBtn.querySelector('span');
      if (sp) sp.textContent = archived ? 'Arşivden Çıkar' : 'Arşivle';
      if (archivedBadge) archivedBadge.hidden = !archived;
    };
    archiveBtn.addEventListener('click', async () => {
      const prevArch = archiveBtn.dataset.archived === '1';
      const nextArch = !prevArch;
      const mySeq = ++archSeq;
      applyArchiveState(nextArch);
      try {
        const d = await api('/api/memory/' + encodeURIComponent(id) + '/archive', { archived: nextArch });
        if (mySeq !== archSeq) return;
        applyArchiveState(!!d.archived);
        toast(d.archived ? 'Anı arşivlendi. Profilindeki Arşivlenenler sekmesinden geri alabilirsin.' : 'Anı arşivden çıkarıldı.', 'ok');
      } catch (err) {
        if (mySeq !== archSeq) return;
        applyArchiveState(prevArch);
        if (!err.auth) toast(err.message || 'Arşivleme başarısız.', 'err');
      }
    });
  }

  // ---- Mini İstatistikler (Insights) modalı ----
  const insightsBtn = document.getElementById('insightsBtn');
  const insightsModal = document.getElementById('insightsModal');
  if (insightsBtn && insightsModal) {
    const closeIns = () => (insightsModal.hidden = true);
    const insCloseBtn = document.getElementById('insightsClose');
    const insStatus = document.getElementById('insightsStatus');
    const setVal = (idAttr, val) => {
      const node = document.getElementById(idAttr);
      if (node) node.textContent = val;
    };
    if (insCloseBtn) insCloseBtn.addEventListener('click', closeIns);
    insightsModal.addEventListener('click', (e) => e.target === insightsModal && closeIns());
    document.addEventListener('keydown', (e) => e.key === 'Escape' && !insightsModal.hidden && closeIns());
    insightsBtn.addEventListener('click', async () => {
      insightsModal.hidden = false;
      if (insStatus) { insStatus.textContent = 'Yükleniyor…'; insStatus.className = 'fb-status'; }
      ['insViews', 'insLikes', 'insComments', 'insReactions', 'insSaves', 'insShares'].forEach((k) => setVal(k, '…'));
      try {
        const res = await fetch('/api/memory/' + encodeURIComponent(id) + '/insights');
        const d = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(d.error || 'İstatistikler yüklenemedi.');
        const fmt = (n) => Number(n || 0).toLocaleString('tr-TR');
        setVal('insViews', fmt(d.views));
        setVal('insLikes', fmt(d.likes));
        setVal('insComments', fmt(d.comments));
        setVal('insReactions', fmt(d.reactions));
        setVal('insSaves', fmt(d.saves));
        setVal('insShares', fmt(d.shares));
        if (insStatus) insStatus.textContent = '';
      } catch (err) {
        if (insStatus) { insStatus.textContent = err.message; insStatus.className = 'fb-status err'; }
      }
    });
  }

  // ---- Yorumlar: üst yorum + yanıt zinciri + sabitleme + 0 ms iyimser gönderim/beğeni ----
  const list = document.getElementById('commentList');
  const countEl = document.getElementById('commentCount');
  const setCount = (delta) => {
    if (countEl) countEl.textContent = String(Math.max(0, Number(countEl.textContent) + delta));
  };

  const HEART = (liked) => (liked ? '❤️' : '🤍');
  function setLikeUi(btn, liked, count) {
    btn.classList.toggle('liked', !!liked);
    btn.setAttribute('aria-pressed', liked ? 'true' : 'false');
    btn.querySelector('.heart').textContent = HEART(liked);
    btn.querySelector('.clike-count').textContent = String(Math.max(0, count));
  }
  const fullDate = (ts) => (window.CroshyTime ? window.CroshyTime.formatFullDate(ts) : new Date(ts).toLocaleString('tr-TR'));
  function editedTag(ts) {
    const tag = el('span', 'comment-edited', '(düzenlendi)');
    tag.title = 'Düzenlenme: ' + fullDate(ts);
    return tag;
  }
  function markEdited(li, ts) {
    if (!ts) return;
    const head = li.querySelector('.comment-head');
    const old = head.querySelector('.comment-edited');
    if (old) {
      old.title = 'Düzenlenme: ' + fullDate(ts);
      return;
    }
    const t = head.querySelector('time');
    if (t) t.after(editedTag(ts));
    else head.appendChild(editedTag(ts));
  }

  function syncReplies(rootLi, opts) {
    const ul = rootLi.querySelector('.replies');
    if (!ul) return;
    const n = ul.children.length;
    let btn = rootLi.querySelector('[data-toggle-replies]');
    if (n <= 2) {
      if (btn) btn.remove();
      ul.hidden = false;
      return;
    }
    const open = opts && opts.open !== undefined ? opts.open : !ul.hidden;
    if (!btn) {
      btn = el('button', 'replies-toggle');
      btn.type = 'button';
      btn.dataset.toggleReplies = rootLi.dataset.id;
      ul.before(btn);
    }
    btn.dataset.count = String(n);
    ul.hidden = !open;
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    btn.textContent = open ? '── Yanıtları gizle' : '── ' + n + ' yanıtı gör';
  }

  function commentEl(c, isReply) {
    const li = el('li', 'comment' + (isReply ? ' is-reply' : '') + (c.pinnedAt ? ' is-pinned' : '') + (c.optimistic ? ' is-optimistic' : ''));
    li.id = 'comment-' + c.id;
    li.dataset.id = c.id;
    let avatar;
    if (c.avatarUrl) {
      avatar = el('img', 'comment-avatar');
      avatar.src = c.avatarUrl;
      avatar.alt = '';
    } else {
      avatar = el('span', 'comment-avatar fallback', c.username.charAt(0).toUpperCase());
    }
    const main = el('div', 'comment-main');
    if (c.pinnedAt) main.appendChild(el('div', 'comment-pinned-label', '📌 Sabitlenmiş yorum'));

    const head = el('div', 'comment-head');
    const a = el('a', 'comment-author');
    a.href = '/u/' + encodeURIComponent(c.username);
    a.innerHTML = c.nameHtml; // sunucu tarafında (veya istemcide) kaçışlanmış
    head.appendChild(a);
    if (c.byOwner) head.appendChild(el('span', 'comment-owner-tag', 'anı sahibi'));
    const T = window.CroshyTime;
    const time = el('time', null, T ? T.formatRelativeTime(c.createdAt) : new Date(c.createdAt).toLocaleDateString('tr-TR'));
    time.dateTime = new Date(c.createdAt).toISOString();
    time.title = T ? T.formatFullDate(c.createdAt) : new Date(c.createdAt).toLocaleString('tr-TR');
    time.dataset.ts = String(c.createdAt);
    head.appendChild(time);
    if (c.editedAt) head.appendChild(editedTag(c.editedAt));
    if (loggedIn && !c.isMine && !c.optimistic) {
      const r = el('button', 'comment-report', '🚩');
      r.type = 'button';
      r.dataset.reportComment = c.id;
      r.setAttribute('aria-label', 'Yorumu şikayet et');
      head.appendChild(r);
    }
    if (c.canDelete && !c.optimistic) {
      const del = el('button', 'comment-del', '🗑️');
      del.type = 'button';
      del.dataset.del = c.id;
      del.setAttribute('aria-label', 'Yorumu sil');
      head.appendChild(del);
    }
    const bodyNodes = [];
    if (c.body || c.bodyHtml) {
      const body = el('div', 'comment-body');
      body.innerHTML = c.bodyHtml || '';
      bodyNodes.push(body);
    }
    if (c.audioUrl && window.CroshyVoiceComment && window.CroshyVoiceComment.buildPlayerEl) {
      bodyNodes.push(window.CroshyVoiceComment.buildPlayerEl(c.audioUrl, c.audioDurationSec));
    }
    if (c.gifUrl && window.CroshyGifPicker && window.CroshyGifPicker.buildCommentGifEl) {
      bodyNodes.push(window.CroshyGifPicker.buildCommentGifEl(c.gifUrl));
    }

    const actions = el('div', 'comment-actions');
    if (canInteract && !c.optimistic) {
      const rb = el('button', 'comment-act', '↩ Yanıtla');
      rb.type = 'button';
      rb.dataset.reply = c.id;
      rb.dataset.name = c.username;
      actions.appendChild(rb);
    }
    if (c.canEdit && !c.optimistic && c.body) {
      const eb = el('button', 'comment-act', '✏️ Düzenle');
      eb.type = 'button';
      eb.dataset.editComment = c.id;
      eb.dataset.body = c.body || '';
      actions.appendChild(eb);
    }
    if (c.canPin && !isReply && !c.optimistic) {
      const pb = el('button', 'comment-act', c.pinnedAt ? '📌 Sabitlemeyi kaldır' : '📌 Sabitle');
      pb.type = 'button';
      pb.dataset.pinComment = c.id;
      pb.dataset.pinned = c.pinnedAt ? '1' : '0';
      actions.appendChild(pb);
    }
    main.append(head, ...bodyNodes, actions);
    const like = el('button', 'comment-like' + (c.likedByMe ? ' liked' : ''));
    like.type = 'button';
    like.dataset.likeComment = c.id;
    like.setAttribute('aria-pressed', c.likedByMe ? 'true' : 'false');
    like.setAttribute('aria-label', 'Yorumu beğen');
    like.append(el('span', 'heart', HEART(c.likedByMe)), el('span', 'clike-count', String(c.likes || 0)));
    li.append(avatar, main, like);
    if (!isReply) {
      const replies = el('ul', 'replies');
      replies.dataset.repliesOf = c.id;
      (c.replies || []).forEach((r) => replies.appendChild(commentEl(r, true)));
      li.appendChild(replies);
    }
    if (!isReply && (c.replies || []).length > 2) syncReplies(li, { open: false });
    return li;
  }

  function makeOptimisticComment(body, voice, gif) {
    return {
      id: 'tmp-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      username: viewerName,
      avatarUrl: viewerAvatar || null,
      nameHtml: escHtml(viewerName),
      body: body || '',
      bodyHtml: body ? clientRich(body) : '',
      audioUrl: voice ? voice.audioUrl : null,
      audioDurationSec: voice ? voice.audioDurationSec : null,
      gifUrl: gif ? gif.url : null,
      createdAt: Date.now(),
      likes: 0,
      likedByMe: false,
      byOwner: isOwnerPage,
      isMine: true,
      canEdit: !!body,
      canDelete: true,
      canPin: false,
      optimistic: true,
      replies: [],
    };
  }

  // ---- #comment-<cid> derin bağlantı: gerekirse yanıtları aç, yumuşak kaydır, 2 sn vurgula ----
  function highlightCommentFromHash() {
    const m = location.hash && location.hash.match(/^#comment-(\d+)$/);
    if (!m) return;
    const cid = m[1];
    const target = document.getElementById('comment-' + cid) || (list && list.querySelector('[data-id="' + cid + '"]'));
    if (!target) return;
    const parentUl = target.closest('.replies');
    if (parentUl && parentUl.hidden) {
      const rootLi = parentUl.closest('.comment:not(.is-reply)');
      if (rootLi) syncReplies(rootLi, { open: true });
    }
    requestAnimationFrame(() => {
      target.scrollIntoView({ behavior: REDUCED_MOTION ? 'auto' : 'smooth', block: 'center' });
      target.classList.remove('comment-highlight');
      void target.offsetWidth;
      target.classList.add('comment-highlight');
      setTimeout(() => target.classList.remove('comment-highlight'), 2000);
    });
  }
  highlightCommentFromHash();
  window.addEventListener('hashchange', highlightCommentFromHash);

  function openEditForm(li, btn) {
    if (li.querySelector('.comment-edit-form')) return;
    const bodyEl = li.querySelector('.comment-body');
    const f = el('form', 'comment-edit-form');
    const ta = el('textarea');
    ta.maxLength = 300;
    ta.rows = 3;
    ta.value = btn.dataset.body || '';
    ta.setAttribute('aria-label', 'Yorumu düzenle');
    const row = el('div', 'comment-form-row');
    const count = el('span', 'fb-count', ta.value.length + '/300');
    const msg = el('span', 'fb-status');
    const save = el('button', 'btn primary small', 'Kaydet');
    save.type = 'submit';
    const cancel = el('button', 'btn ghost small', 'Vazgeç');
    cancel.type = 'button';
    row.append(count, msg, save, cancel);
    f.append(ta, row);
    bodyEl.hidden = true;
    bodyEl.after(f);
    ta.focus();
    const close = () => {
      f.remove();
      bodyEl.hidden = false;
    };
    ta.addEventListener('input', () => (count.textContent = ta.value.length + '/300'));
    ta.addEventListener('keydown', (e) => e.key === 'Escape' && close());
    cancel.addEventListener('click', close);
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const body = ta.value.trim();
      if (!body) {
        msg.textContent = 'Yorum boş olamaz.';
        msg.className = 'fb-status err';
        return;
      }
      const prevHtml = bodyEl.innerHTML;
      const prevRaw = btn.dataset.body || '';
      msg.textContent = '';
      try {
        const d = await api('/api/comments/' + btn.dataset.editComment + '/edit', { body });
        bodyEl.innerHTML = d.comment.bodyHtml;
        btn.dataset.body = d.comment.body;
        markEdited(li, d.comment.editedAt);
        close();
      } catch (err) {
        bodyEl.innerHTML = prevHtml;
        btn.dataset.body = prevRaw;
        msg.textContent = err.message;
        msg.className = 'fb-status err';
        if (!err.auth) toast(err.message || 'Yorum düzenlenemedi.', 'err');
      }
    });
  }

  // ---- Yorum sıralama (sabitlenmiş yorum daima en üstte) ----
  const commentSortBar = document.getElementById('commentSort');
  function syncCommentSortVisibility() {
    if (!commentSortBar || !list) return;
    commentSortBar.hidden = list.querySelectorAll(':scope > .comment').length <= 1;
  }
  function sortComments(mode) {
    if (!list) return;
    const roots = Array.from(list.querySelectorAll(':scope > .comment'));
    const tsOf = (li) => Number(li.querySelector('time[data-ts]')?.dataset.ts || 0);
    const likesOf = (li) => Number(li.querySelector(':scope > .comment-like .clike-count')?.textContent || 0);
    roots.sort((a, b) => {
      const ap = a.classList.contains('is-pinned') ? 1 : 0;
      const bp = b.classList.contains('is-pinned') ? 1 : 0;
      if (ap !== bp) return bp - ap;
      if (mode === 'newest') return tsOf(b) - tsOf(a);
      if (mode === 'likes') return likesOf(b) - likesOf(a) || tsOf(a) - tsOf(b);
      return tsOf(a) - tsOf(b);
    });
    roots.forEach((li) => list.appendChild(li));
  }
  if (commentSortBar) {
    commentSortBar.addEventListener('click', (e) => {
      const btn = e.target.closest('.csort-btn');
      if (!btn) return;
      const mode = btn.dataset.csort || 'oldest';
      commentSortBar.querySelectorAll('.csort-btn').forEach((b) => {
        const on = b === btn;
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      sortComments(mode);
    });
  }

  // ---- Ctrl+Enter / Cmd+Enter ile hızlı yorum / yanıt / düzenleme gönderimi ----
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey)) return;
    const ta = e.target;
    if (!ta || ta.tagName !== 'TEXTAREA') return;
    if (!ta.matches('#commentBody, .reply-form textarea, .comment-edit-form textarea')) return;
    const f = ta.closest('form');
    if (!f) return;
    e.preventDefault();
    if (typeof f.requestSubmit === 'function') f.requestSubmit();
    else f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });

  // ---- Canlı "Yorum Yazılıyor…" Göstergesi ----
  const typingEl = document.getElementById('typingIndicator');
  let lastTypingSent = 0;
  let typingStopTimer = null;

  function sendTypingSignal(active) {
    if (!canInteract || document.hidden) return;
    const now = Date.now();
    if (active && now - lastTypingSent < 2500) return;
    lastTypingSent = active ? now : 0;
    fetch('/api/memory/' + encodeURIComponent(id) + '/typing', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ typing: !!active }),
      keepalive: !active,
    }).catch(() => {});
  }

  function bindTypingInput(textarea) {
    if (!textarea || !canInteract) return;
    textarea.addEventListener('input', () => {
      const hasText = textarea.value.trim().length > 0;
      clearTimeout(typingStopTimer);
      if (hasText) {
        sendTypingSignal(true);
        typingStopTimer = setTimeout(() => sendTypingSignal(false), 4500);
      } else {
        sendTypingSignal(false);
      }
    });
    textarea.addEventListener('blur', () => {
      clearTimeout(typingStopTimer);
      sendTypingSignal(false);
    });
  }

  if (typingEl) {
    const pollTyping = async () => {
      if (document.hidden) return;
      try {
        const res = await fetch('/api/memory/' + encodeURIComponent(id) + '/typing');
        if (!res.ok) return;
        const d = await res.json().catch(() => ({}));
        const names = Array.isArray(d.users) ? d.users : [];
        if (names.length === 0) {
          typingEl.hidden = true;
          typingEl.textContent = '';
        } else if (names.length === 1) {
          typingEl.textContent = '@' + names[0] + ' yorum yazıyor…';
          typingEl.hidden = false;
        } else {
          typingEl.textContent = names.length + ' kişi yorum yazıyor…';
          typingEl.hidden = false;
        }
      } catch {}
    };
    setInterval(pollTyping, 3000);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) pollTyping();
    });
  }

  // ---- Yeni yorum: 0 ms iyimser ekleme (metin + sesli yorum + GIF) + hata durumunda geri alma ----
  const form = document.getElementById('commentForm');
  if (form && canInteract) {
    const ta = document.getElementById('commentBody');
    const chars = document.getElementById('commentChars');
    const status = document.getElementById('commentStatus');
    const gifBtn = document.getElementById('gifPickerBtn');
    const gifPreview = document.getElementById('commentGifPreview');

    const renderGifPreview = () => {
      if (!gifPreview) return;
      const sel = window.CroshyGifPicker && window.CroshyGifPicker.getSelected();
      if (!sel || !sel.url) {
        gifPreview.hidden = true;
        gifPreview.textContent = '';
        return;
      }
      gifPreview.hidden = false;
      gifPreview.textContent = '';
      const img = el('img', 'comment-gif-prev-img');
      img.src = sel.previewUrl || sel.url;
      img.alt = sel.title || 'Seçili GIF';
      const meta = el('span', 'comment-gif-prev-label', 'GIF eklendi');
      const rm = el('button', 'comment-gif-prev-rm', '×');
      rm.type = 'button';
      rm.setAttribute('aria-label', 'GIF kaldır');
      rm.addEventListener('click', () => {
        if (window.CroshyGifPicker) window.CroshyGifPicker.clear();
        renderGifPreview();
      });
      gifPreview.append(img, meta, rm);
    };

    if (gifBtn && window.CroshyGifPicker) {
      gifBtn.addEventListener('click', () => {
        window.CroshyGifPicker.open(gifBtn, {
          onSelect: () => renderGifPreview(),
        });
      });
    }

    ta.addEventListener('input', () => (chars.textContent = ta.value.length + '/300'));
    bindTypingInput(ta);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const vc = window.CroshyVoiceComment;
      const gp = window.CroshyGifPicker;
      if (vc && vc.isRecording()) {
        toast('Önce ses kaydını durdurmalısın.', 'info');
        return;
      }
      const body = ta.value.trim();
      const hasVoice = !!(vc && vc.hasPending());
      const selGif = gp ? gp.getSelected() : null;
      if (!body && !hasVoice && !selGif) return;
      status.textContent = '';
      clearTimeout(typingStopTimer);
      sendTypingSignal(false);

      const previewVoice = hasVoice ? vc.getPendingPreview() : null;
      const none = document.getElementById('noComments');
      if (none) none.hidden = true;
      const tempNode = commentEl(makeOptimisticComment(body, previewVoice, selGif), false);
      list.appendChild(tempNode);
      setCount(1);
      syncCommentSortVisibility();
      ta.value = '';
      chars.textContent = '0/300';
      if (gp && selGif) {
        gp.clear();
        renderGifPreview();
      }

      try {
        let uploadedVoice = null;
        if (hasVoice) {
          status.textContent = 'Ses kaydı yükleniyor…';
          status.className = 'fb-status';
          uploadedVoice = await vc.uploadPending();
        }
        const payload = { body };
        if (uploadedVoice) {
          payload.audioUrl = uploadedVoice.audioUrl;
          payload.audioDurationSec = uploadedVoice.audioDurationSec;
        }
        if (selGif && selGif.url) {
          payload.gifUrl = selGif.url;
        }
        const d = await api('/api/memory/' + id + '/comments', payload);
        if (vc && hasVoice) vc.clear();
        status.textContent = '';
        if (none) none.remove();
        tempNode.replaceWith(commentEl(d.comment, false));
        syncCommentSortVisibility();
      } catch (err) {
        tempNode.remove();
        setCount(-1);
        syncCommentSortVisibility();
        if (none && list.children.length === 0) none.hidden = false;
        if (!ta.value && body) {
          ta.value = body;
          chars.textContent = body.length + '/300';
        }
        if (gp && selGif) {
          gp.setSelected(selGif);
          renderGifPreview();
        }
        status.textContent = err.message;
        status.className = 'fb-status err';
        if (!err.auth) toast(err.message || 'Yorum gönderilemedi.', 'err');
      }
    });
  }

  function closeReplyForms() {
    document.querySelectorAll('.reply-form').forEach((f) => f.remove());
  }
  function openReplyForm(li, target) {
    closeReplyForms();
    const isReplyTarget = li.classList.contains('is-reply');
    const rootLi = isReplyTarget ? li.closest('.comment:not(.is-reply)') : li;
    const f = el('form', 'reply-form');
    const ta = el('textarea');
    ta.maxLength = 300;
    ta.rows = 2;
    ta.setAttribute('aria-label', 'Yanıtın');
    ta.value = isReplyTarget ? '@' + target.name + ' ' : '';
    const row = el('div', 'comment-form-row');
    const msg = el('span', 'fb-status');
    const send = el('button', 'btn primary small', 'Yanıtla');
    send.type = 'submit';
    const cancel = el('button', 'btn ghost small', 'Vazgeç');
    cancel.type = 'button';
    cancel.addEventListener('click', () => f.remove());
    row.append(msg, send, cancel);
    f.append(ta, row);
    li.querySelector('.comment-main').appendChild(f);
    bindTypingInput(ta);
    ta.focus();
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const body = ta.value.trim();
      if (!body) return;
      const repliesUl = rootLi.querySelector('.replies');
      const tempNode = commentEl(makeOptimisticComment(body), true);
      repliesUl.appendChild(tempNode);
      syncReplies(rootLi, { open: true });
      setCount(1);
      f.remove();
      try {
        const d = await api('/api/memory/' + id + '/comments', { body, parentId: target.id });
        tempNode.replaceWith(commentEl(d.comment, true));
        syncReplies(rootLi, { open: true });
      } catch (err) {
        tempNode.remove();
        syncReplies(rootLi);
        setCount(-1);
        if (!err.auth) toast(err.message || 'Yanıt gönderilemedi.', 'err');
      }
    });
  }

  const commentLikeSeq = new Map();
  let commentPinSeq = 0;

  function applyCommentPinDom(targetLi, pinned) {
    // Önceki sabit yorumu temizle
    list.querySelectorAll('.comment.is-pinned').forEach((other) => {
      other.classList.remove('is-pinned');
      const lbl = other.querySelector('.comment-pinned-label');
      if (lbl) lbl.remove();
      const pb = other.querySelector('[data-pin-comment]');
      if (pb) {
        pb.dataset.pinned = '0';
        pb.textContent = '📌 Sabitle';
      }
    });
    if (pinned && targetLi) {
      targetLi.classList.add('is-pinned');
      const main = targetLi.querySelector('.comment-main');
      if (main && !main.querySelector('.comment-pinned-label')) {
        main.prepend(el('div', 'comment-pinned-label', '📌 Sabitlenmiş yorum'));
      }
      const pb = targetLi.querySelector('[data-pin-comment]');
      if (pb) {
        pb.dataset.pinned = '1';
        pb.textContent = '📌 Sabitlemeyi kaldır';
      }
      list.prepend(targetLi);
    }
  }

  list.addEventListener('click', async (e) => {
    const toggle = e.target.closest('[data-toggle-replies]');
    if (toggle) {
      const rootLi = toggle.closest('.comment');
      syncReplies(rootLi, { open: rootLi.querySelector('.replies').hidden });
      return;
    }

    // Yorum beğen / geri al (0 ms iyimser + son-istek koruması + rollback)
    const lk = e.target.closest('[data-like-comment]');
    if (lk) {
      const cid = lk.dataset.likeComment;
      if (String(cid).startsWith('tmp-')) return;
      const prevLiked = lk.classList.contains('liked');
      const prevCount = Number(lk.querySelector('.clike-count')?.textContent || 0) || 0;
      const nextLiked = !prevLiked;
      const nextCount = Math.max(0, prevCount + (nextLiked ? 1 : -1));
      const mySeq = (commentLikeSeq.get(cid) || 0) + 1;
      commentLikeSeq.set(cid, mySeq);

      setLikeUi(lk, nextLiked, nextCount);
      try {
        const d = await api('/api/comments/' + cid + '/like');
        if ((commentLikeSeq.get(cid) || 0) !== mySeq) return;
        setLikeUi(lk, d.liked, d.count);
      } catch (err) {
        if ((commentLikeSeq.get(cid) || 0) !== mySeq) return;
        setLikeUi(lk, prevLiked, prevCount);
        if (!err.auth) toast(err.message || 'Beğeni kaydedilemedi.', 'err');
      }
      return;
    }

    const ed = e.target.closest('[data-edit-comment]');
    if (ed) return openEditForm(ed.closest('.comment'), ed);

    // Yorum sil (iyimser gizleme + rollback)
    const del = e.target.closest('[data-del]');
    if (del) {
      if (!confirm('Bu yorum silinsin mi?')) return;
      const li = del.closest('.comment');
      const removed = li.classList.contains('is-reply') ? 1 : 1 + li.querySelectorAll('.comment').length;
      const parentLi = li.classList.contains('is-reply') ? li.closest('.comment:not(.is-reply)') : null;
      const parentNode = li.parentNode;
      const nextSibling = li.nextSibling;

      li.remove();
      if (parentLi) syncReplies(parentLi);
      setCount(-removed);

      try {
        await api('/api/comments/' + del.dataset.del + '/delete');
        toast('Yorum silindi.', 'info');
      } catch (err) {
        parentNode.insertBefore(li, nextSibling);
        if (parentLi) syncReplies(parentLi);
        setCount(removed);
        if (!err.auth) toast(err.message || 'Yorum silinemedi.', 'err');
      }
      return;
    }

    const reply = e.target.closest('[data-reply]');
    if (reply) return openReplyForm(reply.closest('.comment'), { id: reply.dataset.reply, name: reply.dataset.name });

    // Yorum sabitle / kaldır (0 ms iyimser + rollback)
    const pin = e.target.closest('[data-pin-comment]');
    if (pin) {
      const targetLi = pin.closest('.comment');
      const prevPinnedLi = list.querySelector('.comment.is-pinned');
      const nextPinned = pin.dataset.pinned !== '1';
      const prevParent = targetLi.parentNode;
      const prevNext = targetLi.nextSibling;
      const mySeq = ++commentPinSeq;

      applyCommentPinDom(targetLi, nextPinned);
      try {
        await api('/api/comments/' + pin.dataset.pinComment + '/pin', { pinned: nextPinned });
        if (mySeq !== commentPinSeq) return;
        toast(nextPinned ? 'Yorum en üste sabitlendi 📌' : 'Yorum sabitlemesi kaldırıldı.', 'ok');
      } catch (err) {
        if (mySeq !== commentPinSeq) return;
        applyCommentPinDom(prevPinnedLi, !!prevPinnedLi);
        if (prevParent && targetLi !== prevPinnedLi) prevParent.insertBefore(targetLi, prevNext);
        if (!err.auth) toast(err.message || 'Sabitleme başarısız.', 'err');
      }
    }
  });

  // ---- Şikayet et (anı ya da yorum) ----
  const reportModal = document.getElementById('reportModal');
  if (reportModal) {
    let target = null;
    const status = document.getElementById('reportStatus');
    const send = document.getElementById('reportSend');
    const open = (t) => {
      target = t;
      status.textContent = '';
      status.className = 'fb-status';
      document.getElementById('reportDetails').value = '';
      reportModal.hidden = false;
      document.getElementById('reportReason').focus();
    };
    const close = () => (reportModal.hidden = true);
    const reportBtn = document.getElementById('reportBtn');
    if (reportBtn) reportBtn.addEventListener('click', () => open({ type: 'item' }));
    list.addEventListener('click', (e) => {
      const b = e.target.closest('[data-report-comment]');
      if (b) open({ type: 'comment', id: b.dataset.reportComment });
    });
    document.getElementById('reportCancel').addEventListener('click', close);
    reportModal.addEventListener('click', (e) => e.target === reportModal && close());
    document.addEventListener('keydown', (e) => e.key === 'Escape' && !reportModal.hidden && close());
    send.addEventListener('click', async () => {
      send.disabled = true;
      try {
        const url = target.type === 'comment' ? '/api/comments/' + target.id + '/report' : '/api/memory/' + id + '/report';
        const d = await api(url, { reason: document.getElementById('reportReason').value, details: document.getElementById('reportDetails').value });
        status.textContent = d.duplicate ? 'Bu içeriği zaten şikayet etmiştin. Teşekkürler.' : 'Şikayetin iletildi. Teşekkürler 🙏';
        status.className = 'fb-status ok';
        setTimeout(close, 1600);
      } catch (err) {
        status.textContent = err.message;
        status.className = 'fb-status err';
      }
      send.disabled = false;
    });
  }

  // ---- Paylaşılabilir Hikâye Kartı (PNG İndir) ----
  const storyBtn = document.getElementById('storyCardBtn');
  if (storyBtn && window.CroshyStoryCard) {
    storyBtn.addEventListener('click', () => {
      let tagsArr = [];
      try { tagsArr = JSON.parse(page.dataset.tags || '[]'); } catch {}
      // Karuselde aktif slayt görseli varsa onu al; videoysa sunucunun ürettiği posteri kullan
      let imgUrl = storyBtn.dataset.poster || '';
      const car = document.querySelector('.memory-media .carousel');
      if (car) {
        const cur = Number(car.dataset.current) || 0;
        const slideImg = car.querySelector(`.carousel-slide[data-slide="${cur}"] img`);
        if (slideImg && slideImg.src) imgUrl = slideImg.src;
      }
      window.CroshyStoryCard.open({
        id,
        imageUrl: imgUrl,
        username: page.dataset.ownerName || 'CroShy',
        caption: page.dataset.caption || '',
        tags: tagsArr,
        likes: Number(likeCountEl ? likeCountEl.textContent : 0) || 0,
      });
    });
  }

  // ---- Klavye kısayolları (←/→ komşu anılar, L beğen, C yorum, / ara, ? yardım) ----
  let kbdModal = null;
  function toggleKbdHelp() {
    if (kbdModal) {
      kbdModal.remove();
      kbdModal = null;
      return;
    }
    kbdModal = el('div', 'kbd-modal');
    kbdModal.setAttribute('role', 'dialog');
    kbdModal.setAttribute('aria-modal', 'true');
    kbdModal.setAttribute('aria-label', 'Klavye kısayolları');
    const card = el('div', 'kbd-card');
    const head = el('div', 'kbd-head');
    head.appendChild(el('h3', null, 'Klavye Kısayolları'));
    const close = el('button', 'likers-close');
    close.type = 'button';
    if (window.CroshyIcons) close.innerHTML = window.CroshyIcons.svg('x', 16);
    else close.textContent = '×';
    close.setAttribute('aria-label', 'Kapat');
    close.addEventListener('click', toggleKbdHelp);
    head.appendChild(close);
    const rows = el('div', 'kbd-rows');
    [
      ['← / →', 'Önceki / sonraki anıya geç'],
      ['L', 'Anıyı beğen / beğeniyi kaldır'],
      ['C', 'Yorum kutusuna odaklan'],
      ['/', 'Arama sayfasına git'],
      ['?', 'Bu kısayol penceresini aç/kapat'],
      ['Esc', 'Açık pencereleri kapat'],
    ].forEach(([key, desc]) => {
      const r = el('div', 'kbd-row');
      r.append(el('kbd', null, key), el('span', null, desc));
      rows.appendChild(r);
    });
    card.append(head, rows);
    kbdModal.appendChild(card);
    kbdModal.addEventListener('click', (e) => e.target === kbdModal && toggleKbdHelp());
    document.body.appendChild(kbdModal);
    close.focus();
  }
  const kbdBtn = document.getElementById('kbdHelpBtn');
  if (kbdBtn) kbdBtn.addEventListener('click', toggleKbdHelp);

  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = (document.activeElement && document.activeElement.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (document.activeElement && document.activeElement.isContentEditable)) return;
    if (e.key === 'Escape' && kbdModal) {
      toggleKbdHelp();
      return;
    }
    if (document.querySelector('#authModal, .wn-overlay, .story-modal, .lightbox-overlay.open, .cmd-palette-overlay')) return;
    if (kbdModal) return;
    const anyModalOpen = ['likersModal', 'reportModal', 'editMemoryModal', 'insightsModal'].some((mid) => {
      const mEl = document.getElementById(mid);
      return mEl && !mEl.hidden;
    });
    if (anyModalOpen) return;
    if (e.key === '?') {
      e.preventDefault();
      toggleKbdHelp();
    } else if (e.key === 'ArrowLeft') {
      const prev = document.getElementById('navPrevMemory');
      if (prev) location.assign(prev.href);
    } else if (e.key === 'ArrowRight') {
      const next = document.getElementById('navNextMemory');
      if (next) location.assign(next.href);
    } else if (e.key === 'l' || e.key === 'L') {
      if (likeBtn) {
        if (!likeBtn.classList.contains('liked') && photoBox) showHeart(photoBox);
        toggleLike();
      }
    } else if (e.key === 'c' || e.key === 'C') {
      const ta = document.getElementById('commentBody');
      if (ta) {
        e.preventDefault();
        ta.scrollIntoView({ behavior: REDUCED_MOTION ? 'auto' : 'smooth', block: 'center' });
        ta.focus();
      }
    } else if (e.key === '/') {
      e.preventDefault();
      const inp = document.getElementById('instantSearchInput');
      if (inp) {
        inp.focus();
        inp.select();
      } else {
        location.assign('/search');
      }
    }
  });
})();
