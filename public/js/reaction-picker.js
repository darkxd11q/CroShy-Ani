// Emoji tepki seçici: iyimser güncelleme (0 ms), son-istek koruması ve rollback.
(function () {
  // Sunucudaki social.EMOJIS ile AYNI sırada olmalı (testle doğrulanır)
  const EMOJIS = ['😂', '😮', '😢', '🔥', '👏', '🎉', '😍', '🥹', '😡', '🤯', '💀', '👀', '🙌', '💯', '🤝', '🥳'];
  let pop = null;
  const summaryCache = new Map();
  const reqSeqMap = new Map();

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
    pop.appendChild(grid);
    document.body.appendChild(pop);

    let r = anchor.getBoundingClientRect();
    if (!r || (r.width === 0 && r.height === 0)) {
      const fb = document.getElementById('memoryMoreBtn');
      r = fb ? fb.getBoundingClientRect() : { left: window.innerWidth / 2, top: window.innerHeight / 2, bottom: window.innerHeight / 2, width: 0, height: 0 };
    }
    const w = 252;
    const estH = 118;
    pop.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
    const prefTop = r.top > 150 ? r.top - 8 - estH : r.bottom + 8;
    pop.style.top = Math.max(8, Math.min(Math.max(8, window.innerHeight - estH - 8), prefTop)) + 'px';

    if (initialSummary) summaryCache.set(itemId, cloneSummary(initialSummary));
    const paintGrid = (s) => {
      const mine = new Set((s && s.mine) || []);
      grid.querySelectorAll('.react-pick').forEach((b) => b.classList.toggle('active', mine.has(b.dataset.emoji)));
    };
    if (summaryCache.has(itemId)) paintGrid(summaryCache.get(itemId));

    // Daha önce verdiğim tepkileri arka planda güncelle (önceden tıklanmadıysa)
    const fetchSeq = reqSeqMap.get(itemId) || 0;
    fetch('/api/memory/' + encodeURIComponent(itemId) + '/reactions')
      .then((res) => (res.ok ? res.json() : null))
      .then((s) => {
        if (!s || (reqSeqMap.get(itemId) || 0) !== fetchSeq) return;
        summaryCache.set(itemId, cloneSummary(s));
        paintGrid(s);
      })
      .catch(() => {});

    grid.addEventListener('click', async (e) => {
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

  window.CroshyReact = { open, close, EMOJIS, top2, setCache: (id, s) => summaryCache.set(id, cloneSummary(s)) };
})();
