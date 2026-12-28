const dropzone = document.getElementById('dropzone');
const fileInput = document.getElementById('fileInput');
const filenameEl = document.getElementById('filename');
const fileHint = document.getElementById('fileHint');
const mediaQueueEl = document.getElementById('mediaQueue');
const form = document.getElementById('upload-form');
const submitBtn = document.getElementById('submitBtn');
const statusMsg = document.getElementById('statusMsg');
const progressBar = document.getElementById('progressBar');
const progressSpan = progressBar.querySelector('span');
const userGreeting = document.getElementById('userGreeting');
const quotaInfo = document.getElementById('quotaInfo');
const trimField = document.getElementById('trimField');
const trimStartSlider = document.getElementById('trimStartSlider');
const trimLengthSlider = document.getElementById('trimLengthSlider');
const trimStartLabel = document.getElementById('trimStartLabel');
const trimEndLabel = document.getElementById('trimEndLabel');
const trimTotalLabel = document.getElementById('trimTotalLabel');
const trimMaxLenLabel = document.getElementById('trimMaxLenLabel');
const draftBtn = document.getElementById('draftBtn');

// Çok uzun videoları "kırpacağım" diyerek sınırsız depolamayı önlemek için
// makul bir üst sınır — sadece muaf olmayan hesaplar için geçerli.
const ABSOLUTE_VIDEO_CEILING_BYTES = 300 * 1024 * 1024; // 300 MB
// Cloudinary tek fotoğraf yükleme tavanı 10 MB (10.485.760 bayt). Sınırsız hesaplar
// dahil daha büyük fotoğraflar kalite korunarak otomatik 9.5 MB altına sıkıştırılır.
const CLOUDINARY_MAX_IMAGE_BYTES = Math.floor(9.5 * 1024 * 1024);
const CLOUDINARY_HARD_IMAGE_BYTES = 10 * 1024 * 1024;
// 95 MB üzeri videolar parça parça (chunked) gönderilir (sınırsız hesaplar büyük video yükleyebilsin).
const CLOUDINARY_CHUNK_THRESHOLD = 95 * 1024 * 1024;
const CLOUDINARY_CHUNK_BYTES = 20 * 1024 * 1024;
const MAX_MEDIA_ITEMS = 3;
const MAX_VIDEO_ITEMS = 1;

// Seçilen medyalar: [{ id, file, type: 'image'|'video', previewUrl, duration, needsTrim }]
let selectedItems = [];
let itemUid = 0;
let config = null;
let remainingToday = null;
let myLimits = null; // /api/me üzerinden gelen fiili (kişiye özel ya da genel) sınırlar
let videoDuration = null; // saniye, sadece video seçiliyken
let needsTrim = false;
let dragIdx = -1;
let quotedMemoryId = null;

// ?quote=<id> ile gelindiyse alıntılanan anının küçük önizlemesini yükle
const quotePreviewBox = document.getElementById('quotePreviewBox');
(function initQuoteFromUrl() {
  try {
    const qid = new URLSearchParams(location.search).get('quote');
    if (!qid || !quotePreviewBox) return;
    fetch('/api/memory/' + encodeURIComponent(qid) + '/quote-preview')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d || !d.memory) return;
        const m = d.memory;
        quotedMemoryId = m.id;
        quotePreviewBox.textContent = '';
        const head = document.createElement('div');
        head.className = 'quote-upload-head';
        const kicker = document.createElement('span');
        kicker.textContent = '@' + m.uploaderName + ' anısına yanıt veriyorsun';
        const clearBtn = document.createElement('button');
        clearBtn.type = 'button';
        clearBtn.className = 'quote-upload-clear';
        clearBtn.textContent = '×';
        clearBtn.setAttribute('aria-label', 'Alıntıyı kaldır');
        clearBtn.addEventListener('click', () => {
          quotedMemoryId = null;
          quotePreviewBox.hidden = true;
          quotePreviewBox.textContent = '';
        });
        head.append(kicker, clearBtn);

        const body = document.createElement('div');
        body.className = 'quote-upload-body';
        if (m.thumbUrl) {
          const img = document.createElement('img');
          img.src = m.thumbUrl;
          img.alt = '';
          img.className = 'quote-upload-thumb';
          body.appendChild(img);
        } else {
          const fb = document.createElement('span');
          fb.className = 'quote-upload-thumb quote-upload-thumb-fb';
          fb.innerHTML = window.CroshyIcons ? window.CroshyIcons.svg(m.isSpoiler ? 'eye' : 'image', 18) : '';
          body.appendChild(fb);
        }
        const meta = document.createElement('div');
        meta.className = 'quote-upload-meta';
        const who = document.createElement('strong');
        who.textContent = '@' + m.uploaderName;
        const cap = document.createElement('span');
        cap.textContent = m.isSpoiler ? (m.spoilerLabel ? 'Spoiler: ' + m.spoilerLabel : 'Spoiler içerik') : (m.caption || 'Anı');
        meta.append(who, cap);
        body.appendChild(meta);

        quotePreviewBox.append(head, body);
        quotePreviewBox.hidden = false;
      })
      .catch(() => {});
  } catch {}
})();

const toast = (msg, type) => {
  if (window.showToast) window.showToast(msg, type);
};

