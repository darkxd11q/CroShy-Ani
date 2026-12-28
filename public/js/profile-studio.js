// Birleşik Profil Düzenleyici: Profil Stüdyosu (canlı önizleme + dinamik kaydırma/vurgulama),
// Hakkımda, Sosyal Hesaplar / Favori Şarkı, İsim Rengi tek çatı altında kaydetme ve
// kaydedilmemiş değişiklik uyarısı (Discord tarzı yüzen çubuk + çıkış onay penceresi).
(function () {
  const root = document.getElementById('profileStudio');
  const ownCard = document.getElementById('ownProfileCard');
  if (!root && !ownCard) return;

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
  const clone = (obj) => JSON.parse(JSON.stringify(obj || {}));

  const username = (root && root.dataset.username) || '';
  let savedState = {};
  try {
    savedState = JSON.parse((root && root.dataset.initial) || '{}');
  } catch {
    savedState = {};
  }
  let state = clone(savedState);

  // ---------- Elemanlar ----------
  const previewCard = document.getElementById('studioPreviewCard');
  const previewBanner = document.getElementById('studioPreviewBanner');
  const previewDeco = document.getElementById('studioPreviewDeco');
  const previewStatusDot = document.getElementById('studioPreviewStatusDot');
  const previewNameplate = document.getElementById('studioPreviewNameplate');
  const previewName = document.getElementById('studioPreviewName');
  const previewHandle = document.getElementById('studioPreviewHandle');
  const previewPronouns = document.getElementById('studioPreviewPronouns');
  const previewStatusPill = document.getElementById('studioPreviewStatusPill');

  const ownBanner = document.getElementById('ownProfileBanner');
  const ownDeco = document.getElementById('ownProfileDeco');
  const ownStatusDot = document.getElementById('ownProfileStatusDot');
  const ownNameplate = document.getElementById('ownProfileNameplate');
  const ownName = document.getElementById('ownProfileName');
  const ownHandle = document.getElementById('ownProfileHandle');
  const ownPronouns = document.getElementById('ownProfilePronouns');
  const ownStatusPill = document.getElementById('ownProfileStatusPill');

  const displayNameInp = document.getElementById('stDisplayName');
  const pronounsInp = document.getElementById('stPronouns');
  const statusTextInp = document.getElementById('stStatusText');
  const bannerColorInp = document.getElementById('stBannerColor');
  const themePrimaryInp = document.getElementById('stThemePrimary');
  const themeAccentInp = document.getElementById('stThemeAccent');
  const bannerFileInp = document.getElementById('stBannerFile');
  const bannerRemoveBtn = document.getElementById('stBannerRemove');
  const bannerStatus = document.getElementById('stBannerStatus');
  const resetBtn = document.getElementById('studioResetBtn');
  const themeClearBtn = document.getElementById('stThemeClear');
  const bannerColorClearBtn = document.getElementById('stBannerColorClear');

  // Bio & Sosyal Hesaplar / Favori Şarkı alanları
  const bioEl = document.getElementById('bio');
  const bioForm = document.getElementById('bioForm');
  const socialsForm = document.getElementById('socialsForm');
  const socDiscord = document.getElementById('socDiscord');
  const socTwitch = document.getElementById('socTwitch');
  const socKick = document.getElementById('socKick');
  const socInstagram = document.getElementById('socInstagram');
  const favSongUrl = document.getElementById('favSongUrl');
  const favSongTitle = document.getElementById('favSongTitle');

  // Birleşik kaydetme çubuğu & çıkış onay penceresi
  const unsavedBar = document.getElementById('profileUnsavedBar');
  const unsavedSummary = document.getElementById('profileUnsavedSummary');
  const saveAllBtn = document.getElementById('profileSaveAllBtn');
  const discardBtn = document.getElementById('profileDiscardBtn');
  const leaveModal = document.getElementById('unsavedLeaveModal');
  const leaveSaveBtn = document.getElementById('unsavedSaveLeaveBtn');
  const leaveDiscardBtn = document.getElementById('unsavedDiscardLeaveBtn');
  const leaveCancelBtn = document.getElementById('unsavedCancelLeaveBtn');

  let savedBio = bioEl ? bioEl.value : '';
  const readExtras = () => ({
    discord: socDiscord ? socDiscord.value : '',
    twitch: socTwitch ? socTwitch.value : '',
    kick: socKick ? socKick.value : '',
    instagram: socInstagram ? socInstagram.value : '',
    favoriteSongUrl: favSongUrl ? favSongUrl.value : '',
    favoriteSongTitle: favSongTitle ? favSongTitle.value : '',
  });
  let savedExtras = readExtras();

  let renderedUsernameHtml = '';
  if (ownName && ownName.dataset.renderedUsername) {
    try {
      renderedUsernameHtml = decodeURIComponent(ownName.dataset.renderedUsername);
    } catch {
      renderedUsernameHtml = username;
    }
  }

  // ---------- 1) Canlı Önizleme & Üst Profil Kartı Senkronizasyonu ----------
  function paintCardVisuals(cfg, targets) {
    const pc = cfg || {};
    if (!targets.card) return;
    targets.card.dataset.effect = pc.profileEffect || 'none';
    targets.card.dataset.frame = pc.cardFrame || 'none';
    if (pc.themePrimary) targets.card.style.setProperty('--pc-primary', pc.themePrimary);
    else targets.card.style.removeProperty('--pc-primary');
    if (pc.themeAccent) targets.card.style.setProperty('--pc-accent', pc.themeAccent);
    else targets.card.style.removeProperty('--pc-accent');
    const hasTheme = !!(pc.themePrimary || pc.themeAccent);
    targets.card.classList.toggle('has-custom-theme', hasTheme);

    if (targets.banner) {
      targets.banner.textContent = '';
      const hasBanner = !!(pc.bannerUrl || pc.bannerColor || hasTheme || (pc.profileEffect && pc.profileEffect !== 'none'));
      if (targets.hideEmptyBanner) targets.banner.hidden = !hasBanner;
      if (pc.bannerUrl) {
        const img = document.createElement('img');
        img.src = pc.bannerUrl;
        img.alt = '';
        targets.banner.appendChild(img);
        targets.banner.style.background = '';
      } else if (pc.bannerColor) {
        targets.banner.style.background = pc.bannerColor;
      } else if (hasTheme) {
        targets.banner.style.background =
          'linear-gradient(125deg, ' +
          (pc.themePrimary || '#18142c') +
          ', ' +
          (pc.themeAccent || '#7c3aed') +
          ')';
      } else {
        targets.banner.style.background = '';
      }
    }

    if (targets.deco) targets.deco.dataset.deco = pc.avatarDecoration || 'none';
    if (targets.statusDot) {
      const st = pc.statusState || 'none';
      targets.statusDot.dataset.status = st;
      targets.statusDot.hidden = st === 'none';
      if (STATUS_LABELS[st]) targets.statusDot.title = STATUS_LABELS[st];
    }
    if (targets.nameplate) targets.nameplate.dataset.nameplate = pc.nameplate || 'none';
    if (targets.name) {
      targets.name.dataset.font = pc.nameFont || 'default';
      targets.name.dataset.neffect = pc.nameEffect || 'none';
      if (pc.displayName) {
        targets.name.textContent = pc.displayName;
      } else if (targets.useRenderedHtml && renderedUsernameHtml) {
        targets.name.innerHTML = renderedUsernameHtml;
      } else {
        targets.name.textContent = username;
      }
    }
    if (targets.handle) {
      targets.handle.textContent = pc.displayName ? '@' + username : '';
      targets.handle.hidden = !pc.displayName;
    }
    if (targets.pronouns) {
      targets.pronouns.textContent = pc.pronouns || '';
      targets.pronouns.hidden = !pc.pronouns;
    }
    if (targets.statusPill) {
      const lbl = pc.statusText || STATUS_LABELS[pc.statusState || 'none'] || '';
      targets.statusPill.hidden = !lbl;
      targets.statusPill.textContent = '';
      if (lbl) {
        if (pc.statusState && pc.statusState !== 'none') {
          const d = document.createElement('span');
          d.className = 'status-mini-dot';
          d.dataset.status = pc.statusState;
          targets.statusPill.appendChild(d);
        }
        const t = document.createElement('span');
        t.textContent = lbl;
        targets.statusPill.appendChild(t);
      }
    }
  }

  function paintPreview() {
    paintCardVisuals(state, {
      card: previewCard,
      banner: previewBanner,
      deco: previewDeco,
      statusDot: previewStatusDot,
      nameplate: previewNameplate,
      name: previewName,
      handle: previewHandle,
      pronouns: previewPronouns,
      statusPill: previewStatusPill,
      hideEmptyBanner: false,
      useRenderedHtml: false,
    });
    if (bannerRemoveBtn) bannerRemoveBtn.hidden = !state.bannerUrl;
    if (root) {
      root.querySelectorAll('[data-studio-field]').forEach((btn) => {
        const f = btn.dataset.studioField;
        const v = btn.dataset.studioVal;
        const on = (state[f] || (f === 'nameFont' ? 'default' : 'none')) === v;
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
  }

  function syncOwnProfileCard(pc, nameHtml) {
    if (typeof nameHtml === 'string' && nameHtml.length > 0) {
      renderedUsernameHtml = nameHtml;
      if (ownName) ownName.dataset.renderedUsername = encodeURIComponent(nameHtml);
    }
    paintCardVisuals(pc, {
      card: ownCard,
      banner: ownBanner,
      deco: ownDeco,
      statusDot: ownStatusDot,
      nameplate: ownNameplate,
      name: ownName,
      handle: ownHandle,
      pronouns: ownPronouns,
      statusPill: ownStatusPill,
      hideEmptyBanner: true,
      useRenderedHtml: true,
    });
  }

  // ---------- 2) Kategori Atlama (Dinamik Scroll Hizası) & 1.8 sn Satır Vurgulama ----------
  function computeStickyClearance() {
    const header = document.querySelector('header.site');
    const sticky = document.getElementById('studioStickyPreview');
    const headerH = header ? header.getBoundingClientRect().height : 64;
    const stickyH = sticky ? sticky.getBoundingClientRect().height : 0;
    let stickyTop = 76;
    if (sticky && typeof getComputedStyle === 'function') {
      const parsed = parseFloat(getComputedStyle(sticky).top);
      if (Number.isFinite(parsed)) stickyTop = parsed;
    }
    return Math.round(Math.max(headerH, stickyTop) + stickyH + 16);
  }

  function syncScrollMargins() {
    if (!root) return;
    const clearance = computeStickyClearance();
    root.querySelectorAll('.studio-section[id]').forEach((sec) => {
      sec.style.scrollMarginTop = clearance + 'px';
    });
  }

  let highlightTimer = null;
  let lastHighlighted = null;

  function jumpToSection(targetId, clickedChip) {
    if (!root || !targetId) return false;
    const sec = document.getElementById(targetId);
    if (!sec) return false;

    // Aktif çipi işaretle
    root.querySelectorAll('.studio-jump-chip').forEach((c) => {
      const on = clickedChip ? c === clickedChip : c.dataset.studioJump === targetId;
      c.classList.toggle('active', on);
      if (on) c.setAttribute('aria-current', 'true');
      else c.removeAttribute('aria-current');
    });

    // Üst bar + sticky önizleme yüksekliği + 16px boşluk olacak şekilde dinamik kaydır
    const clearance = computeStickyClearance();
    sec.style.scrollMarginTop = clearance + 'px';
    if (typeof window.scrollTo === 'function') {
      const rect = sec.getBoundingClientRect();
      const targetY = rect.top + (window.scrollY || window.pageYOffset || 0) - clearance;
      window.scrollTo({ top: Math.max(0, targetY), behavior: 'smooth' });
    }

    // ~1.8 sn süren belirgin satır vurgu animasyonu
    if (lastHighlighted && lastHighlighted !== sec) {
      lastHighlighted.classList.remove('is-highlighted');
    }
    if (highlightTimer) clearTimeout(highlightTimer);
    sec.classList.remove('is-highlighted');
    void sec.offsetWidth;
    sec.classList.add('is-highlighted');
    lastHighlighted = sec;
    highlightTimer = setTimeout(() => {
      sec.classList.remove('is-highlighted');
      if (lastHighlighted === sec) lastHighlighted = null;
      highlightTimer = null;
    }, 1850);
    return true;
  }

  window.addEventListener('resize', syncScrollMargins, { passive: true });
  syncScrollMargins();

  // ---------- 3) Birleşik Kaydedilmemiş Değişiklik (isDirty) Yönetimi ----------
  const isBioDirty = () => !!(bioEl && bioEl.value !== savedBio);
  const isExtrasDirty = () => JSON.stringify(readExtras()) !== JSON.stringify(savedExtras);
  const isStudioDirty = () => JSON.stringify(state) !== JSON.stringify(savedState);
  const isNameStyleDirty = () => !!(window.CroshyNameStyle && window.CroshyNameStyle.isDirty());

  let isDirty = false;
  let saving = false;
  let bypassUnload = false;
  let pendingHref = null;

  function syncDirtyBar() {
    const labels = [];
    if (isBioDirty()) labels.push('Hakkımda');
    if (isStudioDirty()) labels.push('Profil Stüdyosu');
    if (isNameStyleDirty()) labels.push('İsim Rengi');
    if (isExtrasDirty()) labels.push('Sosyal & Şarkı');
    isDirty = labels.length > 0;

    if (unsavedBar) {
      unsavedBar.hidden = !isDirty;
      unsavedBar.classList.toggle('is-open', isDirty);
      document.body.classList.toggle('has-unsaved-bar', isDirty);
    }
    if (unsavedSummary) {
      unsavedSummary.textContent = labels.length > 0 ? ' · ' + labels.join(', ') : '';
    }
  }

  function applyInputsFromSaved() {
    if (bioEl) bioEl.value = savedBio;
    if (socDiscord) socDiscord.value = savedExtras.discord;
    if (socTwitch) socTwitch.value = savedExtras.twitch;
    if (socKick) socKick.value = savedExtras.kick;
    if (socInstagram) socInstagram.value = savedExtras.instagram;
    if (favSongUrl) favSongUrl.value = savedExtras.favoriteSongUrl;
    if (favSongTitle) favSongTitle.value = savedExtras.favoriteSongTitle;
    if (displayNameInp) displayNameInp.value = savedState.displayName || '';
    if (pronounsInp) pronounsInp.value = savedState.pronouns || '';
    if (statusTextInp) statusTextInp.value = savedState.statusText || '';
    if (bannerColorInp) bannerColorInp.value = savedState.bannerColor || '#1b1438';
    if (themePrimaryInp) themePrimaryInp.value = savedState.themePrimary || '#1b1438';
    if (themeAccentInp) themeAccentInp.value = savedState.themeAccent || '#7c3aed';
  }

  function discardAll() {
    state = clone(savedState);
    applyInputsFromSaved();
    if (window.CroshyNameStyle && window.CroshyNameStyle.resetToSaved) {
      window.CroshyNameStyle.resetToSaved();
    }
    if (bannerStatus) bannerStatus.textContent = '';
    paintPreview();
    syncDirtyBar();
    toast('Değişiklikler geri alındı.', 'info');
  }

  async function saveAll(opts) {
    if (saving) return false;
    const forcePayload = opts && opts.forcePayload;
    const payload = forcePayload ? clone(forcePayload) : {};

    if (!forcePayload) {
      if (isBioDirty()) payload.bio = bioEl.value;
      if (isExtrasDirty()) {
        const ex = readExtras();
        payload.socialLinks = {
          discord: ex.discord,
          twitch: ex.twitch,
          kick: ex.kick,
          instagram: ex.instagram,
        };
        payload.favoriteSong = {
          url: ex.favoriteSongUrl,
          title: ex.favoriteSongTitle,
        };
      }
      if (isNameStyleDirty() && window.CroshyNameStyle) {
        payload.nameStyle = window.CroshyNameStyle.getState();
      }
      if (isStudioDirty()) {
        payload.customization = state;
      }
    }

    if (Object.keys(payload).length === 0) {
      syncDirtyBar();
      return true;
    }

    saving = true;
    const prevBtnTxt = saveAllBtn ? saveAllBtn.textContent : '';
    if (saveAllBtn) {
      saveAllBtn.disabled = true;
      saveAllBtn.textContent = 'Kaydediliyor…';
    }
    if (discardBtn) discardBtn.disabled = true;
    if (leaveSaveBtn) leaveSaveBtn.disabled = true;

    try {
      const res = await fetch('/api/profile/save-all', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const d = await res.json().catch(() => ({}));
      if (res.status === 401) {
        if (window.openAuthModal) window.openAuthModal('login');
        else location.href = '/login?next=/profile';
        return false;
      }
      if (!res.ok) throw new Error(d.error || 'Değişiklikler kaydedilemedi.');

      if (Object.prototype.hasOwnProperty.call(payload, 'bio')) {
        savedBio = d.bio != null ? d.bio : (bioEl ? bioEl.value : '');
        if (bioEl) bioEl.value = savedBio;
      }
      if (Object.prototype.hasOwnProperty.call(payload, 'socialLinks') || Object.prototype.hasOwnProperty.call(payload, 'favoriteSong')) {
        const s = d.socialLinks || {};
        const f = d.favoriteSong || {};
        if (socDiscord) socDiscord.value = s.discord || '';
        if (socTwitch) socTwitch.value = s.twitch || '';
        if (socKick) socKick.value = s.kick || '';
        if (socInstagram) socInstagram.value = s.instagram || '';
        if (favSongUrl) favSongUrl.value = f.url || '';
        if (favSongTitle) favSongTitle.value = f.title || '';
        savedExtras = readExtras();
      }
      if (Object.prototype.hasOwnProperty.call(payload, 'nameStyle') && window.CroshyNameStyle) {
        window.CroshyNameStyle.markSaved(d.nameStyle || { type: 'none' });
      }
      if (Object.prototype.hasOwnProperty.call(payload, 'customization')) {
        savedState = clone(d.customization || payload.customization);
        state = clone(savedState);
        applyInputsFromSaved();
      }

      if (bannerStatus) bannerStatus.textContent = '';
      paintPreview();
      syncOwnProfileCard(savedState, d.nameHtml);
      syncDirtyBar();
      toast((opts && opts.toastMsg) || 'Profil değişikliklerin kaydedildi.', 'ok');
      return true;
    } catch (err) {
      toast(err.message || 'Değişiklikler kaydedilemedi.', 'err');
      return false;
    } finally {
      saving = false;
      if (saveAllBtn) {
        saveAllBtn.disabled = false;
        saveAllBtn.textContent = prevBtnTxt || 'Değişiklikleri Kaydet';
      }
      if (discardBtn) discardBtn.disabled = false;
      if (leaveSaveBtn) leaveSaveBtn.disabled = false;
    }
  }

  // ---------- 4) Stüdyo & Form Olayları ----------
  if (root) {
    root.addEventListener('click', (e) => {
      const jump = e.target.closest('[data-studio-jump]');
      if (jump) {
        e.preventDefault();
        e.stopPropagation();
        jumpToSection(jump.dataset.studioJump, jump);
        return;
      }
      const opt = e.target.closest('[data-studio-field]');
      if (opt) {
        state[opt.dataset.studioField] = opt.dataset.studioVal;
        paintPreview();
        syncDirtyBar();
        return;
      }
      const preset = e.target.closest('[data-theme-preset]');
      if (preset) {
        state.themePrimary = preset.dataset.primary || '';
        state.themeAccent = preset.dataset.accent || '';
        if (themePrimaryInp && state.themePrimary) themePrimaryInp.value = state.themePrimary;
        if (themeAccentInp && state.themeAccent) themeAccentInp.value = state.themeAccent;
        paintPreview();
        syncDirtyBar();
      }
    });
  }

  if (displayNameInp) {
    displayNameInp.addEventListener('input', () => {
      state.displayName = displayNameInp.value.slice(0, 24);
      paintPreview();
      syncDirtyBar();
    });
  }
  if (pronounsInp) {
    pronounsInp.addEventListener('input', () => {
      state.pronouns = pronounsInp.value.slice(0, 24);
      paintPreview();
      syncDirtyBar();
    });
  }
  if (statusTextInp) {
    statusTextInp.addEventListener('input', () => {
      state.statusText = statusTextInp.value.slice(0, 60);
      paintPreview();
      syncDirtyBar();
    });
  }
  if (bannerColorInp) {
    bannerColorInp.addEventListener('input', () => {
      state.bannerColor = bannerColorInp.value;
      paintPreview();
      syncDirtyBar();
    });
  }
  if (bannerColorClearBtn) {
    bannerColorClearBtn.addEventListener('click', () => {
      state.bannerColor = '';
      paintPreview();
      syncDirtyBar();
    });
  }
  if (themePrimaryInp) {
    themePrimaryInp.addEventListener('input', () => {
      state.themePrimary = themePrimaryInp.value;
      paintPreview();
      syncDirtyBar();
    });
  }
  if (themeAccentInp) {
    themeAccentInp.addEventListener('input', () => {
      state.themeAccent = themeAccentInp.value;
      paintPreview();
      syncDirtyBar();
    });
  }
  if (themeClearBtn) {
    themeClearBtn.addEventListener('click', () => {
      state.themePrimary = '';
      state.themeAccent = '';
      paintPreview();
      syncDirtyBar();
    });
  }
  if (bannerRemoveBtn) {
    bannerRemoveBtn.addEventListener('click', () => {
      state.bannerUrl = '';
      state.bannerPublicId = '';
      if (bannerStatus) bannerStatus.textContent = '';
      paintPreview();
      syncDirtyBar();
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
        if (bannerStatus) { bannerStatus.textContent = 'Afiş hazır — alttaki Değişiklikleri Kaydet düğmesine bas.'; bannerStatus.className = 'avatar-status ok'; }
        paintPreview();
        syncDirtyBar();
      } catch (err) {
        const msg = (window.translateUploadError ? window.translateUploadError(err.message) : err.message) || 'Afiş yüklenemedi.';
        if (bannerStatus) { bannerStatus.textContent = msg; bannerStatus.className = 'avatar-status err'; }
        toast(msg, 'err');
      }
    });
  }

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
      state = clone(blank);
      paintPreview();
      saveAll({ forcePayload: { customization: blank }, toastMsg: 'Profil görünümü varsayılana sıfırlandı.' });
    });
  }

  [bioEl, socDiscord, socTwitch, socKick, socInstagram, favSongUrl, favSongTitle].forEach((inp) => {
    if (inp) inp.addEventListener('input', syncDirtyBar);
  });
  [bioForm, socialsForm].forEach((f) => {
    if (!f) return;
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      saveAll();
    });
  });

  document.addEventListener('croshy:profile-field-change', syncDirtyBar);
  if (saveAllBtn) saveAllBtn.addEventListener('click', () => saveAll());
  if (discardBtn) discardBtn.addEventListener('click', discardAll);

  // ---------- 5) Sayfadan Çıkış Koruması (Modal + beforeunload) ----------
  function closeLeaveModal() {
    if (leaveModal) leaveModal.hidden = true;
    pendingHref = null;
  }

  function openLeaveModal(href) {
    pendingHref = href;
    if (!leaveModal) {
      if (confirm('Kaydedilmemiş değişikliklerin var. Kaydetmeden çıkmak istiyor musun?')) {
        bypassUnload = true;
        location.assign(href);
      }
      return;
    }
    leaveModal.hidden = false;
    if (leaveSaveBtn) leaveSaveBtn.focus();
  }

  if (leaveCancelBtn) leaveCancelBtn.addEventListener('click', closeLeaveModal);
  if (leaveModal) {
    leaveModal.addEventListener('click', (e) => {
      if (e.target === leaveModal) closeLeaveModal();
    });
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && leaveModal && !leaveModal.hidden) closeLeaveModal();
  });

  if (leaveDiscardBtn) {
    leaveDiscardBtn.addEventListener('click', () => {
      const target = pendingHref;
      isDirty = false;
      bypassUnload = true;
      closeLeaveModal();
      if (target) location.assign(target);
    });
  }
  if (leaveSaveBtn) {
    leaveSaveBtn.addEventListener('click', async () => {
      const target = pendingHref;
      const ok = await saveAll();
      if (ok) {
        bypassUnload = true;
        closeLeaveModal();
        if (target) location.assign(target);
      }
    });
  }

  document.addEventListener('click', (e) => {
    if (!isDirty) return;
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const link = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!link) return;
    if (link.hasAttribute('download') || link.target === '_blank') return;
    const rawHref = link.getAttribute('href') || '';
    if (!rawHref || rawHref.startsWith('#') || /^(mailto:|tel:|javascript:)/i.test(rawHref)) return;
    try {
      const url = new URL(link.href, location.href);
      if (url.origin === location.origin && url.pathname === location.pathname && url.search === location.search) return;
    } catch {}
    e.preventDefault();
    openLeaveModal(link.href);
  });

  window.addEventListener('beforeunload', (e) => {
    if (!isDirty || bypassUnload) return;
    e.preventDefault();
    e.returnValue = '';
  });

  window.CroshyProfileEditor = {
    isDirty: () => isDirty,
    saveAll,
    discardAll,
    jumpToSection,
    computeStickyClearance,
    syncOwnProfileCard,
  };

  paintPreview();
  syncDirtyBar();
})();
