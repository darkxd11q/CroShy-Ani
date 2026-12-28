// Tüm admin API çağrıları buradan geçer. Oturum süresi dolmuşsa (401) sunucu
// artık HTML login sayfasına yönlendirmiyor, JSON döndürüyor — burada onu
// yakalayıp kullanıcıyı düzgünce login sayfasına gönderiyoruz. Böylece
// "Unexpected token '<' ... is not valid JSON" hatası bir daha çıkmaz.
async function adminFetch(url, options) {
  const res = await fetch(url, options);

  if (res.status === 401) {
    if (window.showToast) window.showToast('Oturumun sona ermiş görünüyor. Tekrar giriş yapman için yönlendiriliyorsun.', 'warn');
    window.location.href = '/admin/login';
    throw new Error('Oturum sona erdi');
  }

  let data = {};
  try {
    data = await res.json();
  } catch {
    throw new Error('Sunucudan beklenmeyen bir yanıt geldi.');
  }

  if (!res.ok) throw new Error(data.error || 'İşlem başarısız.');
  return data;
}

function adminCloudImg(url, width) {
  const m = '/upload/';
  const s = String(url || '');
  const i = s.indexOf(m);
  if (i < 0 || !/\/image\/upload\//.test(s) || /\.gif($|\?)/i.test(s)) return s;
  return s.slice(0, i + m.length) + 'f_auto,q_auto,w_' + width + ',c_limit/' + s.slice(i + m.length);
}

// Küçük önizlemelere tıklanınca medyayı (karusel ise tüm slaytlarıyla) büyütüp göster
document.addEventListener('click', (e) => {
  const thumb = e.target && e.target.closest && e.target.closest('.thumb');
  if (!thumb || !thumb.dataset.url) return;
  const strip = thumb.closest('.pending-media-strip');
  let slides = null;
  let index = 0;
  if (strip) {
    const allThumbs = [...strip.querySelectorAll('.thumb[data-url]')];
    slides = allThumbs.map((t) => ({ url: t.dataset.url, type: t.dataset.type || 'image' }));
    index = Math.max(0, allThumbs.indexOf(thumb));
  }
  openLightbox(
    {
      url: thumb.dataset.url,
      type: thumb.dataset.type,
      uploaderName: thumb.dataset.name,
      caption: thumb.dataset.caption,
      slides,
      index,
    },
    thumb
  );
});

// Onayla / Reddet / IP Yasakla butonları
document.querySelectorAll('#pending-list [data-action]').forEach((btn) => {
  btn.addEventListener('click', () => handlePendingAction(btn.dataset.id, btn.dataset.action, btn));
});

// Yasağı kaldır butonları
document.querySelectorAll('#ban-list [data-action="unban"]').forEach((btn) => {
  btn.addEventListener('click', () => handleUnban(btn.dataset.ip, btn));
});

// Genel ayarlar formu
const settingsForm = document.getElementById('settings-form');
if (settingsForm) {
  settingsForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const statusEl = document.getElementById('settingsStatus');
    try {
      await adminFetch('/api/admin/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dailySubmitLimit: document.getElementById('dailySubmitLimit').value,
          maxImageMb: document.getElementById('maxImageMb').value,
          maxVideoMb: document.getElementById('maxVideoMb').value,
          maxVideoDurationSec: document.getElementById('maxVideoDurationSec').value,
        }),
      });
      statusEl.textContent = 'Genel ayarlar güncellendi.';
      statusEl.className = 'status-msg show ok';
    } catch (err) {
      statusEl.textContent = 'Hata: ' + err.message;
      statusEl.className = 'status-msg show err';
    }
  });
}

// Kullanıcıya özel limit — ekleme formu
const userLimitsForm = document.getElementById('user-limits-form');
if (userLimitsForm) {
  userLimitsForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const statusEl = document.getElementById('userLimitsStatus');
    const username = document.getElementById('limitUsername').value.trim();
    if (!username) return;

    try {
      const data = await adminFetch('/api/admin/user-limits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username,
          imageMb: document.getElementById('limitImageMb').value,
          videoMb: document.getElementById('limitVideoMb').value,
          videoDurationSec: document.getElementById('limitVideoDurationSec').value,
        }),
      });
      statusEl.textContent = `"${data.username}" için özel limitler uygulandı.`;
      statusEl.className = 'status-msg show ok';
      setTimeout(() => window.location.reload(), 700);
    } catch (err) {
      statusEl.textContent = 'Hata: ' + err.message;
      statusEl.className = 'status-msg show err';
    }
  });
}

