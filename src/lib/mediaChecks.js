// Anı gönderme ve taslak kaydetme için ORTAK medya doğrulaması (boyut / süre / kaynak / çoklu medya kuralları).
// Kurallar: Bir anıda en fazla 3 medya; video yoksa en fazla 3 fotoğraf, video varsa en fazla 1 video + en fazla 2 fotoğraf (toplam 3).
// İhlalde yüklenen dosyalar Cloudinary'den de silinir. İhlal yoksa null döner.
const MAX_MEDIA_ITEMS = 3;
const MAX_VIDEO_ITEMS = 1;

function validateMediaComposition(list) {
  if (!Array.isArray(list) || list.length === 0) {
    return { status: 400, error: 'En az 1 fotoğraf veya video eklemelisin.' };
  }
  if (list.length > MAX_MEDIA_ITEMS) {
    return { status: 400, error: `Bir anıda en fazla ${MAX_MEDIA_ITEMS} medya olabilir.` };
  }
  let videoCount = 0;
  let imageCount = 0;
  for (const m of list) {
    if (!m || (m.type !== 'image' && m.type !== 'video')) {
      return { status: 400, error: 'Geçersiz medya türü.' };
    }
    if (m.type === 'video') videoCount += 1;
    else imageCount += 1;
  }
  if (videoCount > MAX_VIDEO_ITEMS) {
    return { status: 400, error: 'Bir anıda en fazla 1 video olabilir (en fazla 1 video + 2 fotoğraf).' };
  }
  if (videoCount === 1 && imageCount > 2) {
    return { status: 400, error: 'Video eklediğinde yanında en fazla 2 fotoğraf olabilir (toplam 3 medya).' };
  }
  return null;
}

function extractMediaList(body) {
  if (body && Array.isArray(body.mediaItems) && body.mediaItems.length > 0) {
    return body.mediaItems.map((m) => ({
      url: m && m.url,
      publicId: m && m.publicId,
      type: m && m.type,
      bytes: m && m.bytes,
      durationSec: m && m.durationSec,
      trimmed: !!(m && m.trimmed),
    }));
  }
  return [
    {
      url: body && body.url,
      publicId: body && body.publicId,
      type: body && body.type,
      bytes: body && body.bytes,
      durationSec: body && body.durationSec,
      trimmed: !!(body && body.trimmed),
    },
  ];
}

async function destroyMediaList(list, cloudinary, why) {
  const seen = new Set();
  for (const m of list || []) {
    if (!m || !m.publicId || seen.has(m.publicId)) continue;
    seen.add(m.publicId);
    try {
      await cloudinary.uploader.destroy(m.publicId, { resource_type: m.type === 'video' ? 'video' : 'image' });
    } catch (e) {
      console.error(`Cloudinary silme hatası (${why}):`, e.message);
    }
  }
}

async function checkSingleMedia({ item, limits, cloudinary, formatDuration, ceilingBytes, safeUrl, skipDestroy }) {
  const { url, publicId, type, bytes, durationSec, trimmed } = item || {};
  if (!url || !publicId || !type) return { status: 400, error: 'Eksik veri gönderildi.' };
  if (type !== 'image' && type !== 'video') return { status: 400, error: 'Geçersiz medya türü.' };
  if (!safeUrl.test(url)) return { status: 400, error: 'Geçersiz medya kaynağı.' };

  const kill = async (why) => {
    if (skipDestroy) return;
    try {
      await cloudinary.uploader.destroy(publicId, { resource_type: type });
    } catch (e) {
      console.error(`Cloudinary silme hatası (${why}):`, e.message);
    }
  };

  // Kırpılmış videoda "bytes" ORİJİNAL dosyanın boyutudur: normal sınır yerine makul bir üst tavan uygulanır
  if (!limits.unlimited && type === 'video' && trimmed && typeof bytes === 'number' && bytes > ceilingBytes) {
    await kill('üst tavan aşımı');
    return { status: 413, error: `Video çok büyük (${(bytes / (1024 * 1024)).toFixed(1)}MB). Lütfen daha küçük bir video seç.` };
  }

  const sizeLimit = type === 'video' ? limits.videoBytes : limits.imageBytes;
  const skipByteCheck = type === 'video' && !!trimmed;
  if (!skipByteCheck && typeof bytes === 'number' && bytes > sizeLimit) {
    await kill('boyut aşımı');
    return { status: 413, error: `Dosya çok büyük. ${type === 'video' ? 'Videolar' : 'Fotoğraflar'} en fazla ${(sizeLimit / (1024 * 1024)).toFixed(1)}MB olabilir.` };
  }

  if (type === 'video' && typeof durationSec === 'number' && durationSec > limits.videoDurationSec + 2) {
    await kill('süre aşımı');
    return { status: 413, error: `Video çok uzun (${Math.round(durationSec)} sn). Videolar en fazla ${formatDuration(limits.videoDurationSec)} olabilir.` };
  }
  return null;
}

async function checkMedia({ body, limits, cloudinary, formatDuration, ceilingBytes, safeUrl }) {
  const isMulti = !!(body && Array.isArray(body.mediaItems) && body.mediaItems.length > 0);
  if (!isMulti) {
    return checkSingleMedia({ item: body, limits, cloudinary, formatDuration, ceilingBytes, safeUrl, skipDestroy: false });
  }

  const list = extractMediaList(body);
  const compErr = validateMediaComposition(list);
  if (compErr) {
    const safeToDestroy = list.filter((m) => m.publicId && m.url && safeUrl.test(m.url));
    if (safeToDestroy.length) await destroyMediaList(safeToDestroy, cloudinary, 'çoklu medya kural ihlali');
    return compErr;
  }

  for (const item of list) {
    const err = await checkSingleMedia({ item, limits, cloudinary, formatDuration, ceilingBytes, safeUrl, skipDestroy: true });
    if (err) {
      const safeToDestroy = list.filter((m) => m.publicId && m.url && safeUrl.test(m.url));
      if (safeToDestroy.length) await destroyMediaList(safeToDestroy, cloudinary, 'çoklu medya doğrulama hatası');
      return err;
    }
  }
  return null;
}

module.exports = {
  MAX_MEDIA_ITEMS,
  MAX_VIDEO_ITEMS,
  validateMediaComposition,
  extractMediaList,
  destroyMediaList,
  checkMedia,
};
