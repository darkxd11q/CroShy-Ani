// Cloudinary (res.cloudinary.com) ağınızda ENGELLİYSE (yurt/okul/filtreli ağlar) fotoğraf ve videolar kendiliğinden
// sitenin kendi adresi üzerinden (/cdn/...) yüklenir. Engel yoksa hiçbir şey değişmez (doğrudan Cloudinary, daha hızlı).
//  - Açılışta küçük bir erişim sınaması yapılır (en fazla 10 dakikada bir); erişilemiyorsa vekil modu açılır ve hatırlanır.
//  - Bir medya yüklenemezse (error) o öğe hemen vekille yeniden denenir; sınama da erişilemiyor derse mod tüm sayfaya yayılır.
//  - Vekil modu 6 saat hatırlanır; 30 dakikadan sonra yeniden sınanır, engel kalktıysa (örn. mobil veri) otomatik kapanır.
(function () {
  if (window.__croshyCdn) return;
  window.__croshyCdn = true;

  const HOST = 'res.cloudinary.com';
  const KEY = 'croshy_cdn';
  const OK_KEY = 'croshy_cdn_ok';
  const FLAG_TTL = 6 * 60 * 60 * 1000;
  const REPROBE_MS = 30 * 60 * 1000;
  const OK_TTL = 10 * 60 * 1000;
  const PROBE_TIMEOUT = 3500;

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} },
  };
  function readFlag() {
    const raw = store.get(KEY);
    if (!raw) return null;
    try {
      const f = JSON.parse(raw);
      if (f && f.mode === 'proxy' && Date.now() - f.at < FLAG_TTL) return f;
    } catch (e) {}
    store.del(KEY);
    return null;
  }

  let flag = readFlag();
  let proxy = !!flag;

  function isCdn(u) {
    try { return new URL(u, location.href).hostname === HOST; } catch (e) { return false; }
  }
  // https://res.cloudinary.com/c/image/upload/v1/a.jpg#t=0.1  ->  /cdn/c/image/upload/v1/a.jpg#t=0.1
  function toProxy(u) {
    try {
      const x = new URL(u, location.href);
      return x.hostname === HOST ? '/cdn' + x.pathname + x.hash : u;
    } catch (e) { return u; }
  }

  // Vekil açıkken koddaki  img.src = ... / video.src = ...  atamaları da otomatik vekile çevrilir
  function patch(proto, prop) {
    const d = proto && Object.getOwnPropertyDescriptor(proto, prop);
    if (!d || !d.set || !d.configurable) return;
    Object.defineProperty(proto, prop, {
      configurable: true,
      enumerable: d.enumerable,
      get: d.get,
      set(v) { d.set.call(this, proxy && typeof v === 'string' ? toProxy(v) : v); },
    });
  }
  patch(window.HTMLImageElement && HTMLImageElement.prototype, 'src');
  patch(window.HTMLMediaElement && HTMLMediaElement.prototype, 'src');
  patch(window.HTMLSourceElement && HTMLSourceElement.prototype, 'src');

  const SEL = 'img[src], video[src], source[src], audio[src]';
  function rewriteEl(el) {
    const src = el.getAttribute('src');
    if (!src || !isCdn(src)) return;
    const next = toProxy(src);
    if (next === src) return;
    el.setAttribute('src', next);
    const media = el.tagName === 'SOURCE' ? el.parentElement : el;
    if (media && (media.tagName === 'VIDEO' || media.tagName === 'AUDIO')) {
      try { media.load(); } catch (e) {}
    }
  }
  const rewriteAll = () => document.querySelectorAll(SEL).forEach(rewriteEl);

  // Sonradan eklenen / değişen öğeler (sunucudan gelen HTML, innerHTML...) de yakalanır
  new MutationObserver((muts) => {
    if (!proxy) return;
    for (const m of muts) {
      if (m.type === 'attributes') {
        if (m.target.matches && m.target.matches(SEL)) rewriteEl(m.target);
      } else {
        m.addedNodes.forEach((n) => {
          if (n.nodeType !== 1) return;
          if (n.matches && n.matches(SEL)) rewriteEl(n);
          if (n.querySelectorAll) n.querySelectorAll(SEL).forEach(rewriteEl);
        });
      }
    }
  }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });

  function enable() {
    if (proxy) return;
    proxy = true;
    flag = { mode: 'proxy', at: Date.now() };
    store.set(KEY, JSON.stringify(flag));
    rewriteAll();
  }

  // Erişim sınaması: herhangi bir HTTP yanıtı gelirse ulaşılabilir; bağlantı kurulamazsa/zaman aşımı olursa engelli say
  let probing = null;
  function probe(force) {
    if (probing) return probing;
    if (!force && Date.now() - Number(store.get(OK_KEY) || 0) < OK_TTL) return Promise.resolve(true);
    const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = setTimeout(() => ac && ac.abort(), PROBE_TIMEOUT);
    probing = fetch('https://' + HOST + '/', { mode: 'no-cors', cache: 'no-store', signal: ac ? ac.signal : undefined })
      .then(() => true, () => false)
      .then((ok) => {
        clearTimeout(timer);
        probing = null;
        if (ok) {
          store.set(OK_KEY, String(Date.now()));
          if (proxy && flag && Date.now() - flag.at > REPROBE_MS) {
            proxy = false; // engel kalkmış (başka ağa geçilmiş): doğrudan Cloudinary'ye dön
            flag = null;
            store.del(KEY);
          }
        } else {
          enable();
        }
        return ok;
      });
    return probing;
  }

  // Tek bir medya yüklenemezse: o öğeyi hemen vekille dene; Cloudinary gerçekten erişilemiyorsa tüm sayfayı vekile al
  document.addEventListener(
    'error',
    (e) => {
      const t = e.target;
      if (!t || !t.tagName || !/^(IMG|VIDEO|AUDIO|SOURCE)$/.test(t.tagName)) return;
      const src = t.currentSrc || t.getAttribute('src') || '';
      if (!isCdn(src) && !isCdn(t.getAttribute('src') || '')) return; // zaten vekilden geliyor: döngüye girme
      rewriteEl(t);
      if (!proxy) probe(true);
    },
    true
  );

  if (proxy) {
    rewriteAll();
    if (flag && Date.now() - flag.at > REPROBE_MS) probe(true);
  } else {
    probe(false);
  }

  window.CroshyCdn = { isProxy: () => proxy, toProxy, isCdn, probe };
})();