function formatMb(bytes) {
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

function formatTime(sec) {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

// Cloudinary'nin yükleme sonrası döndürdüğü URL'ye "so_/du_" (başlangıç/uzunluk)
// parametresi ekleyerek videoyu SUNUCU TARAFINDA kırpılmış şekilde servis
// ettirir. Tarayıcıda yeniden kodlama yapmadığımız için bozulma riski yok.
function buildTrimmedVideoUrl(secureUrl, startSec, lengthSec) {
  const marker = '/upload/';
  const idx = secureUrl.indexOf(marker);
  if (idx === -1) return secureUrl;
  const before = secureUrl.slice(0, idx + marker.length);
  const after = secureUrl.slice(idx + marker.length);
  const so = Math.max(0, Math.round(startSec));
  const du = Math.max(1, Math.round(lengthSec));
  return `${before}so_${so},du_${du}/${after}`;
}

// Giriş kontrolü + kalan günlük hak bilgisi + fiili sınırlar
fetch('/api/me')
  .then((r) => {
    if (r.status === 401) {
      window.location.href = '/login';
      throw new Error('Giriş gerekli');
    }
    return r.json();
  })
  .then((me) => {
    if (me.premiumRole) {
      const premiumIcon = me.premiumRole === 'special' ? '💜' : '💠';
      userGreeting.textContent = `${premiumIcon} Hoş geldin, ${me.username}`;
      userGreeting.classList.add('greeting-' + me.premiumRole);
      showPremiumWelcome(me);
    } else {
      userGreeting.textContent = `Merhaba, ${me.username}`;
    }
    remainingToday = me.remainingToday;
    myLimits = me;

    fileHint.textContent = me.unlimited
      ? 'JPG, PNG, MP4, MOV… — boyut ve süre sınırın yok'
      : `JPG, PNG, MP4, MOV · foto maks ${formatMb(me.maxImageBytes)}, video maks ${formatMb(me.maxVideoBytes)} / ${formatTime(me.maxVideoDurationSec)}`;

    const limitNote = me.hasCustomLimits ? ' · Senin için özel sınırlar tanımlı ✨' : '';

    if (remainingToday <= 0) {
      quotaInfo.textContent = `Bugünkü gönderme hakkını kullandın (günde en fazla ${me.dailyLimit} anı). Hakkın gece yarısı (Türkiye saati) yenilenir. Taslak olarak kaydedebilirsin.`;
      submitBtn.disabled = true;
      submitBtn.textContent = 'Bugünlük hakkın doldu';
    } else if (me.unlimited) {
      quotaInfo.textContent = 'Sınırsız gönderim hakkın var ✨ — hiçbir sınıra takılmıyorsun.';
    } else {
      quotaInfo.textContent = `Bugün için ${remainingToday}/${me.dailyLimit} gönderme hakkın kaldı.${limitNote}`;
    }
  })
  .catch(() => {});

// Cloudinary config'i backend'den al
fetch('/api/config')
  .then((r) => r.json())
  .then((c) => (config = c))
  .catch(() => showStatus('Sunucu ayarlarına ulaşılamadı.', 'err'));

['dragenter', 'dragover'].forEach((evt) =>
  dropzone.addEventListener(evt, (e) => {
    e.preventDefault();
    dropzone.classList.add('dragover');
  })
);
['dragleave', 'drop'].forEach((evt) =>
  dropzone.addEventListener(evt, (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
  })
);
dropzone.addEventListener('drop', (e) => {
  if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
    addFiles([...e.dataTransfer.files]);
  }
});
fileInput.addEventListener('change', () => {
  if (fileInput.files && fileInput.files.length) {
    addFiles([...fileInput.files]);
    fileInput.value = '';
  }
});

function validateAddition(existing, incomingFiles) {
  const combined = [
    ...existing.map((it) => it.type),
    ...incomingFiles.map((f) => (f.type && f.type.startsWith('video/') ? 'video' : 'image')),
  ];
  if (combined.length > MAX_MEDIA_ITEMS) {
    return `Bir anıda en fazla ${MAX_MEDIA_ITEMS} medya olabilir.`;
  }
  const videos = combined.filter((t) => t === 'video').length;
  const images = combined.filter((t) => t === 'image').length;
  if (videos > MAX_VIDEO_ITEMS) {
    return 'Bir anıda en fazla 1 video olabilir (en fazla 1 video + 2 fotoğraf).';
  }
  if (videos === 1 && images > 2) {
    return 'Video eklediğinde yanında en fazla 2 fotoğraf olabilir (toplam 3 medya).';
  }
  return null;
}

// ---------- Algısal Görsel Parmak İzi (9x8 gri-tonlu dHash) & Kopya Uyarısı ----------
const duplicateWarningBox = document.getElementById('duplicateWarningBox');
const duplicateWarningText = document.getElementById('duplicateWarningText');
const duplicateMatchLink = document.getElementById('duplicateMatchLink');
const duplicateConfirmCheck = document.getElementById('duplicateConfirmCheck');
let duplicateMatchInfo = null;

function computeImageDHash(file) {
  return new Promise((resolve) => {
    if (!file || !file.type || !file.type.startsWith('image/')) return resolve(null);
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 9;
        canvas.height = 8;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0, 9, 8);
        const data = ctx.getImageData(0, 0, 9, 8).data;
        let hex = '';
        for (let y = 0; y < 8; y++) {
          let byteVal = 0;
          for (let x = 0; x < 8; x++) {
            const i1 = (y * 9 + x) * 4;
            const i2 = (y * 9 + x + 1) * 4;
            const g1 = data[i1] * 0.299 + data[i1 + 1] * 0.587 + data[i1 + 2] * 0.114;
            const g2 = data[i2] * 0.299 + data[i2 + 1] * 0.587 + data[i2 + 2] * 0.114;
            byteVal = (byteVal << 1) | (g1 > g2 ? 1 : 0);
          }
          hex += byteVal.toString(16).padStart(2, '0');
        }
        resolve(hex);
      } catch {
        resolve(null);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

function updateDuplicateWarningUI(match) {
  duplicateMatchInfo = match || null;
  if (!duplicateWarningBox) return;
  if (!match) {
    duplicateWarningBox.hidden = true;
    if (duplicateConfirmCheck) duplicateConfirmCheck.checked = false;
    return;
  }
  duplicateWarningBox.hidden = false;
  if (duplicateConfirmCheck) duplicateConfirmCheck.checked = false;
  if (duplicateWarningText) {
    duplicateWarningText.textContent =
      'Bu görsele çok benzeyen bir anı zaten paylaşılmış — yine de göndermek istiyor musun?';
  }
  if (duplicateMatchLink) {
    if (match.itemId) {
      duplicateMatchLink.href = '/m/' + encodeURIComponent(match.itemId);
      duplicateMatchLink.hidden = false;
    } else {
      duplicateMatchLink.hidden = true;
    }
  }
}

async function checkDuplicateEntry(entry) {
  if (!entry || entry.type !== 'image') return;
  const hash = await computeImageDHash(entry.file);
  entry.mediaHash = hash;
  if (!hash) return;
  try {
    const res = await fetch('/api/media/check-duplicate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mediaHash: hash }),
    });
    if (!res.ok) return;
    const d = await res.json();
    if (d && d.duplicate && d.match) {
      entry.duplicateMatch = d.match;
      updateDuplicateWarningUI(d.match);
    }
  } catch {}
}

async function addFiles(files) {
  const validFiles = files.filter((f) => f && f.type && (f.type.startsWith('image/') || f.type.startsWith('video/')));
  if (validFiles.length === 0) {
    const msg = 'Lütfen yalnızca fotoğraf veya video dosyası seç.';
    showStatus(msg, 'err');
    toast(msg, 'err');
    return;
  }

  const err = validateAddition(selectedItems, validFiles);
  if (err) {
    showStatus(err, 'err');
    toast(err, 'err');
    return;
  }

  for (const file of validFiles) {
    const type = file.type.startsWith('video/') ? 'video' : 'image';
    const previewUrl = URL.createObjectURL(file);
    const entry = {
      id: ++itemUid,
      file,
      type,
      previewUrl,
      duration: null,
      needsTrim: false,
      mediaHash: null,
      duplicateMatch: null,
    };
    selectedItems.push(entry);

    if (type === 'video') {
      await inspectVideoEntry(entry);
    } else {
      checkDuplicateEntry(entry);
    }
  }
  renderQueue();
}

async function inspectVideoEntry(entry) {
  const limit = myLimits ? myLimits.maxVideoDurationSec : 150;
  try {
    const duration = await getVideoDuration(entry.file);
    entry.duration = duration;
    videoDuration = duration;
    if (duration != null && duration > limit + 0.5) {
      entry.needsTrim = true;
      needsTrim = true;
      setupTrimUI(duration, limit);
      trimField.style.display = 'block';
      showStatus(
        `Bu video ${formatTime(duration)} uzunluğunda — en fazla ${formatTime(limit)} gönderebilirsin. Aşağıdan başlangıcı ve uzunluğu seçebilirsin.`,
        'info'
      );
    } else {
      entry.needsTrim = false;
      needsTrim = false;
      trimField.style.display = 'none';
    }
  } catch {
    entry.duration = null;
  }
}

function syncTrimVisibility() {
  const vid = selectedItems.find((it) => it.type === 'video');
  if (!vid || !vid.needsTrim) {
    videoDuration = vid ? vid.duration : null;
    needsTrim = false;
    trimField.style.display = 'none';
  }
}

function moveItem(from, to) {
  if (to < 0 || to >= selectedItems.length || from === to) return;
  const [moved] = selectedItems.splice(from, 1);
  selectedItems.splice(to, 0, moved);
  renderQueue();
}

function removeItem(idx) {
  const [removed] = selectedItems.splice(idx, 1);
  if (removed && removed.previewUrl) URL.revokeObjectURL(removed.previewUrl);
  if (removed && removed.customThumbPreviewUrl) URL.revokeObjectURL(removed.customThumbPreviewUrl);
  const nextDup = selectedItems.find((it) => it.duplicateMatch);
  updateDuplicateWarningUI(nextDup ? nextDup.duplicateMatch : null);
  syncTrimVisibility();
  renderQueue();
}

function clearSelectedItems() {
  selectedItems.forEach((it) => {
    if (it.previewUrl) URL.revokeObjectURL(it.previewUrl);
    if (it.customThumbPreviewUrl) URL.revokeObjectURL(it.customThumbPreviewUrl);
  });
  selectedItems = [];
  videoDuration = null;
  needsTrim = false;
  trimField.style.display = 'none';
  updateDuplicateWarningUI(null);
  renderQueue();
}

// ---------- Görünüm Modu (2 fotoğraf: Karusel vs Önce/Sonra) & Spoiler ----------
const displayModeField = document.getElementById('displayModeField');
const compareLabelsRow = document.getElementById('compareLabelsRow');
const compareModeHint = document.getElementById('compareModeHint');
const compareLabelLeft = document.getElementById('compareLabelLeft');
const compareLabelRight = document.getElementById('compareLabelRight');
const isSpoilerToggle = document.getElementById('isSpoilerToggle');
const spoilerLabelWrap = document.getElementById('spoilerLabelWrap');
const spoilerLabelInput = document.getElementById('spoilerLabelInput');
let selectedDisplayMode = 'carousel';

function setDisplayMode(mode) {
  selectedDisplayMode = mode === 'compare' ? 'compare' : 'carousel';
  if (displayModeField) {
    displayModeField.querySelectorAll('[data-display-mode]').forEach((b) => {
      const on = b.dataset.displayMode === selectedDisplayMode;
      b.classList.toggle('active', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
  }
  const isCmp = selectedDisplayMode === 'compare';
  if (compareLabelsRow) compareLabelsRow.hidden = !isCmp;
  if (compareModeHint) compareModeHint.hidden = !isCmp;
}

function syncDisplayModeVisibility() {
  const eligible = selectedItems.length === 2 && selectedItems.every((it) => it.type === 'image');
  if (displayModeField) displayModeField.hidden = !eligible;
  if (!eligible) setDisplayMode('carousel');
}

if (displayModeField) {
  displayModeField.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-display-mode]');
    if (btn) setDisplayMode(btn.dataset.displayMode);
  });
}
if (isSpoilerToggle) {
  isSpoilerToggle.addEventListener('change', () => {
    if (spoilerLabelWrap) spoilerLabelWrap.hidden = !isSpoilerToggle.checked;
  });
}

function captureVideoFrameToFile(videoEl, baseName) {
  return new Promise((resolve, reject) => {
    try {
      const vw = videoEl.videoWidth || 1280;
      const vh = videoEl.videoHeight || 720;
      const scale = Math.min(1, 1280 / Math.max(vw, vh));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(vw * scale));
      canvas.height = Math.max(1, Math.round(vh * scale));
      const ctx = canvas.getContext('2d');
      ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(
        (blob) => {
          if (!blob) return reject(new Error('Video karesi yakalanamadı.'));
          const safe = String(baseName || 'thumb').replace(/\.[^.]+$/, '') + '-kapak.jpg';
          resolve(new File([blob], safe, { type: 'image/jpeg' }));
        },
        'image/jpeg',
        0.88
      );
    } catch (err) {
      reject(err);
    }
  });
}

const scheduledAtInput = document.getElementById('scheduledAt');
if (scheduledAtInput) {
  const pad = (n) => String(n).padStart(2, '0');
  const toLocal = (ms) => {
    const d = new Date(ms);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  scheduledAtInput.min = toLocal(Date.now() + 5 * 60 * 1000);
  scheduledAtInput.max = toLocal(Date.now() + 30 * 24 * 60 * 60 * 1000);
}

const IMAGE_FILTERS = [
  { id: 'none', label: 'Doğal', css: 'none' },
  { id: 'warm', label: 'Sıcak', css: 'sepia(0.28) saturate(1.25) brightness(1.04)' },
  { id: 'retro', label: 'Retro', css: 'sepia(0.45) contrast(0.95) brightness(0.98) hue-rotate(-8deg)' },
  { id: 'bw', label: 'Siyah-Beyaz', css: 'grayscale(1) contrast(1.12)' },
  { id: 'neon', label: 'Neon', css: 'saturate(1.75) contrast(1.18) hue-rotate(12deg)' },
  { id: 'film', label: 'Film', css: 'contrast(1.08) brightness(0.96) saturate(0.88) sepia(0.12)' },
];

function getFilterCss(id) {
  const f = IMAGE_FILTERS.find((x) => x.id === id);
  return f ? f.css : 'none';
}

async function applyCanvasFilter(file, filterId) {
  if (!filterId || filterId === 'none') return file;
  if (/gif/i.test(file.type) || /\.gif$/i.test(file.name)) return file;
  const css = getFilterCss(filterId);
  if (!css || css === 'none') return file;
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const ctx = canvas.getContext('2d');
        ctx.filter = css;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const outType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(url);
            if (!blob) return resolve(file);
            resolve(new File([blob], file.name, { type: outType }));
          },
          outType,
          0.92
        );
      } catch {
        URL.revokeObjectURL(url);
        resolve(file);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };
    img.src = url;
  });
}

