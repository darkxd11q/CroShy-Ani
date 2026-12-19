// Service worker kaydı + bildirim (web push) yardımcıları. window.CroshyPush olarak paylaşılır.
(function () {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
  }

  function urlBase64ToUint8Array(base64) {
    const pad = '='.repeat((4 - (base64.length % 4)) % 4);
    const raw = atob((base64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }

  const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent || '');
  const standalone = () => (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  // iPhone'da bildirim yalnızca "Ana Ekrana Ekle" ile kurulan uygulamada çalışır
  const needsInstall = () => isIOS() && !standalone() && !supported();
  const available = () => supported() || needsInstall();

  let cfgPromise = null;
  const config = () => (cfgPromise = cfgPromise || fetch('/api/push/config').then((r) => r.json()));

  async function getState() {
    const cfg = await config();
    const base = { enabled: !!cfg.enabled, needsInstall: needsInstall(), permission: 'Notification' in window ? Notification.permission : 'denied', subscribed: false };
    if (!supported()) return base;
    try {
      const reg = await navigator.serviceWorker.ready;
      base.subscribed = !!(await reg.pushManager.getSubscription());
    } catch (e) {}
    return base;
  }

  async function post(url, body) {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) || {}).error || 'İşlem başarısız.');
  }

  async function enable() {
    const cfg = await config();
    if (!cfg.enabled) throw new Error('Bildirimler bu sunucuda kapalı.');
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') throw new Error('Bildirim izni verilmedi.');
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(cfg.publicKey) });
    await post('/api/push/subscribe', { subscription: sub.toJSON() });
  }

  async function disable() {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      await post('/api/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => {});
      await sub.unsubscribe();
    }
  }

  window.CroshyPush = { supported, available, getState, enable, disable, urlBase64ToUint8Array };

  // ---------- Hızlı sayfa geçişi: üst ilerleme çubuğu + akıllı ön yükleme (prefetch) ----------
  const saveData = !!(navigator.connection && navigator.connection.saveData);
  const prefetched = new Set();
  const PREFETCH_ALLOW = /^\/($|ara($|\?)|search($|\?)|liderler($|\?)|profile($|\?)|koleksiyonlar(\/|$|\?)|yilim($|\?)|upload($|\?)|m\/[^/?#]+|u\/[^/?#]+)/;

  function prefetchHref(rawHref) {
    if (saveData || prefetched.size >= 24 || !rawHref) return;
    let u;
    try {
      u = new URL(rawHref, location.origin);
    } catch {
      return;
    }
    if (u.origin !== location.origin) return;
    const key = u.pathname + u.search;
    if (key === location.pathname + location.search || prefetched.has(key)) return;
    if (!PREFETCH_ALLOW.test(u.pathname)) return;
    prefetched.add(key);
    const link = document.createElement('link');
    link.rel = 'prefetch';
    link.as = 'document';
    link.href = key;
    if (document.head) document.head.appendChild(link);
  }

  let navBar = null;
  let navHideTimer = null;
  function startNavProgress() {
    if (!document.body) return;
    if (!navBar) {
      navBar = document.createElement('div');
      navBar.className = 'nav-progress';
      navBar.setAttribute('aria-hidden', 'true');
      document.body.appendChild(navBar);
    }
    clearTimeout(navHideTimer);
    navBar.classList.remove('is-done');
    navBar.classList.add('is-active');
    navHideTimer = setTimeout(() => {
      if (navBar) navBar.classList.remove('is-active');
    }, 8000);
  }

  function stopNavProgress() {
    clearTimeout(navHideTimer);
    if (!navBar) return;
    navBar.classList.remove('is-active');
    navBar.classList.add('is-done');
  }

  if (!window.CROSHY_NAVIGATE) {
    window.CROSHY_NAVIGATE = function (url) {
      startNavProgress();
      location.assign(url);
    };
  }

  window.addEventListener('pageshow', stopNavProgress);

  document.addEventListener(
    'mouseenter',
    (e) => {
      const a = e.target && e.target.closest && e.target.closest('a[href]');
      if (a && !a.target && !a.hasAttribute('download')) prefetchHref(a.getAttribute('href'));
    },
    true
  );
  document.addEventListener(
    'touchstart',
    (e) => {
      const a = e.target && e.target.closest && e.target.closest('a[href]');
      if (a && !a.target && !a.hasAttribute('download')) prefetchHref(a.getAttribute('href'));
    },
    { passive: true }
  );

  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target && e.target.closest && e.target.closest('a[href]');
    if (!a || a.target || a.hasAttribute('download')) return;
    const raw = a.getAttribute('href') || '';
    if (!raw || raw.startsWith('#') || raw.startsWith('javascript:') || raw.startsWith('mailto:')) return;
    let u;
    try {
      u = new URL(raw, location.origin);
    } catch {
      return;
    }
    if (u.origin !== location.origin) return;
    if (u.pathname === location.pathname && u.search === location.search && u.hash) return;
    if (/^\/profile\/export/.test(u.pathname)) return;
    startNavProgress();
  });

  // ---------- Canlı aktif ziyaretçi kalp atışı (yalnızca sekme görünürken, arka planda yormadan) ----------
  if (!location.pathname.startsWith('/admin')) {
    const hb = setInterval(() => {
      if (document.visibilityState === 'visible' && typeof fetch === 'function') {
        fetch('/api/ping', { method: 'POST', keepalive: true }).catch(() => {});
      }
    }, 35000);
    if (hb && typeof hb.unref === 'function') hb.unref();
  }
})();