// Kullanıcıya özel limit — sıfırla butonları
document.querySelectorAll('#limits-list [data-action="reset-limits"]').forEach((btn) => {
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    try {
      await adminFetch('/api/admin/user-limits/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: btn.dataset.username }),
      });
      window.location.reload();
    } catch (err) {
      if (window.showToast) window.showToast('Hata: ' + err.message, 'err');
      btn.disabled = false;
    }
  });
});

// Rozet ver formu
const badgeForm = document.getElementById('badge-form');
if (badgeForm) {
  badgeForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const statusEl = document.getElementById('badgeStatus');
    const username = document.getElementById('badgeUsername').value.trim();
    const badge = document.getElementById('badgeType').value;
    if (!username) return;

    try {
      const data = await adminFetch('/api/admin/badges/grant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, badge }),
      });
      statusEl.textContent = `"${data.username}" kullanıcısına rozet verildi.`;
      statusEl.className = 'status-msg show ok';
      setTimeout(() => window.location.reload(), 600);
    } catch (err) {
      statusEl.textContent = 'Hata: ' + err.message;
      statusEl.className = 'status-msg show err';
    }
  });
}

// Rozet kaldır butonları (her rozet pilinin içindeki ✕)
document.querySelectorAll('#badges-list [data-action="revoke-badge"]').forEach((btn) => {
  btn.addEventListener('click', async (e) => {
    e.stopPropagation();
    btn.disabled = true;
    try {
      await adminFetch('/api/admin/badges/revoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: btn.dataset.username, badge: btn.dataset.badge }),
      });
      window.location.reload();
    } catch (err) {
      if (window.showToast) window.showToast('Hata: ' + err.message, 'err');
      btn.disabled = false;
    }
  });
});

// Onaylı bir anıyı kaldırma butonları
document.querySelectorAll('#approved-list [data-action="delete-approved"]').forEach((btn) => {
  btn.addEventListener('click', async () => {
    if (!confirm('Bu anı yayından kaldırılsın mı? (24 saat içinde "Son Silinenler"den geri alabilirsin)')) return;
    btn.disabled = true;
    const card = btn.closest('[data-id-row]');
    try {
      const reason = prompt('Kaldırma nedeni (kullanıcıya bildirim olarak gösterilir; boş bırakabilirsin):', '');
      if (reason === null) {
        btn.disabled = false;
        return;
      }
      await adminFetch(`/api/admin/delete-approved/${btn.dataset.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: reason.trim() }),
      });
      if (card) {
        card.style.transition = 'opacity 0.3s, transform 0.3s';
        card.style.opacity = '0';
        card.style.transform = 'scale(0.9)';
        setTimeout(() => {
          card.remove();
          const list = document.getElementById('approved-list');
          if (list && !list.querySelector('[data-id-row]')) {
            list.innerHTML = '<div class="empty-state">Henüz onaylı bir anı yok</div>';
          }
        }, 300);
      }
    } catch (err) {
      if (window.showToast) window.showToast('Hata: ' + err.message, 'err');
      btn.disabled = false;
    }
  });
});

// Silinmiş bir anıyı geri alma butonları
document.querySelectorAll('#deleted-list [data-action="restore"]').forEach((btn) => {
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    const row = btn.closest('[data-id-row]');
    try {
      await adminFetch(`/api/admin/restore/${btn.dataset.id}`, { method: 'POST' });
      if (row) {
        row.style.transition = 'opacity 0.3s, transform 0.3s';
        row.style.opacity = '0';
        row.style.transform = 'translateX(20px)';
        setTimeout(() => {
          row.remove();
          const list = document.getElementById('deleted-list');
          if (list && !list.querySelector('[data-id-row]')) {
            list.innerHTML = '<div class="empty-state">Silinmiş bir anı yok</div>';
          }
        }, 300);
      }
    } catch (err) {
      if (window.showToast) window.showToast('Hata: ' + err.message, 'err');
      btn.disabled = false;
    }
  });
});

async function handlePendingAction(id, action, btn) {
  const item = btn.closest('.pending-item');
  const buttons = item.querySelectorAll('button');
  buttons.forEach((b) => (b.disabled = true));

  if (action === 'ban' && !confirm('Bu hesap yasaklansın mı? Hesabın bekleyen tüm gönderileri de silinecek.')) {
    buttons.forEach((b) => (b.disabled = false));
    return;
  }

  let reason = '';
  if (action === 'reject') {
    const r = prompt('Red nedeni (kullanıcıya bildirim olarak gösterilir; boş bırakabilirsin):', '');
    if (r === null) {
      buttons.forEach((b) => (b.disabled = false));
      return;
    }
    reason = r.trim();
  }

  try {
    await adminFetch(`/api/admin/${action}/${id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason }),
    });

    if (action === 'ban') {
      // IP yasaklamak birden fazla öğeyi etkileyebilir (aynı IP'den bekleyenler),
      // en temizi listeyi yeniden yüklemek.
      window.location.reload();
      return;
    }

    item.style.transition = 'opacity 0.3s, transform 0.3s';
    item.style.opacity = '0';
    item.style.transform = 'translateX(20px)';
    setTimeout(() => {
      item.remove();
      const list = document.getElementById('pending-list');
      if (!list.querySelector('.pending-item')) {
        list.innerHTML = '<div class="empty-state">Şu an onay bekleyen anı yok 🎉</div>';
      }
    }, 300);
  } catch (e) {
    if (e.message !== 'Oturum sona erdi' && window.showToast) window.showToast('Hata: ' + e.message, 'err');
    buttons.forEach((b) => (b.disabled = false));
  }
}

async function handleUnban(ip, btn) {
  const row = btn.closest('.pending-item');
  btn.disabled = true;
  try {
    await adminFetch('/api/admin/unban', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ip }),
    });

    row.style.transition = 'opacity 0.3s, transform 0.3s';
    row.style.opacity = '0';
    row.style.transform = 'translateX(20px)';
    setTimeout(() => {
      row.remove();
      const list = document.getElementById('ban-list');
      if (!list.querySelector('.pending-item')) {
        list.innerHTML = '<div class="empty-state">Şu an yasaklı IP yok</div>';
      }
    }, 300);
  } catch (e) {
    if (e.message !== 'Oturum sona erdi' && window.showToast) window.showToast('Hata: ' + e.message, 'err');
    btn.disabled = false;
  }
}


