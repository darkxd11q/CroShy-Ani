// 24 saatlik "Anlık" şeridi (Stories): yatay avatar şeridi, herkese açık yükleme, tam ekran ilerleme çubuklu izleyici ve izleyenler listesi.
(function () {
  const bar = document.getElementById('storiesBar');
  if (!bar) return;

  const PHOTO_DURATION_MS = 5000;
  const MAX_STORY_VIDEO_SEC = 45;
  const MAX_IMAGE_BYTES = Math.floor(9.5 * 1024 * 1024);
  const REDUCED_MOTION = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  let groups = [];
  let session = { loggedIn: false };

  const toast = (msg, type) => window.showToast && window.showToast(msg, type);
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const relTime = (ts) => {
    if (window.CroshyTime) return window.CroshyTime.formatRelativeTime(ts);
    const m = Math.max(1, Math.floor((Date.now() - ts) / 60000));
    return m < 60 ? m + ' dk' : Math.floor(m / 60) + ' sa';
  };

  function renderStrip() {
    bar.textContent = '';
    const track = el('div', 'stories-track');

    // En solda: + Anlık Ekle
    const addBtn = el('button', 'story-bubble story-add-bubble');
    addBtn.type = 'button';
    addBtn.setAttribute('aria-label', 'Anlık Ekle');
    const addRing = el('span', 'story-ring story-add-ring');
    const addPlus = el('span', 'story-add-plus', '+');
    addRing.appendChild(addPlus);
    addBtn.append(addRing, el('span', 'story-name', 'Anlık Ekle'));
    addBtn.addEventListener('click', () => {
      if (!session.loggedIn || session.isAdmin) {
        if (window.openAuthModal) window.openAuthModal('login');
        else location.href = '/login?next=/';
        return;
      }
      openUploadModal();
    });
    track.appendChild(addBtn);

    groups.forEach((g, gIdx) => {
      const btn = el('button', 'story-bubble');
      btn.type = 'button';
      btn.setAttribute('aria-label', `${g.username} anlıklarını izle`);
      const ring = el('span', 'story-ring ' + (g.hasUnseen ? 'unseen' : 'seen'));
      if (g.avatarUrl) {
        const img = el('img', 'story-avatar');
        img.src = g.avatarUrl;
        img.alt = '';
        img.loading = 'lazy';
        ring.appendChild(img);
      } else {
        ring.appendChild(el('span', 'story-avatar fallback', (g.username || '?').charAt(0).toUpperCase()));
      }
      const lbl = el('span', 'story-name', g.isOwn ? 'Anlığın' : g.username);
      btn.append(ring, lbl);
      btn.addEventListener('click', () => openViewer(gIdx, 0));
      track.appendChild(btn);
    });

    bar.appendChild(track);
  }

  async function loadStories() {
    try {
      const [sess, res] = await Promise.all([
        window.getSessionStatus ? window.getSessionStatus().catch(() => ({ loggedIn: false })) : Promise.resolve({ loggedIn: false }),
        fetch('/api/stories'),
      ]);
      session = sess || { loggedIn: false };
      if (res.ok) {
        const d = await res.json().catch(() => ({}));
        groups = Array.isArray(d.groups) ? d.groups : [];
      }
    } catch {}
    renderStrip();
  }

  // ---- Anlık Ekleme Modalı ----
  function openUploadModal() {
    if (document.getElementById('storyUploadModal')) return;
    const ov = el('div', 'report-modal');
    ov.id = 'storyUploadModal';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-modal', 'true');
    ov.setAttribute('aria-label', '24 saatlik Anlık paylaş');

    const card = el('div', 'report-card story-upload-card');
    const head = el('div', 'likers-head');
    head.style.padding = '0 0 8px';
    head.appendChild(el('h3', null, 'Anlık Ekle (24 saat)'));
    const closeBtn = el('button', 'likers-close', '✕');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Kapat');
    head.appendChild(closeBtn);

    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/*,video/*';
    fileInput.hidden = true;

    const pickZone = el('div', 'story-pick-zone');
    pickZone.tabIndex = 0;
    pickZone.setAttribute('role', 'button');
    const pickIco = el('div', 'story-pick-icon');
    if (window.CroshyIcons) pickIco.innerHTML = window.CroshyIcons.svg('camera', 26);
    pickZone.append(pickIco, el('div', null, 'Fotoğraf veya kısa video seç (maks. 45 sn)'));
    const previewBox = el('div', 'story-upload-preview');
    previewBox.hidden = true;

    const captionInput = document.createElement('input');
    captionInput.type = 'text';
    captionInput.maxLength = 140;
    captionInput.placeholder = 'Kısa bir not ekle… (isteğe bağlı)';
    captionInput.className = 'story-caption-input';

    const prog = el('div', 'progress-bar');
    const progFill = document.createElement('span');
    prog.appendChild(progFill);

    const status = el('div', 'fb-status');
    status.setAttribute('role', 'status');

    const actions = el('div', 'report-actions');
    const sendBtn = el('button', 'btn primary small', 'Paylaş');
    sendBtn.type = 'button';
    sendBtn.disabled = true;
    const cancelBtn = el('button', 'btn ghost small', 'Vazgeç');
    cancelBtn.type = 'button';
    actions.append(cancelBtn, sendBtn);

    card.append(head, fileInput, pickZone, previewBox, captionInput, prog, status, actions);
    ov.appendChild(card);
    document.body.appendChild(ov);

    let chosenFile = null;
    let chosenType = null;
    let previewUrl = null;
    let vidDuration = null;

    const close = () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      ov.remove();
      document.removeEventListener('keydown', onKey);
    };
    const onKey = (e) => e.key === 'Escape' && close();
    document.addEventListener('keydown', onKey);
    closeBtn.addEventListener('click', close);
    cancelBtn.addEventListener('click', close);
    ov.addEventListener('click', (e) => e.target === ov && close());

    pickZone.addEventListener('click', () => fileInput.click());
    pickZone.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), fileInput.click()));

    fileInput.addEventListener('change', () => {
      const f = fileInput.files && fileInput.files[0];
      if (!f) return;
      if (!f.type.startsWith('image/') && !f.type.startsWith('video/')) {
        status.textContent = 'Lütfen yalnızca fotoğraf veya video seç.';
        status.className = 'fb-status err';
        return;
      }
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      chosenFile = f;
      chosenType = f.type.startsWith('video/') ? 'video' : 'image';
      previewUrl = URL.createObjectURL(f);
      vidDuration = null;
      status.textContent = '';
      previewBox.textContent = '';
      previewBox.hidden = false;
      pickZone.hidden = true;

      if (chosenType === 'video') {
        const v = document.createElement('video');
        v.src = previewUrl;
        v.muted = true;
        v.controls = true;
        v.playsInline = true;
        v.addEventListener('loadedmetadata', () => {
          vidDuration = v.duration;
          if (v.duration > MAX_STORY_VIDEO_SEC + 0.5) {
            status.textContent = `Anlık videolar en fazla ${MAX_STORY_VIDEO_SEC} saniye olabilir.`;
            status.className = 'fb-status err';
            sendBtn.disabled = true;
          } else {
            sendBtn.disabled = false;
          }
        });
        previewBox.appendChild(v);
      } else {
        const img = document.createElement('img');
        img.src = previewUrl;
        img.alt = '';
        previewBox.appendChild(img);
        sendBtn.disabled = false;
      }

      const btnRow = el('div', 'story-preview-btns');
      if (chosenType === 'image' && !/gif/i.test(f.type) && window.CroshyMediaEditor) {
        const editBtn = el('button', 'btn small');
        editBtn.type = 'button';
        editBtn.innerHTML = (window.CroshyIcons ? window.CroshyIcons.svg('edit', 14) + ' ' : '') + 'Düzenle';
        editBtn.addEventListener('click', () => {
          window.CroshyMediaEditor.open(chosenFile, {
            onApply: (editedFile) => {
              if (previewUrl) URL.revokeObjectURL(previewUrl);
              chosenFile = editedFile;
              previewUrl = URL.createObjectURL(editedFile);
              const imgEl = previewBox.querySelector('img');
              if (imgEl) imgEl.src = previewUrl;
              toast('Anlık fotoğrafı düzenlendi.', 'ok');
            },
          });
        });
        btnRow.appendChild(editBtn);
      }

      const changeBtn = el('button', 'btn ghost small', 'Değiştir');
      changeBtn.type = 'button';
      changeBtn.addEventListener('click', () => fileInput.click());
      btnRow.appendChild(changeBtn);
      previewBox.appendChild(btnRow);
    });

    sendBtn.addEventListener('click', async () => {
      if (!chosenFile || !chosenType) return;
      sendBtn.disabled = true;
      cancelBtn.disabled = true;
      status.textContent = 'Hazırlanıyor…';
      status.className = 'fb-status';
      prog.style.display = 'block';
      progFill.style.width = '15%';

      try {
        let uploadFile = chosenFile;
        if (chosenType === 'image' && chosenFile.type !== 'image/gif' && typeof window.compressImage === 'function') {
          try {
            uploadFile = await window.compressImage(chosenFile, MAX_IMAGE_BYTES);
          } catch {}
        }
        const target = await window.cloudUploadTarget('story', chosenType);
        status.textContent = 'Yükleniyor…';

        const fd = new FormData();
        fd.append('file', uploadFile);
        Object.entries(target.fields).forEach(([k, v]) => fd.append(k, v));

        const cloudRes = await new Promise((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.open('POST', target.url);
          xhr.upload.onprogress = (e) => {
            if (e.lengthComputable) progFill.style.width = Math.round((e.loaded / e.total) * 90) + '%';
          };
          xhr.onload = () => {
            try { resolve(JSON.parse(xhr.responseText)); } catch { reject(new Error('Yükleme yanıtı okunamadı.')); }
          };
          xhr.onerror = () => reject(new Error('Bağlantı hatası oluştu.'));
          xhr.send(fd);
        });

        if (!cloudRes.secure_url) {
          const raw = (cloudRes.error && cloudRes.error.message) || 'Yükleme başarısız.';
          throw new Error(window.translateUploadError ? window.translateUploadError(raw) : raw);
        }

        progFill.style.width = '95%';
        const saveRes = await fetch('/api/stories', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: cloudRes.secure_url,
            publicId: cloudRes.public_id,
            type: chosenType,
            caption: captionInput.value.trim(),
            durationSec: cloudRes.duration || vidDuration || null,
          }),
        });
        const saveData = await saveRes.json().catch(() => ({}));
        if (!saveRes.ok) throw new Error(saveData.error || 'Anlık kaydedilemedi.');

        progFill.style.width = '100%';
        toast('Anlık paylaşıldı (24 saat görünür).', 'ok');
        close();
        loadStories();
      } catch (err) {
        status.textContent = err.message || 'Paylaşılamadı.';
        status.className = 'fb-status err';
        prog.style.display = 'none';
        sendBtn.disabled = false;
        cancelBtn.disabled = false;
      }
    });
  }

  // ---- Tam Ekran Anlık İzleyici (Progress bar, tap/swipe/klavye, tepkiler, izleyenler çekmecesi) ----
  const REACT_EMOJIS = ['❤️', '🔥', '😂', '😮', '👏'];
  function openViewer(startGroupIdx, startStoryIdx, customGroups) {
    const viewGroups = customGroups || groups;
    if (!viewGroups[startGroupIdx]) return;
    let gIdx = startGroupIdx;
    let sIdx = startStoryIdx || 0;
    let rafId = 0;
    let startTs = 0;
    let elapsedBeforePause = 0;
    let paused = false;
    let curDuration = PHOTO_DURATION_MS;
    let curVideo = null;
    let touchStartX = 0;
    let touchStartY = 0;

    const ov = el('div', 'story-viewer');
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-modal', 'true');
    ov.setAttribute('aria-label', 'Anlık görüntüleyici');

    const stage = el('div', 'sv-stage');
    const progWrap = el('div', 'sv-progress');
    const head = el('div', 'sv-head');
    const mediaBox = el('div', 'sv-media');
    const captionEl = el('div', 'sv-caption');
    const foot = el('div', 'sv-foot');
    const viewersDrawer = el('div', 'sv-viewers');
    viewersDrawer.hidden = true;

    const prevZone = el('button', 'sv-zone sv-zone-prev');
    prevZone.type = 'button';
    prevZone.setAttribute('aria-label', 'Önceki anlık');
    const nextZone = el('button', 'sv-zone sv-zone-next');
    nextZone.type = 'button';
    nextZone.setAttribute('aria-label', 'Sonraki anlık');

    stage.append(progWrap, head, mediaBox, prevZone, nextZone, captionEl, foot, viewersDrawer);
    ov.appendChild(stage);
    document.body.appendChild(ov);
    document.body.classList.add('lb-lock');

    function stopTick() {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
    }

    function cleanup() {
      stopTick();
      if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
      if (curVideo) curVideo.pause();
      document.removeEventListener('keydown', onKey);
      document.body.classList.remove('lb-lock');
      ov.remove();
      renderStrip();
    }

    function setPaused(p) {
      if (paused === p) return;
      paused = p;
      if (p) {
        elapsedBeforePause += performance.now() - startTs;
        stopTick();
        if (curVideo) curVideo.pause();
      } else {
        startTs = performance.now();
        if (curVideo) curVideo.play().catch(() => {});
        tick();
      }
    }

    function step(delta) {
      viewersDrawer.hidden = true;
      paused = false;
      const g = viewGroups[gIdx];
      if (!g) return cleanup();
      const nextS = sIdx + delta;
      if (nextS >= 0 && nextS < g.stories.length) {
        sIdx = nextS;
        paint();
        return;
      }
      const nextG = gIdx + (delta > 0 ? 1 : -1);
      if (nextG >= 0 && nextG < viewGroups.length) {
        gIdx = nextG;
        sIdx = delta > 0 ? 0 : viewGroups[gIdx].stories.length - 1;
        paint();
        return;
      }
      cleanup();
    }

    function tick() {
      stopTick();
      if (paused) return;
      const fills = progWrap.querySelectorAll('.sv-seg-fill');
      const fill = fills[sIdx];
      let pct = 0;
      if (curVideo && curVideo.duration && isFinite(curVideo.duration)) {
        pct = Math.min(100, (curVideo.currentTime / curVideo.duration) * 100);
      } else {
        const totalElapsed = elapsedBeforePause + (performance.now() - startTs);
        pct = Math.min(100, (totalElapsed / curDuration) * 100);
        if (totalElapsed >= curDuration) {
          step(1);
          return;
        }
      }
      if (fill) fill.style.width = pct + '%';
      rafId = requestAnimationFrame(tick);
    }

    let holdTimer = null;
    let didHoldPause = false;

    async function openViewersDrawer(storyId) {
      setPaused(true);
      viewersDrawer.hidden = false;
      viewersDrawer.textContent = '';
      const dh = el('div', 'sv-viewers-head');
      dh.appendChild(el('strong', null, 'İzleyenler'));
      const dClose = el('button', 'likers-close', '✕');
      dClose.type = 'button';
      dClose.addEventListener('click', () => {
        viewersDrawer.hidden = true;
        setPaused(false);
      });
      dh.appendChild(dClose);
      const list = el('div', 'sv-viewers-list');
      list.appendChild(el('p', 'likers-note', 'Yükleniyor…'));
      viewersDrawer.append(dh, list);

      try {
        const res = await fetch('/api/stories/' + encodeURIComponent(storyId) + '/views');
        const d = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(d.error || 'Yüklenemedi.');
        list.textContent = '';
        dh.querySelector('strong').textContent = `İzleyenler (${d.total || 0})`;
        if (!d.viewers || d.viewers.length === 0) {
          list.appendChild(el('p', 'likers-note', 'Henüz kimse izlemedi.'));
          return;
        }
        d.viewers.forEach((v) => {
          const a = el('a', 'liker');
          a.href = '/u/' + encodeURIComponent(v.username);
          const av = v.avatarUrl ? el('img', 'liker-avatar') : el('span', 'liker-avatar fallback', v.username.charAt(0).toUpperCase());
          if (v.avatarUrl) { av.src = v.avatarUrl; av.alt = ''; }
          const nm = el('span', 'liker-name');
          nm.innerHTML = v.nameHtml;
          if (v.reaction) {
            const rb = el('span', 'story-viewer-react', v.reaction);
            nm.appendChild(document.createTextNode(' '));
            nm.appendChild(rb);
          }
          const tm = el('small', 'sv-viewer-time', relTime(v.viewedAt));
          a.append(av, nm, tm);
          list.appendChild(a);
        });
      } catch (err) {
        list.textContent = '';
        list.appendChild(el('p', 'likers-note err', err.message));
      }
    }

    async function openHighlightPicker(storyId) {
      setPaused(true);
      viewersDrawer.hidden = false;
      viewersDrawer.textContent = '';
      const dh = el('div', 'sv-viewers-head');
      dh.appendChild(el('strong', null, 'Öne Çıkanlara Ekle'));
      const dClose = el('button', 'likers-close', '✕');
      dClose.type = 'button';
      dClose.addEventListener('click', () => { viewersDrawer.hidden = true; setPaused(false); });
      dh.appendChild(dClose);
      const box = el('div', 'sv-viewers-list');
      box.appendChild(el('p', 'likers-note', 'Yükleniyor…'));
      viewersDrawer.append(dh, box);

      try {
        const res = await fetch('/api/users/' + encodeURIComponent(session.username) + '/highlights');
        const d = await res.json().catch(() => ({}));
        const existing = Array.isArray(d.highlights) ? d.highlights : [];
        box.textContent = '';

        existing.forEach((h) => {
          const b = el('button', 'btn small sv-hl-item', '+ ' + h.title);
          b.type = 'button';
          b.addEventListener('click', async () => {
            try {
              const r = await fetch('/api/highlights/' + encodeURIComponent(h.id) + '/items', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ storyId, action: 'add' }),
              });
              const rd = await r.json().catch(() => ({}));
              if (!r.ok) throw new Error(rd.error || 'Eklenemedi.');
              toast('Öne çıkanlara eklendi.', 'ok');
              viewersDrawer.hidden = true;
              setPaused(false);
            } catch (err) {
              toast(err.message || 'Eklenemedi.', 'err');
            }
          });
          box.appendChild(b);
        });

        const nf = el('form', 'sv-hl-new');
        const inp = el('input', 'sv-hl-input');
        inp.type = 'text';
        inp.maxLength = 30;
        inp.placeholder = 'Yeni başlık…';
        inp.required = true;
        const sb = el('button', 'btn primary small', 'Oluştur');
        sb.type = 'submit';
        nf.append(inp, sb);
        nf.addEventListener('submit', async (e) => {
          e.preventDefault();
          const title = inp.value.trim();
          if (!title) return;
          try {
            const r = await fetch('/api/highlights', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ title, storyIds: [storyId] }),
            });
            const rd = await r.json().catch(() => ({}));
            if (!r.ok) throw new Error(rd.error || 'Oluşturulamadı.');
            toast('Öne çıkan oluşturuldu.', 'ok');
            viewersDrawer.hidden = true;
            setPaused(false);
          } catch (err) {
            toast(err.message || 'Oluşturulamadı.', 'err');
          }
        });
        box.appendChild(nf);
      } catch {
        box.textContent = '';
        box.appendChild(el('p', 'likers-note err', 'Öne çıkanlar yüklenemedi.'));
      }
    }

    function paint() {
      stopTick();
      if (curVideo) { curVideo.pause(); curVideo = null; }
      const g = viewGroups[gIdx];
      const st = g && g.stories[sIdx];
      if (!g || !st) return cleanup();

      // İzlenme işaretle (girişliyse ve kendi değilse)
      if (!st.seen && !customGroups) {
        st.seen = true;
        g.hasUnseen = g.stories.some((x) => !x.seen);
        if (session.loggedIn && !g.isOwn) {
          fetch('/api/stories/' + encodeURIComponent(st.id) + '/view', { method: 'POST', keepalive: true }).catch(() => {});
        }
      }

      // Üst ilerleme çubukları
      progWrap.textContent = '';
      g.stories.forEach((_, i) => {
        const seg = el('div', 'sv-seg');
        const fill = el('div', 'sv-seg-fill');
        fill.style.width = i < sIdx || (REDUCED_MOTION && i === sIdx) ? '100%' : '0%';
        seg.appendChild(fill);
        progWrap.appendChild(seg);
      });

      // Başlık
      head.textContent = '';
      const userLink = el('a', 'sv-user');
      userLink.href = '/u/' + encodeURIComponent(g.username);
      const av = g.avatarUrl ? el('img', 'sv-avatar') : el('span', 'sv-avatar fallback', g.username.charAt(0).toUpperCase());
      if (g.avatarUrl) { av.src = g.avatarUrl; av.alt = ''; }
      const uname = el('span', 'sv-uname');
      if (g.nameHtml) uname.innerHTML = g.nameHtml;
      else uname.textContent = g.username || '';
      const utime = el('time', 'sv-time', relTime(st.createdAt));
      userLink.append(av, uname, utime);

      const stIco = (n, s) => (window.CroshyIcons ? window.CroshyIcons.svg(n, s || 16) : '');
      const headActs = el('div', 'sv-head-acts');
      let svMuteBtn = null;
      if (st.type === 'video') {
        svMuteBtn = el('button', 'sv-icon-btn sv-mute-btn');
        svMuteBtn.type = 'button';
        svMuteBtn.innerHTML = stIco('volume2', 16) || 'S';
        svMuteBtn.title = 'Sesi aç/kapat';
        svMuteBtn.setAttribute('aria-label', 'Sesi aç veya kapat');
        svMuteBtn.setAttribute('aria-pressed', 'true');
        svMuteBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (!curVideo) return;
          curVideo.muted = !curVideo.muted;
          svMuteBtn.innerHTML = stIco(curVideo.muted ? 'volumeX' : 'volume2', 16) || (curVideo.muted ? 'X' : 'S');
          svMuteBtn.setAttribute('aria-pressed', curVideo.muted ? 'false' : 'true');
        });
        headActs.appendChild(svMuteBtn);
      }
      if (g.isOwn) {
        const delBtn = el('button', 'sv-icon-btn');
        delBtn.type = 'button';
        delBtn.innerHTML = stIco('trash', 15) || '×';
        delBtn.type = 'button';
        delBtn.title = 'Anlığı sil';
        delBtn.setAttribute('aria-label', 'Anlığı sil');
        delBtn.addEventListener('click', async (e) => {
          e.stopPropagation();
          setPaused(true);
          if (!confirm('Bu Anlık silinsin mi?')) return setPaused(false);
          try {
            const r = await fetch('/api/stories/' + encodeURIComponent(st.id) + '/delete', { method: 'POST' });
            if (!r.ok) throw new Error('Silinemedi.');
            g.stories.splice(sIdx, 1);
            if (g.stories.length === 0) groups.splice(gIdx, 1);
            toast('Anlık silindi.', 'info');
            if (groups.length === 0) return cleanup();
            if (gIdx >= groups.length) gIdx = groups.length - 1;
            if (sIdx >= groups[gIdx].stories.length) sIdx = Math.max(0, groups[gIdx].stories.length - 1);
            paused = false;
            paint();
          } catch (err) {
            toast(err.message || 'Silinemedi.', 'err');
            setPaused(false);
          }
        });
        headActs.appendChild(delBtn);
      }
      const closeBtn = el('button', 'sv-icon-btn', '✕');
      closeBtn.type = 'button';
      closeBtn.setAttribute('aria-label', 'Kapat');
      closeBtn.addEventListener('click', cleanup);
      headActs.appendChild(closeBtn);
      head.append(userLink, headActs);

      // Medya
      mediaBox.textContent = '';
      elapsedBeforePause = 0;
      startTs = performance.now();
      curDuration = PHOTO_DURATION_MS;

      if (st.type === 'video') {
        const v = document.createElement('video');
        v.src = st.url;
        v.playsInline = true;
        v.autoplay = true;
        v.controls = false;
        v.addEventListener('ended', () => step(1));
        v.addEventListener('loadedmetadata', () => {
          if (v.duration && isFinite(v.duration)) curDuration = v.duration * 1000;
        });
        curVideo = v;
        mediaBox.appendChild(v);
        v.play().catch(() => {
          v.muted = true;
          if (svMuteBtn) {
            svMuteBtn.innerHTML = stIco('volumeX', 16) || 'X';
            svMuteBtn.setAttribute('aria-pressed', 'false');
          }
          v.play().catch(() => {});
        });
      } else {
        const img = document.createElement('img');
        img.src = st.url;
        img.alt = st.caption || `${g.username} anlığı`;
        mediaBox.appendChild(img);
      }

      captionEl.textContent = st.caption || '';
      captionEl.hidden = !st.caption;

      // Alt bar (sahibine izleyenler + öne çıkar; diğer üyelere hızlı tepki çubuğu)
      foot.textContent = '';
      if (g.isOwn && !customGroups) {
        const vb = el('button', 'sv-viewers-btn');
        vb.type = 'button';
        vb.innerHTML = (stIco('eye', 14) ? stIco('eye', 14) + ' ' : '') + 'İzleyenler';
        vb.addEventListener('click', (e) => {
          e.stopPropagation();
          openViewersDrawer(st.id);
        });
        const hb = el('button', 'sv-viewers-btn sv-hl-btn');
        hb.type = 'button';
        hb.innerHTML = (stIco('bookmark', 14) ? stIco('bookmark', 14) + ' ' : '') + 'Öne Çıkar';
        hb.addEventListener('click', (e) => {
          e.stopPropagation();
          openHighlightPicker(st.id);
        });
        foot.append(vb, hb);
      } else if (!g.isOwn) {
        const rBar = el('div', 'story-react-bar');
        REACT_EMOJIS.forEach((em) => {
          const b = el('button', 'story-react-btn' + (st.myReaction === em ? ' active' : ''), em);
          b.type = 'button';
          b.setAttribute('aria-label', em + ' tepkisi ver');
          b.addEventListener('click', async (e) => {
            e.stopPropagation();
            if (!session.loggedIn || session.isAdmin) {
              if (window.openAuthModal) window.openAuthModal('login');
              return;
            }
            const prev = st.myReaction || null;
            const next = prev === em ? '' : em;
            st.myReaction = next || null;
            rBar.querySelectorAll('.story-react-btn').forEach((x) => x.classList.toggle('active', x.textContent === st.myReaction));
            try {
              const r = await fetch('/api/stories/' + encodeURIComponent(st.id) + '/react', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ emoji: next }),
              });
              if (r.status === 401) {
                st.myReaction = prev;
                if (window.openAuthModal) window.openAuthModal('login');
                return;
              }
              if (!r.ok) throw new Error('Tepki gönderilemedi.');
              if (next) toast(next + ' tepkisi gönderildi.', 'ok');
            } catch (err) {
              st.myReaction = prev;
              rBar.querySelectorAll('.story-react-btn').forEach((x) => x.classList.toggle('active', x.textContent === prev));
              toast(err.message || 'Tepki gönderilemedi.', 'err');
            }
          });
          rBar.appendChild(b);
        });
        foot.appendChild(rBar);
      }

      if (!REDUCED_MOTION) tick();
    }

    prevZone.addEventListener('click', () => {
      if (didHoldPause) { didHoldPause = false; return; }
      step(-1);
    });
    nextZone.addEventListener('click', () => {
      if (didHoldPause) { didHoldPause = false; return; }
      step(1);
    });
    ov.addEventListener('click', (e) => e.target === ov && cleanup());

    // Basılı tutarak duraklat (Instagram Stories gibi)
    stage.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.sv-head-acts, .sv-user, .sv-viewers, .sv-viewers-btn, .sv-foot')) return;
      didHoldPause = false;
      if (holdTimer) clearTimeout(holdTimer);
      holdTimer = setTimeout(() => {
        didHoldPause = true;
        setPaused(true);
      }, 180);
    });
    const endHold = () => {
      if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
      if (didHoldPause && viewersDrawer.hidden) setPaused(false);
    };
    stage.addEventListener('pointerup', endHold);
    stage.addEventListener('pointercancel', endHold);

    stage.addEventListener('touchstart', (e) => {
      if (e.touches && e.touches[0]) {
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
      }
    }, { passive: true });
    stage.addEventListener('touchend', (e) => {
      if (!e.changedTouches || !e.changedTouches[0]) return;
      const dx = e.changedTouches[0].clientX - touchStartX;
      const dy = e.changedTouches[0].clientY - touchStartY;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) {
        didHoldPause = false;
        step(dx < 0 ? 1 : -1);
      }
    }, { passive: true });

    function onKey(e) {
      if (e.key === 'Escape') cleanup();
      else if (e.key === 'ArrowRight') step(1);
      else if (e.key === 'ArrowLeft') step(-1);
      else if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        setPaused(!paused);
      }
    }
    document.addEventListener('keydown', onKey);
    paint();
  }

  window.CroshyStories = {
    openHighlight(h, owner) {
      if (!h || !Array.isArray(h.items) || h.items.length === 0) return;
      const g = {
        userId: (owner && owner.userId) || '',
        username: (owner && owner.username) || h.title || 'Öne Çıkan',
        avatarUrl: h.coverUrl || (owner && owner.avatarUrl) || null,
        nameHtml: (owner && owner.nameHtml) || '',
        isOwn: !!(owner && owner.isOwn),
        hasUnseen: false,
        stories: h.items.map((s) => ({ ...s, seen: true })),
      };
      openViewer(0, 0, [g]);
    },
  };

  if (bar) loadStories();
  else {
    window.getSessionStatus().then((s) => { session = s || { loggedIn: false }; }).catch(() => {});
  }
})();
