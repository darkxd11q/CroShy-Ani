// Kullanıcı engelleme / engel kaldırma (0 ms iyimser UI + son-istek koruması + rollback)
// + Profil sayfasındaki "Anılarım / Beğendiklerim" sekmesi ve "Engellenenler" listesi.
(function () {
  const toast = (msg, type) => {
    if (window.showToast) window.showToast(msg, type);
  };

  // ---- Herkese açık profil: Engelle / Engeli kaldır düğmesi ----
  const blockBtn = document.getElementById('blockUserBtn');
  if (blockBtn) {
    let seq = 0;
    const username = blockBtn.dataset.username;
    const gallerySection = document.getElementById('publicProfileContent');
    const blockedBanner = document.getElementById('blockedProfileNotice');

    const paintBlock = (blocked) => {
      blockBtn.dataset.blocked = blocked ? '1' : '0';
      blockBtn.setAttribute('aria-pressed', blocked ? 'true' : 'false');
      blockBtn.classList.toggle('danger', !blocked);
      blockBtn.textContent = blocked ? 'Engeli Kaldır' : 'Engelle';
      if (gallerySection) gallerySection.hidden = blocked;
      if (blockedBanner) blockedBanner.hidden = !blocked;
    };

    blockBtn.addEventListener('click', async () => {
      const wasBlocked = blockBtn.dataset.blocked === '1';
      const nextBlocked = !wasBlocked;
      const mySeq = ++seq;

      // 0 ms iyimser güncelleme
      paintBlock(nextBlocked);

      try {
        const res = await fetch('/api/users/' + encodeURIComponent(username) + '/block', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{}',
        });
        if (mySeq !== seq) return;
        if (res.status === 401) {
          paintBlock(wasBlocked);
          if (window.openAuthModal) window.openAuthModal('login');
          else location.href = '/login?next=' + encodeURIComponent(location.pathname);
          return;
        }
        const d = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(d.error || 'İşlem başarısız.');
        paintBlock(!!d.blocked);
        toast(d.blocked ? username + ' engellendi. Anı ve yorumları artık sana gösterilmeyecek.' : username + ' engeli kaldırıldı.', 'ok');
      } catch (err) {
        if (mySeq !== seq) return;
        paintBlock(wasBlocked);
        toast(err.message || 'Engelleme işlemi başarısız.', 'err');
      }
    });
  }

  // ---- Kendi profilim: "Anılarım" / "Beğendiklerim" / "Taslaklarım" / "Arşivlenenler" sekmeleri ----
  const tabBtns = document.querySelectorAll('[data-profile-tab]');
  if (tabBtns.length > 0) {
    const panels = {
      mine: document.getElementById('profileTabMine'),
      liked: document.getElementById('profileTabLiked'),
      drafts: document.getElementById('profileTabDrafts'),
      archived: document.getElementById('profileTabArchived'),
    };
    const activateTab = (name) => {
      if (!panels[name]) return;
      tabBtns.forEach((b) => {
        const active = b.dataset.profileTab === name;
        b.classList.toggle('active', active);
        b.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      Object.entries(panels).forEach(([key, panel]) => {
        if (panel) panel.hidden = key !== name;
      });
    };
    tabBtns.forEach((b) => b.addEventListener('click', () => activateTab(b.dataset.profileTab)));
    const openFromHash = () => {
      const h = location.hash;
      const animAcc = document.getElementById('acc-animlar');
      if (h === '#begendiklerim') {
        if (animAcc) animAcc.open = true;
        activateTab('liked');
      } else if (h === '#taslaklar' || h === '#acc-taslaklar') {
        if (animAcc) {
          animAcc.open = true;
          animAcc.scrollIntoView({ block: 'start' });
        }
        activateTab('drafts');
      } else if (h === '#arsiv') {
        if (animAcc) animAcc.open = true;
        activateTab('archived');
      }
    };
    openFromHash();
    window.addEventListener('hashchange', openFromHash);
  }

  // ---- Kendi profilim: Arşivden çıkar düğmesi ----
  const archivedPanel = document.getElementById('profileTabArchived');
  if (archivedPanel) {
    archivedPanel.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-unarchive-id]');
      if (!btn) return;
      const itemId = btn.dataset.unarchiveId;
      const card = btn.closest('[data-archived-card]');
      btn.disabled = true;
      try {
        const res = await fetch('/api/memory/' + encodeURIComponent(itemId) + '/archive', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ archived: false }),
        });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(d.error || 'İşlem başarısız.');
        if (card) card.remove();
        const cntEl = document.getElementById('archivedTabCount');
        if (cntEl) cntEl.textContent = String(Math.max(0, (Number(cntEl.textContent) || 1) - 1));
        if (!archivedPanel.querySelector('[data-archived-card]')) {
          archivedPanel.innerHTML = '<div class="empty-state">Arşivlediğin bir anı yok. Anı sayfasındaki ••• menüsünden silmeden gizleyebilirsin.</div>';
        }
        toast('Anı arşivden çıkarıldı ve tekrar yayında.', 'ok');
      } catch (err) {
        btn.disabled = false;
        toast(err.message || 'Arşivden çıkarılamadı.', 'err');
      }
    });
  }

  // ---- Kendi profilim: Engellenen kullanıcılar listesi ----
  const blocksList = document.getElementById('blockedUsersList');
  if (blocksList) {
    const paintList = (list) => {
      blocksList.textContent = '';
      if (!list || list.length === 0) {
        const p = document.createElement('p');
        p.className = 'profile-section-sub';
        p.textContent = 'Henüz engellediğin bir kullanıcı yok.';
        blocksList.appendChild(p);
        return;
      }
      list.forEach((u) => {
        const row = document.createElement('div');
        row.className = 'blocked-user-row';
        const info = document.createElement('a');
        info.className = 'blocked-user-link';
        info.href = '/u/' + encodeURIComponent(u.username);
        if (u.avatarUrl) {
          const img = document.createElement('img');
          img.className = 'blocked-user-avatar';
          img.src = u.avatarUrl;
          img.alt = '';
          info.appendChild(img);
        } else {
          const av = document.createElement('span');
          av.className = 'blocked-user-avatar fallback';
          av.textContent = u.username.charAt(0).toUpperCase();
          info.appendChild(av);
        }
        const name = document.createElement('span');
        name.textContent = u.username;
        info.appendChild(name);

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn small ghost';
        btn.textContent = 'Engeli Kaldır';
        btn.addEventListener('click', async () => {
          const parent = row.parentNode;
          const next = row.nextSibling;
          row.remove();
          if (blocksList.children.length === 0) paintList([]);
          try {
            const res = await fetch('/api/users/' + encodeURIComponent(u.username) + '/block', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: '{}',
            });
            const d = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(d.error || 'İşlem başarısız.');
            toast(u.username + ' engeli kaldırıldı.', 'ok');
          } catch (err) {
            if (blocksList.querySelector('.profile-section-sub')) blocksList.textContent = '';
            parent.insertBefore(row, next);
            toast(err.message || 'Engel kaldırılamadı.', 'err');
          }
        });

        row.append(info, btn);
        blocksList.appendChild(row);
      });
    };

    fetch('/api/profile/blocks')
      .then((r) => (r.ok ? r.json() : { blocks: [] }))
      .then((d) => paintList(d.blocks || []))
      .catch(() => paintList([]));
  }
})();