function renderQueue() {
  syncDisplayModeVisibility();
  const count = selectedItems.length;
  if (count === 0) {
    filenameEl.textContent = '';
    if (mediaQueueEl) {
      mediaQueueEl.textContent = '';
      mediaQueueEl.hidden = true;
    }
    return;
  }
  const vCount = selectedItems.filter((it) => it.type === 'video').length;
  const iCount = count - vCount;
  const parts = [];
  if (iCount) parts.push(`${iCount} fotoğraf`);
  if (vCount) parts.push(`${vCount} video`);
  filenameEl.textContent = `${count}/${MAX_MEDIA_ITEMS} seçildi (${parts.join(' + ')})`;

  if (!mediaQueueEl) return;
  mediaQueueEl.hidden = false;
  mediaQueueEl.textContent = '';

  selectedItems.forEach((entry, idx) => {
    const card = document.createElement('div');
    card.className = 'media-q-item';
    card.draggable = count > 1;
    card.dataset.idx = String(idx);

    card.addEventListener('dragstart', (e) => {
      if (e.target && e.target.closest && e.target.closest('.media-q-thumb, input, button')) {
        e.preventDefault();
        return;
      }
      dragIdx = idx;
      card.classList.add('dragging');
    });
    card.addEventListener('dragend', () => {
      dragIdx = -1;
      card.classList.remove('dragging');
    });
    card.addEventListener('dragover', (e) => {
      e.preventDefault();
      card.classList.add('drag-over');
    });
    card.addEventListener('dragleave', () => card.classList.remove('drag-over'));
    card.addEventListener('drop', (e) => {
      e.preventDefault();
      card.classList.remove('drag-over');
      if (dragIdx >= 0 && dragIdx !== idx) moveItem(dragIdx, idx);
    });

    const thumb = document.createElement('div');
    thumb.className = 'media-q-thumb';
    const stage = document.createElement('div');
    stage.className = 'media-q-stage';
    if (entry.focalX == null) entry.focalX = 50;
    if (entry.focalY == null) entry.focalY = 50;
    if (!entry.filter) entry.filter = 'none';
    if (!entry.altText) entry.altText = '';
    if (!Array.isArray(entry.photoTags)) entry.photoTags = [];

    if (entry.type === 'video') {
      const v = document.createElement('video');
      v.src = entry.previewUrl;
      v.muted = true;
      v.playsInline = true;
      v.preload = 'metadata';
      v.draggable = false;
      v.style.objectPosition = `${entry.focalX}% ${entry.focalY}%`;
      stage.appendChild(v);
    } else {
      const img = document.createElement('img');
      img.src = entry.previewUrl;
      img.alt = entry.altText || entry.file.name;
      img.draggable = false;
      img.style.filter = getFilterCss(entry.filter);
      img.style.objectPosition = `${entry.focalX}% ${entry.focalY}%`;
      stage.appendChild(img);
    }

    const focalDot = document.createElement('span');
    focalDot.className = 'upload-focal-dot';
    focalDot.style.left = entry.focalX + '%';
    focalDot.style.top = entry.focalY + '%';
    focalDot.title = 'Odak noktası';
    stage.appendChild(focalDot);

    const focalBadge = document.createElement('span');
    focalBadge.className = 'media-q-focal-readout';
    const syncFocalBadge = () => {
      focalBadge.textContent = `Odak: %${Math.round(entry.focalX)}, %${Math.round(entry.focalY)}`;
    };
    syncFocalBadge();

    let tagModeBtn = null;
    const syncTagBtnLabel = () => {
      if (tagModeBtn) tagModeBtn.textContent = `Kişi Etiketle (${entry.photoTags.length}/5)`;
    };

    const tagDotsWrap = document.createElement('div');
    tagDotsWrap.className = 'upload-tag-dots';
    const paintTagDots = () => {
      tagDotsWrap.textContent = '';
      entry.photoTags.forEach((pt, tIdx) => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'upload-tag-pin';
        chip.style.left = pt.xPct + '%';
        chip.style.top = pt.yPct + '%';
        chip.textContent = '@' + pt.username + ' ×';
        chip.title = 'Etiketi kaldır';
        chip.addEventListener('click', (e) => {
          e.stopPropagation();
          entry.photoTags.splice(tIdx, 1);
          paintTagDots();
          syncTagBtnLabel();
        });
        tagDotsWrap.appendChild(chip);
      });
    };
    paintTagDots();
    stage.appendChild(tagDotsWrap);
    thumb.appendChild(stage);

    const applyFocalAt = (clientX, clientY) => {
      const r = stage.getBoundingClientRect();
      if (!r.width || !r.height) return null;
      const xPct = Math.round(Math.min(100, Math.max(0, ((clientX - r.left) / r.width) * 100)) * 10) / 10;
      const yPct = Math.round(Math.min(100, Math.max(0, ((clientY - r.top) / r.height) * 100)) * 10) / 10;
      entry.focalX = xPct;
      entry.focalY = yPct;
      focalDot.style.left = xPct + '%';
      focalDot.style.top = yPct + '%';
      const mediaEl = stage.querySelector('img, video');
      if (mediaEl) mediaEl.style.objectPosition = `${xPct}% ${yPct}%`;
      syncFocalBadge();
      return { xPct, yPct };
    };

    let draggingFocal = false;
    stage.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.upload-tag-pin, .upload-tag-popover')) return;
      if (entry.editMode === 'tag' && entry.type === 'image') return;
      draggingFocal = true;
      if (stage.setPointerCapture) {
        try { stage.setPointerCapture(e.pointerId); } catch {}
      }
      applyFocalAt(e.clientX, e.clientY);
    });
    stage.addEventListener('pointermove', (e) => {
      if (!draggingFocal) return;
      applyFocalAt(e.clientX, e.clientY);
    });
    const endFocalDrag = () => { draggingFocal = false; };
    stage.addEventListener('pointerup', endFocalDrag);
    stage.addEventListener('pointercancel', endFocalDrag);

    stage.addEventListener('click', (e) => {
      if (e.target.closest('.upload-tag-pin, .upload-tag-popover')) return;
      const r = stage.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const xPct = Math.round(Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100)) * 10) / 10;
      const yPct = Math.round(Math.min(100, Math.max(0, ((e.clientY - r.top) / r.height) * 100)) * 10) / 10;
      if (entry.editMode === 'tag' && entry.type === 'image') {
        if (entry.photoTags.length >= 5) {
          toast('Bir fotoğrafta en fazla 5 kişi etiketlenebilir.', 'err');
          return;
        }
        const oldPop = stage.querySelector('.upload-tag-popover');
        if (oldPop) oldPop.remove();
        const pop = document.createElement('div');
        pop.className = 'upload-tag-popover';
        pop.style.left = Math.min(62, Math.max(4, xPct)) + '%';
        pop.style.top = Math.min(68, Math.max(4, yPct)) + '%';
        const inp = document.createElement('input');
        inp.type = 'text';
        inp.placeholder = '@kullanıcı';
        inp.maxLength = 20;
        const sugg = document.createElement('div');
        sugg.className = 'upload-tag-sugg';
        const closeP = document.createElement('button');
        closeP.type = 'button';
        closeP.className = 'upload-tag-close';
        closeP.textContent = '×';
        closeP.addEventListener('click', (ev) => { ev.stopPropagation(); pop.remove(); });
        const addTag = (uname) => {
          const clean = String(uname || '').trim().replace(/^@+/, '');
          if (!clean) return;
          if (entry.photoTags.some((p) => p.username.toLowerCase() === clean.toLowerCase())) {
            toast('Bu kişi zaten etiketlendi.', 'info');
            return;
          }
          entry.photoTags.push({ username: clean, xPct, yPct });
          paintTagDots();
          syncTagBtnLabel();
          pop.remove();
        };
        let tmr = null;
        inp.addEventListener('input', () => {
          clearTimeout(tmr);
          const q = inp.value.trim().replace(/^@+/, '');
          if (!q) { sugg.textContent = ''; return; }
          tmr = setTimeout(async () => {
            try {
              const res = await fetch('/api/suggest/users?q=' + encodeURIComponent(q));
              const d = await res.json().catch(() => ({}));
              sugg.textContent = '';
              (d.users || []).slice(0, 4).forEach((u) => {
                const sb = document.createElement('button');
                sb.type = 'button';
                sb.textContent = '@' + u.username;
                sb.addEventListener('click', (ev) => { ev.stopPropagation(); addTag(u.username); });
                sugg.appendChild(sb);
              });
            } catch {}
          }, 180);
        });
        inp.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter') { ev.preventDefault(); ev.stopPropagation(); addTag(inp.value); }
          if (ev.key === 'Escape') pop.remove();
        });
        pop.append(inp, closeP, sugg);
        stage.appendChild(pop);
        inp.focus();
      } else {
        applyFocalAt(e.clientX, e.clientY);
      }
    });

    const order = document.createElement('span');
    order.className = 'media-q-order';
    order.textContent = `${idx + 1}/${count}`;
    thumb.appendChild(order);

    const kind = document.createElement('span');
    kind.className = 'media-q-kind';
    kind.textContent = entry.type === 'video' ? 'Video' : 'Fotoğraf';
    thumb.appendChild(kind);

    const bar = document.createElement('div');
    bar.className = 'media-q-bar';

    const info = document.createElement('div');
    info.className = 'media-q-meta';
    info.textContent =
      entry.file.name.slice(0, 28) +
      (entry.file.name.length > 28 ? '…' : '') +
      ' · ' +
      formatMb(entry.file.size) +
      (entry.duration != null ? ' · ' + formatTime(entry.duration) : '');

    const controls = document.createElement('div');
    controls.className = 'media-q-actions';

    const leftBtn = document.createElement('button');
    leftBtn.type = 'button';
    leftBtn.className = 'media-q-btn';
    leftBtn.textContent = '←';
    leftBtn.title = 'Öne taşı';
    leftBtn.setAttribute('aria-label', 'Sırada öne taşı');
    leftBtn.disabled = idx === 0;
    leftBtn.addEventListener('click', () => moveItem(idx, idx - 1));

    const rightBtn = document.createElement('button');
    rightBtn.type = 'button';
    rightBtn.className = 'media-q-btn';
    rightBtn.textContent = '→';
    rightBtn.title = 'Sona taşı';
    rightBtn.setAttribute('aria-label', 'Sırada arkaya taşı');
    rightBtn.disabled = idx === count - 1;
    rightBtn.addEventListener('click', () => moveItem(idx, idx + 1));

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'media-q-btn danger';
    delBtn.textContent = '✕';
    delBtn.title = 'Kaldır';
    delBtn.setAttribute('aria-label', 'Medyayı kaldır');
    delBtn.addEventListener('click', () => removeItem(idx));

    controls.append(leftBtn, rightBtn, delBtn);
    bar.append(info, focalBadge, controls);

    const extras = document.createElement('div');
    extras.className = 'media-q-extras';

    const modeHint = document.createElement('span');
    modeHint.className = 'media-q-hint';
    const syncHint = () => {
      modeHint.textContent =
        entry.editMode === 'tag' && entry.type === 'image'
          ? 'Fotoğraf üzerinde etiketlemek istediğin yere tıkla.'
          : 'Fotoğrafın üzerine tıklayıp veya sürükleyerek odak noktasını seç.';
    };
    syncHint();

    const modeRow = document.createElement('div');
    modeRow.className = 'media-q-modes';
    const focalBtn = document.createElement('button');
    focalBtn.type = 'button';
    focalBtn.className = 'media-q-pill' + (entry.editMode !== 'tag' ? ' active' : '');
    focalBtn.textContent = 'Odak Seç';
    focalBtn.addEventListener('click', () => {
      entry.editMode = 'focal';
      focalBtn.classList.add('active');
      if (tagModeBtn) tagModeBtn.classList.remove('active');
      syncHint();
    });
    modeRow.appendChild(focalBtn);

    if (entry.type === 'image') {
      tagModeBtn = document.createElement('button');
      tagModeBtn.type = 'button';
      tagModeBtn.className = 'media-q-pill' + (entry.editMode === 'tag' ? ' active' : '');
      syncTagBtnLabel();
      tagModeBtn.addEventListener('click', () => {
        entry.editMode = 'tag';
        tagModeBtn.classList.add('active');
        focalBtn.classList.remove('active');
        syncHint();
      });
      modeRow.appendChild(tagModeBtn);

      const isGif = /gif/i.test(entry.file.type) || /\.gif$/i.test(entry.file.name);
      if (!isGif && window.CroshyMediaEditor) {
        const editCanvasBtn = document.createElement('button');
        editCanvasBtn.type = 'button';
        editCanvasBtn.className = 'media-q-pill media-q-edit-btn';
        editCanvasBtn.innerHTML =
          (window.CroshyIcons ? window.CroshyIcons.svg('edit', 13) + ' ' : '') + 'Düzenle';
        editCanvasBtn.addEventListener('click', () => {
          window.CroshyMediaEditor.open(entry.file, {
            onApply: (editedFile) => {
              if (entry.previewUrl) URL.revokeObjectURL(entry.previewUrl);
              entry.file = editedFile;
              entry.previewUrl = URL.createObjectURL(editedFile);
              toast('Fotoğraf düzenlemesi uygulandı.', 'ok');
              renderQueue();
            },
          });
        });
        modeRow.appendChild(editCanvasBtn);
      }
      if (!isGif) {
        const fRow = document.createElement('div');
        fRow.className = 'upload-filter-pills';
        IMAGE_FILTERS.forEach((f) => {
          const fb = document.createElement('button');
          fb.type = 'button';
          fb.className = 'media-q-pill' + (entry.filter === f.id ? ' active' : '');
          fb.textContent = f.label;
          fb.addEventListener('click', () => {
            entry.filter = f.id;
            fRow.querySelectorAll('.media-q-pill').forEach((x) => x.classList.toggle('active', x === fb));
            const imgEl = stage.querySelector('img');
            if (imgEl) imgEl.style.filter = f.css;
          });
          fRow.appendChild(fb);
        });
        extras.appendChild(fRow);
      }
    } else if (entry.type === 'video') {
      const thumbPickerBtn = document.createElement('button');
      thumbPickerBtn.type = 'button';
      thumbPickerBtn.className = 'media-q-pill' + (entry.customThumbFile ? ' active' : '');
      thumbPickerBtn.innerHTML =
        (window.CroshyIcons ? window.CroshyIcons.svg('camera', 13) + ' ' : '') +
        (entry.customThumbFile ? 'Kapak Karesi Seçildi ✓' : 'Kapak Karesi Seç');
      modeRow.appendChild(thumbPickerBtn);

      const pickerBox = document.createElement('div');
      pickerBox.className = 'thumb-picker-box';
      pickerBox.hidden = !entry.thumbPickerOpen;

      const pv = document.createElement('video');
      pv.src = entry.previewUrl;
      pv.muted = true;
      pv.playsInline = true;
      pv.preload = 'auto';
      pv.className = 'thumb-picker-video';

      const scrubRow = document.createElement('div');
      scrubRow.className = 'thumb-picker-scrub';
      const scrubRange = document.createElement('input');
      scrubRange.type = 'range';
      scrubRange.min = '0';
      scrubRange.max = String(entry.duration || 10);
      scrubRange.step = '0.1';
      scrubRange.value = String(entry.thumbTime || 0);
      scrubRange.className = 'thumb-scrubber';
      scrubRange.setAttribute('aria-label', 'Kapak karesi zamanı');
      const scrubTime = document.createElement('span');
      scrubTime.className = 'thumb-picker-time';
      scrubTime.textContent = formatTime(entry.thumbTime || 0) + ' / ' + formatTime(entry.duration || 0);
      pv.addEventListener('loadedmetadata', () => {
        const dur = Number.isFinite(pv.duration) && pv.duration > 0 ? pv.duration : (entry.duration || 1);
        scrubRange.max = String(Math.max(0.1, dur));
        scrubTime.textContent = formatTime(Number(scrubRange.value) || 0) + ' / ' + formatTime(dur);
        if (entry.thumbTime) {
          try { pv.currentTime = Math.min(dur, entry.thumbTime); } catch {}
        }
      });
      scrubRange.addEventListener('input', () => {
        const t = Number(scrubRange.value) || 0;
        entry.thumbTime = t;
        try { pv.currentTime = t; } catch {}
        scrubTime.textContent = formatTime(t) + ' / ' + formatTime(Number(scrubRange.max) || 0);
      });
      scrubRow.append(scrubRange, scrubTime);

      const pickerActs = document.createElement('div');
      pickerActs.className = 'thumb-picker-actions';
      const captureBtn = document.createElement('button');
      captureBtn.type = 'button';
      captureBtn.className = 'btn primary small';
      captureBtn.textContent = 'Bu Kareyi Kapak Yap';

      const clearThumbBtn = document.createElement('button');
      clearThumbBtn.type = 'button';
      clearThumbBtn.className = 'btn ghost small';
      clearThumbBtn.textContent = 'Özel Kapağı Kaldır';
      clearThumbBtn.hidden = !entry.customThumbFile;

      const thumbPreviewRow = document.createElement('div');
      thumbPreviewRow.className = 'thumb-picker-preview';
      thumbPreviewRow.hidden = !entry.customThumbPreviewUrl;
      if (entry.customThumbPreviewUrl) {
        const tImg = document.createElement('img');
        tImg.src = entry.customThumbPreviewUrl;
        tImg.alt = 'Seçilen kapak karesi';
        thumbPreviewRow.append(tImg, document.createTextNode(' Seçilen özel kapak'));
      }

      captureBtn.addEventListener('click', async () => {
        try {
          const captured = await captureVideoFrameToFile(pv, entry.file.name);
          if (entry.customThumbPreviewUrl) URL.revokeObjectURL(entry.customThumbPreviewUrl);
          entry.customThumbFile = captured;
          entry.customThumbPreviewUrl = URL.createObjectURL(captured);
          entry.thumbPickerOpen = true;
          toast('Özel video kapak karesi seçildi.', 'ok');
          renderQueue();
        } catch (err) {
          toast((err && err.message) || 'Kapak karesi yakalanamadı.', 'err');
        }
      });
      clearThumbBtn.addEventListener('click', () => {
        if (entry.customThumbPreviewUrl) URL.revokeObjectURL(entry.customThumbPreviewUrl);
        entry.customThumbFile = null;
        entry.customThumbPreviewUrl = null;
        renderQueue();
      });

      thumbPickerBtn.addEventListener('click', () => {
        entry.thumbPickerOpen = !entry.thumbPickerOpen;
        pickerBox.hidden = !entry.thumbPickerOpen;
      });

      pickerActs.append(captureBtn, clearThumbBtn);
      pickerBox.append(pv, scrubRow, pickerActs, thumbPreviewRow);
      extras.appendChild(pickerBox);
    }
    modeRow.appendChild(modeHint);
    extras.prepend(modeRow);

    const altInp = document.createElement('input');
    altInp.type = 'text';
    altInp.className = 'media-q-alt';
    altInp.maxLength = 150;
    altInp.placeholder = 'Alternatif metin (isteğe bağlı, erişilebilirlik için)';
    altInp.value = entry.altText || '';
    altInp.addEventListener('input', () => {
      entry.altText = altInp.value.slice(0, 150);
    });
    extras.appendChild(altInp);

    card.append(thumb, bar, extras);
    mediaQueueEl.appendChild(card);
  });
}

