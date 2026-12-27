// Kısa sesli yorum kaydedici (max 15 sn, MediaRecorder + Cloudinary imzalı yükleme)
// ve sayfadaki tüm sesli yorumlar için tek-aktif oynatıcı denetleyicisi.
(function () {
  const MAX_SEC = 15;
  const MAX_BYTES = 2 * 1024 * 1024;
  const toast = (msg, type) => {
    if (window.showToast) window.showToast(msg, type || 'info');
  };
  const ico = (name, size, fb) => (window.CroshyIcons ? window.CroshyIcons.svg(name, size || 15) : fb || '');

  function fmtDur(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  // ---------- 1) Global tek-aktif sesli yorum oynatıcı ----------
  let activePlayer = null;

  function syncPlayerUi(player, playing) {
    if (!player) return;
    player.classList.toggle('is-playing', !!playing);
    const playSvg = player.querySelector('.voice-ico-play');
    const pauseSvg = player.querySelector('.voice-ico-pause');
    const btn = player.querySelector('.voice-play-btn');
    if (playSvg) playSvg.hidden = !!playing;
    if (pauseSvg) pauseSvg.hidden = !playing;
    if (btn) btn.setAttribute('aria-label', playing ? 'Duraklat' : 'Sesli yorumu oynat');
  }

  function stopPlayer(player) {
    if (!player) return;
    const audio = player.querySelector('audio');
    if (audio && !audio.paused) audio.pause();
    syncPlayerUi(player, false);
    if (activePlayer === player) activePlayer = null;
  }

  function bindPlayer(player) {
    if (!player || player.dataset.voiceBound) return;
    player.dataset.voiceBound = '1';
    const audio = player.querySelector('audio');
    const fill = player.querySelector('.voice-wave-fill');
    const wave = player.querySelector('.voice-wave');
    const durEl = player.querySelector('.voice-dur');
    if (!audio) return;

    const totalHint = Number(player.dataset.voiceDur) || 0;
    const updateProgress = () => {
      const total = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : totalHint;
      const pct = total > 0 ? Math.min(100, Math.max(0, (audio.currentTime / total) * 100)) : 0;
      if (fill) fill.style.width = pct + '%';
      if (wave) wave.setAttribute('aria-valuenow', String(Math.round(pct)));
      if (durEl && total > 0) {
        durEl.textContent = audio.paused && audio.currentTime === 0 ? fmtDur(total) : fmtDur(audio.currentTime);
      }
    };

    audio.addEventListener('timeupdate', updateProgress);
    audio.addEventListener('loadedmetadata', () => {
      if (durEl && Number.isFinite(audio.duration) && audio.duration > 0) {
        durEl.textContent = fmtDur(audio.duration);
      }
    });
    audio.addEventListener('ended', () => {
      audio.currentTime = 0;
      updateProgress();
      syncPlayerUi(player, false);
      if (activePlayer === player) activePlayer = null;
    });
    audio.addEventListener('pause', () => {
      syncPlayerUi(player, false);
      if (activePlayer === player) activePlayer = null;
    });

    if (wave) {
      wave.addEventListener('click', (e) => {
        const total = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : totalHint;
        if (!total) return;
        const rect = wave.getBoundingClientRect();
        const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / (rect.width || 1)));
        audio.currentTime = ratio * total;
        updateProgress();
      });
    }
  }

  document.addEventListener('click', (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('.voice-play-btn') : null;
    if (!btn) return;
    const player = btn.closest('.voice-player');
    if (!player) return;
    bindPlayer(player);
    const audio = player.querySelector('audio');
    if (!audio) return;

    if (!audio.paused) {
      stopPlayer(player);
      return;
    }
    if (activePlayer && activePlayer !== player) stopPlayer(activePlayer);
    activePlayer = player;
    syncPlayerUi(player, true);
    const p = audio.play();
    if (p && p.catch) {
      p.catch(() => {
        stopPlayer(player);
        toast('Ses kaydı oynatılamadı.', 'err');
      });
    }
  });

  document.querySelectorAll('.voice-player').forEach(bindPlayer);

  // ---------- 2) Yorum formu için ses kaydedici (max 15 sn) ----------
  const recBtn = document.getElementById('voiceRecordBtn');
  const voiceBar = document.getElementById('voiceBar');

  let mediaRecorder = null;
  let mediaStream = null;
  let chunks = [];
  let pendingBlob = null;
  let pendingUrl = '';
  let pendingDur = 0;
  let startedAt = 0;
  let tickTimer = null;
  let autoStopTimer = null;
  let recording = false;

  function pickMime() {
    if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) return '';
    const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/ogg'];
    return candidates.find((t) => MediaRecorder.isTypeSupported(t)) || '';
  }

  function releaseStream() {
    if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
    if (autoStopTimer) { clearTimeout(autoStopTimer); autoStopTimer = null; }
    if (mediaStream) {
      mediaStream.getTracks().forEach((t) => t.stop());
      mediaStream = null;
    }
    mediaRecorder = null;
    recording = false;
    if (recBtn) recBtn.classList.remove('is-recording');
  }

  function clearPending() {
    releaseStream();
    if (pendingUrl) {
      try { URL.revokeObjectURL(pendingUrl); } catch {}
      pendingUrl = '';
    }
    pendingBlob = null;
    pendingDur = 0;
    if (voiceBar) {
      voiceBar.hidden = true;
      voiceBar.innerHTML = '';
    }
  }

  function renderRecordingUi(elapsedSec) {
    if (!voiceBar) return;
    voiceBar.hidden = false;
    const t = Math.min(MAX_SEC, Math.floor(elapsedSec));
    voiceBar.innerHTML =
      '<span class="voice-rec-dot" aria-hidden="true"></span>' +
      '<span class="voice-rec-timer">Kaydediliyor ' + fmtDur(t) + ' / 0:15</span>' +
      '<div class="voice-bar-actions">' +
      '<button type="button" class="btn small primary" id="voiceStopBtn">' + ico('square', 13, '■') + ' Durdur</button>' +
      '<button type="button" class="btn small ghost" id="voiceCancelBtn">' + ico('x', 14, '×') + ' İptal</button>' +
      '</div>';
    const stopBtn = document.getElementById('voiceStopBtn');
    const cancelBtn = document.getElementById('voiceCancelBtn');
    if (stopBtn) stopBtn.addEventListener('click', () => stopRecording(false));
    if (cancelBtn) cancelBtn.addEventListener('click', () => stopRecording(true));
  }

  function renderPreviewUi() {
    if (!voiceBar || !pendingBlob) return;
    voiceBar.hidden = false;
    voiceBar.innerHTML =
      '<span class="voice-preview-label">' + ico('mic', 14, '') + ' Sesli yorum (' + fmtDur(pendingDur) + ')</span>' +
      '<audio class="voice-preview-audio" controls preload="metadata" src="' + pendingUrl + '"></audio>' +
      '<button type="button" class="btn small ghost" id="voiceDiscardBtn" aria-label="Ses kaydını sil">' + ico('trash', 14, 'Sil') + '</button>';
    const disc = document.getElementById('voiceDiscardBtn');
    if (disc) disc.addEventListener('click', clearPending);
  }

  let cancelled = false;
  function stopRecording(isCancel) {
    cancelled = !!isCancel;
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
      try { mediaRecorder.stop(); } catch {}
    } else if (isCancel) {
      clearPending();
    }
  }

  async function startRecording() {
    if (recording) {
      stopRecording(false);
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      toast('Bu tarayıcı ses kaydını desteklemiyor.', 'err');
      return;
    }
    clearPending();
    try {
      mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      const denied = err && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError');
      toast(denied ? 'Mikrofon izni reddedildi. Tarayıcı ayarlarından mikrofon izni verip tekrar dene.' : 'Mikrofona erişilemedi.', 'err');
      return;
    }

    const mimeType = pickMime();
    chunks = [];
    cancelled = false;
    try {
      mediaRecorder = mimeType ? new MediaRecorder(mediaStream, { mimeType }) : new MediaRecorder(mediaStream);
    } catch {
      mediaRecorder = new MediaRecorder(mediaStream);
    }
    recording = true;
    startedAt = Date.now();
    if (recBtn) recBtn.classList.add('is-recording');

    mediaRecorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };
    mediaRecorder.onstop = () => {
      const elapsed = Math.min(MAX_SEC, Math.max(0.5, (Date.now() - startedAt) / 1000));
      const mime = (mediaRecorder && mediaRecorder.mimeType) || mimeType || 'audio/webm';
      releaseStream();
      if (cancelled || chunks.length === 0) {
        clearPending();
        return;
      }
      const blob = new Blob(chunks, { type: mime });
      if (blob.size > MAX_BYTES) {
        toast('Ses kaydı 2 MB sınırını aştı. Daha kısa bir kayıt dene.', 'err');
        clearPending();
        return;
      }
      pendingBlob = blob;
      pendingDur = Math.round(elapsed * 10) / 10;
      pendingUrl = URL.createObjectURL(blob);
      renderPreviewUi();
    };

    mediaRecorder.start(250);
    renderRecordingUi(0);
    tickTimer = setInterval(() => {
      const elapsed = (Date.now() - startedAt) / 1000;
      const timerEl = voiceBar && voiceBar.querySelector('.voice-rec-timer');
      if (timerEl) timerEl.textContent = 'Kaydediliyor ' + fmtDur(Math.min(MAX_SEC, Math.floor(elapsed))) + ' / 0:15';
    }, 250);
    autoStopTimer = setTimeout(() => {
      if (recording) {
        stopRecording(false);
        toast('15 saniyelik maksimum süreye ulaşıldı.', 'info');
      }
    }, MAX_SEC * 1000);
  }

  if (recBtn) {
    recBtn.addEventListener('click', startRecording);
  }

  async function uploadPending() {
    if (recording) {
      throw new Error('Önce ses kaydını durdurmalısın.');
    }
    if (!pendingBlob) return null;

    const sigRes = await fetch('/api/upload-signature', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'voice',
        resourceType: 'video',
        bytes: pendingBlob.size,
        durationSec: pendingDur,
      }),
    });
    const sig = await sigRes.json().catch(() => ({}));
    if (!sigRes.ok) throw new Error(sig.error || 'Ses yükleme izni alınamadı.');

    const ext = /mp4|m4a/i.test(pendingBlob.type) ? 'm4a' : /ogg/i.test(pendingBlob.type) ? 'ogg' : 'webm';
    const fd = new FormData();
    fd.append('file', pendingBlob, 'sesli-yorum.' + ext);
    if (sig.signed) {
      fd.append('api_key', sig.apiKey);
      fd.append('timestamp', String(sig.timestamp));
      fd.append('signature', sig.signature);
      if (sig.params) {
        Object.entries(sig.params).forEach(([k, v]) => fd.append(k, String(v)));
      }
    } else if (sig.uploadPreset) {
      fd.append('upload_preset', sig.uploadPreset);
    }

    const upRes = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(sig.cloudName)}/video/upload`, {
      method: 'POST',
      body: fd,
    });
    const upData = await upRes.json().catch(() => ({}));
    if (!upRes.ok || !upData.secure_url) {
      throw new Error((upData.error && upData.error.message) || 'Ses kaydı yüklenemedi.');
    }
    const dur = Number.isFinite(Number(upData.duration)) && Number(upData.duration) > 0
      ? Math.min(MAX_SEC, Math.round(Number(upData.duration) * 10) / 10)
      : pendingDur;
    return { audioUrl: upData.secure_url, audioDurationSec: dur };
  }

  function buildPlayerEl(audioUrl, audioDurationSec) {
    const dur = Math.max(1, Math.round(Number(audioDurationSec || 0)));
    const wrap = document.createElement('div');
    wrap.className = 'voice-player';
    wrap.dataset.voiceSrc = audioUrl;
    wrap.dataset.voiceDur = String(dur);
    wrap.innerHTML =
      '<button type="button" class="voice-play-btn" aria-label="Sesli yorumu oynat">' +
      '<svg class="ui-ico voice-ico-play" viewBox="0 0 24 24" width="14" height="14" fill="currentColor" stroke="none" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"/></svg>' +
      '<svg class="ui-ico voice-ico-pause" viewBox="0 0 24 24" width="14" height="14" fill="currentColor" stroke="none" aria-hidden="true" hidden><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>' +
      '</button>' +
      '<div class="voice-wave" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">' +
      '<div class="voice-wave-fill"></div>' +
      '<span class="voice-bars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span>' +
      '</div>' +
      '<span class="voice-dur">' + fmtDur(dur) + '</span>' +
      '<audio preload="metadata"></audio>';
    const a = wrap.querySelector('audio');
    if (a) a.src = audioUrl;
    bindPlayer(wrap);
    return wrap;
  }

  window.CroshyVoiceComment = {
    hasPending: () => !!pendingBlob,
    isRecording: () => recording,
    getPendingPreview: () => (pendingBlob ? { audioUrl: pendingUrl, audioDurationSec: pendingDur } : null),
    uploadPending,
    clear: clearPending,
    buildPlayerEl,
    bindPlayer,
  };
})();
