// Emoji tepki seçici: iyimser güncelleme (0 ms), son-istek koruması ve rollback.
(function () {
  // Sunucudaki social.EMOJIS ile AYNI sırada olmalı (testle doğrulanır)
  const EMOJIS = ['😂', '😮', '😢', '🔥', '👏', '🎉', '😍', '🥹', '😡', '🤯', '💀', '👀', '🙌', '💯', '🤝', '🥳'];
  let pop = null;
  const summaryCache = new Map();
  const reqSeqMap = new Map();
  let customEmojiList = [];
  let customEmojiMap = new Map();
  let customEmojiLoadedAt = 0;
  let customEmojiPromise = null;

  function escHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  async function loadCustomEmojis(force) {
    if (!force && customEmojiLoadedAt > 0 && Date.now() - customEmojiLoadedAt < 60000) {
      return customEmojiList;
    }
    if (!force && customEmojiPromise) return customEmojiPromise;
    customEmojiPromise = fetch('/api/emojis')
      .then((r) => (r.ok ? r.json() : { emojis: [] }))
      .then((d) => {
        customEmojiList = Array.isArray(d.emojis) ? d.emojis : [];
        customEmojiMap = new Map(customEmojiList.map((e) => [e.shortcode, e]));
        customEmojiLoadedAt = Date.now();
        return customEmojiList;
      })
      .catch(() => customEmojiList)
      .finally(() => {
        customEmojiPromise = null;
      });
    return customEmojiPromise;
  }

  function getCustomEmoji(token) {
    const m = String(token || '').match(/^:([a-z0-9_]{2,24}):$/);
    if (!m) return null;
    return customEmojiMap.get(m[1]) || null;
  }

  function renderTokenEl(token) {
    const span = document.createElement('span');
    span.className = 'react-emoji-slot';
    const custom = getCustomEmoji(token);
    if (custom && custom.imageUrl) {
      const img = document.createElement('img');
      img.className = 'custom-emoji react-custom-emoji';
      img.src = custom.imageUrl;
      img.alt = token;
      img.title = token;
      img.loading = 'lazy';
      span.appendChild(img);
    } else {
      span.textContent = token;
    }
    return span;
  }

  function renderTokenHtml(token) {
    const custom = getCustomEmoji(token);
    if (custom && custom.imageUrl) {
      return '<img class="custom-emoji react-custom-emoji" src="' + escHtml(custom.imageUrl) + '" alt="' + escHtml(token) + '" title="' + escHtml(token) + '" loading="lazy" />';
    }
    return escHtml(token);
  }

  function replaceCustomEmojisInEscaped(escapedText) {
    if (!customEmojiMap || customEmojiMap.size === 0) return escapedText;
    return String(escapedText || '').replace(/:([a-z0-9_]{2,24}):/g, (match, code) => {
      const hit = customEmojiMap.get(code);
      if (!hit || !hit.imageUrl) return match;
      return '<img class="custom-emoji" src="' + escHtml(hit.imageUrl) + '" alt=":' + code + ':" title=":' + code + ':" loading="lazy" />';
    });
  }

  // Kartta gösterilen "en çok verilen 2 tepki"
  const top2 = (counts) =>
    Object.entries(counts || {})
      .filter(([, n]) => n > 0)
      .map(([emoji, count]) => ({ emoji, count }))
      .sort((a, b) => b.count - a.count || EMOJIS.indexOf(a.emoji) - EMOJIS.indexOf(b.emoji))
      .slice(0, 2);

  function cloneSummary(s) {
    return {
      counts: { ...((s && s.counts) || {}) },
      mine: [...((s && s.mine) || [])],
    };
  }

  function applyOptimisticEmoji(summary, emoji) {
    const next = cloneSummary(summary);
    const idx = next.mine.indexOf(emoji);
    if (idx >= 0) {
      next.mine.splice(idx, 1);
      next.counts[emoji] = Math.max(0, (Number(next.counts[emoji]) || 1) - 1);
      if (next.counts[emoji] === 0) delete next.counts[emoji];
    } else {
      next.mine.push(emoji);
      next.counts[emoji] = (Number(next.counts[emoji]) || 0) + 1;
    }
    return next;
  }

  function onDoc(e) {
    if (pop && !pop.contains(e.target) && !e.target.closest('.react-open, #reactOpen')) close();
  }
  function onKey(e) {
    if (e.key === 'Escape') close();
  }
  function close() {
    if (pop) pop.remove();
    pop = null;
    document.removeEventListener('click', onDoc, true);
    document.removeEventListener('keydown', onKey);
  }

  async function open(anchor, itemId, { onSummary, initialSummary } = {}) {
    close();
    pop = document.createElement('div');
    pop.className = 'react-pop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Tepki seç');

    const tabs = document.createElement('div');
    tabs.className = 'react-pop-tabs';
    tabs.setAttribute('role', 'tablist');
    const tabStd = document.createElement('button');
    tabStd.type = 'button';
    tabStd.className = 'react-pop-tab active';
    tabStd.dataset.rtab = 'std';
    tabStd.textContent = 'Standart';
    const tabCustom = document.createElement('button');
    tabCustom.type = 'button';
    tabCustom.className = 'react-pop-tab';
    tabCustom.dataset.rtab = 'community';
    tabCustom.textContent = 'Topluluk Emojileri';
    tabs.append(tabStd, tabCustom);

    const grid = document.createElement('div');
    grid.className = 'react-pop-grid';
    EMOJIS.forEach((emoji) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'react-pick';
      b.dataset.emoji = emoji;
      b.setAttribute('aria-label', emoji + ' tepkisi ver');
      b.textContent = emoji;
      grid.appendChild(b);
    });

    const customWrap = document.createElement('div');
    customWrap.className = 'react-pop-custom';
    customWrap.hidden = true;
    const customGrid = document.createElement('div');
    customGrid.className = 'react-pop-grid react-pop-custom-grid';
    customWrap.appendChild(customGrid);

    pop.append(tabs, grid, customWrap);
    document.body.appendChild(pop);

    let r = anchor.getBoundingClientRect();
    if (!r || (r.width === 0 && r.height === 0)) {
      const fb = document.getElementById('memoryMoreBtn');
      r = fb ? fb.getBoundingClientRect() : { left: window.innerWidth / 2, top: window.innerHeight / 2, bottom: window.innerHeight / 2, width: 0, height: 0 };
    }
    const w = 264;
    const estH = 160;
    pop.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
    const prefTop = r.top > 180 ? r.top - 8 - estH : r.bottom + 8;
    pop.style.top = Math.max(8, Math.min(Math.max(8, window.innerHeight - estH - 8), prefTop)) + 'px';

    if (initialSummary) summaryCache.set(itemId, cloneSummary(initialSummary));
    const paintGrid = (s) => {
      const mine = new Set((s && s.mine) || []);
      pop.querySelectorAll('.react-pick').forEach((b) => b.classList.toggle('active', mine.has(b.dataset.emoji)));
    };
    const fillCustom = (list) => {
      customGrid.textContent = '';
      if (!list || list.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'react-pop-empty';
        empty.textContent = 'Henüz özel topluluk emojisi yok.';
        customGrid.appendChild(empty);
        return;
      }
      list.forEach((ce) => {
        const token = ':' + ce.shortcode + ':';
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'react-pick react-pick-custom';
        b.dataset.emoji = token;
        b.title = token;
        b.setAttribute('aria-label', token + ' tepkisi ver');
        const img = document.createElement('img');
        img.className = 'custom-emoji';
        img.src = ce.imageUrl;
        img.alt = token;
        img.loading = 'lazy';
        b.appendChild(img);
        customGrid.appendChild(b);
      });
      paintGrid(summaryCache.get(itemId));
    };

    tabs.addEventListener('click', (e) => {
      const t = e.target.closest('.react-pop-tab');
      if (!t) return;
      const isCustom = t.dataset.rtab === 'community';
      tabStd.classList.toggle('active', !isCustom);
      tabCustom.classList.toggle('active', isCustom);
      grid.hidden = isCustom;
      customWrap.hidden = !isCustom;
      if (isCustom) loadCustomEmojis().then(fillCustom);
    });

    if (summaryCache.has(itemId)) paintGrid(summaryCache.get(itemId));

    // Daha önce verdiğim tepkileri arka planda güncelle (önceden tıklanmadıysa)
    const fetchSeq = reqSeqMap.get(itemId) || 0;
    fetch('/api/memory/' + encodeURIComponent(itemId) + '/reactions')
      .then((res) => (res.ok ? res.json() : null))
      .then((s) => {
        if (!s || (reqSeqMap.get(itemId) || 0) !== fetchSeq) return;
        summaryCache.set(itemId, cloneSummary(s));
        if (pop) paintGrid(s);
      })
      .catch(() => {});

    loadCustomEmojis().then((list) => {
      if (pop && !customWrap.hidden) fillCustom(list);
    });

    pop.addEventListener('click', async (e) => {
      const b = e.target.closest('.react-pick');
      if (!b) return;
      const emoji = b.dataset.emoji;
      const prev = cloneSummary(summaryCache.get(itemId));
      const optimistic = applyOptimisticEmoji(prev, emoji);
      const mySeq = (reqSeqMap.get(itemId) || 0) + 1;
      reqSeqMap.set(itemId, mySeq);

      // 0 ms iyimser güncelleme
      summaryCache.set(itemId, optimistic);
      paintGrid(optimistic);
      if (onSummary) onSummary(optimistic);
      close();

      try {
        const res = await fetch('/api/memory/' + encodeURIComponent(itemId) + '/react', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ emoji }),
        });
        if ((reqSeqMap.get(itemId) || 0) !== mySeq) return;
        if (res.status === 401) {
          summaryCache.set(itemId, prev);
          if (onSummary) onSummary(prev);
          if (window.openAuthModal) window.openAuthModal('login');
          else location.href = '/login?next=' + encodeURIComponent(location.pathname);
          return;
        }
        const d = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(d.error || 'Tepki gönderilemedi.');
        summaryCache.set(itemId, cloneSummary(d.summary));
        if (onSummary) onSummary(d.summary);
      } catch (err) {
        if ((reqSeqMap.get(itemId) || 0) !== mySeq) return;
        summaryCache.set(itemId, prev);
        if (onSummary) onSummary(prev);
        if (window.showToast) window.showToast(err.message || 'Tepki gönderilemedi.', 'err');
      }
    });
    setTimeout(() => {
      document.addEventListener('click', onDoc, true);
      document.addEventListener('keydown', onKey);
    }, 0);
  }

  window.CroshyReact = {
    open,
    close,
    EMOJIS,
    top2,
    loadCustomEmojis,
    getCustomEmoji,
    renderTokenEl,
    renderTokenHtml,
    replaceCustomEmojisInEscaped,
    setCache: (id, s) => summaryCache.set(id, cloneSummary(s)),
  };
})();
