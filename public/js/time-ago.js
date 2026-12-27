// Instagram tarzı göreceli zaman. TEK kaynak: tarayıcıda window.CroshyTime, Node'da src/lib/time.js üzerinden kullanılır.
//   < 60 sn -> "az önce" · < 60 dk -> "5d" · < 24 sa -> "3s" · < 7 gün -> "2g" · < 4 hafta -> "3 hf"
//   daha eskisi -> "12 Kas" (farklı yıldaysa "12 Kas 2025"). Gün/ay/yıl Türkiye saatine göredir (sunucu ve tarayıcı aynı sonucu verir).
(function (root) {
  const TR_OFFSET = 3 * 60 * 60 * 1000;
  const MONTHS = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
  const toMs = (d) => (d instanceof Date ? d.getTime() : typeof d === 'number' ? d : Date.parse(d));

  function formatRelativeTime(date, nowMs) {
    const t = toMs(date);
    if (!Number.isFinite(t)) return '';
    const now = nowMs == null ? Date.now() : nowMs;
    const sec = Math.floor(Math.max(0, now - t) / 1000); // gelecekteki tarih (saat farkı) -> "az önce"
    if (sec < 60) return 'az önce';
    const min = Math.floor(sec / 60);
    if (min < 60) return min + 'd';
    const hr = Math.floor(min / 60);
    if (hr < 24) return hr + 's';
    const day = Math.floor(hr / 24);
    if (day < 7) return day + 'g';
    const wk = Math.floor(day / 7);
    if (wk < 4) return wk + ' hf';
    const d = new Date(t + TR_OFFSET);
    const n = new Date(now + TR_OFFSET);
    const base = d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()];
    return d.getUTCFullYear() === n.getUTCFullYear() ? base : base + ' ' + d.getUTCFullYear();
  }

  // <time title="..."> için tam Türkçe tarih-saat (ör. "26.11.2026 15:04:05")
  function formatFullDate(date, opts) {
    const t = toMs(date);
    if (!Number.isFinite(t)) return '';
    return new Date(t).toLocaleString('tr-TR', opts && opts.timeZone ? { timeZone: opts.timeZone } : undefined);
  }

  // Sayfadaki <time data-ts="..."> öğelerini güncel tutar (dakikada bir yenilenir)
  function refresh(scope) {
    (scope || document).querySelectorAll('time[data-ts]').forEach((el) => {
      const ts = Number(el.dataset.ts);
      if (Number.isFinite(ts)) el.textContent = formatRelativeTime(ts);
    });
  }

  const api = { formatRelativeTime, formatFullDate, refresh };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.CroshyTime = api;
    if (typeof document !== 'undefined') {
      const run = () => refresh();
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
      else run();
      setInterval(run, 60 * 1000);
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