function setupTrimUI(duration, limit) {
  trimMaxLenLabel.textContent = formatTime(limit);
  trimTotalLabel.textContent = formatTime(duration);

  trimStartSlider.min = '0';
  trimStartSlider.max = String(Math.max(0, Math.floor(duration - 1)));
  trimStartSlider.value = '0';

  updateLengthSliderBounds();
  trimLengthSlider.value = trimLengthSlider.max;

  updateTrimLabels();
}

function updateLengthSliderBounds() {
  const limit = myLimits ? myLimits.maxVideoDurationSec : 150;
  const start = Number(trimStartSlider.value);
  const remaining = Math.max(1, Math.floor((videoDuration || 1) - start));
  const maxLen = Math.max(1, Math.min(limit, remaining));
  trimLengthSlider.max = String(maxLen);
  if (Number(trimLengthSlider.value) > maxLen || !trimLengthSlider.value) {
    trimLengthSlider.value = String(maxLen);
  }
}

function updateTrimLabels() {
  const start = Number(trimStartSlider.value);
  const length = Number(trimLengthSlider.value);
  trimStartLabel.textContent = formatTime(start);
  trimEndLabel.textContent = formatTime(start + length);
}

trimStartSlider.addEventListener('input', () => {
  updateLengthSliderBounds();
  updateTrimLabels();
});
trimLengthSlider.addEventListener('input', updateTrimLabels);