// ---------- Rozet kodu oluşturucu (havalı açılış animasyonlu) ----------
(function () {
  const card = document.getElementById('codegenCard');
  if (!card) return;

  const display = document.getElementById('codeDisplay');
  const meta = document.getElementById('codeMeta');
  const genBtn = document.getElementById('generateCodeBtn');
  const copyBtn = document.getElementById('copyCodeBtn');
  const chips = card.querySelectorAll('.role-chip');
  const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
  const rand = () => LETTERS[Math.floor(Math.random() * LETTERS.length)];

  let badge = 'special';
  let currentCode = '';

  chips.forEach((chip) => {
    chip.addEventListener('click', () => {
      chips.forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      badge = chip.dataset.badge;
      card.classList.remove('glow-special', 'glow-plus');
      card.classList.add('glow-' + badge);
    });
  });

  // Her karakter önce karışık harflerle "döner", sonra sırayla yerine kilitlenir.
  function reveal(code) {
    display.innerHTML = '';
    [...code].forEach((ch, i) => {
      const span = document.createElement('span');
      span.className = 'code-char';
      span.textContent = ch === '-' ? '-' : rand();
      display.appendChild(span);

      let ticks = 0;
      const total = 8 + i * 2;
      const iv = setInterval(() => {
        ticks++;
        if (ticks >= total) {
          span.textContent = ch;
          span.classList.add('locked');
          clearInterval(iv);
        } else if (ch !== '-') {
          span.textContent = rand();
        }
      }, 45);
    });
  }

  function prependRow(data) {
    const list = document.getElementById('codes-list');
    if (!list) return;
    const empty = list.querySelector('.empty-state');
    if (empty) empty.remove();

    const row = document.createElement('div');
    row.className = 'pending-item';
    row.style.alignItems = 'center';

    const info = document.createElement('div');
    info.className = 'info';
    const name = document.createElement('div');
    name.className = 'name badge-holder-row';
    const mono = document.createElement('span');
    mono.className = 'code-mono';
    mono.textContent = data.code;
    const pill = document.createElement('span');
    pill.className = 'badge-pill badge-' + data.badge;
    pill.textContent = data.icon + ' ' + data.label;
    const status = document.createElement('span');
    status.className = 'code-status active';
    status.textContent = 'Aktif';
    name.append(mono, pill, status);
    const date = document.createElement('div');
    date.className = 'date';
    date.textContent = 'Az önce oluşturuldu · 24 saat geçerli';
    info.append(name, date);
    row.append(info);
    list.prepend(row);
  }

  genBtn.addEventListener('click', async () => {
    genBtn.disabled = true;
    copyBtn.style.display = 'none';
    meta.textContent = 'Kod üretiliyor…';
    try {
      const data = await adminFetch('/api/admin/redeem-codes/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ badge, days: Number((document.getElementById('codeDays') || {}).value || 0) }),
      });
      currentCode = data.code;
      card.classList.remove('glow-special', 'glow-plus');
      card.classList.add('glow-' + data.badge);
      reveal(data.code);
      setTimeout(() => {
        meta.textContent = `${data.icon} ${data.label} · tek kullanımlık · 24 saat geçerli`;
        copyBtn.style.display = '';
        copyBtn.textContent = '📋 Kopyala';
      }, 8 * 45 + data.code.length * 2 * 45 + 200);
      prependRow(data);
    } catch (err) {
      meta.textContent = 'Hata: ' + err.message;
    } finally {
      setTimeout(() => (genBtn.disabled = false), 600);
    }
  });

  copyBtn.addEventListener('click', async () => {
    if (!currentCode) return;
    try {
      await navigator.clipboard.writeText(currentCode);
      copyBtn.textContent = '✅ Kopyalandı!';
    } catch {
      copyBtn.textContent = 'Kopyalanamadı — elle seç';
    }
    setTimeout(() => (copyBtn.textContent = '📋 Kopyala'), 2000);
  });
})();


