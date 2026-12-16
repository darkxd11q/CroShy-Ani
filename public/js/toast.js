// Koyulaştırılmış cam görünümlü, kendiliğinden kaybolan ortak bildirim (toast) sistemi.
// Kullanım: showToast('Kaydedildi', 'ok') | showToast('Hata oluştu', 'err') | showToast('Bilgi', 'info')
(function () {
  const MAX_TOASTS = 4;
  let host = null;

  function ensureHost() {
    if (host && document.body.contains(host)) return host;
    host = document.createElement('div');
    host.className = 'toast-stack';
    host.setAttribute('role', 'region');
    host.setAttribute('aria-label', 'Bildirimler');
    host.setAttribute('aria-live', 'polite');
    document.body.appendChild(host);
    return host;
  }

  function normalizeType(type) {
    if (type === 'error' || type === 'err' || type === 'danger') return 'err';
    if (type === 'success' || type === 'ok') return 'ok';
    if (type === 'warn' || type === 'warning') return 'warn';
    return 'info';
  }

  function iconFor(kind) {
    if (kind === 'ok') return '✓';
    if (kind === 'err') return '!';
    if (kind === 'warn') return '⚠';
    return 'ℹ';
  }

  function showToast(msg, type, opts) {
    if (msg == null || String(msg).trim() === '') return;
    const kind = normalizeType(type);
    const duration = (opts && Number(opts.duration)) || (kind === 'err' ? 4200 : 2800);
    const container = ensureHost();

    while (container.children.length >= MAX_TOASTS) {
      container.firstElementChild.remove();
    }

    const item = document.createElement('div');
    item.className = 'toast toast-' + kind;
    item.setAttribute('role', kind === 'err' ? 'alert' : 'status');

    const badge = document.createElement('span');
    badge.className = 'toast-icon';
    badge.setAttribute('aria-hidden', 'true');
    badge.textContent = iconFor(kind);

    const text = document.createElement('span');
    text.className = 'toast-text';
    text.textContent = String(msg);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'toast-close';
    closeBtn.setAttribute('aria-label', 'Kapat');
    closeBtn.textContent = '✕';

    let closed = false;
    let timer = null;
    function dismiss() {
      if (closed) return;
      closed = true;
      if (timer) clearTimeout(timer);
      item.classList.remove('show');
      item.classList.add('hide');
      setTimeout(() => item.remove(), 220);
    }

    closeBtn.addEventListener('click', dismiss);
    item.append(badge, text, closeBtn);
    container.appendChild(item);

    requestAnimationFrame(() => item.classList.add('show'));
    timer = setTimeout(dismiss, duration);
    return dismiss;
  }

  window.showToast = showToast;
})();
