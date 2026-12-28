// Story ve Anı fotoğrafları için Canvas tabanlı Metin / Serbest Çizim / CroShy Sticker editörü.
(function (root) {
  const PALETTE = ['#ffffff', '#111827', '#ef4444', '#f59e0b', '#22c55e', '#06b6d4', '#8b5cf6', '#ec4899'];

  const STICKERS = [
    { id: 'croshy', label: 'CroShy', kind: 'badge', text: 'CROSHY', bg: '#7c3aed', bg2: '#ec4899', fg: '#ffffff' },
    { id: 'verified', label: 'Onaylı', kind: 'badge', text: '✓ ONAYLI', bg: '#059669', bg2: '#10b981', fg: '#ffffff' },
    { id: 'legend', label: 'Efsane', kind: 'badge', text: '★ EFSANE', bg: '#d97706', bg2: '#ec4899', fg: '#ffffff' },
    { id: 'heart', label: 'Kalp', kind: 'heart' },
    { id: 'star', label: 'Yıldız', kind: 'star' },
    { id: 'crown', label: 'Taç', kind: 'crown' },
    { id: 'bolt', label: 'Şimşek', kind: 'bolt' },
    { id: 'spark', label: 'Parıltı', kind: 'spark' },
  ];

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function ico(name, size) {
    return root.CroshyIcons ? root.CroshyIcons.svg(name, size || 15) : '';
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function drawStickerShape(ctx, st, x, y, scale) {
    const def = STICKERS.find((s) => s.id === st.stickerId) || STICKERS[0];
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    if (def.kind === 'badge') {
      ctx.font = '800 22px Inter, system-ui, sans-serif';
      const tw = ctx.measureText(def.text).width;
      const pw = tw + 34;
      const ph = 42;
      const g = ctx.createLinearGradient(-pw / 2, -ph / 2, pw / 2, ph / 2);
      g.addColorStop(0, def.bg);
      g.addColorStop(1, def.bg2);
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 12;
      drawRoundedRect(ctx, -pw / 2, -ph / 2, pw, ph, 12);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(255,255,255,0.42)';
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = def.fg;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(def.text, 0, 1);
    } else if (def.kind === 'heart') {
      ctx.shadowColor = 'rgba(236,72,153,0.55)';
      ctx.shadowBlur = 14;
      const g = ctx.createLinearGradient(0, -34, 0, 36);
      g.addColorStop(0, '#fb7185');
      g.addColorStop(1, '#e11d48');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, 34);
      ctx.bezierCurveTo(-46, 6, -48, -32, -20, -32);
      ctx.bezierCurveTo(-7, -32, 0, -22, 0, -14);
      ctx.bezierCurveTo(0, -22, 7, -32, 20, -32);
      ctx.bezierCurveTo(48, -32, 46, 6, 0, 34);
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.stroke();
    } else if (def.kind === 'star') {
      ctx.shadowColor = 'rgba(250,204,21,0.55)';
      ctx.shadowBlur = 14;
      const g = ctx.createLinearGradient(0, -38, 0, 38);
      g.addColorStop(0, '#fef08a');
      g.addColorStop(1, '#f59e0b');
      ctx.fillStyle = g;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? 38 : 17;
        const a = (Math.PI / 5) * i - Math.PI / 2;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.stroke();
    } else if (def.kind === 'crown') {
      ctx.shadowColor = 'rgba(245,158,11,0.5)';
      ctx.shadowBlur = 12;
      const g = ctx.createLinearGradient(0, -28, 0, 28);
      g.addColorStop(0, '#fde047');
      g.addColorStop(1, '#d97706');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-34, 22);
      ctx.lineTo(-40, -18);
      ctx.lineTo(-16, 2);
      ctx.lineTo(0, -28);
      ctx.lineTo(16, 2);
      ctx.lineTo(40, -18);
      ctx.lineTo(34, 22);
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = 'rgba(255,255,255,0.6)';
      ctx.stroke();
    } else if (def.kind === 'bolt') {
      ctx.shadowColor = 'rgba(56,189,248,0.55)';
      ctx.shadowBlur = 14;
      const g = ctx.createLinearGradient(-20, -38, 24, 38);
      g.addColorStop(0, '#fde047');
      g.addColorStop(1, '#22d3ee');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(8, -40);
      ctx.lineTo(-26, 6);
      ctx.lineTo(-2, 6);
      ctx.lineTo(-10, 40);
      ctx.lineTo(26, -6);
      ctx.lineTo(2, -6);
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.stroke();
    } else if (def.kind === 'spark') {
      ctx.shadowColor = 'rgba(168,85,247,0.6)';
      ctx.shadowBlur = 14;
      const g = ctx.createLinearGradient(-32, -32, 32, 32);
      g.addColorStop(0, '#e879f9');
      g.addColorStop(1, '#38bdf8');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, -38);
      ctx.quadraticCurveTo(6, -6, 38, 0);
      ctx.quadraticCurveTo(6, 6, 0, 38);
      ctx.quadraticCurveTo(-6, 6, -38, 0);
      ctx.quadraticCurveTo(-6, -6, 0, -38);
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(255,255,255,0.6)';
      ctx.stroke();
    }
    ctx.restore();
  }

  function measureItemBox(ctx, layer) {
    if (layer.kind === 'text') {
      ctx.save();
      ctx.font = `700 ${layer.size}px Inter, system-ui, sans-serif`;
      const tw = ctx.measureText(layer.text).width;
      ctx.restore();
      const padX = layer.pill ? 18 : 8;
      const padY = layer.pill ? 12 : 6;
      return { w: tw + padX * 2, h: layer.size * 1.25 + padY * 2 };
    }
    if (layer.kind === 'sticker') {
      const def = STICKERS.find((s) => s.id === layer.stickerId) || STICKERS[0];
      const baseW = def.kind === 'badge' ? 150 : 88;
      const baseH = def.kind === 'badge' ? 50 : 88;
      return { w: baseW * layer.scale, h: baseH * layer.scale };
    }
    return { w: 0, h: 0 };
  }

  function renderLayers(ctx, baseImg, W, H, layers, selectedIdx) {
    ctx.clearRect(0, 0, W, H);
    if (baseImg) ctx.drawImage(baseImg, 0, 0, W, H);

    layers.forEach((layer, idx) => {
      if (layer.kind === 'stroke') {
        if (!layer.points || layer.points.length < 1) return;
        ctx.save();
        ctx.strokeStyle = layer.color;
        ctx.lineWidth = layer.size;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(layer.points[0][0], layer.points[0][1]);
        for (let i = 1; i < layer.points.length; i++) {
          ctx.lineTo(layer.points[i][0], layer.points[i][1]);
        }
        if (layer.points.length === 1) ctx.lineTo(layer.points[0][0] + 0.1, layer.points[0][1] + 0.1);
        ctx.stroke();
        ctx.restore();
      } else if (layer.kind === 'sticker') {
        drawStickerShape(ctx, layer, layer.x, layer.y, layer.scale);
      } else if (layer.kind === 'text') {
        ctx.save();
        ctx.font = `700 ${layer.size}px Inter, system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const tw = ctx.measureText(layer.text).width;
        if (layer.pill) {
          const pw = tw + 32;
          const ph = layer.size * 1.35 + 14;
          drawRoundedRect(ctx, layer.x - pw / 2, layer.y - ph / 2, pw, ph, ph / 2);
          ctx.fillStyle = layer.color === '#111827' ? 'rgba(255,255,255,0.9)' : 'rgba(12,10,22,0.82)';
          ctx.fill();
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = 'rgba(255,255,255,0.22)';
          ctx.stroke();
        } else {
          ctx.shadowColor = 'rgba(0,0,0,0.75)';
          ctx.shadowBlur = 8;
        }
        ctx.fillStyle = layer.color;
        ctx.fillText(layer.text, layer.x, layer.y);
        ctx.restore();
      }

      if (idx === selectedIdx && (layer.kind === 'text' || layer.kind === 'sticker')) {
        const box = measureItemBox(ctx, layer);
        ctx.save();
        ctx.strokeStyle = '#a78bfa';
        ctx.lineWidth = Math.max(2, W / 420);
        ctx.setLineDash([8, 6]);
        ctx.strokeRect(layer.x - box.w / 2 - 4, layer.y - box.h / 2 - 4, box.w + 8, box.h + 8);
        ctx.restore();
      }
    });
  }

  function open(file, opts) {
    if (!file || !file.type || !file.type.startsWith('image/')) {
      if (root.showToast) root.showToast('Yalnızca fotoğraflar düzenlenebilir.', 'err');
      return null;
    }
    if (/gif/i.test(file.type)) {
      if (root.showToast) root.showToast('GIF animasyonları doğrudan düzenlenemez.', 'info');
      return null;
    }

    const old = document.getElementById('mediaEditorModal');
    if (old) old.remove();

    const ov = el('div', 'report-modal media-editor-modal');
    ov.id = 'mediaEditorModal';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-modal', 'true');
    ov.setAttribute('aria-label', 'Fotoğraf Editörü');

    const card = el('div', 'report-card media-editor-card');

    const head = el('div', 'me-head');
    const title = el('h3', null, 'Fotoğrafı Düzenle');
    const headTools = el('div', 'me-head-tools');
    const undoBtn = el('button', 'btn ghost small', 'Geri Al');
    undoBtn.type = 'button';
    undoBtn.id = 'meUndoBtn';
    undoBtn.disabled = true;
    const clearBtn = el('button', 'btn ghost small', 'Temizle');
    clearBtn.type = 'button';
    clearBtn.id = 'meClearBtn';
    clearBtn.disabled = true;
    const closeBtn = el('button', 'likers-close');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Kapat');
    closeBtn.innerHTML = ico('x', 16) || '×';
    headTools.append(undoBtn, clearBtn, closeBtn);
    head.append(title, headTools);

    const tabs = el('div', 'me-tabs');
    tabs.setAttribute('role', 'tablist');
    const makeTab = (id, label, iconName) => {
      const b = el('button', 'me-tab');
      b.type = 'button';
      b.dataset.meTool = id;
      b.setAttribute('role', 'tab');
      b.innerHTML = (ico(iconName, 14) ? ico(iconName, 14) + ' ' : '') + label;
      return b;
    };
    const drawTab = makeTab('draw', 'Çizim', 'edit');
    const textTab = makeTab('text', 'Metin', 'fileText');
    const stickerTab = makeTab('sticker', 'Sticker', 'sparkles');
    drawTab.classList.add('active');
    drawTab.setAttribute('aria-selected', 'true');
    tabs.append(drawTab, textTab, stickerTab);

    const stage = el('div', 'me-stage');
    const canvas = document.createElement('canvas');
    canvas.className = 'me-canvas';
    canvas.id = 'meCanvas';
    stage.appendChild(canvas);

    const panel = el('div', 'me-controls');

    // -- Çizim Paneli --
    const drawPanel = el('div', 'me-panel');
    const drawColors = el('div', 'me-palette');
    let activeColor = PALETTE[0];
    let brushSize = 8;

    const buildPalette = (container, onPick) => {
      PALETTE.forEach((hex, idx) => {
        const sw = el('button', 'me-swatch' + (idx === 0 ? ' active' : ''));
        sw.type = 'button';
        sw.style.background = hex;
        sw.dataset.color = hex;
        sw.setAttribute('aria-label', 'Renk ' + hex);
        sw.addEventListener('click', () => {
          container.querySelectorAll('.me-swatch').forEach((s) => s.classList.toggle('active', s === sw));
          onPick(hex);
        });
        container.appendChild(sw);
      });
      const customInp = document.createElement('input');
      customInp.type = 'color';
      customInp.className = 'me-color-custom';
      customInp.value = activeColor;
      customInp.title = 'Özel renk';
      customInp.addEventListener('input', () => {
        container.querySelectorAll('.me-swatch').forEach((s) => s.classList.remove('active'));
        onPick(customInp.value);
      });
      container.appendChild(customInp);
    };
    buildPalette(drawColors, (c) => { activeColor = c; });

    const brushWrap = el('label', 'me-slider-row');
    brushWrap.appendChild(el('span', null, 'Kalınlık'));
    const brushRange = document.createElement('input');
    brushRange.type = 'range';
    brushRange.min = '2';
    brushRange.max = '28';
    brushRange.value = String(brushSize);
    const brushOut = el('output', null, brushSize + 'px');
    brushRange.addEventListener('input', () => {
      brushSize = Number(brushRange.value) || 8;
      brushOut.textContent = brushSize + 'px';
    });
    brushWrap.append(brushRange, brushOut);
    drawPanel.append(drawColors, brushWrap);

    // -- Metin Paneli --
    const textPanel = el('div', 'me-panel');
    textPanel.hidden = true;
    const textRow = el('div', 'me-text-row');
    const textInp = document.createElement('input');
    textInp.type = 'text';
    textInp.id = 'meTextInput';
    textInp.maxLength = 60;
    textInp.placeholder = 'Fotoğrafa metin yaz…';
    const addTextBtn = el('button', 'btn primary small', 'Ekle');
    addTextBtn.type = 'button';
    addTextBtn.id = 'meAddTextBtn';
    textRow.append(textInp, addTextBtn);

    let textColor = PALETTE[0];
    let textPill = true;
    let textSize = 38;
    const textColors = el('div', 'me-palette');
    buildPalette(textColors, (c) => {
      textColor = c;
      if (selectedIdx >= 0 && layers[selectedIdx] && layers[selectedIdx].kind === 'text') {
        layers[selectedIdx].color = c;
        redraw();
      }
    });
    const textOpts = el('div', 'me-text-opts');
    const pillLabel = el('label', 'me-pill-check');
    const pillChk = document.createElement('input');
    pillChk.type = 'checkbox';
    pillChk.checked = textPill;
    pillChk.addEventListener('change', () => {
      textPill = pillChk.checked;
      if (selectedIdx >= 0 && layers[selectedIdx] && layers[selectedIdx].kind === 'text') {
        layers[selectedIdx].pill = textPill;
        redraw();
      }
    });
    pillLabel.append(pillChk, el('span', null, 'Arka plan hapı'));

    const sizeWrap = el('label', 'me-slider-row');
    sizeWrap.appendChild(el('span', null, 'Boyut'));
    const textSizeRange = document.createElement('input');
    textSizeRange.type = 'range';
    textSizeRange.min = '18';
    textSizeRange.max = '76';
    textSizeRange.value = String(textSize);
    const textSizeOut = el('output', null, textSize + 'px');
    textSizeRange.addEventListener('input', () => {
      textSize = Number(textSizeRange.value) || 38;
      textSizeOut.textContent = textSize + 'px';
      if (selectedIdx >= 0 && layers[selectedIdx] && layers[selectedIdx].kind === 'text') {
        layers[selectedIdx].size = textSize;
        redraw();
      }
    });
    sizeWrap.append(textSizeRange, textSizeOut);

    const delTextBtn = el('button', 'btn danger small', 'Seçiliyi Sil');
    delTextBtn.type = 'button';
    delTextBtn.hidden = true;
    textOpts.append(pillLabel, sizeWrap, delTextBtn);
    textPanel.append(textRow, textColors, textOpts);

    // -- Sticker Paneli --
    const stickerPanel = el('div', 'me-panel');
    stickerPanel.hidden = true;
    const stickerGrid = el('div', 'me-sticker-grid');
    STICKERS.forEach((st) => {
      const sb = el('button', 'me-sticker-btn', st.label);
      sb.type = 'button';
      sb.dataset.stickerId = st.id;
      sb.addEventListener('click', () => {
        const offset = (layers.length % 5) * 18 - 36;
        layers.push({
          kind: 'sticker',
          stickerId: st.id,
          x: Math.round(W / 2 + offset),
          y: Math.round(H / 2 + offset),
          scale: Math.max(0.8, Math.min(1.6, W / 650)),
        });
        selectedIdx = layers.length - 1;
        syncControls();
        redraw();
      });
      stickerGrid.appendChild(sb);
    });
    const stickerScaleWrap = el('label', 'me-slider-row');
    stickerScaleWrap.appendChild(el('span', null, 'Sticker Boyutu'));
    const stickerScaleRange = document.createElement('input');
    stickerScaleRange.type = 'range';
    stickerScaleRange.min = '50';
    stickerScaleRange.max = '240';
    stickerScaleRange.value = '100';
    const stickerScaleOut = el('output', null, '%100');
    stickerScaleRange.addEventListener('input', () => {
      const sc = (Number(stickerScaleRange.value) || 100) / 100;
      stickerScaleOut.textContent = '%' + Math.round(sc * 100);
      if (selectedIdx >= 0 && layers[selectedIdx] && layers[selectedIdx].kind === 'sticker') {
        layers[selectedIdx].scale = sc;
        redraw();
      }
    });
    stickerScaleWrap.append(stickerScaleRange, stickerScaleOut);
    const delStickerBtn = el('button', 'btn danger small', 'Seçiliyi Sil');
    delStickerBtn.type = 'button';
    delStickerBtn.hidden = true;
    const stickerFoot = el('div', 'me-text-opts');
    stickerFoot.append(stickerScaleWrap, delStickerBtn);
    stickerPanel.append(stickerGrid, stickerFoot);

    panel.append(drawPanel, textPanel, stickerPanel);

    const actions = el('div', 'me-actions');
    const hint = el('span', 'me-hint', 'Metin ve stickerları sürükleyerek taşıyabilirsin.');
    const btnGroup = el('div', 'me-btn-group');
    const cancelBtn = el('button', 'btn ghost small', 'Vazgeç');
    cancelBtn.type = 'button';
    const applyBtn = el('button', 'btn primary small', 'Uygula');
    applyBtn.type = 'button';
    applyBtn.id = 'meApplyBtn';
    btnGroup.append(cancelBtn, applyBtn);
    actions.append(hint, btnGroup);

    card.append(head, tabs, stage, panel, actions);
    ov.appendChild(card);
    document.body.appendChild(ov);

    let tool = 'draw';
    let W = 800;
    let H = 600;
    let baseImg = null;
    const layers = [];
    let selectedIdx = -1;
    let drawingStroke = null;
    let dragItem = null;
    const objUrl = URL.createObjectURL(file);
    const ctx = canvas.getContext('2d');

    function syncControls() {
      undoBtn.disabled = layers.length === 0;
      clearBtn.disabled = layers.length === 0;
      const sel = selectedIdx >= 0 ? layers[selectedIdx] : null;
      delTextBtn.hidden = !(sel && sel.kind === 'text');
      delStickerBtn.hidden = !(sel && sel.kind === 'sticker');
      if (sel && sel.kind === 'sticker') {
        stickerScaleRange.value = String(Math.round(sel.scale * 100));
        stickerScaleOut.textContent = '%' + Math.round(sel.scale * 100);
      }
      if (sel && sel.kind === 'text') {
        textSizeRange.value = String(Math.round(sel.size));
        textSizeOut.textContent = Math.round(sel.size) + 'px';
        pillChk.checked = !!sel.pill;
      }
    }

    function redraw(forExport) {
      if (!ctx) return;
      renderLayers(ctx, baseImg, W, H, layers, forExport ? -1 : selectedIdx);
    }

    function setTool(next) {
      tool = next;
      [drawTab, textTab, stickerTab].forEach((b) => {
        const on = b.dataset.meTool === next;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      drawPanel.hidden = next !== 'draw';
      textPanel.hidden = next !== 'text';
      stickerPanel.hidden = next !== 'sticker';
      canvas.style.cursor = next === 'draw' ? 'crosshair' : 'grab';
    }
    [drawTab, textTab, stickerTab].forEach((b) => b.addEventListener('click', () => setTool(b.dataset.meTool)));

    function addTextLayer() {
      const txt = textInp.value.trim().slice(0, 60);
      if (!txt) return;
      const scaleFactor = Math.max(0.8, Math.min(2, W / 700));
      layers.push({
        kind: 'text',
        text: txt,
        x: Math.round(W / 2),
        y: Math.round(H / 2),
        color: textColor,
        pill: textPill,
        size: Math.round(textSize * scaleFactor),
      });
      selectedIdx = layers.length - 1;
      textInp.value = '';
      syncControls();
      redraw();
    }
    addTextBtn.addEventListener('click', addTextLayer);
    textInp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); addTextLayer(); }
    });

    const deleteSelected = () => {
      if (selectedIdx < 0 || selectedIdx >= layers.length) return;
      layers.splice(selectedIdx, 1);
      selectedIdx = -1;
      syncControls();
      redraw();
    };
    delTextBtn.addEventListener('click', deleteSelected);
    delStickerBtn.addEventListener('click', deleteSelected);

    undoBtn.addEventListener('click', () => {
      if (!layers.length) return;
      layers.pop();
      if (selectedIdx >= layers.length) selectedIdx = -1;
      syncControls();
      redraw();
    });
    clearBtn.addEventListener('click', () => {
      layers.length = 0;
      selectedIdx = -1;
      syncControls();
      redraw();
    });

    function canvasPt(e) {
      const r = canvas.getBoundingClientRect();
      const sx = r.width ? W / r.width : 1;
      const sy = r.height ? H / r.height : 1;
      return [(e.clientX - r.left) * sx, (e.clientY - r.top) * sy];
    }

    function hitTest(px, py) {
      for (let i = layers.length - 1; i >= 0; i--) {
        const l = layers[i];
        if (l.kind !== 'text' && l.kind !== 'sticker') continue;
        const box = measureItemBox(ctx, l);
        if (px >= l.x - box.w / 2 - 12 && px <= l.x + box.w / 2 + 12 && py >= l.y - box.h / 2 - 12 && py <= l.y + box.h / 2 + 12) {
          return i;
        }
      }
      return -1;
    }

    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      const [px, py] = canvasPt(e);
      if (canvas.setPointerCapture && e.pointerId != null) {
        try { canvas.setPointerCapture(e.pointerId); } catch {}
      }
      const hit = hitTest(px, py);
      if (hit >= 0 && (tool !== 'draw' || layers[hit].kind === 'text' || layers[hit].kind === 'sticker')) {
        if (tool !== 'draw') {
          selectedIdx = hit;
          dragItem = { idx: hit, dx: px - layers[hit].x, dy: py - layers[hit].y };
          syncControls();
          redraw();
          return;
        }
      }
      if (tool === 'draw') {
        selectedIdx = -1;
        const strokeScale = Math.max(1, W / 720);
        drawingStroke = { kind: 'stroke', color: activeColor, size: Math.round(brushSize * strokeScale * 10) / 10, points: [[px, py]] };
        layers.push(drawingStroke);
        syncControls();
        redraw();
      } else {
        selectedIdx = -1;
        syncControls();
        redraw();
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!drawingStroke && !dragItem) return;
      const [px, py] = canvasPt(e);
      if (drawingStroke) {
        drawingStroke.points.push([px, py]);
        redraw();
      } else if (dragItem && layers[dragItem.idx]) {
        layers[dragItem.idx].x = Math.max(0, Math.min(W, px - dragItem.dx));
        layers[dragItem.idx].y = Math.max(0, Math.min(H, py - dragItem.dy));
        redraw();
      }
    });
    const endPointer = () => {
      drawingStroke = null;
      dragItem = null;
    };
    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', endPointer);

    const img = new Image();
    img.onload = () => {
      baseImg = img;
      const nw = img.naturalWidth || 800;
      const nh = img.naturalHeight || 600;
      const maxDim = 1600;
      const ratio = Math.min(1, maxDim / Math.max(nw, nh));
      W = Math.max(1, Math.round(nw * ratio));
      H = Math.max(1, Math.round(nh * ratio));
      canvas.width = W;
      canvas.height = H;
      redraw();
    };
    img.onerror = () => {
      if (root.showToast) root.showToast('Görsel yüklenemedi.', 'err');
      close();
    };
    img.src = objUrl;

    function close() {
      URL.revokeObjectURL(objUrl);
      document.removeEventListener('keydown', onKey);
      ov.remove();
    }
    function onKey(e) {
      if (e.key === 'Escape') close();
    }
    document.addEventListener('keydown', onKey);
    closeBtn.addEventListener('click', close);
    cancelBtn.addEventListener('click', close);
    ov.addEventListener('click', (e) => e.target === ov && close());

    applyBtn.addEventListener('click', () => {
      if (layers.length === 0) {
        if (opts && opts.onApply) opts.onApply(file);
        close();
        return;
      }
      applyBtn.disabled = true;
      redraw(true);
      const outType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
      canvas.toBlob(
        (blob) => {
          applyBtn.disabled = false;
          if (!blob) {
            if (root.showToast) root.showToast('Görsel işlenemedi.', 'err');
            return;
          }
          const edited = new File([blob], file.name || 'edited.jpg', { type: outType });
          if (opts && opts.onApply) opts.onApply(edited);
          close();
        },
        outType,
        0.92
      );
    });

    return { close, canvas, layers };
  }

  const api = { open, PALETTE, STICKERS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CroshyMediaEditor = api;
})(typeof window !== 'undefined' ? window : globalThis);