function showStatus(msg, type) {
  statusMsg.textContent = msg;
  statusMsg.className = `status-msg show ${type}`;
}

// mode: 'submit' (onaya gönder) ya da 'draft' (taslak olarak kaydet: günlük hakka sayılmaz)
async function handleSubmit(mode) {
  const isDraft = mode === 'draft';

  if (!isDraft && remainingToday !== null && remainingToday <= 0) {
    showStatus('Bugünkü gönderme hakkını kullandın. Hakkın gece yarısı (Türkiye saati) yenilenir.', 'err');
    return;
  }
  if (selectedItems.length === 0) {
    showStatus('Lütfen en az 1 fotoğraf veya video seç.', 'err');
    return;
  }
  const compErr = validateAddition([], selectedItems.map((x) => x.file));
  if (compErr) {
    showStatus(compErr, 'err');
    toast(compErr, 'err');
    return;
  }
  const captionValue = document.getElementById('caption').value.trim();
  if (!isDraft && !captionValue) {
    showStatus('Açıklama yazman zorunlu.', 'err');
    document.getElementById('caption').focus();
    return;
  }
  const tagList = window.uploadTags ? window.uploadTags.getTags() : [];
  if (!isDraft && tagList.length < 1) {
    showStatus('En az 1 etiket seçmelisin (sık kullanılanlardan seçebilir ya da kendin yazabilirsin).', 'err');
    return;
  }
  if (!config || !config.cloudName) {
    showStatus('Depolama servisi yapılandırılmamış. Sunucu .env dosyasını kontrol et.', 'err');
    return;
  }

  const unlimited = !!(myLimits && myLimits.unlimited);
  const imgLimit = myLimits ? myLimits.maxImageBytes : config.maxImageBytes;
  const vidLimit = myLimits ? myLimits.maxVideoBytes : config.maxVideoBytes;

  submitBtn.disabled = true;
  draftBtn.disabled = true;

  // 1. Adım: Görselleri sıkıştır, boyutları önceden doğrula
  const prepared = [];
  try {
    for (let i = 0; i < selectedItems.length; i++) {
      const entry = selectedItems[i];
      const isVideo = entry.type === 'video';
      if (!isVideo) {
        submitBtn.textContent = selectedItems.length > 1 ? `Fotoğraf hazırlanıyor (${i + 1}/${selectedItems.length})…` : 'Fotoğraf hazırlanıyor…';
        showStatus('Fotoğraflar hazırlanıyor…', 'info');
        let fileToUpload = entry.file;
        const isGif = entry.file.type === 'image/gif';
        if (!isGif && entry.filter && entry.filter !== 'none') {
          try {
            fileToUpload = await applyCanvasFilter(entry.file, entry.filter);
          } catch {}
        }
        const compressTarget = unlimited ? CLOUDINARY_MAX_IMAGE_BYTES : Math.min(imgLimit, CLOUDINARY_MAX_IMAGE_BYTES);
        if (!isGif) {
          try {
            if (!unlimited || fileToUpload.size > CLOUDINARY_MAX_IMAGE_BYTES) {
              fileToUpload = await compressImage(fileToUpload, compressTarget);
            }
          } catch {
            // mevcut dosya korunur
          }
        }
        if (isGif && fileToUpload.size > CLOUDINARY_HARD_IMAGE_BYTES) {
          throw new Error(
            `${entry.file.name} çok büyük (${formatMb(fileToUpload.size)}). Depolama servisi en fazla 10.0 MB GIF kabul ediyor.`
          );
        }
        if (!unlimited && fileToUpload.size > imgLimit) {
          throw new Error(
            `${entry.file.name} sıkıştırma sonrasında bile ${formatMb(imgLimit)} sınırını aşıyor (${formatMb(fileToUpload.size)}). Lütfen daha küçük bir dosya seç.`
          );
        }
        if (fileToUpload.size > CLOUDINARY_HARD_IMAGE_BYTES) {
          throw new Error(
            `${entry.file.name} sıkıştırma sonrasında bile depolama servisinin 10.0 MB fotoğraf tavanını aşıyor (${formatMb(fileToUpload.size)}). Lütfen çözünürlüğü biraz düşürerek tekrar dene.`
          );
        }
        prepared.push({ entry, fileToUpload, resourceType: 'image' });
      } else {
        if (!unlimited && entry.file.size > ABSOLUTE_VIDEO_CEILING_BYTES) {
          throw new Error(`Bu video çok büyük (${formatMb(entry.file.size)}). Lütfen ${formatMb(ABSOLUTE_VIDEO_CEILING_BYTES)}'ı aşmayan bir video seç.`);
        }
        if (!unlimited && !entry.needsTrim && entry.file.size > vidLimit) {
          throw new Error(`Video, ${formatMb(vidLimit)} sınırını aşıyor (${formatMb(entry.file.size)}). Lütfen daha küçük bir video seç.`);
        }
        prepared.push({ entry, fileToUpload: entry.file, resourceType: 'video' });
      }
    }

    // 2. Adım: Dosyaları sırayla Cloudinary'e yükle
    progressBar.style.display = 'block';
    const mediaTypes = prepared.map((p) => p.resourceType);
    const videoCount = mediaTypes.filter((t) => t === 'video').length;
    const uploadedItems = [];

    for (let i = 0; i < prepared.length; i++) {
      const { entry, fileToUpload, resourceType } = prepared[i];
      submitBtn.textContent = prepared.length > 1 ? `Yükleniyor (${i + 1}/${prepared.length})…` : 'Yükleniyor…';
      showStatus(prepared.length > 1 ? `Medya yükleniyor (${i + 1}/${prepared.length}), lütfen bekle…` : 'Medya yükleniyor, lütfen bekle…', 'info');

      const target = await cloudUploadTarget('media', resourceType, {
        totalCount: prepared.length,
        videoCount,
        mediaTypes,
        draft: isDraft,
      });
      let cloudResult;
      const reportProgress = (pct) => {
        const overall = Math.round(((i + pct / 100) / prepared.length) * 100);
        progressSpan.style.width = overall + '%';
      };

      if (resourceType === 'video' && fileToUpload.size > CLOUDINARY_CHUNK_THRESHOLD) {
        cloudResult = await uploadChunkedWithProgress(target.url, fileToUpload, target.fields, reportProgress);
      } else {
        const formData = new FormData();
        formData.append('file', fileToUpload);
        Object.entries(target.fields).forEach(([k, v]) => formData.append(k, v));
        cloudResult = await uploadWithProgress(target.url, formData, reportProgress);
      }

      if (!cloudResult.secure_url) {
        const rawErr = cloudResult.error?.message || 'Yükleme başarısız oldu.';
        throw new Error(window.translateUploadError ? window.translateUploadError(rawErr) : rawErr);
      }

      let finalUrl = cloudResult.secure_url;
      let durationSec = cloudResult.duration || null;
      let trimmed = false;

      if (resourceType === 'video' && entry.needsTrim) {
        const start = Number(trimStartSlider.value);
        const length = Number(trimLengthSlider.value);
        finalUrl = buildTrimmedVideoUrl(cloudResult.secure_url, start, length);
        durationSec = length;
        trimmed = true;
      }

      let thumbUrl = '';
      let thumbPublicId = '';
      if (resourceType === 'video' && entry.customThumbFile) {
        try {
          showStatus('Video kapak karesi yükleniyor…', 'info');
          const thumbTarget = await cloudUploadTarget('thumb', 'image');
          const tfd = new FormData();
          tfd.append('file', entry.customThumbFile);
          Object.entries(thumbTarget.fields).forEach(([k, v]) => tfd.append(k, v));
          const tRes = await uploadWithProgress(thumbTarget.url, tfd, () => {});
          if (tRes && tRes.secure_url) {
            thumbUrl = tRes.secure_url;
            thumbPublicId = tRes.public_id || '';
          }
        } catch (thumbErr) {
          console.warn('Özel kapak yüklenemedi, varsayılan kullanılacak:', thumbErr && thumbErr.message);
        }
      }

      uploadedItems.push({
        url: finalUrl,
        publicId: cloudResult.public_id,
        type: resourceType,
        bytes: cloudResult.bytes,
        durationSec,
        trimmed,
        focalX: entry.focalX != null ? entry.focalX : 50,
        focalY: entry.focalY != null ? entry.focalY : 50,
        altText: (entry.altText || '').slice(0, 150),
        ...(thumbUrl ? { thumbnailUrl: thumbUrl, thumbnailPublicId: thumbPublicId } : {}),
      });
    }

    submitBtn.textContent = isDraft ? 'Taslak kaydediliyor…' : 'Onaya gönderiliyor…';
    const first = uploadedItems[0];
    const thumbItem = uploadedItems.find((u) => u.thumbnailUrl);

    const collabEl = document.getElementById('collaboratorInput');
    const collaboratorUsername = !isDraft && collabEl ? collabEl.value.trim().replace(/^@+/, '') : '';
    const photoTagsPayload = [];
    selectedItems.forEach((entry, mIdx) => {
      if (entry.type === 'image' && Array.isArray(entry.photoTags)) {
        entry.photoTags.forEach((pt) => {
          photoTagsPayload.push({ mediaIndex: mIdx, username: pt.username, xPct: pt.xPct, yPct: pt.yPct });
        });
      }
    });
    const scheduledVal = !isDraft && scheduledAtInput && scheduledAtInput.value ? new Date(scheduledAtInput.value).getTime() : null;
    const spoilerOn = !!(isSpoilerToggle && isSpoilerToggle.checked);
    const spoilerLbl = spoilerOn && spoilerLabelInput ? spoilerLabelInput.value.trim().slice(0, 40) : '';
    const canCompare = uploadedItems.length === 2 && uploadedItems.every((u) => u.type === 'image');
    const displayMode = canCompare && selectedDisplayMode === 'compare' ? 'compare' : 'carousel';
    const compareLabels = displayMode === 'compare'
      ? [
          ((compareLabelLeft && compareLabelLeft.value.trim()) || 'Önce').slice(0, 24),
          ((compareLabelRight && compareLabelRight.value.trim()) || 'Sonra').slice(0, 24),
        ]
      : [];

    if (!isDraft && duplicateMatchInfo && duplicateConfirmCheck && !duplicateConfirmCheck.checked) {
      const msg = 'Benzer bir anı uyarısını onaylamak için kutucuğu işaretle.';
      showStatus(msg, 'err');
      toast(msg, 'warn');
      if (duplicateWarningBox) duplicateWarningBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    const primaryHashEntry = selectedItems.find((it) => it.type === 'image' && it.mediaHash);
    const primaryMediaHash = primaryHashEntry ? primaryHashEntry.mediaHash : undefined;

    const res = await fetch(isDraft ? '/api/drafts' : '/api/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: first.url,
        publicId: first.publicId,
        type: first.type,
        bytes: first.bytes,
        durationSec: first.durationSec,
        trimmed: first.trimmed,
        focalX: first.focalX,
        focalY: first.focalY,
        altText: first.altText,
        thumbnailUrl: thumbItem ? thumbItem.thumbnailUrl : undefined,
        thumbnailPublicId: thumbItem ? thumbItem.thumbnailPublicId : undefined,
        isSpoiler: spoilerOn,
        spoilerLabel: spoilerLbl,
        displayMode,
        compareLabels,
        quotedMemoryId: quotedMemoryId || undefined,
        mediaHash: primaryMediaHash,
        mediaItems: uploadedItems,
        photoTags: photoTagsPayload,
        scheduledAt: scheduledVal && Number.isFinite(scheduledVal) ? scheduledVal : undefined,
        caption: captionValue,
        tags: tagList,
        collaboratorUsername: collaboratorUsername || undefined,
      }),
    });

    if (res.status === 401) {
      window.location.href = '/login';
      return;
    }

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Kayıt başarısız oldu.');

    const okText = isDraft
      ? 'Taslağın kaydedildi. Profilim → Taslaklarım bölümünden istediğin zaman paylaşabilirsin.'
      : 'Teşekkürler. Anın onaya gönderildi; onaylandığında ana sayfada görünecek.';
    showStatus(okText, 'ok');
    toast(isDraft ? 'Taslak kaydedildi.' : 'Anın onaya gönderildi.', 'ok');
    clearAutosave();
    form.reset();
    quotedMemoryId = null;
    if (quotePreviewBox) { quotePreviewBox.hidden = true; quotePreviewBox.textContent = ''; }
    if (spoilerLabelWrap) spoilerLabelWrap.hidden = true;
    setDisplayMode('carousel');
    if (typeof syncCaptionCounter === 'function') syncCaptionCounter();
    if (window.uploadTags) window.uploadTags.setTags([]);
    clearSelectedItems();
    progressBar.style.display = 'none';
    progressSpan.style.width = '0%';

    if (!isDraft && typeof remainingToday === 'number' && !(myLimits && myLimits.unlimited)) {
      remainingToday -= 1;
      if (remainingToday <= 0) {
        quotaInfo.textContent = 'Bugünkü gönderme hakkını kullandın. Hakkın gece yarısı (Türkiye saati) yenilenir.';
        submitBtn.textContent = 'Bugünlük hakkın doldu';
        submitBtn.disabled = true;
        draftBtn.disabled = false;
        return;
      }
      quotaInfo.textContent = `Bugün için ${remainingToday} gönderme hakkın kaldı.`;
    }
    submitBtn.disabled = remainingToday !== null && remainingToday <= 0;
    submitBtn.textContent = submitBtn.disabled ? 'Bugünlük hakkın doldu' : 'Onaya Gönder';
    draftBtn.disabled = false;
  } catch (err) {
    const friendly = window.translateUploadError ? window.translateUploadError(err.message) : err.message;
    showStatus(friendly, 'err');
    toast(friendly, 'err');
    progressBar.style.display = 'none';
    submitBtn.disabled = remainingToday !== null && remainingToday <= 0;
    submitBtn.textContent = submitBtn.disabled ? 'Bugünlük hakkın doldu' : 'Onaya Gönder';
    draftBtn.disabled = false;
  }
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  handleSubmit('submit');
});
draftBtn.addEventListener('click', () => handleSubmit('draft'));

