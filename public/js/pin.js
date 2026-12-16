// Profil > Anılarım: 📌 ile vitrin anısını seç / kaldır (0 ms iyimser güncelleme + son-istek koruması).
(function () {
  let reqSeq = 0;

  function applyPinUi(pinnedId) {
    document.querySelectorAll('[data-pin]').forEach((el) => {
      const isPinned = !!pinnedId && el.dataset.pin === pinnedId;
      el.dataset.pinned = isPinned ? '1' : '0';
      el.classList.toggle('is-pinned', isPinned);
      el.setAttribute('aria-label', isPinned ? 'Vitrinden kaldır' : 'Vitrin anısı yap');
      el.title = isPinned ? 'Vitrinden kaldır' : 'Profilinde en üstte göster';
    });
  }

  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-pin]');
    if (!b) return;
    const itemId = b.dataset.pin;
    const prevPinnedEl = document.querySelector('[data-pin][data-pinned="1"]');
    const prevPinnedId = prevPinnedEl ? prevPinnedEl.dataset.pin : null;
    const wasPinned = b.dataset.pinned === '1';
    const nextPinnedId = wasPinned ? null : itemId;

    const mySeq = ++reqSeq;
    applyPinUi(nextPinnedId);

    try {
      const res = await fetch(wasPinned ? '/api/profile/unpin' : '/api/profile/pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ itemId }),
      });
      if (mySeq !== reqSeq) return;
      if (res.status === 401) {
        applyPinUi(prevPinnedId);
        if (window.openAuthModal) window.openAuthModal('login');
        else location.href = '/login?next=' + encodeURIComponent(location.pathname);
        return;
      }
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || 'İşlem başarısız.');
      applyPinUi(wasPinned ? null : (d.pinnedItemId || itemId));
      if (window.showToast) window.showToast(wasPinned ? 'Vitrin anısı kaldırıldı.' : 'Vitrin anısı güncellendi 📌', 'ok');
    } catch (err) {
      if (mySeq !== reqSeq) return;
      applyPinUi(prevPinnedId);
      if (window.showToast) window.showToast(err.message || 'İşlem başarısız.', 'err');
    }
  });
})();
