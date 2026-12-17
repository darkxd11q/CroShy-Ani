// Cloudinary'e doğrudan yükleme için hedef adres + alanlar. Sunucu giriş/yasak/günlük
// hak kontrolü yapıp kısa ömürlü bir imza verir (imzasız preset artık gerekmiyor).
(function (root) {
  function fmtMb(bytes) {
    return (Number(bytes) / (1024 * 1024)).toFixed(1) + ' MB';
  }

  // Cloudinary ve ağ tarafındaki İngilizce hataları anlaşılır Türkçe mesajlara çevirir.
  function translateUploadError(raw) {
    const msg = String(raw || '').trim();
    if (!msg) return 'Yükleme sırasında beklenmeyen bir hata oluştu. Lütfen tekrar dene.';

    const sizeMatch = msg.match(/File size too large\.\s*Got\s+(\d+)\.\s*Maximum is\s+(\d+)/i);
    if (sizeMatch) {
      const got = Number(sizeMatch[1]);
      const max = Number(sizeMatch[2]);
      return `Dosya boyutu çok büyük (${fmtMb(got)}). Depolama servisi tek seferde en fazla ${fmtMb(max)} kabul ediyor. Lütfen daha küçük bir dosya seç.`;
    }
    if (/file size too large|entity too large|payload too large/i.test(msg)) {
      return 'Dosya boyutu izin verilen sınırı aşıyor. Lütfen daha küçük bir dosya seç.';
    }
    if (/invalid image file|invalid video file|unsupported .*format|resource.*invalid/i.test(msg)) {
      return 'Bu dosya biçimi desteklenmiyor veya dosya bozuk görünüyor. Lütfen geçerli bir fotoğraf ya da video seç.';
    }
    if (/invalid signature|upload preset|invalid api_key|must supply api_key/i.test(msg)) {
      return 'Yükleme doğrulaması başarısız oldu. Sayfayı yenileyip tekrar dene.';
    }
    if (/rate limit|too many requests/i.test(msg)) {
      return 'Çok fazla yükleme denemesi yapıldı. Lütfen biraz bekleyip tekrar dene.';
    }
    if (/video.*too long|duration.*exceed/i.test(msg)) {
      return 'Video süresi izin verilen sınırı aşıyor.';
    }
    if (/failed to fetch|networkerror|network error|load failed/i.test(msg)) {
      return 'Bağlantı hatası oluştu. İnternet bağlantını kontrol edip tekrar dene.';
    }
    if (/timeout|timed out/i.test(msg)) {
      return 'Yükleme zaman aşımına uğradı. İnternet bağlantını kontrol edip tekrar dene.';
    }
    return msg;
  }

  async function cloudUploadTarget(kind, resourceType, extra) {
    const res = await fetch('/api/upload-signature', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, resourceType, ...(extra || {}) }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      window.location.href = '/login?next=' + encodeURIComponent(location.pathname);
      throw new Error('Giriş gerekli');
    }
    if (!res.ok) throw new Error(data.error || 'Yükleme izni alınamadı.');

    const fields = data.signed
      ? { api_key: data.apiKey, timestamp: String(data.timestamp), signature: data.signature, ...data.params }
      : { upload_preset: data.uploadPreset };
    return { url: 'https://api.cloudinary.com/v1_1/' + data.cloudName + '/' + resourceType + '/upload', fields };
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { translateUploadError };
  } else {
    root.translateUploadError = translateUploadError;
    root.cloudUploadTarget = cloudUploadTarget;
  }
})(typeof window !== 'undefined' ? window : globalThis);
