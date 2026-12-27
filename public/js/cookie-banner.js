(function () {
  if (document.cookie.indexOf('croshy_cookie_ok=1') !== -1) return;
  const xIco = window.CroshyIcons ? window.CroshyIcons.svg('x', 15) : '×';
  const bar = document.createElement('div');
  bar.className = 'cookie-bar';
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', 'Çerez bildirimi');
  bar.innerHTML =
    '<p>Bu site yalnızca <strong>zorunlu ve tercih çerezleri</strong> kullanır (oturum, tema, giriş hatırlama). Reklam veya takip çerezi yoktur. ' +
    '<a href="/cerezler">Ayrıntılar</a> · <a href="/gizlilik">Gizlilik</a></p>' +
    '<div class="cookie-bar-actions">' +
    '<button type="button" class="btn small primary cookie-accept">Anladım</button>' +
    '<button type="button" class="cookie-dismiss" aria-label="Çerez bildirimini kapat" title="Kapat">' + xIco + '</button>' +
    '</div>';

  function dismiss(saveCookie) {
    if (saveCookie) {
      document.cookie = 'croshy_cookie_ok=1; max-age=31536000; path=/; samesite=lax';
    }
    document.body.classList.remove('has-cookie-bar');
    bar.classList.remove('show');
    setTimeout(() => bar.remove(), 300);
  }

  bar.querySelector('.cookie-accept').addEventListener('click', () => dismiss(true));
  bar.querySelector('.cookie-dismiss').addEventListener('click', () => dismiss(true));
  document.body.appendChild(bar);
  document.body.classList.add('has-cookie-bar');
  requestAnimationFrame(() => bar.classList.add('show'));
})();