// ---------- Yükleme Kolaylıkları: Ctrl+V yapıştır, canlı sayaç, ortak önerisi, otomatik form kurtarma ----------
const AUTOSAVE_KEY = 'croshy_upload_autosave';
const captionEl = document.getElementById('caption');
const captionCounterEl = document.getElementById('captionCounter');
const collabInputEl = document.getElementById('collaboratorInput');
const collabSuggestEl = document.getElementById('collabSuggest');

function syncCaptionCounter() {
  if (!captionEl || !captionCounterEl) return;
  const len = captionEl.value.length;
  captionCounterEl.textContent = `${len} / 200`;
  captionCounterEl.classList.toggle('warn', len >= 180);
}

function saveAutosave() {
  try {
    const data = {
      caption: captionEl ? captionEl.value : '',
      collaborator: collabInputEl ? collabInputEl.value : '',
      tags: window.uploadTags ? window.uploadTags.getTags() : [],
    };
    if (!data.caption && !data.collaborator && (!data.tags || !data.tags.length)) {
      sessionStorage.removeItem(AUTOSAVE_KEY);
    } else {
      sessionStorage.setItem(AUTOSAVE_KEY, JSON.stringify(data));
    }
  } catch {}
}

function clearAutosave() {
  try { sessionStorage.removeItem(AUTOSAVE_KEY); } catch {}
}

