// Her sayfanın sağ üstünde AYNI menüyü kurar:
//  misafir  : Giriş Yap (pencere) + Anı Ekle
//  üye      : Anı Ekle · Kod · Profil (isim) · Çıkış
//  admin    : Admin Paneli · Çıkış
// Giriş penceresi, /login ve /register sayfalarıyla AYNI karttır (sunucudan gelir).
// Oturum durumu: sayfadaki tüm betikler AYNI isteği paylaşır (paralel istek yarışı olmasın).
window.getSessionStatus =
  window.getSessionStatus ||
  function () {
    if (!window.__sessionStatusP) window.__sessionStatusP = fetch('/api/session-status').then((r) => r.json());
    return window.__sessionStatusP;
  };

(function () {
  const nav = document.querySelector('.site-nav');
  if (!nav) return;

  const social = nav.querySelector('.social-dropdown');
  const greeting = nav.querySelector('#userGreeting'); // yükleme sayfasının karşılama metni
  let moreNav = nav.querySelector('#navMoreDropdown');
  Array.from(nav.children).forEach((ch) => {
    if (ch !== social && ch !== greeting && ch !== moreNav) ch.remove();
  });

  function isDataSaverOn() {
    try { return localStorage.getItem('croshy_data_saver') === '1'; } catch { return false; }
  }
  function miniAvatarUrl(url) {
    if (!url || typeof url !== 'string') return '';
    if (!/^https?:\/\/|^\/(?!\/)/.test(url)) return '';
    const m = '/upload/';
    const i = url.indexOf(m);
    if (i >= 0 && /\/image\/upload\//.test(url) && !/\.gif($|\?)/i.test(url)) {
      return url.slice(0, i + m.length) + 'w_64,h_64,c_fill,g_face,f_auto,q_auto/' + url.slice(i + m.length);
    }
    return url;
  }

  function ensureMoreDropdown() {
    if (!moreNav) {
      moreNav = document.createElement('div');
      moreNav.className = 'social-dropdown nav-more-dropdown';
      moreNav.id = 'navMoreDropdown';
      moreNav.innerHTML =
        '<button type="button" class="btn nav-more-trigger" aria-label="Diğer sayfalar" aria-haspopup="menu" aria-expanded="false">' +
        '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">' +
        '<circle cx="5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="19" cy="12" r="1.4" fill="currentColor"/>' +
        '</svg></button>' +
        '<div class="social-menu nav-more-menu" role="menu">' +
        '<a href="/random" class="social-menu-item" role="menuitem">' +
        (window.CroshyIcons ? window.CroshyIcons.svg('shuffle', 15) : '') +
        ' Rastgele Anı</a>' +
        '<a href="/leaderboard" class="social-menu-item" role="menuitem">' +
        (window.CroshyIcons ? window.CroshyIcons.svg('trophy', 15) : '') +
        ' Liderler</a>' +
        '</div>';
      nav.appendChild(moreNav);
    }
    const trigger = moreNav.querySelector('.nav-more-trigger');
    if (trigger && !trigger.dataset.bound) {
      trigger.dataset.bound = '1';
      const closeMore = () => {
        moreNav.classList.remove('open');
        trigger.setAttribute('aria-expanded', 'false');
      };
      trigger.addEventListener('click', (e) => {
        e.stopPropagation();
        const open = !moreNav.classList.contains('open');
        moreNav.classList.toggle('open', open);
        trigger.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
      document.addEventListener('click', (e) => {
        if (!moreNav.contains(e.target)) closeMore();
      });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && moreNav.classList.contains('open')) {
          closeMore();
          trigger.focus();
        }
      });
    }
  }
  ensureMoreDropdown();

  const cluster = document.createElement('span');
  cluster.className = 'nav-cluster';
  nav.appendChild(cluster);

  window
    .getSessionStatus()
    .then(render)
    .catch(() => render({ loggedIn: false }));

  function link(href, cls, text) {
    const a = document.createElement('a');
    a.href = href;
    a.className = cls;
    a.textContent = text;
    return a;
  }
  function logoutForm(action) {
    const f = document.createElement('form');
    f.method = 'POST';
    f.action = action;
    f.className = 'nav-logout';
    const b = document.createElement('button');
    b.type = 'submit';
    b.className = 'btn small';
    b.textContent = 'Çıkış';
    f.appendChild(b);
    return f;
  }

  const navIco = (name, size) => (window.CroshyIcons ? window.CroshyIcons.svg(name, size || 16) : '');
  const navIconNode = (name, size) => {
    const s = document.createElement('span');
    s.className = 'nav-ico';
    s.setAttribute('aria-hidden', 'true');
    if (window.CroshyIcons) s.innerHTML = window.CroshyIcons.svg(name, size || 15);
    return s;
  };

  // Hesap menüsü: Profilim / Genel profilim / Kod / Çıkış tek bir tuşun arkasında
  function accountMenu(name, s) {
    const root = document.createElement('div');
    root.className = 'nav-menu';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn nav-menu-btn';
    btn.setAttribute('aria-haspopup', 'menu');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-label', 'Hesap menüsü: ' + name);
    const dot = document.createElement('span');
    dot.className = 'nav-user-dot';
    const av = s && !isDataSaverOn() ? miniAvatarUrl(s.avatarUrl) : '';
    if (av) {
      const img = document.createElement('img');
      img.className = 'nav-user-avatar';
      img.src = av;
      img.alt = '';
      img.addEventListener('error', () => {
        dot.textContent = (name || '?').charAt(0).toUpperCase();
      }, { once: true });
      dot.appendChild(img);
    } else {
      dot.textContent = (name || '?').charAt(0).toUpperCase();
    }
    const label = document.createElement('span');
    label.className = 'nav-user-name';
    label.textContent = name;
    const caret = document.createElement('span');
    caret.className = 'caret';
    caret.textContent = '▾';
    btn.append(dot, label, caret);

    const panel = document.createElement('div');
    panel.className = 'nav-menu-panel';
    panel.hidden = true;
    panel.setAttribute('role', 'menu');

    const item = (href, iconName, text) => {
      const a = document.createElement('a');
      a.href = href;
      a.className = 'nav-menu-item';
      a.setAttribute('role', 'menuitem');
      if (iconName && window.CroshyIcons) a.appendChild(navIconNode(iconName, 15));
      a.appendChild(document.createTextNode(text));
      return a;
    };
    const sep = () => {
      const d = document.createElement('div');
      d.className = 'nav-menu-sep';
      d.setAttribute('role', 'separator');
      return d;
    };
    const logout = document.createElement('form');
    logout.method = 'POST';
    logout.action = '/logout';
    const lo = document.createElement('button');
    lo.type = 'submit';
    lo.className = 'nav-menu-item';
    lo.setAttribute('role', 'menuitem');
    if (window.CroshyIcons) lo.appendChild(navIconNode('logout', 15));
    lo.appendChild(document.createTextNode('Çıkış yap'));
    logout.appendChild(lo);

    // Bağlı bir yönetici hesabı varsa: şifresiz "Admin paneline geç" (2FA açıksa kod sorulur)
    const extra = [];
    if (s && s.canSwitch === 'admin') {
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.className = 'nav-menu-item';
      sw.setAttribute('role', 'menuitem');
      if (window.CroshyIcons) sw.appendChild(navIconNode('shield', 15));
      sw.appendChild(document.createTextNode('Admin paneline geç'));
      sw.addEventListener('click', async () => {
        sw.disabled = true;
        let body = { to: 'admin' };
        try {
          for (let attempt = 0; attempt < 3; attempt++) {
            const res = await fetch('/api/identity/switch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
            const d = await res.json().catch(() => ({}));
            if (res.ok) return goTo(d.redirect || '/admin');
            if (d.needTotp) {
              const code = prompt(d.error || 'Doğrulama kodu (2 adımlı doğrulama):');
              if (!code) break;
              body = { to: 'admin', totp: code };
              continue;
            }
            if (window.showToast) window.showToast(d.error || 'Geçiş yapılamadı.', 'err');
            break;
          }
        } catch {}
        sw.disabled = false;
      });
      extra.push(sw);
    }
    panel.append(
      item('/profile', 'user', 'Profilim'),
      item('/koleksiyonlar', 'bookmark', 'Kaydettiklerim'),
      item('/u/' + encodeURIComponent(name), 'externalLink', 'Herkese açık profilim'),
      item('/redeem', 'ticket', 'Kod kullan'),
      item('/yilim', 'gift', 'Yıl özetim'),
      ...extra,
      sep(),
      logout
    );
    root.append(btn, panel);

    const items = () => [...panel.querySelectorAll('[role="menuitem"]')];
    function close(focusBtn) {
      if (panel.hidden) return;
      panel.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
      document.removeEventListener('click', onDoc, true);
      document.removeEventListener('keydown', onKey);
      if (focusBtn) btn.focus();
    }
    function onDoc(e) {
      if (!root.contains(e.target)) close(false);
    }
    function onKey(e) {
      if (e.key === 'Escape') return close(true);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const list = items();
        const i = list.indexOf(document.activeElement);
        const next = e.key === 'ArrowDown' ? (i + 1) % list.length : (i - 1 + list.length) % list.length;
        list[next].focus();
      }
    }
    function open() {
      panel.hidden = false;
      btn.setAttribute('aria-expanded', 'true');
      document.addEventListener('click', onDoc, true);
      document.addEventListener('keydown', onKey);
    }
    btn.addEventListener('click', () => (panel.hidden ? open() : close(false)));
    return root;
  }

  const goTo = (u) => (window.CROSHY_NAVIGATE ? window.CROSHY_NAVIGATE(u) : (location.href = u));

  // Yönetici oturumunda: şifresiz "Normal hesabıma geç"
  function switchToUserButton() {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn';
    if (window.CroshyIcons) b.appendChild(navIconNode('user', 15));
    b.appendChild(document.createTextNode('Normal hesabım'));
    b.addEventListener('click', async () => {
      b.disabled = true;
      try {
        const res = await fetch('/api/identity/switch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ to: 'user' }) });
        const d = await res.json().catch(() => ({}));
        if (res.ok) return goTo(d.redirect || '/');
        if (window.showToast) window.showToast(d.error || 'Geçiş yapılamadı.', 'err');
      } catch {}
      b.disabled = false;
    });
    return b;
  }

  function addButton() {
    const a = document.createElement('a');
    a.href = '/upload';
    a.className = 'btn primary nav-add';
    const plus = document.createElement('span');
    plus.className = 'nav-add-plus';
    plus.textContent = '＋';
    const text = document.createElement('span');
    text.className = 'nav-add-label';
    text.textContent = 'Anı Ekle';
    a.append(plus, text);
    return a;
  }

  let bellCtl = null;
  let mobileNotifBadge = null;
  let currentSession = { loggedIn: false };

  function syncAllBadges(n) {
    const num = Number(n) || 0;
    const label = num > 99 ? '99+' : String(num);
    if (bellCtl && bellCtl.badge) {
      bellCtl.badge.hidden = !num;
      bellCtl.badge.textContent = label;
    }
    if (mobileNotifBadge) {
      mobileNotifBadge.hidden = !num;
      mobileNotifBadge.textContent = label;
    }
  }

  function buildMobileBottomNav(s) {
    const old = document.getElementById('mobileBottomNav');
    if (old) old.remove();
    // Admin sayfasında mobil alt bar gereksiz
    if (location.pathname.startsWith('/admin')) return;

    const bar = document.createElement('nav');
    bar.id = 'mobileBottomNav';
    bar.className = 'mobile-bottom-nav';
    bar.setAttribute('aria-label', 'Mobil gezinme');

    const p = location.pathname;
    const mkLink = (href, iconName, fallback, label, active) => {
      const a = document.createElement('a');
      a.href = href;
      a.className = 'mbn-item' + (active ? ' active' : '');
      if (active) a.setAttribute('aria-current', 'page');
      const ic = document.createElement('span');
      ic.className = 'mbn-icon';
      ic.setAttribute('aria-hidden', 'true');
      if (window.CroshyIcons) ic.innerHTML = navIco(iconName, 20);
      else ic.textContent = fallback;
      const lb = document.createElement('span');
      lb.className = 'mbn-label';
      lb.textContent = label;
      a.append(ic, lb);
      return a;
    };

    const home = mkLink('/', 'home', 'Ana', 'Ana Sayfa', p === '/');
    const search = mkLink('/search', 'search', 'Ara', 'Ara', p === '/search' || p === '/ara');
    const upload = mkLink('/upload', 'plus', '+', 'Anı Ekle', p === '/upload');
    upload.classList.add('mbn-add');

    const notifBtn = document.createElement('button');
    notifBtn.type = 'button';
    notifBtn.className = 'mbn-item mbn-notif';
    notifBtn.setAttribute('aria-label', 'Bildirimler');
    notifBtn.setAttribute('aria-haspopup', 'dialog');
    const nic = document.createElement('span');
    nic.className = 'mbn-icon';
    nic.setAttribute('aria-hidden', 'true');
    if (window.CroshyIcons) nic.innerHTML = navIco('bell', 20);
    else nic.textContent = '•';
    const nbadge = document.createElement('span');
    nbadge.className = 'mbn-badge';
    nbadge.hidden = true;
    mobileNotifBadge = nbadge;
    const nlb = document.createElement('span');
    nlb.className = 'mbn-label';
    nlb.textContent = 'Bildirimler';
    notifBtn.append(nic, nbadge, nlb);
    notifBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!currentSession.loggedIn || currentSession.isAdmin) {
        openAuthModal('login');
        return;
      }
      if (bellCtl) bellCtl.toggle(notifBtn);
    });

    const profileHref = s && s.loggedIn && s.isAdmin ? '/admin' : '/profile';
    const profile = mkLink(profileHref, 'user', 'Ben', 'Profil', p === '/profile' || p.startsWith('/u/'));

    bar.append(home, search, upload, notifBtn, profile);
    document.body.appendChild(bar);
    if (bellCtl && bellCtl.unreadCount) syncAllBadges(bellCtl.unreadCount);
  }

  function render(s) {
    currentSession = s || { loggedIn: false };
    cluster.textContent = '';
    bellCtl = null;
    if (s.loggedIn && s.isAdmin) {
      const admLink = link('/admin', 'btn primary', 'Admin Paneli');
      if (window.CroshyIcons) admLink.prepend(navIconNode('shield', 15));
      cluster.append(admLink, ...(s.canSwitch === 'user' ? [switchToUserButton()] : []), logoutForm('/admin/logout'));
    } else if (s.loggedIn) {
      cluster.append(buildBell(), addButton(), accountMenu(s.username, s));
    } else {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn';
      b.textContent = 'Giriş Yap';
      // Önce sessizce dene: "beni hatırla" 3 ay içinde geçerliyse doğrudan hesaba girer, değilse pencere açılır
      b.addEventListener('click', async () => {
        if (b.disabled) return;
        const old = b.textContent;
        b.disabled = true;
        b.textContent = 'Kontrol ediliyor…';
        try {
          const r = await fetch('/api/quick-login', { method: 'POST' }).then((x) => x.json());
          if (r && r.ok) {
            location.reload();
            return;
          }
        } catch {}
        b.disabled = false;
        b.textContent = old;
        openAuthModal('login');
      });
      cluster.append(b, addButton());
      if (location.hash === '#giris') openAuthModal('login');
    }
    buildMobileBottomNav(currentSession);
  }

  async function openAuthModal(tab) {
    if (document.getElementById('authModal')) return;
    const overlay = document.createElement('div');
    overlay.className = 'auth-modal';
    overlay.id = 'authModal';
    document.body.appendChild(overlay);

    try {
      const html = await fetch('/auth-card?tab=' + encodeURIComponent(tab || 'login') + '&next=' + encodeURIComponent(location.pathname === '/login' ? '/' : location.pathname)).then((r) => r.text());
      overlay.innerHTML = html;
    } catch {
      overlay.remove();
      location.href = '/login';
      return;
    }

    const card = overlay.querySelector('.auth-card');
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'auth-close';
    closeBtn.setAttribute('aria-label', 'Kapat');
    closeBtn.textContent = '✕';
    card.appendChild(closeBtn);

    const onKey = (e) => {
      if (e.key === 'Escape') close();
    };
    function close() {
      overlay.classList.remove('open');
      setTimeout(() => overlay.remove(), 250);
      document.removeEventListener('keydown', onKey);
    }
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) close();
    });
    closeBtn.addEventListener('click', close);
    document.addEventListener('keydown', onKey);

    // sekme geçişleri (sayfadaki kartla aynı davranış)
    card.querySelectorAll('.auth-tabs button').forEach((b) => b.addEventListener('click', () => (card.dataset.tab = b.dataset.tab)));
    card.querySelectorAll('[data-go]').forEach((a) =>
      a.addEventListener('click', (e) => {
        e.preventDefault();
        card.dataset.tab = a.dataset.go;
      })
    );
    if (!window.__croshyPasskeyReady && !document.querySelector('script[src*="/js/passkey.js"]')) {
      const s = document.createElement('script');
      s.src = '/js/passkey.js';
      s.defer = true;
      document.head.appendChild(s);
    }
    requestAnimationFrame(() => overlay.classList.add('open'));
  }
  // ---------- Bildirim çanı ----------
  function timeAgo(ms) {
    const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
    if (s < 60) return 'az önce';
    if (s < 3600) return Math.floor(s / 60) + ' dk önce';
    if (s < 86400) return Math.floor(s / 3600) + ' saat önce';
    return Math.floor(s / 86400) + ' gün önce';
  }

  function buildBell() {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn bell-btn';
    btn.setAttribute('aria-label', 'Bildirimler');
    btn.setAttribute('aria-haspopup', 'dialog');
    if (window.CroshyIcons) btn.appendChild(navIconNode('bell', 17));
    const srBell = document.createElement('span');
    srBell.className = window.CroshyIcons ? 'sr-only' : '';
    srBell.textContent = '🔔';
    btn.appendChild(srBell);
    const badge = document.createElement('span');
    badge.className = 'bell-badge';
    badge.hidden = true;
    btn.appendChild(badge);

    const panel = document.createElement('div');
    panel.className = 'notif-panel';
    panel.hidden = true;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Bildirimler');
    document.body.appendChild(panel);

    const setBadge = (n) => {
      if (bellCtl) bellCtl.unreadCount = Number(n) || 0;
      syncAllBadges(n);
    };
    const refresh = () =>
      fetch('/api/notifications/count')
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => d && setBadge(d.unread))
        .catch(() => {});
    refresh();
    setInterval(() => document.visibilityState === 'visible' && refresh(), 45 * 1000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') refresh();
    });

    function place(anchorBtn) {
      if (window.innerWidth <= 768 && anchorBtn && anchorBtn.closest('.mobile-bottom-nav')) {
        panel.style.top = 'auto';
        panel.style.bottom = 'calc(76px + env(safe-area-inset-bottom, 0px))';
        panel.style.right = '12px';
        return;
      }
      panel.style.bottom = 'auto';
      const r = (anchorBtn || btn).getBoundingClientRect();
      panel.style.top = r.bottom + 8 + 'px';
      panel.style.right = Math.max(12, window.innerWidth - r.right) + 'px';
    }
    function close() {
      panel.hidden = true;
      document.removeEventListener('click', onDoc, true);
    }
    function onDoc(e) {
      if (!panel.contains(e.target) && !btn.contains(e.target) && !e.target.closest('.mbn-notif')) close();
    }

    async function open(anchorBtn) {
      place(anchorBtn);
      panel.hidden = false;
      document.addEventListener('click', onDoc, true);
      // İyimser olarak okunmamış rozetini anında sıfırla
      if (bellCtl && bellCtl.unreadCount > 0) setBadge(0);
      panel.textContent = '';
      const loadingEl = document.createElement('div');
      loadingEl.className = 'notif-empty';
      loadingEl.textContent = 'Yükleniyor…';
      panel.appendChild(loadingEl);
      try {
        const d = await fetch('/api/notifications').then((r) => r.json());
        panel.textContent = '';
        const head = document.createElement('div');
        head.className = 'notif-head';
        head.textContent = 'Bildirimler';
        panel.appendChild(head);
        const pushRow = buildPushRow();
        if (pushRow) panel.appendChild(pushRow);
        if (!d.items || d.items.length === 0) {
          const empty = document.createElement('div');
          empty.className = 'notif-empty';
          empty.textContent = 'Henüz bildirimin yok.';
          panel.appendChild(empty);
        }
        (d.items || []).forEach((n) => {
          const isPendingCollab = n.type === 'collab_invite' && n.collabItemId && n.collabStatus === 'pending';
          const wrap = document.createElement(n.link && !isPendingCollab ? 'a' : 'div');
          wrap.className = 'notif-item' + (n.read ? '' : ' unread');
          if (n.link && !isPendingCollab) wrap.href = n.link;
          const t = document.createElement(n.link && isPendingCollab ? 'a' : 'span');
          if (n.link && isPendingCollab) t.href = n.link;
          t.textContent = n.text;
          const time = document.createElement('time');
          time.textContent = timeAgo(n.createdAt);
          wrap.append(t, time);

          if (isPendingCollab) {
            const actRow = document.createElement('div');
            actRow.className = 'notif-collab-actions';
            const acc = document.createElement('button');
            acc.type = 'button';
            acc.className = 'btn approve small';
            acc.textContent = '✓ Kabul Et';
            const dec = document.createElement('button');
            dec.type = 'button';
            dec.className = 'btn danger small';
            dec.textContent = '✕ Reddet';
            const handle = async (action) => {
              acc.disabled = true;
              dec.disabled = true;
              try {
                const r = await fetch('/api/memory/' + encodeURIComponent(n.collabItemId) + '/collab/respond', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ action }),
                });
                const rd = await r.json().catch(() => ({}));
                if (!r.ok) throw new Error(rd.error || 'İşlem başarısız.');
                actRow.textContent = action === 'accept' ? '✓ Ortak gönderi kabul edildi' : 'Reddedildi';
                actRow.className = 'notif-collab-done';
                if (window.showToast) window.showToast(action === 'accept' ? 'Ortak gönderi kabul edildi 🤝' : 'Davet reddedildi.', action === 'accept' ? 'ok' : 'info');
              } catch (err) {
                acc.disabled = false;
                dec.disabled = false;
                if (window.showToast) window.showToast(err.message || 'İşlem başarısız.', 'err');
              }
            };
            acc.addEventListener('click', (e) => { e.stopPropagation(); handle('accept'); });
            dec.addEventListener('click', (e) => { e.stopPropagation(); handle('decline'); });
            actRow.append(acc, dec);
            wrap.appendChild(actRow);
          }

          panel.appendChild(wrap);
        });
        if (d.unread) {
          setBadge(0);
          fetch('/api/notifications/read', { method: 'POST' }).catch(() => {});
        }
      } catch {
        panel.textContent = 'Bildirimler yüklenemedi.';
      }
    }

    bellCtl = {
      badge,
      unreadCount: 0,
      toggle: (anchorBtn) => (panel.hidden ? open(anchorBtn) : close()),
      close,
    };

    btn.addEventListener('click', () => (panel.hidden ? open(btn) : close()));
    document.addEventListener('keydown', (e) => e.key === 'Escape' && !panel.hidden && close());
    return btn;
  }

  // "Bu cihazda bildirimleri aç/kapat" (yalnızca sunucuda VAPID anahtarları tanımlıysa görünür)
  function buildPushRow() {
    const P = window.CroshyPush;
    if (!P || !P.available()) return null;
    const row = document.createElement('div');
    row.className = 'notif-push';
    row.hidden = true;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn small';
    const hint = document.createElement('div');
    hint.className = 'notif-push-hint';
    row.append(btn, hint);

    let state = null;
    let errMsg = '';
    const paint = () => {
      if (!state || !state.enabled) {
        row.hidden = true;
        return;
      }
      row.hidden = false;
      if (state.needsInstall) {
        btn.hidden = true;
        hint.textContent = 'iPhone\'da bildirim için önce Paylaş ▸ "Ana Ekrana Ekle" yapıp uygulamayı oradan aç.';
        return;
      }
      btn.hidden = false;
      btn.textContent = state.subscribed ? 'Bu cihazda bildirimleri kapat' : 'Bu cihazda bildirimleri aç';
      hint.textContent = errMsg || (state.permission === 'denied' ? 'Tarayıcıda bildirim izni engelli; site ayarlarından açmalısın.' : '');
    };
    P.getState().then((s) => { state = s; paint(); }).catch(() => (row.hidden = true));
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      errMsg = '';
      try {
        if (state.subscribed) await P.disable();
        else await P.enable();
        state = await P.getState();
      } catch (e) {
        errMsg = e.message;
      }
      btn.disabled = false;
      paint();
    });
    return row;
  }

  window.openAuthModal = openAuthModal;
})();
