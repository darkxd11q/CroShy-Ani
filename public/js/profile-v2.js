// Profil sayfası v2.0 yardımcıları: Veri Tasarrufu Modu, Aktif Oturumlar & Öne Çıkanlar (Highlights) yönetimi.
(function () {
  function toast(msg, type) {
    if (window.showToast) window.showToast(msg, type || 'info');
  }

  // ---------- 1) Veri Tasarrufu Modu (localStorage + cookie) ----------
  const dsToggle = document.getElementById('dataSaverToggle');
  if (dsToggle) {
    let saved = false;
    try { saved = localStorage.getItem('croshy_data_saver') === '1'; } catch {}
    if (!saved) saved = /(?:^|; )croshy_data_saver=1(?:;|$)/.test(document.cookie || '');
    dsToggle.checked = saved;
    dsToggle.addEventListener('change', () => {
      const on = !!dsToggle.checked;
      try { localStorage.setItem('croshy_data_saver', on ? '1' : '0'); } catch {}
      document.cookie = 'croshy_data_saver=' + (on ? '1' : '0') + '; path=/; max-age=31536000; SameSite=Lax';
      toast(on ? 'Veri Tasarrufu Modu açıldı.' : 'Veri Tasarrufu Modu kapatıldı.', 'ok');
    });
  }

  // ---------- 2) Aktif Oturumlar & Cihazlar ----------
  const sessList = document.getElementById('activeSessionsList');
  const revokeBtn = document.getElementById('revokeOtherSessionsBtn');

  async function loadSessions() {
    if (!sessList) return;
    try {
      const res = await fetch('/api/profile/sessions', { credentials: 'same-origin' });
      if (!res.ok) {
        sessList.innerHTML = '<p class="profile-section-sub">Oturumlar yüklenemedi.</p>';
        return;
      }
      const d = await res.json();
      const rows = Array.isArray(d.sessions) ? d.sessions : [];
      sessList.textContent = '';
      if (rows.length === 0) {
        sessList.innerHTML = '<p class="profile-section-sub">Aktif oturum bulunamadı.</p>';
        return;
      }
      rows.forEach((s) => {
        const row = document.createElement('div');
        row.className = 'session-row';
        const main = document.createElement('div');
        main.className = 'session-main';
        const dev = document.createElement('strong');
        dev.textContent = s.device || 'Bilinmeyen Cihaz';
        const sub = document.createElement('small');
        sub.textContent = (s.kind === 'remember' ? 'Hatırlanan cihaz · ' : '') + (s.lastActiveAt ? new Date(s.lastActiveAt).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' }) : '');
        main.append(dev, sub);
        row.appendChild(main);
        if (s.isCurrent) {
          const b = document.createElement('span');
          b.className = 'session-current-badge';
          b.textContent = 'Bu cihaz';
          row.appendChild(b);
        } else if (s.id) {
          const closeBtn = document.createElement('button');
          closeBtn.type = 'button';
          closeBtn.className = 'btn danger small session-revoke-btn';
          closeBtn.dataset.revokeSession = s.id;
          closeBtn.textContent = 'Kapat';
          closeBtn.addEventListener('click', async () => {
            const parent = row.parentNode;
            const nextSibling = row.nextSibling;
            row.remove();
            if (sessList.children.length === 0) {
              sessList.innerHTML = '<p class="profile-section-sub">Aktif oturum bulunamadı.</p>';
            }
            try {
              const r = await fetch('/api/profile/sessions/' + encodeURIComponent(s.id) + '/revoke', {
                method: 'POST',
                credentials: 'same-origin',
              });
              const rd = await r.json().catch(() => ({}));
              if (!r.ok) throw new Error(rd.error || 'Oturum kapatılamadı.');
              toast('Cihaz oturumu kapatıldı.', 'ok');
            } catch (err) {
              if (sessList.querySelector('.profile-section-sub')) sessList.textContent = '';
              if (parent) parent.insertBefore(row, nextSibling);
              toast(err.message || 'Oturum kapatılamadı.', 'err');
            }
          });
          row.appendChild(closeBtn);
        }
        sessList.appendChild(row);
      });
    } catch {
      sessList.innerHTML = '<p class="profile-section-sub">Oturumlar yüklenemedi.</p>';
    }
  }

  if (revokeBtn) {
    revokeBtn.addEventListener('click', async () => {
      if (!confirm('Bu cihaz dışındaki tüm oturumlar kapatılsın mı?')) return;
      try {
        const res = await fetch('/api/profile/sessions/revoke-others', { method: 'POST', credentials: 'same-origin' });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(d.error || 'İşlem başarısız.');
        toast(`${d.revoked || 0} diğer oturum kapatıldı.`, 'ok');
        loadSessions();
      } catch (err) {
        toast(err.message || 'Oturumlar kapatılamadı.', 'err');
      }
    });
  }
  loadSessions();

  // ---------- 3) Öne Çıkanlar (Highlights) Yönetimi ----------
  const hlList = document.getElementById('myHighlightsList');
  const hlToggle = document.getElementById('newHighlightToggle');
  const hlForm = document.getElementById('newHighlightForm');
  const hlTitle = document.getElementById('newHighlightTitle');
  const hlGrid = document.getElementById('highlightArchiveGrid');
  const studio = document.getElementById('profileStudio');
  const myUsername = studio ? studio.dataset.username : '';

  async function loadMyHighlights() {
    if (!hlList || !myUsername) return;
    try {
      const res = await fetch('/api/users/' + encodeURIComponent(myUsername) + '/highlights');
      const d = await res.json().catch(() => ({}));
      const hs = Array.isArray(d.highlights) ? d.highlights : [];
      hlList.textContent = '';
      if (hs.length === 0) {
        hlList.innerHTML = '<p class="profile-section-sub">Henüz öne çıkan oluşturmadın.</p>';
        return;
      }
      hs.forEach((h) => {
        const row = document.createElement('div');
        row.className = 'hl-manage-row';
        const info = document.createElement('span');
        info.textContent = `${h.title} (${(h.items || []).length} anlık)`;
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'btn danger small';
        del.textContent = 'Sil';
        del.addEventListener('click', async () => {
          if (!confirm(`"${h.title}" öne çıkanı silinsin mi?`)) return;
          const r = await fetch('/api/highlights/' + encodeURIComponent(h.id) + '/delete', { method: 'POST' });
          if (r.ok) {
            toast('Öne çıkan silindi.', 'info');
            loadMyHighlights();
          } else {
            toast('Silinemedi.', 'err');
          }
        });
        row.append(info, del);
        hlList.appendChild(row);
      });
    } catch {}
  }

  async function loadArchivePicker() {
    if (!hlGrid) return;
    hlGrid.innerHTML = '<p class="profile-section-sub">Arşiv yükleniyor…</p>';
    try {
      const res = await fetch('/api/stories/archive');
      const d = await res.json().catch(() => ({}));
      const stories = Array.isArray(d.stories) ? d.stories : [];
      hlGrid.textContent = '';
      if (stories.length === 0) {
        hlGrid.innerHTML = '<p class="profile-section-sub">Öne çıkarmak için önce ana sayfadan bir Anlık paylaş.</p>';
        return;
      }
      stories.forEach((s) => {
        const lbl = document.createElement('label');
        lbl.className = 'hl-pick-item';
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.value = s.id;
        const img = document.createElement('img');
        img.src = s.posterUrl || s.url;
        img.alt = s.caption || 'Anlık';
        lbl.append(cb, img);
        hlGrid.appendChild(lbl);
      });
    } catch {
      hlGrid.innerHTML = '<p class="profile-section-sub">Arşiv yüklenemedi.</p>';
    }
  }

  if (hlToggle && hlForm) {
    hlToggle.addEventListener('click', () => {
      const willShow = hlForm.hidden;
      hlForm.hidden = !willShow;
      if (willShow) loadArchivePicker();
    });
  }
  if (hlForm) {
    hlForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = hlTitle ? hlTitle.value.trim() : '';
      const storyIds = hlGrid ? [...hlGrid.querySelectorAll('input[type="checkbox"]:checked')].map((x) => x.value) : [];
      if (!title) return;
      try {
        const r = await fetch('/api/highlights', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title, storyIds }),
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || 'Oluşturulamadı.');
        toast('Öne çıkan oluşturuldu.', 'ok');
        hlForm.reset();
        hlForm.hidden = true;
        loadMyHighlights();
      } catch (err) {
        toast(err.message || 'Oluşturulamadı.', 'err');
      }
    });
  }
  loadMyHighlights();

  // ---------- 4) Tek Tıkla Anı Yedeği (.zip) ----------
  const zipBtn = document.getElementById('exportMemoriesZipBtn');
  if (zipBtn) {
    zipBtn.addEventListener('click', async () => {
      if (zipBtn.disabled) return;
      const origHtml = zipBtn.innerHTML;
      zipBtn.disabled = true;
      zipBtn.textContent = 'Yedek hazırlanıyor…';
      toast('Anı yedeğin hazırlanıyor, indirme birazdan başlayacak…', 'info');
      try {
        const res = await fetch('/api/profile/export-memories', { credentials: 'same-origin' });
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          throw new Error(d.error || 'Anı yedeği indirilemedi.');
        }
        const blob = await res.blob();
        const disp = res.headers.get('content-disposition') || '';
        const match = disp.match(/filename="([^"]+)"/);
        const filename = (match && match[1]) || 'croshy-anilarim.zip';
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        toast('Anı yedeğin (.zip) indirildi.', 'ok');
      } catch (err) {
        toast(err.message || 'Anı yedeği indirilemedi.', 'err');
      } finally {
        zipBtn.disabled = false;
        zipBtn.innerHTML = origHtml;
      }
    });
  }
})();