(function restoreAutosave() {
  try {
    const raw = sessionStorage.getItem(AUTOSAVE_KEY);
    if (!raw) return;
    const d = JSON.parse(raw);
    if (d && captionEl && !captionEl.value && typeof d.caption === 'string') {
      captionEl.value = d.caption.slice(0, 200);
    }
    if (d && collabInputEl && !collabInputEl.value && typeof d.collaborator === 'string') {
      collabInputEl.value = d.collaborator.slice(0, 20);
    }
    if (d && Array.isArray(d.tags) && d.tags.length && window.uploadTags) {
      setTimeout(() => {
        if (window.uploadTags.getTags().length === 0) window.uploadTags.setTags(d.tags);
      }, 0);
    }
  } catch {}
})();

if (captionEl) {
  syncCaptionCounter();
  captionEl.addEventListener('input', () => {
    syncCaptionCounter();
    saveAutosave();
  });
}
if (collabInputEl) collabInputEl.addEventListener('input', saveAutosave);
document.addEventListener('click', (e) => {
  if (e.target.closest && e.target.closest('#tagInput')) setTimeout(saveAutosave, 30);
});

// Panodan görsel yapıştırma (Ctrl+V)
document.addEventListener('paste', (e) => {
  const cd = e.clipboardData;
  if (!cd || !cd.items) return;
  const imgs = [];
  for (const item of cd.items) {
    if (item.kind === 'file' && item.type && item.type.startsWith('image/')) {
      const f = item.getAsFile();
      if (f) imgs.push(f);
    }
  }
  if (imgs.length > 0) {
    e.preventDefault();
    addFiles(imgs);
    toast('Panodan görsel eklendi.', 'ok');
  }
});