// ---------- Geri bildirimler ----------
document.querySelectorAll('[data-fb-action]').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const action = btn.dataset.fbAction;
    if (action === 'love' && !confirm('Bu geri bildirimi çok beğendin mi? Kullanıcıya özel bir teşekkür gidecek ve 🤝 Destekçi rozeti (+1 günlük hak) verilecek.')) return;
    btn.disabled = true;
    try {
      await adminFetch('/api/admin/feedback/' + btn.dataset.id + '/' + action, { method: 'POST' });
      window.location.reload();
    } catch (err) {
      if (window.showToast) window.showToast('Hata: ' + err.message, 'err');
      btn.disabled = false;
    }
  });
});

// ---------- Hesap yönetimi (ara / adını değiştir / sil) ----------
(function () {
  const input = document.getElementById('userSearch');
  const box = document.getElementById('user-results');
  if (!input || !box) return;

  let timer = null;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(search, 300);
  });

  async function search() {
    const q = input.value.trim();
    box.textContent = '';
    if (!q) return;
    try {
      const data = await adminFetch('/api/admin/users/search?q=' + encodeURIComponent(q));
      if (!data.users.length) {
        const empty = document.createElement('div');
        empty.className = 'empty-state';
        empty.textContent = 'Eşleşen hesap yok';
        box.appendChild(empty);
        return;
      }
      data.users.forEach((u) => box.appendChild(row(u)));
    } catch (err) {
      box.textContent = 'Hata: ' + err.message;
    }
  }

  function row(u) {
    const el = document.createElement('div');
    el.className = 'pending-item';
    el.style.alignItems = 'center';

    const info = document.createElement('div');
    info.className = 'info';
    const name = document.createElement('div');
    name.className = 'name';
    name.textContent = u.username;
    const date = document.createElement('div');
    date.className = 'date';
    date.textContent = 'Katıldı: ' + new Date(u.createdAt).toLocaleDateString('tr-TR') + (u.badges.length ? ' · ' + u.badges.join(', ') : '');
    info.append(name, date);

    const actions = document.createElement('div');
    actions.className = 'actions';
    const rename = document.createElement('button');
    rename.className = 'btn small';
    rename.textContent = '✏️ Adı Değiştir';
    rename.addEventListener('click', async () => {
      const nn = prompt('"' + u.username + '" için yeni kullanıcı adı (3-10 karakter):', u.username);
      if (!nn || nn.trim() === u.username) return;
      try {
        await adminFetch('/api/admin/users/rename', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: u.username, newUsername: nn.trim() }),
        });
        if (window.showToast) window.showToast('Kullanıcı adı güncellendi.', 'ok');
        search();
      } catch (err) {
        if (window.showToast) window.showToast('Hata: ' + err.message, 'err');
      }
    });
    const del = document.createElement('button');
    del.className = 'btn danger small';
    del.textContent = '🗑️ Hesabı Sil';
    del.addEventListener('click', async () => {
      const typed = prompt('Bu hesap ve tüm anıları silinecek. Onaylamak için kullanıcı adını yaz: ' + u.username);
      if (typed === null) return;
      try {
        const r = await adminFetch('/api/admin/users/delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: u.username, confirm: typed }),
        });
        if (window.showToast) window.showToast('Hesap silindi (' + r.removedItems + ' anı kaldırıldı).', 'ok');
        search();
      } catch (err) {
        if (window.showToast) window.showToast('Hata: ' + err.message, 'err');
      }
    });
    const ban = document.createElement('button');
    ban.className = 'btn small';
    ban.textContent = u.banned ? '✅ Yasağı Kaldır' : '🚫 Yasakla';
    ban.addEventListener('click', async () => {
      const reason = u.banned ? '' : prompt('Yasak nedeni (isteğe bağlı):', '');
      if (reason === null) return;
      try {
        await adminFetch('/api/admin/users/ban', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: u.username, banned: !u.banned, reason }),
        });
        search();
      } catch (err) {
        if (window.showToast) window.showToast('Hata: ' + err.message, 'err');
      }
    });
    const reset = document.createElement('button');
    reset.className = 'btn small';
    reset.textContent = '🔑 Şifre Sıfırla';
    reset.addEventListener('click', async () => {
      if (!confirm('"' + u.username + '" için geçici şifre üretilsin mi? Mevcut şifresi geçersiz olur.')) return;
      try {
        const r = await adminFetch('/api/admin/users/reset-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: u.username }),
        });
        prompt('Geçici şifre (kullanıcıya ilet; giriş yapınca profilinden değiştirmeli):', r.tempPassword);
      } catch (err) {
        if (window.showToast) window.showToast('Hata: ' + err.message, 'err');
      }
    });
    actions.append(rename, ban, reset, del);

    el.append(info, actions);
    return el;
  }
})();


