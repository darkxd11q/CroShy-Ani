// Discord Nitro tarzı Profil Stüdyosu — canlı önizleme, afiş yükleme ve kayıt.
(function () {
  const root = document.getElementById('profileStudio');
  if (!root) return;

  let state = {};
  try {
    state = JSON.parse(root.dataset.initial || '{}');
  } catch {
    state = {};
  }
  const username = root.dataset.username || '';
  const STATUS_LABELS = {
    none: '',
    online: 'Çevrimiçi',
    idle: 'Boşta',
    dnd: 'Rahatsız Etmeyin',
    focus: 'Odakta',
    gaming: 'Oyunda',
    music: 'Müzikte',
  };
  const MAX_BANNER_BYTES = 8 * 1024 * 1024;
  const toast = (m, t) => window.showToast && window.showToast(m, t);

  const previewCard = document.getElementById('studioPreviewCard');
  const previewBanner = document.getElementById('studioPreviewBanner');
  const previewDeco = document.getElementById('studioPreviewDeco');
  const previewStatusDot = document.getElementById('studioPreviewStatusDot');
  const previewNameplate = document.getElementById('studioPreviewNameplate');
  const previewName = document.getElementById('studioPreviewName');
  const previewHandle = document.getElementById('studioPreviewHandle');
  const previewPronouns = document.getElementById('studioPreviewPronouns');
  const previewStatusPill = document.getElementById('studioPreviewStatusPill');

  const displayNameInp = document.getElementById('stDisplayName');
  const pronounsInp = document.getElementById('stPronouns');
  const statusTextInp = document.getElementById('stStatusText');
  const bannerColorInp = document.getElementById('stBannerColor');
  const themePrimaryInp = document.getElementById('stThemePrimary');
  const themeAccentInp = document.getElementById('stThemeAccent');
  const bannerFileInp = document.getElementById('stBannerFile');
  const bannerRemoveBtn = document.getElementById('stBannerRemove');
  const bannerStatus = document.getElementById('stBannerStatus');
  const saveBtn = document.getElementById('studioSaveBtn');
  const resetBtn = document.getElementById('studioResetBtn');
  const themeClearBtn = document.getElementById('stThemeClear');
  const bannerColorClearBtn = document.getElementById('stBannerColorClear');

  function paintPreview() {
    if (!previewCard) return;
    previewCard.dataset.effect = state.profileEffect || 'none';
    previewCard.dataset.frame = state.cardFrame || 'none';
    if (state.themePrimary) previewCard.style.setProperty('--pc-primary', state.themePrimary);
    else previewCard.style.removeProperty('--pc-primary');
    if (state.themeAccent) previewCard.style.setProperty('--pc-accent', state.themeAccent);
    else previewCard.style.removeProperty('--pc-accent');
    previewCard.classList.toggle('has-custom-theme', !!(state.themePrimary || state.themeAccent));

    if (previewBanner) {
      previewBanner.textContent = '';
      if (state.bannerUrl) {
        const img = document.createElement('img');
        img.src = state.bannerUrl;
        img.alt = '';
        previewBanner.appendChild(img);
        previewBanner.style.background = '';
      } else if (state.bannerColor) {
        previewBanner.style.background = state.bannerColor;
      } else if (state.themePrimary || state.themeAccent) {
        previewBanner.style.background =
          'linear-gradient(125deg, ' +
          (state.themePrimary || '#18142c') +
          ', ' +
          (state.themeAccent || '#7c3aed') +
          ')';
      } else {
        previewBanner.style.background = '';
      }
    }

    if (previewDeco) previewDeco.dataset.deco = state.avatarDecoration || 'none';
    if (previewStatusDot) {
      const st = state.statusState || 'none';
      previewStatusDot.dataset.status = st;
      previewStatusDot.hidden = st === 'none';
    }
    if (previewNameplate) previewNameplate.dataset.nameplate = state.nameplate || 'none';
    if (previewName) {
      previewName.dataset.font = state.nameFont || 'default';
      previewName.dataset.neffect = state.nameEffect || 'none';
      previewName.textContent = state.displayName || username;
    }
    if (previewHandle) {
      previewHandle.textContent = state.displayName ? '@' + username : '';
      previewHandle.hidden = !state.displayName;
    }
    if (previewPronouns) {
      previewPronouns.textContent = state.pronouns || '';
      previewPronouns.hidden = !state.pronouns;
    }
    if (previewStatusPill) {
      const lbl = state.statusText || STATUS_LABELS[state.statusState || 'none'] || '';
      previewStatusPill.hidden = !lbl;
      previewStatusPill.textContent = '';
      if (lbl) {
        if (state.statusState && state.statusState !== 'none') {
          const d = document.createElement('span');
          d.className = 'status-mini-dot';
          d.dataset.status = state.statusState;
          previewStatusPill.appendChild(d);
        }
        const t = document.createElement('span');
        t.textContent = lbl;
        previewStatusPill.appendChild(t);
      }
    }

    if (bannerRemoveBtn) bannerRemoveBtn.hidden = !state.bannerUrl;
    root.querySelectorAll('[data-studio-field]').forEach((btn) => {
      const f = btn.dataset.studioField;
      const v = btn.dataset.studioVal;
      const on = (state[f] || (f === 'nameFont' ? 'default' : 'none')) === v;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  root.addEventListener('click', (e) => {
    const jump = e.target.closest('[data-studio-jump]');
    if (jump) {
      const targetId = jump.dataset.studioJump;
      const sec = targetId && document.getElementById(targetId);
      root.querySelectorAll('.studio-jump-chip').forEach((c) => c.classList.toggle('active', c === jump));
      if (sec) {
        const sticky = document.getElementById('studioStickyPreview');
        const offset = (sticky ? sticky.offsetHeight : 0) + 92;
        const top = sec.getBoundingClientRect().top + window.scrollY - offset;
        window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
      }
      return;
    }
    const opt = e.target.closest('[data-studio-field]');
    if (opt) {
      state[opt.dataset.studioField] = opt.dataset.studioVal;
      paintPreview();
      return;
    }
    const preset = e.target.closest('[data-theme-preset]');
    if (preset) {
      state.themePrimary = preset.dataset.primary || '';
      state.themeAccent = preset.dataset.accent || '';
      if (themePrimaryInp && state.themePrimary) themePrimaryInp.value = state.themePrimary;
      if (themeAccentInp && state.themeAccent) themeAccentInp.value = state.themeAccent;
      paintPreview();
    }
  });

  if (displayNameInp) {
    displayNameInp.addEventListener('input', () => {
      state.displayName = displayNameInp.value.slice(0, 24);
      paintPreview();
    });
  }
  if (pronounsInp) {
    pronounsInp.addEventListener('input', () => {
      state.pronouns = pronounsInp.value.slice(0, 24);
      paintPreview();
    });
  }
  if (statusTextInp) {
    statusTextInp.addEventListener('input', () => {
      state.statusText = statusTextInp.value.slice(0, 60);
      paintPreview();
    });
  }
  if (bannerColorInp) {
    bannerColorInp.addEventListener('input', () => {
      state.bannerColor = bannerColorInp.value;
      paintPreview();
    });
  }
  if (bannerColorClearBtn) {
    bannerColorClearBtn.addEventListener('click', () => {
      state.bannerColor = '';
      paintPreview();
    });
  }
  if (themePrimaryInp) {
    themePrimaryInp.addEventListener('input', () => {
      state.themePrimary = themePrimaryInp.value;
      paintPreview();
    });
  }
  if (themeAccentInp) {
    themeAccentInp.addEventListener('input', () => {
      state.themeAccent = themeAccentInp.value;
      paintPreview();
    });
  }
  if (themeClearBtn) {
    themeClearBtn.addEventListener('click', () => {
      state.themePrimary = '';
      state.themeAccent = '';
      paintPreview();
    });
  }
  if (bannerRemoveBtn) {
    bannerRemoveBtn.addEventListener('click', () => {
      state.bannerUrl = '';
      state.bannerPublicId = '';
      if (bannerStatus) bannerStatus.textContent = '';
      paintPreview();
    });
  }

  if (bannerFileInp) {
    bannerFileInp.addEventListener('change', async () => {
      const file = bannerFileInp.files && bannerFileInp.files[0];
      bannerFileInp.value = '';
      if (!file) return;
      if (!file.type || !file.type.startsWith('image/')) {
        toast('Afiş için yalnızca görsel veya GIF seçebilirsin.', 'err');
        return;
      }
      if (file.size > MAX_BANNER_BYTES && file.type === 'image/gif') {
        toast('GIF afiş en fazla 8 MB olabilir.', 'err');
        return;
      }
      if (bannerStatus) { bannerStatus.textContent = 'Afiş yükleniyor…'; bannerStatus.className = 'avatar-status'; }
      try {
        let uploadFile = file;
        if (file.type !== 'image/gif' && typeof window.compressImage === 'function') {
          try { uploadFile = await window.compressImage(file, MAX_BANNER_BYTES); } catch {}
        }
        const target = await window.cloudUploadTarget('banner', 'image');
        const fd = new FormData();
        fd.append('file', uploadFile);
        Object.entries(target.fields).forEach(([k, v]) => fd.append(k, v));
        const res = await fetch(target.url, { method: 'POST', body: fd });
        const d = await res.json().catch(() => ({}));
        if (!d.secure_url) {
          throw new Error((d.error && d.error.message) || 'Afiş yüklenemedi.');
        }
        state.bannerUrl = d.secure_url;
        state.bannerPublicId = d.public_id || '';
        if (bannerStatus) { bannerStatus.textContent = 'Afiş hazır — Kaydet düğmesine bas.'; bannerStatus.className = 'avatar-status ok'; }
        paintPreview();
      } catch (err) {
        const msg = (window.translateUploadError ? window.translateUploadError(err.message) : err.message) || 'Afiş yüklenemedi.';
        if (bannerStatus) { bannerStatus.textContent = msg; bannerStatus.className = 'avatar-status err'; }
        toast(msg, 'err');
      }
    });
  }

  async function saveState(payload, msg) {
    if (saveBtn) saveBtn.disabled = true;
    try {
      const res = await fetch('/api/profile/customization', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const d = await res.json().catch(() => ({}));
      if (res.status === 401) {
        if (window.openAuthModal) window.openAuthModal('login');
        else location.href = '/login?next=/profile';
        return;
      }
      if (!res.ok) throw new Error(d.error || 'Kaydedilemedi.');
      state = d.customization || payload;
      paintPreview();
      if (bannerStatus) bannerStatus.textContent = '';
      toast(msg || 'Profil görünümü kaydedildi.', 'ok');
    } catch (err) {
      toast(err.message || 'Kaydedilemedi.', 'err');
    } finally {
      if (saveBtn) saveBtn.disabled = false;
    }
  }

  if (saveBtn) saveBtn.addEventListener('click', () => saveState(state, 'Profil özelleştirmelerin kaydedildi.'));
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      if (!confirm('Tüm profil özelleştirmeleri (afiş, efekt, dekorasyon, tema) sıfırlansın mı?')) return;
      const blank = {
        displayName: '',
        pronouns: '',
        bannerUrl: '',
        bannerPublicId: '',
        bannerColor: '',
        themePrimary: '',
        themeAccent: '',
        avatarDecoration: 'none',
        profileEffect: 'none',
        nameplate: 'none',
        cardFrame: 'none',
        nameFont: 'default',
        nameEffect: 'none',
        statusState: 'none',
        statusText: '',
      };
      if (displayNameInp) displayNameInp.value = '';
      if (pronounsInp) pronounsInp.value = '';
      if (statusTextInp) statusTextInp.value = '';
      saveState(blank, 'Profil görünümü varsayılana sıfırlandı.');
    });
  }

  paintPreview();
})();
