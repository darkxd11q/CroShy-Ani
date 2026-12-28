// Masaüstünde /u/... kullanıcı linkleri üzerine 350ms gelindiğinde Profil Stüdyosu uyumlu mini profil kartı açar.
(function () {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const canHover = typeof window.matchMedia === 'function' && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (!canHover) return;

  const CACHE_TTL = 2 * 60 * 1000;
  const cache = new Map(); // lowerUsername -> { at, data }
  let card = null;
  let openTimer = null;
  let closeTimer = null;
  let activeLink = null;
  let activeUser = '';
  let reqSeq = 0;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function safeUrl(u) {
    return typeof u === 'string' && /^(?:https?:\/\/|\/(?!\/))/.test(u) ? u : '';
  }
  function avatarThumb(u) {
    const s = safeUrl(u);
    if (!s) return '';
    const m = '/upload/';
    const i = s.indexOf(m);
    if (i >= 0 && /\/image\/upload\//.test(s) && !/\.gif($|\?)/i.test(s)) {
      return s.slice(0, i + m.length) + 'w_120,h_120,c_fill,g_face,f_auto,q_auto/' + s.slice(i + m.length);
    }
    return s;
  }

  function extractUsername(a) {
    if (!a || !a.getAttribute) return '';
    const href = a.getAttribute('href') || '';
    const m = href.match(/^\/u\/([^/?#]+)/);
    if (!m) return '';
    try { return decodeURIComponent(m[1]); } catch { return ''; }
  }

  function ensureCard() {
    if (card) return card;
    card = document.createElement('div');
    card.id = 'croshyHoverCard';
    card.className = 'hover-card';
    card.hidden = true;
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', 'Kullanıcı özeti');
    card.addEventListener('mouseenter', () => {
      if (closeTimer) clearTimeout(closeTimer);
    });
    card.addEventListener('mouseleave', scheduleClose);
    document.body.appendChild(card);
    return card;
  }

  function place(anchor) {
    const el = ensureCard();
    const r = anchor.getBoundingClientRect();
    const w = 290;
    const h = el.offsetHeight || 210;
    let left = r.left + r.width / 2 - w / 2;
    left = Math.max(10, Math.min(window.innerWidth - w - 10, left));
    let top = r.bottom + 8;
    if (top + h > window.innerHeight - 10 && r.top > h + 16) {
      top = r.top - h - 8;
    }
    top = Math.max(10, Math.min(window.innerHeight - h - 10, top));
    el.style.left = left + 'px';
    el.style.top = top + 'px';
  }

  function renderCard(d) {
    const el = ensureCard();
    const pc = d.profileCustomization || {};
    const bannerStyle = pc.bannerColor
      ? 'background:' + esc(pc.bannerColor) + ';'
      : (pc.themePrimary || pc.themeAccent)
        ? 'background:linear-gradient(125deg,' + esc(pc.themePrimary || '#18142c') + ',' + esc(pc.themeAccent || '#7c3aed') + ');'
        : '';
    const cardVars = (pc.themePrimary ? '--pc-primary:' + esc(pc.themePrimary) + ';' : '') + (pc.themeAccent ? '--pc-accent:' + esc(pc.themeAccent) + ';' : '');
    const av = avatarThumb(d.avatarUrl);
    const display = esc(d.displayName || d.username);
    const handle = '@' + esc(d.username);
    const effStatus = pc.statusText || d.statusLabel || '';
    const deco = esc(pc.avatarDecoration || 'none');
    const nameplate = esc(pc.nameplate || 'none');
    const bZoom = Math.max(100, Math.min(250, Math.round(Number(pc.bannerZoom) || 100)));
    const bPosX = Math.max(0, Math.min(100, Math.round(pc.bannerPosX == null || pc.bannerPosX === '' ? 50 : Number(pc.bannerPosX))));
    const bPosY = Math.max(0, Math.min(100, Math.round(pc.bannerPosY == null || pc.bannerPosY === '' ? 50 : Number(pc.bannerPosY))));
    const bannerImgStyle = 'object-position:' + bPosX + '% ' + bPosY + '%;transform:scale(' + Number((bZoom / 100).toFixed(3)) + ');transform-origin:' + bPosX + '% ' + bPosY + '%;';

    el.setAttribute('style', (el.style.left ? `left:${el.style.left};top:${el.style.top};` : '') + cardVars);
    el.innerHTML =
      '<div class="hc-banner" style="' + bannerStyle + '">' +
      (safeUrl(pc.bannerUrl) ? '<img src="' + esc(pc.bannerUrl) + '" alt="" style="' + bannerImgStyle + '" />' : '') +
      '</div>' +
      '<div class="hc-body">' +
      '<div class="hc-top">' +
      '<span class="hc-avatar-wrap" data-deco="' + deco + '">' +
      (av ? '<img class="hc-avatar" src="' + esc(av) + '" alt="" />' : '<span class="hc-avatar hc-avatar-fb">' + esc((d.username || '?').charAt(0).toUpperCase()) + '</span>') +
      '</span>' +
      (!d.isOwn && !d.isBlocked
        ? '<button type="button" class="btn small ' + (d.following ? '' : 'primary') + ' hc-follow-btn" data-follow-user="' + esc(d.username) + '">' + (d.following ? 'Takip Ediliyor' : 'Takip Et') + '</button>'
        : '') +
      '</div>' +
      '<a href="/u/' + encodeURIComponent(d.username) + '" class="hc-name-plate" data-nameplate="' + nameplate + '">' +
      '<strong>' + display + '</strong>' +
      '<small>' + handle + '</small>' +
      '</a>' +
      (effStatus ? '<div class="hc-status">' + esc(effStatus) + '</div>' : '') +
      (d.bio ? '<p class="hc-bio">' + esc(d.bio) + '</p>' : '') +
      '<div class="hc-stats"><span><strong>' + (d.memoryCount || 0) + '</strong> anı</span><span><strong class="hc-followers">' + (d.followersCount || 0) + '</strong> takipçi</span></div>' +
      '</div>';

    const fBtn = el.querySelector('.hc-follow-btn');
    if (fBtn) {
      let busy = false;
      fBtn.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (busy) return;
        busy = true;
        const prev = !!d.following;
        const prevCount = Number(d.followersCount || 0);
        const next = !prev;
        d.following = next;
        d.followersCount = Math.max(0, prevCount + (next ? 1 : -1));
        fBtn.textContent = next ? 'Takip Ediliyor' : 'Takip Et';
        fBtn.classList.toggle('primary', !next);
        const fc = el.querySelector('.hc-followers');
        if (fc) fc.textContent = String(d.followersCount);
        try {
          const res = await fetch('/api/users/' + encodeURIComponent(d.username) + '/follow', { method: 'POST' });
          if (res.status === 401) {
            throw Object.assign(new Error('login'), { loginRequired: true });
          }
          const rd = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(rd.error || 'İşlem başarısız.');
          d.following = !!rd.following;
          d.followersCount = Number(rd.followersCount != null ? rd.followersCount : d.followersCount);
          cache.set(d.username.toLowerCase(), { at: Date.now(), data: d });
          fBtn.textContent = d.following ? 'Takip Ediliyor' : 'Takip Et';
          fBtn.classList.toggle('primary', !d.following);
          if (fc) fc.textContent = String(d.followersCount);
        } catch (err) {
          d.following = prev;
          d.followersCount = prevCount;
          fBtn.textContent = prev ? 'Takip Ediliyor' : 'Takip Et';
          fBtn.classList.toggle('primary', !prev);
          if (fc) fc.textContent = String(prevCount);
          if (err && err.loginRequired) {
            if (window.openAuthModal) window.openAuthModal('login');
          } else if (window.showToast) {
            window.showToast(err.message || 'Takip güncellenemedi.', 'err');
          }
        }
        busy = false;
      });
    }
  }

  async function openFor(anchor, username) {
    activeLink = anchor;
    activeUser = username.toLowerCase();
    const el = ensureCard();
    const hit = cache.get(activeUser);
    if (hit && Date.now() - hit.at < CACHE_TTL) {
      renderCard(hit.data);
      el.hidden = false;
      place(anchor);
      return;
    }
    const seq = ++reqSeq;
    el.innerHTML = '<div class="hc-loading">Yükleniyor…</div>';
    el.hidden = false;
    place(anchor);
    try {
      const res = await fetch('/api/users/' + encodeURIComponent(username) + '/card', { credentials: 'same-origin' });
      if (!res.ok) {
        if (seq === reqSeq) hideNow();
        return;
      }
      const data = await res.json();
      cache.set(activeUser, { at: Date.now(), data });
      if (seq === reqSeq && activeLink === anchor) {
        renderCard(data);
        place(anchor);
      }
    } catch {
      if (seq === reqSeq) hideNow();
    }
  }

  function hideNow() {
    if (card) card.hidden = true;
    activeLink = null;
    activeUser = '';
  }

  function scheduleClose() {
    if (openTimer) clearTimeout(openTimer);
    if (closeTimer) clearTimeout(closeTimer);
    closeTimer = setTimeout(hideNow, 200);
  }

  document.addEventListener('mouseover', (e) => {
    const a = e.target && e.target.closest ? e.target.closest('a[href^="/u/"]') : null;
    if (!a || (card && card.contains(a))) return;
    const uname = extractUsername(a);
    if (!uname) return;
    if (closeTimer) clearTimeout(closeTimer);
    if (activeLink === a && card && !card.hidden) return;
    if (openTimer) clearTimeout(openTimer);
    openTimer = setTimeout(() => openFor(a, uname), 350);
  });

  document.addEventListener('mouseout', (e) => {
    const a = e.target && e.target.closest ? e.target.closest('a[href^="/u/"]') : null;
    if (!a) return;
    const to = e.relatedTarget;
    if (to && (a.contains(to) || (card && card.contains(to)))) return;
    scheduleClose();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && card && !card.hidden) hideNow();
  });
})();