// Yasaklı hesap listesindeki "Yasağı Kaldır" düğmeleri
document.querySelectorAll('[data-unban-user]').forEach((btn) => {
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    try {
      await adminFetch('/api/admin/users/ban', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: btn.dataset.unbanUser, banned: false }),
      });
      window.location.reload();
    } catch (err) {
      if (window.showToast) window.showToast('Hata: ' + err.message, 'err');
      btn.disabled = false;
    }
  });
});


// ---------- Şikayetler ----------
document.querySelectorAll('[data-report-action]').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const action = btn.dataset.reportAction;
    if (action !== 'dismiss' && !confirm(action === 'remove-item' ? 'Bu anı yayından kaldırılsın mı?' : 'Bu yorum silinsin mi?')) return;
    btn.disabled = true;
    try {
      await adminFetch('/api/admin/reports/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ itemId: btn.dataset.item, commentId: btn.dataset.comment || null, action }),
      });
      window.location.reload();
    } catch (err) {
      if (window.showToast) window.showToast('Hata: ' + err.message, 'err');
      btn.disabled = false;
    }
  });
});

// ---------- Yönetici hesapları ----------
(function () {
  const post = (url, body) =>
    adminFetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });

  const createBtn = document.getElementById('newAdminBtn');
  if (createBtn) {
    createBtn.addEventListener('click', async () => {
      const username = document.getElementById('newAdminName').value.trim();
      if (!username) return;
      try {
        const r = await post('/api/admin/admins/create', { username, role: document.getElementById('newAdminRole').value });
        prompt('"' + r.username + '" oluşturuldu. Geçici şifre (bir kez gösterilir, kişiye ilet):', r.tempPassword);
        window.location.reload();
      } catch (err) {
        if (window.showToast) window.showToast('Hata: ' + err.message, 'err');
      }
    });
  }

  document.querySelectorAll('[data-admin-action]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const name = btn.dataset.name;
      const action = btn.dataset.adminAction;
      try {
        if (action === 'reset') {
          if (!confirm('"' + name + '" için geçici şifre üretilsin mi? Açık oturumları kapanır.')) return;
          const r = await post('/api/admin/admins/reset-password', { username: name });
          prompt('Geçici şifre (kişiye ilet):', r.tempPassword);
        } else if (action === 'delete') {
          if (!confirm('"' + name + '" yönetici hesabı silinsin mi?')) return;
          await post('/api/admin/admins/delete', { username: name });
        } else {
          await post('/api/admin/admins/disable', { username: name, disabled: action === 'disable' });
        }
        window.location.reload();
      } catch (err) {
        if (window.showToast) window.showToast('Hata: ' + err.message, 'err');
      }
    });
  });

  // ---- Kendi hesabım: 2FA + şifre ----
  const status = document.getElementById('myAdminStatus');
  const say = (msg, ok) => {
    if (!status) return;
    status.textContent = msg;
    status.className = 'avatar-status' + (ok ? '' : ' err');
  };

  const setupBtn = document.getElementById('totpSetupBtn');
  if (setupBtn) {
    setupBtn.addEventListener('click', async () => {
      try {
        const r = await post('/api/admin/me/2fa/setup');
        document.getElementById('totpQr').src = r.qr;
        document.getElementById('totpSecret').textContent = r.secret;
        document.getElementById('totpSetupBox').hidden = false;
        setupBtn.hidden = true;
      } catch (err) {
        say(err.message);
      }
    });
    document.getElementById('totpEnableBtn').addEventListener('click', async () => {
      try {
        await post('/api/admin/me/2fa/enable', { code: document.getElementById('totpEnableCode').value });
        window.location.reload();
      } catch (err) {
        say(err.message);
      }
    });
  }
  const disableBtn = document.getElementById('totpDisableBtn');
  if (disableBtn) {
    disableBtn.addEventListener('click', async () => {
      try {
        await post('/api/admin/me/2fa/disable', { password: document.getElementById('totpDisablePw').value, code: document.getElementById('totpDisableCode').value });
        window.location.reload();
      } catch (err) {
        say(err.message);
      }
    });
  }
  const pwBtn = document.getElementById('pwChangeBtn');
  if (pwBtn) {
    pwBtn.addEventListener('click', async () => {
      try {
        await post('/api/admin/me/password', { currentPassword: document.getElementById('pwCurrent').value, newPassword: document.getElementById('pwNew').value });
        say('Şifren güncellendi. Diğer cihazlardaki oturumların kapatıldı.', true);
        document.getElementById('pwCurrent').value = '';
        document.getElementById('pwNew').value = '';
      } catch (err) {
        say(err.message);
      }
    });
  }

  // ---- İşlem kaydı filtresi ----
  const filter = document.getElementById('auditFilter');
  if (filter) {
    filter.addEventListener('input', () => {
      const q = filter.value.trim().toLowerCase();
      document.querySelectorAll('#auditTable tbody tr').forEach((tr) => {
        tr.hidden = !!q && !tr.textContent.toLowerCase().includes(q);
      });
    });
  }
})();


