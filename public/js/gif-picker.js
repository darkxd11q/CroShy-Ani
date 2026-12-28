// Yorumlarda GIF seçici: koyu temalı arama + 2-3 sütun ızgara + Veri Tasarrufu destekli kart.
(function () {
  const DEBOUNCE_MS = 250;
  const cache = new Map();
  let pop = null;
  let anchorBtn = null;
  let selectedGif = null; // { url, previewUrl, title }
  let onSelectCb = null;
  let searchTimer = null;
  let reqSeq = 0;

  const isDataSaverOn = () => {
    try {
      if (window.CroshyDataSaver && typeof window.CroshyDataSaver.isOn === 'function') {
        return window.CroshyDataSaver.isOn();
      }
      return localStorage.getItem('croshy_data_saver') === '1';
    } catch {
      return false;
    }
  };

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function close() {
    clearTimeout(searchTimer);
    if (pop) pop.remove();
    pop = null;
    if (anchorBtn) anchorBtn.setAttribute('aria-expanded', 'false');
    anchorBtn = null;
  }

  function place() {
    if (!pop || !anchorBtn) return;
    const r = anchorBtn.getBoundingClientRect();
    const w = Math.min(340, window.innerWidth - 16);
    pop.style.width = w + 'px';
    const left = Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8));
    pop.style.left = left + 'px';
    const above = r.top;
    const below = window.innerHeight - r.bottom;
    if (below < 300 && above > below) {
      pop.style.top = '';
      pop.style.bottom = window.innerHeight - r.top + 8 + 'px';
    } else {
      pop.style.bottom = '';
      pop.style.top = r.bottom + 8 + 'px';
    }
  }

  async function fetchGifs(q) {
    const key = String(q || '').trim().toLowerCase();
    if (cache.has(key)) return cache.get(key);
    const res = await fetch('/api/gifs/search?q=' + encodeURIComponent(key) + '&limit=18');
    if (!res.ok) throw new Error('GIF araması başarısız.');
    const d = await res.json();
    const list = Array.isArray(d.gifs) ? d.gifs : [];
    cache.set(key, list);
    return list;
  }

  function renderGrid(grid, list) {
    grid.textContent = '';
    if (!list || list.length === 0) {
      grid.appendChild(el('div', 'gif-pop-empty', 'Eşleşen GIF bulunamadı.'));
      return;
    }
    list.forEach((g) => {
      const btn = el('button', 'gif-pop-item');
      btn.type = 'button';
      btn.setAttribute('aria-label', g.title || 'GIF seç');
      btn.title = g.title || 'GIF';
      const img = el('img');
      img.src = g.previewUrl || g.url;
      img.alt = g.title || 'GIF';
      img.loading = 'lazy';
      img.decoding = 'async';
      btn.appendChild(img);
      btn.addEventListener('click', () => {
        selectedGif = { url: g.url, previewUrl: g.previewUrl || g.url, title: g.title || 'GIF' };
        if (onSelectCb) onSelectCb(selectedGif);
        close();
      });
      grid.appendChild(btn);
    });
  }

  function open(btn, { onSelect } = {}) {
    if (pop && anchorBtn === btn) {
      close();
      return;
    }
    close();
    anchorBtn = btn;
    onSelectCb = onSelect || null;
    if (anchorBtn) anchorBtn.setAttribute('aria-expanded', 'true');

    pop = el('div', 'gif-pop');
    pop.id = 'gifPickerPop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'GIF seçici');

    const head = el('div', 'gif-pop-head');
    const inp = el('input', 'gif-pop-search');
    inp.type = 'search';
    inp.placeholder = 'GIF ara… (alkış, kahkaha, kalp)';
    inp.setAttribute('aria-label', 'GIF ara');
    const closeBtn = el('button', 'gif-pop-close', '×');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Kapat');
    closeBtn.addEventListener('click', close);
    head.append(inp, closeBtn);

    const grid = el('div', 'gif-pop-grid');
    grid.appendChild(el('div', 'gif-pop-empty', 'Yükleniyor…'));

    pop.append(head, grid);
    document.body.appendChild(pop);
    place();

    const load = async (q) => {
      const mySeq = ++reqSeq;
      try {
        const list = await fetchGifs(q);
        if (mySeq !== reqSeq || !pop) return;
        renderGrid(grid, list);
      } catch {
        if (mySeq !== reqSeq || !pop) return;
        grid.textContent = '';
        grid.appendChild(el('div', 'gif-pop-empty', 'GIF listesi yüklenemedi.'));
      }
    };

    inp.addEventListener('input', () => {
      clearTimeout(searchTimer);
      const q = inp.value;
      searchTimer = setTimeout(() => load(q), DEBOUNCE_MS);
    });

    load('');
    setTimeout(() => inp.focus(), 0);
  }

  function buildCommentGifEl(gifUrl) {
    const wrap = el('div', 'comment-gif-wrap');
    wrap.dataset.gifUrl = gifUrl;
    if (isDataSaverOn()) {
      const btn = el('button', 'comment-gif-saver');
      btn.type = 'button';
      btn.setAttribute('aria-label', 'GIF görselini yükle');
      btn.innerHTML =
        '<span class="gif-badge-pill">GIF</span><span>Veri Tasarrufu aktif — yüklemek için tıkla</span>';
      btn.addEventListener('click', () => {
        wrap.textContent = '';
        wrap.appendChild(makeGifImageBtn(gifUrl));
      });
      wrap.appendChild(btn);
    } else {
      wrap.appendChild(makeGifImageBtn(gifUrl));
    }
    return wrap;
  }

  function makeGifImageBtn(gifUrl) {
    const btn = el('button', 'comment-gif-btn');
    btn.type = 'button';
    btn.setAttribute('aria-label', 'GIF büyüt');
    const img = el('img', 'comment-gif-img');
    img.src = gifUrl;
    img.alt = 'Yorum GIF';
    img.loading = 'lazy';
    img.decoding = 'async';
    const badge = el('span', 'gif-badge-pill', 'GIF');
    btn.append(img, badge);
    btn.addEventListener('click', () => {
      if (typeof window.openLightbox === 'function') {
        window.openLightbox({ url: gifUrl, type: 'image', uploaderName: 'GIF', caption: '' }, btn);
      } else {
        window.open(gifUrl, '_blank', 'noopener,noreferrer');
      }
    });
    return btn;
  }

  // SSR'dan gelen .comment-gif-wrap kartlarını etkileşimli yap (Veri Tasarrufu + tıklayınca büyüt)
  function hydrateCommentGifs(container) {
    const root = container || document;
    root.querySelectorAll('.comment-gif-wrap[data-gif-url]').forEach((wrap) => {
      if (wrap.dataset.gifHydrated === '1') return;
      wrap.dataset.gifHydrated = '1';
      const url = wrap.dataset.gifUrl;
      if (!url) return;
      if (isDataSaverOn()) {
        wrap.textContent = '';
        const btn = el('button', 'comment-gif-saver');
        btn.type = 'button';
        btn.innerHTML =
          '<span class="gif-badge-pill">GIF</span><span>Veri Tasarrufu aktif — yüklemek için tıkla</span>';
        btn.addEventListener('click', () => {
          wrap.textContent = '';
          wrap.appendChild(makeGifImageBtn(url));
        });
        wrap.appendChild(btn);
      } else {
        const existingBtn = wrap.querySelector('.comment-gif-btn');
        if (existingBtn) {
          existingBtn.addEventListener('click', () => {
            if (typeof window.openLightbox === 'function') {
              window.openLightbox({ url, type: 'image', uploaderName: 'GIF', caption: '' }, existingBtn);
            } else {
              window.open(url, '_blank', 'noopener,noreferrer');
            }
          });
        }
      }
    });
  }

  document.addEventListener('click', (e) => {
    if (!pop) return;
    if (pop.contains(e.target) || (anchorBtn && anchorBtn.contains(e.target))) return;
    close();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && pop) close();
  });
  window.addEventListener('resize', place);
  window.addEventListener('scroll', place, true);

  document.addEventListener('DOMContentLoaded', () => hydrateCommentGifs(document));

  window.CroshyGifPicker = {
    open,
    close,
    getSelected: () => selectedGif,
    setSelected: (g) => {
      selectedGif = g || null;
    },
    clear: () => {
      selectedGif = null;
    },
    buildCommentGifEl,
    hydrateCommentGifs,
  };
})();
