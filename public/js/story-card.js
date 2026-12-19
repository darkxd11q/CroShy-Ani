// Paylaşılabilir 1080x1920 (9:16) Hikâye Kartı (PNG) oluşturucu — tamamen tarayıcı Canvas API ile.
// CORS sorunsuz çizim için Cloudinary görsellerini sitenin kendi /cdn/ vekili üzerinden yükler.
(function () {
  const W = 1080;
  const H = 1920;

  function toSameOriginUrl(url) {
    if (!url) return '';
    const m = String(url).match(/^https:\/\/res\.cloudinary\.com\/(.+)$/);
    return m ? '/cdn/' + m[1] : url;
  }

  function loadImg(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Görsel yüklenemedi.'));
      img.src = url;
    });
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function wrapLines(ctx, text, maxWidth, maxLines) {
    const words = String(text || '').trim().split(/\s+/).filter(Boolean);
    const lines = [];
    let line = '';
    for (const w of words) {
      const test = line ? line + ' ' + w : w;
      if (ctx.measureText(test).width <= maxWidth) {
        line = test;
      } else {
        if (line) lines.push(line);
        line = w;
        if (lines.length >= maxLines) break;
      }
    }
    if (line && lines.length < maxLines) lines.push(line);
    if (lines.length === maxLines && words.length > 0) {
      const joined = lines.join(' ');
      if (joined.length < String(text || '').trim().length) {
        lines[maxLines - 1] = lines[maxLines - 1].replace(/\s*\S*$/, '') + '…';
      }
    }
    return lines;
  }

  function getThemeColors() {
    const cs = getComputedStyle(document.documentElement);
    const v = (name, fb) => (cs.getPropertyValue(name) || '').trim() || fb;
    return {
      bg: v('--bg', '#08070c'),
      p2: v('--p2', '#8b5cf6'),
      p4: v('--p4', '#ec4899'),
      p6: v('--p6', '#22d3ee'),
      text: v('--text', '#f4f2fb'),
      dim: v('--text-dim', '#a9a4bd'),
    };
  }

  async function renderStoryCanvas({ imageUrl, username, caption, tags, likes }) {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    const c = getThemeColors();

    // 1. Arka plan + temaya uyumlu renkli parıltılar
    ctx.fillStyle = c.bg;
    ctx.fillRect(0, 0, W, H);

    const g1 = ctx.createRadialGradient(140, 220, 40, 140, 220, 620);
    g1.addColorStop(0, c.p2 + '88');
    g1.addColorStop(1, 'transparent');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, W, H);

    const g2 = ctx.createRadialGradient(W - 120, H - 240, 40, W - 120, H - 240, 660);
    g2.addColorStop(0, c.p4 + '77');
    g2.addColorStop(1, 'transparent');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, W, H);

    const g3 = ctx.createRadialGradient(W - 180, 320, 20, W - 180, 320, 480);
    g3.addColorStop(0, c.p6 + '44');
    g3.addColorStop(1, 'transparent');
    ctx.fillStyle = g3;
    ctx.fillRect(0, 0, W, H);

    // 2. Üst marka başlığı
    ctx.fillStyle = c.text;
    ctx.font = '700 44px "Space Grotesk", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CroShy Anı', W / 2, 130);
    ctx.fillStyle = c.dim;
    ctx.font = '500 26px Inter, system-ui, sans-serif';
    ctx.fillText('Birlikte biriktirdiğimiz anılar ✨', W / 2, 178);

    // 3. Orta cam kart çerçevesi
    const cardX = 76;
    const cardY = 240;
    const cardW = W - 152;
    const cardH = 1360;
    roundRect(ctx, cardX, cardY, cardW, cardH, 48);
    ctx.fillStyle = 'rgba(20, 17, 32, 0.84)';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.stroke();

    // 4. Medya görseli (cover crop, yuvarlatılmış köşeler)
    const imgPad = 36;
    const imgX = cardX + imgPad;
    const imgY = cardY + imgPad;
    const imgW = cardW - imgPad * 2;
    const imgH = 920;

    let img = null;
    if (imageUrl) {
      try {
        img = await loadImg(toSameOriginUrl(imageUrl));
      } catch {
        try {
          img = await loadImg(imageUrl);
        } catch {}
      }
    }

    ctx.save();
    roundRect(ctx, imgX, imgY, imgW, imgH, 34);
    ctx.clip();
    ctx.fillStyle = '#120f1e';
    ctx.fillRect(imgX, imgY, imgW, imgH);
    if (img) {
      const scale = Math.max(imgW / img.width, imgH / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      ctx.drawImage(img, imgX + (imgW - dw) / 2, imgY + (imgH - dh) / 2, dw, dh);
    }
    ctx.restore();

    // 5. Gönderen + Beğeni rozeti
    const metaY = imgY + imgH + 74;
    ctx.textAlign = 'left';
    ctx.fillStyle = c.text;
    ctx.font = '700 40px "Space Grotesk", system-ui, sans-serif';
    ctx.fillText('@' + String(username || 'üye'), imgX + 8, metaY);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#fda4af';
    ctx.font = '700 36px Inter, system-ui, sans-serif';
    ctx.fillText('❤️ ' + String(likes || 0), imgX + imgW - 8, metaY);

    // 6. Açıklama
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(244, 242, 251, 0.92)';
    ctx.font = '500 32px Inter, system-ui, sans-serif';
    const lines = wrapLines(ctx, caption || 'CroShy Anı\'nda paylaşılan bir anı', imgW - 16, 3);
    lines.forEach((ln, idx) => {
      ctx.fillText(ln, imgX + 8, metaY + 62 + idx * 46);
    });

    // 7. Etiketler
    if (Array.isArray(tags) && tags.length > 0) {
      const tagStr = tags.slice(0, 4).map((t) => '#' + t).join('   ');
      ctx.fillStyle = c.p6;
      ctx.font = '600 28px Inter, system-ui, sans-serif';
      ctx.fillText(tagStr, imgX + 8, cardY + cardH - 46);
    }

    // 8. Alt filigran
    ctx.textAlign = 'center';
    ctx.fillStyle = c.dim;
    ctx.font = '600 28px Inter, system-ui, sans-serif';
    ctx.fillText(location.host || 'CroShy Anı', W / 2, H - 120);

    return canvas;
  }

  async function open(opts) {
    if (document.querySelector('.story-modal')) return;
    const overlay = document.createElement('div');
    overlay.className = 'story-modal';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Hikâye kartı önizleme');

    const card = document.createElement('div');
    card.className = 'story-card-dialog';

    const head = document.createElement('div');
    head.className = 'likers-head';
    const title = document.createElement('h3');
    title.textContent = '🎨 Hikâye Kartı';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'likers-close';
    closeBtn.setAttribute('aria-label', 'Kapat');
    closeBtn.textContent = '✕';
    head.append(title, closeBtn);

    const preview = document.createElement('div');
    preview.className = 'story-preview';
    preview.textContent = 'Kart hazırlanıyor…';

    const actions = document.createElement('div');
    actions.className = 'story-actions';
    const dlBtn = document.createElement('button');
    dlBtn.type = 'button';
    dlBtn.className = 'btn primary small';
    dlBtn.textContent = '⬇️ PNG İndir';
    dlBtn.disabled = true;

    const shareBtn = document.createElement('button');
    shareBtn.type = 'button';
    shareBtn.className = 'btn small';
    shareBtn.textContent = '📤 Paylaş';
    shareBtn.hidden = true;

    actions.append(dlBtn, shareBtn);
    card.append(head, preview, actions);
    overlay.appendChild(card);
    document.body.appendChild(overlay);

    let blobCache = null;
    const close = () => {
      document.removeEventListener('keydown', onKey);
      overlay.remove();
    };
    const onKey = (e) => e.key === 'Escape' && close();
    closeBtn.addEventListener('click', close);
    overlay.addEventListener('click', (e) => e.target === overlay && close());
    document.addEventListener('keydown', onKey);
    closeBtn.focus();

    try {
      const canvas = await renderStoryCanvas(opts);
      const dataUrl = canvas.toDataURL('image/png');
      const img = document.createElement('img');
      img.src = dataUrl;
      img.alt = 'Hikâye kartı önizlemesi';
      preview.textContent = '';
      preview.appendChild(img);

      canvas.toBlob((blob) => {
        blobCache = blob;
        dlBtn.disabled = false;
        if (blob && navigator.canShare && navigator.share) {
          try {
            const f = new File([blob], 'croshy-ani.png', { type: 'image/png' });
            if (navigator.canShare({ files: [f] })) shareBtn.hidden = false;
          } catch {}
        }
      }, 'image/png');

      dlBtn.addEventListener('click', () => {
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = 'croshy-ani-' + (opts.id ? String(opts.id).slice(0, 8) : 'kart') + '.png';
        a.click();
        if (window.showToast) window.showToast('Hikâye kartı indirildi 🎨', 'ok');
      });

      shareBtn.addEventListener('click', async () => {
        if (!blobCache) return;
        try {
          const f = new File([blobCache], 'croshy-ani.png', { type: 'image/png' });
          await navigator.share({ title: 'CroShy Anı', files: [f] });
        } catch {}
      });
    } catch (err) {
      preview.textContent = 'Kart oluşturulamadı: ' + (err && err.message ? err.message : 'Bilinmeyen hata');
      if (window.showToast) window.showToast('Hikâye kartı oluşturulamadı.', 'err');
    }
  }

  window.CroshyStoryCard = { open, renderStoryCanvas };
})();