// ---------- Onaylı anılar: arama + "daha fazla" (sayfalı) ----------
(function () {
  const list = document.getElementById('approved-list');
  const search = document.getElementById('approvedSearch');
  const more = document.getElementById('approvedMore');
  if (!list || !search || !more) return;

  const LIMIT = 40;
  let q = '';
  let offset = list.querySelectorAll('[data-id-row]').length;
  let hasMore = offset >= LIMIT;
  let seq = 0;
  more.hidden = !hasMore;

  function card(it) {
    const c = document.createElement('div');
    c.className = 'profile-item-card';
    c.dataset.idRow = it.id;
    let media;
    if (it.type === 'video') {
      media = document.createElement('video');
      media.src = it.url + '#t=0.1';
      media.preload = 'metadata';
      media.muted = true;
      media.playsInline = true;
    } else {
      media = document.createElement('img');
      media.src = adminCloudImg(it.url, 360);
      media.alt = '';
      media.loading = 'lazy';
      media.decoding = 'async';
    }
    if (Number(it.mediaCount) > 1) {
      const mb = document.createElement('span');
      mb.className = 'pending-slide-badge';
      mb.style.cssText = 'top:6px;left:6px;right:auto;bottom:auto;';
      mb.textContent = '🖼️ ' + it.mediaCount;
      c.appendChild(mb);
    }
    const who = document.createElement('span');
    who.className = 'profile-item-status is-approved';
    who.textContent = it.uploaderName;
    const likes = document.createElement('span');
    likes.className = 'profile-item-likes';
    likes.textContent = '❤️ ' + it.likes;
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'profile-item-delete';
    del.setAttribute('aria-label', 'Sil');
    del.title = 'Bu anıyı kaldır';
    del.textContent = '✕';
    del.addEventListener('click', async () => {
      if (!confirm('Bu anı yayından kaldırılsın mı? (24 saat içinde "Son Silinenler"den geri alabilirsin)')) return;
      const reason = prompt('Kaldırma nedeni (kullanıcıya bildirim olarak gösterilir; boş bırakabilirsin):', '');
      if (reason === null) return;
      del.disabled = true;
      try {
        await adminFetch('/api/admin/delete-approved/' + it.id, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reason: reason.trim() }),
        });
        c.remove();
      } catch (err) {
        if (window.showToast) window.showToast('Hata: ' + err.message, 'err');
        del.disabled = false;
      }
    });
    c.append(media, who, likes, del);
    return c;
  }

  async function load(reset) {
    const my = ++seq;
    if (reset) {
      offset = 0;
      list.textContent = '';
    }
    const data = await adminFetch('/api/admin/approved?offset=' + offset + '&limit=' + LIMIT + '&q=' + encodeURIComponent(q));
    if (my !== seq) return;
    data.items.forEach((it) => list.appendChild(card(it)));
    offset = data.nextOffset;
    hasMore = data.hasMore;
    more.hidden = !hasMore;
    if (reset && data.items.length === 0) {
      const e = document.createElement('div');
      e.className = 'empty-state';
      e.textContent = q ? 'Eşleşen anı yok' : 'Henüz onaylı bir anı yok';
      list.appendChild(e);
    }
  }

  let timer = null;
  search.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      q = search.value.trim();
      load(true).catch((e) => window.showToast && window.showToast('Hata: ' + e.message, 'err'));
    }, 300);
  });
  more.addEventListener('click', () => load(false).catch((e) => window.showToast && window.showToast('Hata: ' + e.message, 'err')));
})();


