// Topluluk liderlik tablosu (/liderler): dönem & kategori geçişi, podyum ve "Senin sıran" kartı.
(function () {
  const podiumEl = document.getElementById('lbPodium');
  const listEl = document.getElementById('lbList');
  const emptyEl = document.getElementById('lbEmpty');
  const myRankEl = document.getElementById('lbMyRank');
  const periodBox = document.getElementById('lbPeriods');
  const tabBox = document.getElementById('lbTabs');
  if (!podiumEl || !listEl) return;

  const initParams = new URLSearchParams(location.search);
  const initPeriod = initParams.get('period');
  const initMetric = initParams.get('metric') || initParams.get('cat');
  let period = ['week', 'month', 'all'].includes(initPeriod) ? initPeriod : 'week';
  let cat = ['active', 'liked'].includes(initMetric) ? initMetric : 'active';
  let cache = {};
  let reqSeq = 0;

  function syncUrl() {
    try {
      const p = new URLSearchParams();
      p.set('period', period);
      p.set('metric', cat);
      history.replaceState(null, '', location.pathname + '?' + p.toString());
    } catch {}
  }
  function syncActiveControls() {
    if (periodBox) {
      periodBox.querySelectorAll('[data-period]').forEach((btn) => {
        const on = btn.dataset.period === period;
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
    if (tabBox) {
      tabBox.querySelectorAll('[data-cat]').forEach((btn) => {
        const on = btn.dataset.cat === cat;
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-selected', on ? 'true' : 'false');
      });
    }
  }

  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  const MEDALS = ['🥇', '🥈', '🥉'];

  function avatarNode(u, cls) {
    if (u.avatarUrl) {
      const img = el('img', cls);
      img.src = u.avatarUrl;
      img.alt = '';
      img.loading = 'lazy';
      return img;
    }
    return el('span', cls + ' fallback', (u.username || '?').charAt(0).toUpperCase());
  }

  function renderMyRank(myRank) {
    if (!myRankEl) return;
    if (!myRank) {
      myRankEl.hidden = true;
      return;
    }
    const rank = cat === 'liked' ? myRank.likedRank : myRank.activeRank;
    if (!rank) {
      myRankEl.hidden = true;
      return;
    }
    myRankEl.hidden = false;
    myRankEl.textContent = '';
    const metric = cat === 'liked' ? `${myRank.likes} beğeni` : `${myRank.count} anı`;
    myRankEl.append(
      el('span', 'lb-my-badge', `⭐ Senin sıran: #${rank} / ${myRank.totalRanked}`),
      el('span', 'lb-my-stat', `${metric} (${myRank.count} anı · ❤️ ${myRank.likes})`)
    );
  }

  function paint(data) {
    const arr = cat === 'liked' ? data.topLiked || [] : data.topActive || [];
    renderMyRank(data.myRank);
    podiumEl.textContent = '';
    listEl.textContent = '';

    if (arr.length === 0) {
      emptyEl.hidden = false;
      return;
    }
    emptyEl.hidden = true;

    // İlk 3: Podyum (2., 1., 3. görsel sırasıyla)
    const top3 = arr.slice(0, 3);
    const visualOrder = top3.length === 3 ? [top3[1], top3[0], top3[2]] : top3;
    visualOrder.forEach((u) => {
      const card = el('a', 'lb-podium-card rank-' + u.rank);
      card.href = '/u/' + encodeURIComponent(u.username);
      card.appendChild(el('div', 'lb-medal', MEDALS[u.rank - 1] || '#' + u.rank));
      card.appendChild(avatarNode(u, 'lb-podium-avatar'));
      const name = el('div', 'lb-podium-name');
      name.innerHTML = u.nameHtml;
      const stat = el('div', 'lb-podium-stat', cat === 'liked' ? `❤️ ${u.likes} beğeni` : `📸 ${u.count} anı`);
      const sub = el('div', 'lb-podium-sub', cat === 'liked' ? `${u.count} anı` : `❤️ ${u.likes}`);
      card.append(name, stat, sub);
      podiumEl.appendChild(card);
    });

    // 4. ve sonrası: Sıralı liste
    arr.slice(3).forEach((u) => {
      const li = el('li', 'lb-row');
      const a = el('a', 'lb-row-link');
      a.href = '/u/' + encodeURIComponent(u.username);
      const rank = el('span', 'lb-rank', '#' + u.rank);
      const av = avatarNode(u, 'lb-row-avatar');
      const name = el('span', 'lb-row-name');
      name.innerHTML = u.nameHtml;
      const metrics = el('span', 'lb-row-metrics');
      metrics.textContent = cat === 'liked' ? `❤️ ${u.likes} · 📸 ${u.count}` : `📸 ${u.count} · ❤️ ${u.likes}`;
      a.append(rank, av, name, metrics);
      li.appendChild(a);
      listEl.appendChild(li);
    });
  }

  async function load() {
    if (cache[period]) {
      paint(cache[period]);
      return;
    }
    const my = ++reqSeq;
    podiumEl.textContent = '';
    listEl.textContent = '';
    emptyEl.hidden = false;
    emptyEl.textContent = 'Sıralama yükleniyor…';
    try {
      const res = await fetch('/api/leaderboard?period=' + encodeURIComponent(period));
      const d = await res.json();
      if (my !== reqSeq) return;
      if (!res.ok) throw new Error(d.error || 'Sıralama yüklenemedi.');
      cache[period] = d;
      emptyEl.textContent = 'Bu dönem için henüz sıralama oluşmadı.';
      paint(d);
    } catch (err) {
      if (my !== reqSeq) return;
      emptyEl.hidden = false;
      emptyEl.textContent = err.message || 'Sıralama yüklenemedi.';
    }
  }

  if (periodBox) {
    periodBox.addEventListener('click', (e) => {
      const b = e.target.closest('[data-period]');
      if (!b || b.dataset.period === period) return;
      period = b.dataset.period;
      syncActiveControls();
      syncUrl();
      load();
    });
  }

  if (tabBox) {
    tabBox.addEventListener('click', (e) => {
      const b = e.target.closest('[data-cat]');
      if (!b || b.dataset.cat === cat) return;
      cat = b.dataset.cat;
      syncActiveControls();
      syncUrl();
      if (cache[period]) paint(cache[period]);
    });
  }

  syncActiveControls();
  load();
})();