// Ortak kullanıcı (@collab) canlı öneri listesi
if (collabInputEl && collabSuggestEl) {
  let cTimer = null;
  let cSeq = 0;
  let cActive = -1;

  const closeSuggest = () => {
    collabSuggestEl.hidden = true;
    collabSuggestEl.textContent = '';
    collabInputEl.setAttribute('aria-expanded', 'false');
    cActive = -1;
  };
  const setSuggestActive = (idx) => {
    const items = [...collabSuggestEl.querySelectorAll('.collab-suggest-item')];
    if (!items.length) return;
    cActive = (idx + items.length) % items.length;
    items.forEach((n, i) => n.classList.toggle('is-active', i === cActive));
  };

  collabInputEl.addEventListener('input', () => {
    const q = collabInputEl.value.trim().replace(/^@+/, '');
    if (cTimer) clearTimeout(cTimer);
    if (q.length < 1) return closeSuggest();
    const mySeq = ++cSeq;
    cTimer = setTimeout(async () => {
      try {
        const res = await fetch('/api/suggest/users?q=' + encodeURIComponent(q));
        if (!res.ok || mySeq !== cSeq) return;
        const d = await res.json();
        if (mySeq !== cSeq) return;
        const users = Array.isArray(d.users) ? d.users.slice(0, 6) : [];
        if (users.length === 0) return closeSuggest();
        collabSuggestEl.textContent = '';
        users.forEach((u) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'collab-suggest-item';
          b.setAttribute('role', 'option');
          if (u.avatarUrl) {
            const img = document.createElement('img');
            img.src = u.avatarUrl;
            img.alt = '';
            img.className = 'is-avatar';
            b.appendChild(img);
          } else {
            const fb = document.createElement('span');
            fb.className = 'is-avatar is-avatar-fb';
            fb.textContent = (u.username || '?').charAt(0).toUpperCase();
            b.appendChild(fb);
          }
          const lbl = document.createElement('span');
          lbl.textContent = '@' + u.username;
          b.appendChild(lbl);
          b.addEventListener('mousedown', (ev) => {
            ev.preventDefault();
            collabInputEl.value = '@' + u.username;
            saveAutosave();
            closeSuggest();
          });
          collabSuggestEl.appendChild(b);
        });
        cActive = -1;
        collabSuggestEl.hidden = false;
        collabInputEl.setAttribute('aria-expanded', 'true');
      } catch {}
    }, 180);
  });

  collabInputEl.addEventListener('keydown', (e) => {
    if (collabSuggestEl.hidden) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setSuggestActive(cActive + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSuggestActive(cActive - 1); }
    else if (e.key === 'Escape') { closeSuggest(); }
    else if (e.key === 'Enter' && cActive >= 0) {
      e.preventDefault();
      const target = collabSuggestEl.querySelectorAll('.collab-suggest-item')[cActive];
      if (target) target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    }
  });
  collabInputEl.addEventListener('blur', () => setTimeout(closeSuggest, 120));
}

function uploadWithProgress(url, formData, onProgress, headers) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    if (headers) {
      Object.entries(headers).forEach(([k, v]) => xhr.setRequestHeader(k, v));
    }
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      try {
        resolve(JSON.parse(xhr.responseText));
      } catch {
        reject(new Error('Sunucu yanıtı okunamadı.'));
      }
    };
    xhr.onerror = () => reject(new Error('Bağlantı hatası oluştu. İnternet bağlantını kontrol edip tekrar dene.'));
    xhr.send(formData);
  });
}

// Büyük videoları (95 MB+) Cloudinary'e 20 MB'lık parçalar halinde yükler
async function uploadChunkedWithProgress(url, file, fields, onProgress) {
  const total = file.size;
  const uploadId = 'croshy-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10);
  let lastResult = null;
  for (let start = 0; start < total; start += CLOUDINARY_CHUNK_BYTES) {
    const end = Math.min(total, start + CLOUDINARY_CHUNK_BYTES);
    const chunk = file.slice(start, end);
    const fd = new FormData();
    fd.append('file', chunk, file.name);
    Object.entries(fields).forEach(([k, v]) => fd.append(k, v));
    lastResult = await uploadWithProgress(
      url,
      fd,
      (chunkPct) => {
        const loaded = start + ((end - start) * chunkPct) / 100;
        onProgress(Math.min(99, Math.round((loaded / total) * 100)));
      },
      {
        'X-Unique-Upload-Id': uploadId,
        'Content-Range': `bytes ${start}-${end - 1}/${total}`,
      }
    );
    if (lastResult && lastResult.error) return lastResult;
  }
  onProgress(100);
  return lastResult || {};
}

// ÖZEL / Plus üyelere, oturum başına bir kere gösterilen kişiye özel karşılama.
function showPremiumWelcome(me) {
  try {
    if (sessionStorage.getItem('croshy_premium_welcome')) return;
    sessionStorage.setItem('croshy_premium_welcome', '1');
  } catch {}

  const isSpecial = me.premiumRole === 'special';
  const el = document.createElement('div');
  el.className = 'premium-welcome premium-' + me.premiumRole;

  const icon = document.createElement('span');
  icon.className = 'pw-icon';
  icon.textContent = isSpecial ? '💜' : '💠';

  const box = document.createElement('div');
  const title = document.createElement('div');
  title.className = 'pw-title';
  title.textContent = `Hoş geldin, ${me.username}!`;
  const sub = document.createElement('div');
  sub.className = 'pw-sub';
  sub.textContent = `${isSpecial ? 'ÖZEL' : 'Plus'} üyemizsin — bu sayfa senin için biraz daha geniş ✨`;
  box.append(title, sub);

  el.append(icon, box);
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => el.remove(), 700);
  }, 4600);
}