// ---------- Normal hesap <-> yönetici geçişi ----------
(function () {
  const go = (u) => (window.CROSHY_NAVIGATE ? window.CROSHY_NAVIGATE(u) : (location.href = u));
  const post = (url, body) => adminFetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  const status = document.getElementById('myAdminStatus');
  const say = (m) => status && ((status.textContent = m), (status.className = 'avatar-status err'));

  async function toUser() {
    try {
      const r = await post('/api/identity/switch', { to: 'user' });
      go(r.redirect || '/');
    } catch (e) {
      if (window.showToast) window.showToast('Hata: ' + e.message, 'err');
    }
  }
  ['switchToUser', 'switchToUser2'].forEach((id) => {
    const b = document.getElementById(id);
    if (b) b.addEventListener('click', toUser);
  });

  const link = document.getElementById('linkUserBtn');
  if (link) {
    link.addEventListener('click', async () => {
      try {
        await post('/api/identity/link-user', { username: document.getElementById('linkUserName').value, password: document.getElementById('linkUserPw').value });
        window.location.reload();
      } catch (e) {
        say(e.message);
      }
    });
  }
  const unlink = document.getElementById('unlinkUserBtn');
  if (unlink) {
    unlink.addEventListener('click', async () => {
      if (!confirm('Normal hesap bağlantısı kaldırılsın mı? (Şifresiz geçiş kapanır)')) return;
      try {
        await post('/api/identity/unlink');
        window.location.reload();
      } catch (e) {
        say(e.message);
      }
    });
  }
})();


// ---------- Üst çubuktan: "Normal hesabımı bağla" penceresi (acil durum hesabı dahil tüm yöneticiler) ----------
(function () {
  const btn = document.getElementById('linkUserHeader');
  if (!btn) return;
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  btn.addEventListener('click', () => {
    if (document.querySelector('.admin-dialog')) return;
    const ov = el('div', 'admin-dialog');
    const form = el('form', 'admin-dialog-card');
    const name = el('input');
    name.type = 'text';
    name.placeholder = 'Normal hesap kullanıcı adı';
    name.autocomplete = 'off';
    name.required = true;
    const pw = el('input');
    pw.type = 'password';
    pw.placeholder = 'Normal hesap şifresi';
    pw.autocomplete = 'off';
    pw.required = true;
    const msg = el('div', 'avatar-status');
    msg.setAttribute('role', 'status');
    const row = el('div');
    row.style.cssText = 'display:flex; gap:8px; justify-content:flex-end;';
    const ok = el('button', 'btn primary small', 'Bağla');
    ok.type = 'submit';
    const cancel = el('button', 'btn ghost small', 'Vazgeç');
    cancel.type = 'button';
    cancel.addEventListener('click', () => ov.remove());
    row.append(cancel, ok);
    form.append(
      el('h3', null, '🔗 Normal hesabını bağla'),
      el('p', 'profile-section-sub', 'Anı paylaştığın normal hesabını bir kez bağla; sonra iki hesap arasında ŞİFRE YAZMADAN tek tuşla geçersin. Şifre yalnızca doğrulama için kullanılır, saklanmaz.'),
      name,
      pw,
      msg,
      row
    );
    ov.appendChild(form);
    document.body.appendChild(ov);
    name.focus();
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      ok.disabled = true;
      try {
        await adminFetch('/api/identity/link-user', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: name.value, password: pw.value }) });
        window.location.reload();
      } catch (err) {
        msg.textContent = err.message;
        msg.className = 'avatar-status err';
        ok.disabled = false;
      }
    });
  });
})();

// ---------- Canlı aktif kullanıcı takibi (15 sn otomatik yoklama + manuel yenileme) ----------
(function () {
  const card = document.getElementById('liveActiveCard');
  if (!card) return;
  const totalEl = document.getElementById('activeTotalCount');
  const loggedEl = document.getElementById('activeLoggedCount');
  const guestEl = document.getElementById('activeGuestCount');
  const listEl = document.getElementById('activeUsersList');
  const refreshBtn = document.getElementById('refreshActiveUsersBtn');
  let busy = false;

  function renderSummary(data) {
    if (!data || typeof data.total !== 'number') return;
    if (totalEl) totalEl.textContent = String(data.total);
    if (loggedEl) loggedEl.textContent = String(data.loggedInCount || 0);
    if (guestEl) guestEl.textContent = String(data.guestCount || 0);
    if (!listEl) return;
    listEl.textContent = '';
    const users = Array.isArray(data.users) ? data.users : [];
    if (users.length === 0) {
      const empty = document.createElement('span');
      empty.className = 'live-empty';
      empty.textContent = 'Şu an giriş yapmış aktif kullanıcı yok.';
      listEl.appendChild(empty);
      return;
    }
    users.forEach((u) => {
      if (!u || !u.username) return;
      const a = document.createElement('a');
      a.className = 'active-user-chip';
      a.href = '/u/' + encodeURIComponent(u.username);
      a.target = '_blank';
      a.rel = 'noopener';
      a.textContent = '@' + u.username;
      listEl.appendChild(a);
    });
  }

  async function pullActiveUsers() {
    if (busy) return;
    busy = true;
    try {
      const data = await adminFetch('/api/admin/active-users');
      renderSummary(data);
    } catch {
      // geçici ağ hatasında sessiz kal; 401'i adminFetch zaten yönlendirir
    } finally {
      busy = false;
    }
  }

  if (refreshBtn) {
    refreshBtn.addEventListener('click', () => {
      pullActiveUsers();
    });
  }

  const poll = setInterval(() => {
    if (document.visibilityState === 'visible') pullActiveUsers();
  }, 15000);
  if (poll && typeof poll.unref === 'function') poll.unref();
})();

