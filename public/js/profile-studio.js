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
  function clampInt(val, min, max, fallback) {
    if (val === undefined || val === null || val === '') return fallback;
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Math.round(n)));
  }
  function normalizeLocalState(raw) {
    const o = raw && typeof raw === 'object' ? clone(raw) : {};
    o.bannerZoom = clampInt(o.bannerZoom, 100, 250, 100);
    o.bannerPosX = clampInt(o.bannerPosX, 0, 100, 50);
    o.bannerPosY = clampInt(o.bannerPosY, 0, 100, 50);
    return o;
  }
  let savedState = {};
  try {
    savedState = normalizeLocalState(JSON.parse((root && root.dataset.initial) || '{}'));
  } catch {
    savedState = normalizeLocalState({});
  }
  let state = clone(savedState);

  // CroShy Puanı & Mağaza durumu
  let pointsBalance = Number((root && root.dataset.points) || 0) || 0;
  let unlockedKeys = new Set();
  try {
    const arr = JSON.parse((root && root.dataset.unlocked) || '[]');
    if (Array.isArray(arr)) arr.forEach((k) => unlockedKeys.add(k));
  } catch {}
  const unlockBar = document.getElementById('studioShopUnlockBar');
  const unlockText = document.getElementById('studioShopUnlockText');
  const unlockBtn = document.getElementById('studioShopUnlockBtn');
  let activeLockedShop = null; // { type, id, cost, label }

  function syncPointsDisplay(newBal) {
    if (typeof newBal === 'number' && Number.isFinite(newBal)) pointsBalance = Math.max(0, newBal);
    document.querySelectorAll('[data-points-balance]').forEach((el) => {
      el.textContent = String(pointsBalance);
    });
  }

  function findLockedInState() {
    if (!root) return null;
    const fields = ['avatarDecoration', 'profileEffect', 'nameplate'];
    for (const f of fields) {
      const val = state[f];
      if (!val || val === 'none') continue;
      const card = root.querySelector('.studio-shop-card[data-shop-type="' + f + '"][data-shop-id="' + val + '"]');
      if (card && !unlockedKeys.has(f + ':' + val)) {
        return {
          type: f,
          id: val,
          cost: Number(card.dataset.shopCost || 0),
          label: card.dataset.shopLabel || val,
          card,
        };
      }
    }
    return null;
  }

  function syncShopUnlockBar() {
    activeLockedShop = findLockedInState();
    if (!unlockBar) return;
    if (!activeLockedShop) {
      unlockBar.hidden = true;
      return;
    }
    unlockBar.hidden = false;
    if (unlockText) {
      unlockText.textContent = 'Önizleme: ' + activeLockedShop.label + ' (' + activeLockedShop.cost + ' Puan)';
    }
    if (unlockBtn) {
      unlockBtn.textContent = activeLockedShop.cost + ' Puan ile Aç';
      unlockBtn.disabled = false;
    }
  }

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
  const previewBio = document.getElementById('studioPreviewBio');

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
  const bannerEditor = document.getElementById('stBannerEditor');
  const bannerStage = document.getElementById('stBannerStage');
  const bannerStageImg = document.getElementById('stBannerStageImg');
  const bannerZoomInp = document.getElementById('stBannerZoom');
  const bannerZoomVal = document.getElementById('stBannerZoomVal');
  const bannerPosXInp = document.getElementById('stBannerPosX');
  const bannerPosXVal = document.getElementById('stBannerPosXVal');
  const bannerPosYInp = document.getElementById('stBannerPosY');
  const bannerPosYVal = document.getElementById('stBannerPosYVal');
  const bannerCenterBtn = document.getElementById('stBannerCenterBtn');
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

  // İnce Bildirim Tercihleri & Sessiz Saatler
  const notifPrefsBox = document.getElementById('notifPrefsBox');
  const notifQuietEnabled = document.getElementById('notifQuietEnabled');
  const notifQuietStart = document.getElementById('notifQuietStart');
  const notifQuietEnd = document.getElementById('notifQuietEnd');
  const readNotifPrefs = () => {
    if (!notifPrefsBox) return null;
    const obj = {};
    notifPrefsBox.querySelectorAll('[data-notif-pref]').forEach((cb) => {
      obj[cb.dataset.notifPref] = !!cb.checked;
    });
    obj.quiet_enabled = !!(notifQuietEnabled && notifQuietEnabled.checked);
    obj.quiet_start = (notifQuietStart && notifQuietStart.value) || '00:00';
    obj.quiet_end = (notifQuietEnd && notifQuietEnd.value) || '09:00';
    return obj;
  };
  let savedNotifPrefs = readNotifPrefs();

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
  function applyBannerImgStyle(img, pc) {
    if (!img) return;
    const zoom = clampInt(pc && pc.bannerZoom, 100, 250, 100);
    const posX = clampInt(pc && pc.bannerPosX, 0, 100, 50);
    const posY = clampInt(pc && pc.bannerPosY, 0, 100, 50);
    const scale = Number((zoom / 100).toFixed(3));
    img.style.objectPosition = posX + '% ' + posY + '%';
    img.style.transform = 'scale(' + scale + ')';
    img.style.transformOrigin = posX + '% ' + posY + '%';
  }

  function syncBannerEditor() {
    const hasUrl = !!state.bannerUrl;
    if (bannerEditor) bannerEditor.hidden = !hasUrl;
    if (bannerStageImg) {
      if (hasUrl) {
        if (bannerStageImg.getAttribute('src') !== state.bannerUrl) {
          bannerStageImg.src = state.bannerUrl;
        }
        applyBannerImgStyle(bannerStageImg, state);
      } else {
        bannerStageImg.removeAttribute('src');
      }
    }
    const z = clampInt(state.bannerZoom, 100, 250, 100);
    const x = clampInt(state.bannerPosX, 0, 100, 50);
    const y = clampInt(state.bannerPosY, 0, 100, 50);
    if (bannerZoomInp) bannerZoomInp.value = String(z);
    if (bannerZoomVal) bannerZoomVal.textContent = '%' + z;
    if (bannerPosXInp) bannerPosXInp.value = String(x);
    if (bannerPosXVal) bannerPosXVal.textContent = '%' + x;
    if (bannerPosYInp) bannerPosYInp.value = String(y);
    if (bannerPosYVal) bannerPosYVal.textContent = '%' + y;
  }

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
      const hasBanner = !!(pc.bannerUrl || pc.bannerColor || hasTheme || (pc.profileEffect && pc.profileEffect !== 'none'));
      if (targets.hideEmptyBanner) targets.banner.hidden = !hasBanner;
      if (pc.bannerUrl) {
        let img = targets.banner.querySelector('img');
        if (!img || img.getAttribute('src') !== pc.bannerUrl) {
          targets.banner.textContent = '';
          img = document.createElement('img');
          img.src = pc.bannerUrl;
          img.alt = '';
          targets.banner.appendChild(img);
        }
        applyBannerImgStyle(img, pc);
        targets.banner.style.background = '';
      } else {
        targets.banner.textContent = '';
        if (pc.bannerColor) {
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
      } else if (targets.useLiveNameStyle && window.CroshyNameStyle && window.CroshyNameStyle.renderInto) {
        window.CroshyNameStyle.renderInto(targets.name);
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
      useRenderedHtml: true,
      useLiveNameStyle: true,
    });
    if (previewBio && bioEl) {
      const b = bioEl.value.trim();
      previewBio.textContent = b;
      previewBio.hidden = !b;
    }
    if (bannerRemoveBtn) bannerRemoveBtn.hidden = !state.bannerUrl;
    syncBannerEditor();
    if (root) {
      root.querySelectorAll('[data-studio-field]').forEach((btn) => {
        const f = btn.dataset.studioField;
        const v = btn.dataset.studioVal;
        const on = (state[f] || (f === 'nameFont' ? 'default' : 'none')) === v;
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      root.querySelectorAll('[data-theme-preset]').forEach((btn) => {
        const p = (btn.dataset.primary || '').toLowerCase();
        const a = (btn.dataset.accent || '').toLowerCase();
        const on = !!p && (state.themePrimary || '').toLowerCase() === p && (state.themeAccent || '').toLowerCase() === a;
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
      useLiveNameStyle: false,
    });
  }

  // ---------- 2) Kategori Atlama (Dinamik Scroll Hizası) & 1.8 sn Satır Vurgulama ----------
  function computeStickyClearance(targetEl) {
    const header = document.querySelector('header.site');
    const sticky = document.getElementById('studioStickyPreview');
    const headerH = header ? header.getBoundingClientRect().height : 64;
    if (!sticky) return Math.round(headerH + 16);

    const sRect = sticky.getBoundingClientRect();
    const tRect = targetEl && targetEl.getBoundingClientRect ? targetEl.getBoundingClientRect() : null;
    // Masaüstü 2 sütunlu split düzende sticky önizleme sol taraftadır; sağ sütunu örtmez.
    if (
      tRect &&
      Number.isFinite(sRect.right) &&
      Number.isFinite(tRect.left) &&
      sRect.width > 0 &&
      tRect.width > 0 &&
      sRect.right <= tRect.left + 4
    ) {
      return Math.round(headerH + 20);
    }

    const stickyH = sRect.height || 0;
    let stickyTop = 76;
    if (typeof getComputedStyle === 'function') {
      const parsed = parseFloat(getComputedStyle(sticky).top);
      if (Number.isFinite(parsed)) stickyTop = parsed;
    }
    return Math.round(Math.max(headerH, stickyTop) + stickyH + 16);
  }

  function syncScrollMargins() {
    if (!root) return;
    root.querySelectorAll('.studio-section[id]').forEach((sec) => {
      sec.style.scrollMarginTop = computeStickyClearance(sec) + 'px';
    });
  }

  let highlightTimer = null;
  let lastHighlighted = null;

  function jumpToSection(targetId, clickedChip) {
    if (!root || !targetId) return false;
    const sec = document.getElementById(targetId);
    if (!sec) return false;

    const acc = sec.closest('details.acc');
    if (acc && !acc.open) acc.open = true;

    // Aktif çipi işaretle (hem data-target hem data-studio-jump uyumlu)
    root.querySelectorAll('.studio-jump-chip').forEach((c) => {
      const chipTarget = c.dataset.target || c.dataset.studioJump;
      const on = clickedChip ? c === clickedChip : chipTarget === targetId;
      c.classList.toggle('active', on);
      if (on) c.setAttribute('aria-current', 'true');
      else c.removeAttribute('aria-current');
    });

    // Dinamik kaydırma ofseti (2 sütun masaüstü vs tek sütun mobil)
    const clearance = computeStickyClearance(sec);
    sec.style.scrollMarginTop = clearance + 'px';
    if (typeof window.scrollTo === 'function') {
      const rect = sec.getBoundingClientRect();
      const targetY = rect.top + (window.scrollY || window.pageYOffset || 0) - clearance;
      window.scrollTo({ top: Math.max(0, targetY), behavior: 'smooth' });
    }

    // Her tıklamada (aynı kategoriye tekrar tıklansa bile) reflow sonrası 1.8 sn vurgu animasyonu
    document.querySelectorAll('.studio-section.is-highlighted').forEach((el) => {
      el.classList.remove('is-highlighted');
    });
    if (highlightTimer) clearTimeout(highlightTimer);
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
  function sameFlatObj(a, b) {
    const ka = Object.keys(a || {});
    const kb = Object.keys(b || {});
    if (ka.length !== kb.length) return false;
    for (let i = 0; i < ka.length; i++) {
      const k = ka[i];
      if (!Object.prototype.hasOwnProperty.call(b, k) || a[k] !== b[k]) return false;
    }
    return true;
  }
  const isBioDirty = () => !!(bioEl && bioEl.value !== savedBio);
  const isExtrasDirty = () => !sameFlatObj(readExtras(), savedExtras);
  const isStudioDirty = () => !sameFlatObj(state, savedState);
  const isNameStyleDirty = () => !!(window.CroshyNameStyle && window.CroshyNameStyle.isDirty());
  const isNotifPrefsDirty = () => !!(savedNotifPrefs && !sameFlatObj(readNotifPrefs(), savedNotifPrefs));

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
    if (isNotifPrefsDirty()) labels.push('Bildirimler');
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
    if (notifPrefsBox && savedNotifPrefs) {
      notifPrefsBox.querySelectorAll('[data-notif-pref]').forEach((cb) => {
        cb.checked = savedNotifPrefs[cb.dataset.notifPref] !== false;
      });
      if (notifQuietEnabled) notifQuietEnabled.checked = !!savedNotifPrefs.quiet_enabled;
      if (notifQuietStart) notifQuietStart.value = savedNotifPrefs.quiet_start || '00:00';
      if (notifQuietEnd) notifQuietEnd.value = savedNotifPrefs.quiet_end || '09:00';
    }
  }

  function discardAll(opts) {
    state = clone(savedState);
    applyInputsFromSaved();
    if (window.CroshyNameStyle && window.CroshyNameStyle.resetToSaved) {
      window.CroshyNameStyle.resetToSaved();
    }
    if (bannerStatus) bannerStatus.textContent = '';
    paintPreview();
    syncOwnProfileCard(savedState);
    syncDirtyBar();
    if (!opts || !opts.silent) toast('Kaydedilmemiş değişiklikler sıfırlandı.', 'info');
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
        const lockedItem = findLockedInState();
        if (lockedItem) {
          toast('“' + lockedItem.label + '” öğesini kaydetmeden önce ' + lockedItem.cost + ' CroShy Puanı ile açmalısın.', 'warn');
          syncShopUnlockBar();
          return false;
        }
        payload.customization = state;
      }
      if (isNotifPrefsDirty()) {
        payload.notificationPrefs = readNotifPrefs();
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
        savedState = normalizeLocalState(d.customization || payload.customization);
        state = clone(savedState);
        applyInputsFromSaved();
      }
      if (Object.prototype.hasOwnProperty.call(payload, 'notificationPrefs')) {
        savedNotifPrefs = clone(d.notificationPrefs || payload.notificationPrefs);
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
        saveAllBtn.textContent = prevBtnTxt || 'Kaydet';
      }
      if (discardBtn) discardBtn.disabled = false;
      if (leaveSaveBtn) leaveSaveBtn.disabled = false;
    }
  }

  // ---------- 4) Stüdyo & Form Olayları ----------
  if (root) {
    root.addEventListener('click', (e) => {
      const jump = e.target.closest('[data-studio-jump], [data-target]');
      if (jump && jump.classList.contains('studio-jump-chip')) {
        e.preventDefault();
        e.stopPropagation();
        jumpToSection(jump.dataset.target || jump.dataset.studioJump, jump);
        return;
      }
      const opt = e.target.closest('[data-studio-field]');
      if (opt) {
        state[opt.dataset.studioField] = opt.dataset.studioVal;
        paintPreview();
        syncShopUnlockBar();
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
      state.bannerZoom = 100;
      state.bannerPosX = 50;
      state.bannerPosY = 50;
      if (bannerStatus) bannerStatus.textContent = '';
      paintPreview();
      syncDirtyBar();
    });
  }

  // Afiş Büyüklük (Zoom) & Konum Kaydırıcıları + Sürükle-Konumlandır
  if (bannerZoomInp) {
    bannerZoomInp.addEventListener('input', () => {
      state.bannerZoom = clampInt(bannerZoomInp.value, 100, 250, 100);
      paintPreview();
      syncDirtyBar();
    });
  }
  if (bannerPosXInp) {
    bannerPosXInp.addEventListener('input', () => {
      state.bannerPosX = clampInt(bannerPosXInp.value, 0, 100, 50);
      paintPreview();
      syncDirtyBar();
    });
  }
  if (bannerPosYInp) {
    bannerPosYInp.addEventListener('input', () => {
      state.bannerPosY = clampInt(bannerPosYInp.value, 0, 100, 50);
      paintPreview();
      syncDirtyBar();
    });
  }
  if (bannerCenterBtn) {
    bannerCenterBtn.addEventListener('click', () => {
      state.bannerZoom = 100;
      state.bannerPosX = 50;
      state.bannerPosY = 50;
      paintPreview();
      syncDirtyBar();
    });
  }
  if (bannerStage) {
    let bannerDrag = null;
    bannerStage.addEventListener('pointerdown', (e) => {
      if (!state.bannerUrl) return;
      if (e.button !== undefined && e.button !== 0) return;
      const rect = bannerStage.getBoundingClientRect();
      bannerDrag = {
        px: e.clientX,
        py: e.clientY,
        startX: clampInt(state.bannerPosX, 0, 100, 50),
        startY: clampInt(state.bannerPosY, 0, 100, 50),
        w: Math.max(rect.width || 300, 120),
        h: Math.max(rect.height || 100, 60),
      };
      bannerStage.classList.add('is-dragging');
      if (typeof bannerStage.setPointerCapture === 'function' && e.pointerId != null) {
        try { bannerStage.setPointerCapture(e.pointerId); } catch {}
      }
      e.preventDefault();
    });
    bannerStage.addEventListener('pointermove', (e) => {
      if (!bannerDrag) return;
      const dx = e.clientX - bannerDrag.px;
      const dy = e.clientY - bannerDrag.py;
      state.bannerPosX = clampInt(bannerDrag.startX - (dx / bannerDrag.w) * 100, 0, 100, 50);
      state.bannerPosY = clampInt(bannerDrag.startY - (dy / bannerDrag.h) * 100, 0, 100, 50);
      paintPreview();
      syncDirtyBar();
    });
    const stopBannerDrag = () => {
      if (!bannerDrag) return;
      bannerDrag = null;
      bannerStage.classList.remove('is-dragging');
    };
    bannerStage.addEventListener('pointerup', stopBannerDrag);
    bannerStage.addEventListener('pointercancel', stopBannerDrag);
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
        state.bannerZoom = 100;
        state.bannerPosX = 50;
        state.bannerPosY = 50;
        if (bannerStatus) {
          bannerStatus.textContent = file.type === 'image/gif'
            ? 'GIF afiş hazır (hareketi korunur) — yakınlaştırma ve konumu ayarlayıp Kaydet düğmesine bas.'
            : 'Afiş hazır — yakınlaştırma ve konumu ayarlayıp alttaki Kaydet düğmesine bas.';
          bannerStatus.className = 'avatar-status ok';
        }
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
        bannerZoom: 100,
        bannerPosX: 50,
        bannerPosY: 50,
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
    if (!inp) return;
    inp.addEventListener('input', () => {
      if (inp === bioEl && previewBio) {
        const b = bioEl.value.trim();
        previewBio.textContent = b;
        previewBio.hidden = !b;
      }
      syncDirtyBar();
    });
  });
  [bioForm, socialsForm].forEach((f) => {
    if (!f) return;
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      saveAll();
    });
  });

  document.addEventListener('croshy:profile-field-change', () => {
    paintPreview();
    syncDirtyBar();
  });
  if (saveAllBtn) saveAllBtn.addEventListener('click', () => saveAll());
  if (discardBtn) discardBtn.addEventListener('click', () => {
    discardAll();
    syncShopUnlockBar();
  });

  // Mağaza öğesi tek tıkla açma
  if (unlockBtn) {
    unlockBtn.addEventListener('click', async () => {
      const target = findLockedInState();
      if (!target) return syncShopUnlockBar();
      unlockBtn.disabled = true;
      unlockBtn.textContent = 'Açılıyor…';
      try {
        const res = await fetch('/api/shop/unlock', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ itemType: target.type, itemId: target.id }),
        });
        const d = await res.json().catch(() => ({}));
        if (res.status === 401) {
          if (window.openAuthModal) window.openAuthModal('login');
          else location.href = '/login?next=/profile';
          return;
        }
        if (!res.ok) throw new Error(d.error || 'Öğe açılamadı.');
        unlockedKeys.add(target.type + ':' + target.id);
        if (Array.isArray(d.unlockedKeys)) d.unlockedKeys.forEach((k) => unlockedKeys.add(k));
        syncPointsDisplay(d.balance);
        if (target.card) {
          target.card.classList.remove('is-shop-locked');
          const b = target.card.querySelector('.shop-lock-badge');
          if (b) b.hidden = true;
        }
        syncShopUnlockBar();
        toast('“' + target.label + '” açıldı! Kaydet tuşuyla profiline uygulayabilirsin.', 'ok');
      } catch (err) {
        toast(err.message || 'Öğe açılamadı.', 'err');
        syncShopUnlockBar();
      }
    });
  }

  // Puan geçmişi modalı
  const pointsModal = document.getElementById('pointsHistoryModal');
  const pointsClose = document.getElementById('pointsHistoryClose');
  const pointsTxList = document.getElementById('pointsTxList');

  async function openPointsModal() {
    if (!pointsModal) return;
    pointsModal.hidden = false;
    try {
      const res = await fetch('/api/profile/points');
      if (!res.ok) return;
      const d = await res.json();
      syncPointsDisplay(d.balance);
      if (pointsTxList) {
        pointsTxList.textContent = '';
        const list = Array.isArray(d.transactions) ? d.transactions : [];
        if (list.length === 0) {
          const li = document.createElement('li');
          li.className = 'points-tx-empty';
          li.textContent = 'Henüz puan hareketi yok. Anı paylaşarak veya yorum yaparak puan kazanabilirsin.';
          pointsTxList.appendChild(li);
        } else {
          list.forEach((tx) => {
            const li = document.createElement('li');
            li.className = 'points-tx-item';
            const lbl = document.createElement('span');
            lbl.className = 'points-tx-label';
            lbl.textContent = tx.label || tx.reason;
            const delta = document.createElement('span');
            delta.className = 'points-tx-delta ' + (tx.delta >= 0 ? 'is-pos' : 'is-neg');
            delta.textContent = tx.delta >= 0 ? '+' + tx.delta : String(tx.delta);
            li.append(lbl, delta);
            pointsTxList.appendChild(li);
          });
        }
      }
    } catch {}
  }

  document.querySelectorAll('#openPointsHistoryBtn, [data-open-points]').forEach((btn) => {
    btn.addEventListener('click', openPointsModal);
  });
  if (pointsClose && pointsModal) {
    pointsClose.addEventListener('click', () => (pointsModal.hidden = true));
    pointsModal.addEventListener('click', (e) => {
      if (e.target === pointsModal) pointsModal.hidden = true;
    });
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && pointsModal && !pointsModal.hidden) pointsModal.hidden = true;
  });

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
      discardAll({ silent: true });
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

  if (notifPrefsBox) {
    notifPrefsBox.addEventListener('change', () => syncDirtyBar());
    notifPrefsBox.addEventListener('input', () => syncDirtyBar());
  }

  paintPreview();
  syncShopUnlockBar();
  syncDirtyBar();
})();