// ---------- Özel Topluluk Emojileri Yönetimi ----------
(function () {
  const form = document.getElementById('customEmojiForm');
  const grid = document.getElementById('adminEmojiGrid');
  const statusEl = document.getElementById('emojiAdminStatus');
  if (!form || !grid) return;

  const setStatus = (msg, ok) => {
    if (!statusEl) return;
    statusEl.textContent = msg || '';
    statusEl.className = msg ? 'status-msg show ' + (ok ? 'ok' : 'err') : 'status-msg';
  };

  function appendEmojiCard(em) {
    const empty = document.getElementById('adminEmojiEmpty');
    if (empty) empty.remove();
    const card = document.createElement('div');
    card.className = 'admin-emoji-card';
    card.dataset.emojiId = String(em.id);
    const img = document.createElement('img');
    img.className = 'custom-emoji admin-emoji-img';
    img.src = em.imageUrl;
    img.alt = ':' + em.shortcode + ':';
    const code = document.createElement('code');
    code.className = 'admin-emoji-code';
    code.textContent = ':' + em.shortcode + ':';
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'btn danger small';
    del.dataset.delEmoji = String(em.id);
    del.textContent = 'Sil';
    card.append(img, code, del);
    grid.prepend(card);
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const scInp = document.getElementById('emojiShortcode');
    const fileInp = document.getElementById('emojiFile');
    const btn = document.getElementById('emojiUploadBtn');
    const shortcode = String(scInp.value || '').trim().replace(/^:+|:+$/g, '').toLowerCase();
    const file = fileInp.files && fileInp.files[0];
    if (!/^[a-z0-9_]{2,24}$/.test(shortcode)) {
      return setStatus('Kısayol 2–24 karakter arasında küçük harf, rakam ve _ olmalı.', false);
    }
    if (!file) return setStatus('Lütfen bir görsel dosyası seç.', false);
    if (file.size > 512 * 1024) return setStatus('Emoji dosyası en fazla 512 KB olabilir.', false);

    btn.disabled = true;
    setStatus('Yükleniyor…', true);
    try {
      const sig = await adminFetch('/api/admin/emojis/upload-signature', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      const fd = new FormData();
      fd.append('file', file);
      if (sig.signed) {
        fd.append('api_key', sig.apiKey);
        fd.append('timestamp', String(sig.timestamp));
        fd.append('signature', sig.signature);
        if (sig.params) Object.entries(sig.params).forEach(([k, v]) => fd.append(k, String(v)));
      } else {
        fd.append('upload_preset', sig.uploadPreset || '');
      }
      const upRes = await fetch('https://api.cloudinary.com/v1_1/' + encodeURIComponent(sig.cloudName) + '/image/upload', {
        method: 'POST',
        body: fd,
      });
      const upData = await upRes.json().catch(() => ({}));
      if (!upRes.ok || !upData.secure_url) throw new Error((upData.error && upData.error.message) || 'Cloudinary yüklemesi başarısız.');

      const saved = await adminFetch('/api/admin/emojis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shortcode, imageUrl: upData.secure_url, publicId: upData.public_id || '' }),
      });
      appendEmojiCard(saved.emoji);
      scInp.value = '';
      fileInp.value = '';
      setStatus(':' + saved.emoji.shortcode + ': eklendi.', true);
    } catch (err) {
      setStatus(err.message || 'Emoji eklenemedi.', false);
    } finally {
      btn.disabled = false;
    }
  });

  grid.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-del-emoji]');
    if (!btn) return;
    const id = btn.dataset.delEmoji;
    btn.disabled = true;
    try {
      await adminFetch('/api/admin/emojis/' + encodeURIComponent(id) + '/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      const card = btn.closest('.admin-emoji-card');
      if (card) card.remove();
      setStatus('Emoji silindi.', true);
    } catch (err) {
      btn.disabled = false;
      setStatus(err.message || 'Emoji silinemedi.', false);
    }
  });
})();
