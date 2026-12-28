(function () {
  const root = document.getElementById('nameStyleEditor');
  if (!root) return;

  const name = root.dataset.name || '';
  const chars = [...name];
  let style = null;
  try {
    style = JSON.parse(root.dataset.style || 'null');
  } catch {}

  const PRESETS = {
    sunrise: 'linear-gradient(90deg,#f97316,#ec4899,#a855f7)',
    ocean: 'linear-gradient(90deg,#22d3ee,#3b82f6,#8b5cf6)',
    mint: 'linear-gradient(90deg,#34d399,#a3e635,#fde047)',
  };
  const PRESET_STOPS = {
    sunrise: ['#f97316', '#ec4899', '#a855f7'],
    ocean: ['#22d3ee', '#3b82f6', '#8b5cf6'],
    mint: ['#34d399', '#a3e635', '#fde047'],
  };
  const HEX = /^#[0-9a-fA-F]{6}$/;

  function hexToRgb(h) {
    const n = parseInt(h.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgbToHex(r, g, b) {
    return (
      '#' +
      [r, g, b]
        .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
        .join('')
    );
  }
  function sampleGradient(stops, count) {
    if (!stops || !stops.length) return [];
    const out = [];
    const maxSeg = stops.length - 1;
    for (let i = 0; i < count; i++) {
      const t = count <= 1 ? 0 : i / (count - 1);
      const pos = t * maxSeg;
      const idx = Math.min(maxSeg - 1, Math.floor(pos));
      const frac = pos - idx;
      const a = hexToRgb(stops[idx]);
      const b = hexToRgb(stops[idx + 1] || stops[idx]);
      out.push(rgbToHex(a[0] + (b[0] - a[0]) * frac, a[1] + (b[1] - a[1]) * frac, a[2] + (b[2] - a[2]) * frac));
    }
    return out;
  }

  let mode = style && style.type ? style.type : 'none';
  let presetId = style && style.type === 'preset' ? style.id : null;
  const initPresetColors = mode === 'preset' && PRESET_STOPS[presetId] ? sampleGradient(PRESET_STOPS[presetId], chars.length) : null;
  const colors = chars.map((_, i) =>
    initPresetColors
      ? initPresetColors[i]
      : style && style.type === 'letters' && HEX.test((style.colors || [])[i] || '')
        ? style.colors[i]
        : '#ffffff'
  );
  const letterInputs = [];

  const preview = document.getElementById('namePreview');
  const lettersBox = document.getElementById('nameLetters');
  const saveBtn = document.getElementById('nameStyleSave');
  const statusEl = document.getElementById('nameStyleStatus');
  const listeners = [];

  function serializeState() {
    if (mode === 'preset' && PRESETS[presetId]) return { type: 'preset', id: presetId };
    if (mode === 'letters') return { type: 'letters', colors: [...colors] };
    return { type: 'none' };
  }

  let savedSnapshot = JSON.stringify(serializeState());
  const notifyChange = () => {
    const cur = serializeState();
    const dirty = JSON.stringify(cur) !== savedSnapshot;
    listeners.forEach((fn) => {
      try { fn(cur, dirty); } catch {}
    });
    document.dispatchEvent(new CustomEvent('croshy:profile-field-change', { detail: { source: 'nameStyle', dirty } }));
  };

  function applyState(nextStyle) {
    mode = nextStyle && nextStyle.type && nextStyle.type !== 'none' ? nextStyle.type : 'none';
    presetId = mode === 'preset' ? nextStyle.id : null;
    const sampled = mode === 'preset' && PRESET_STOPS[presetId] ? sampleGradient(PRESET_STOPS[presetId], chars.length) : null;
    chars.forEach((_, i) => {
      colors[i] = sampled
        ? sampled[i]
        : mode === 'letters' && HEX.test((nextStyle.colors || [])[i] || '')
          ? nextStyle.colors[i]
          : '#ffffff';
      if (letterInputs[i]) letterInputs[i].value = colors[i];
    });
    renderPreview();
  }

  function renderInto(el) {
    if (!el) return;
    el.textContent = '';
    if (mode === 'preset' && PRESETS[presetId]) {
      const sp = document.createElement('span');
      sp.className = 'name-grad';
      sp.style.backgroundImage = PRESETS[presetId];
      sp.textContent = name;
      el.appendChild(sp);
    } else if (mode === 'letters') {
      chars.forEach((ch, i) => {
        const sp = document.createElement('span');
        sp.style.color = colors[i];
        sp.textContent = ch;
        el.appendChild(sp);
      });
    } else {
      el.textContent = name;
    }
  }

  function renderPreview() {
    renderInto(preview);
    root.querySelectorAll('.name-preset').forEach((b) => {
      const id = b.dataset.preset;
      b.classList.toggle('active', (mode === 'preset' && id === presetId) || (mode === 'none' && id === 'none'));
    });
  }

  chars.forEach((ch, i) => {
    const wrap = document.createElement('label');
    wrap.className = 'name-letter';
    const input = document.createElement('input');
    input.type = 'color';
    input.value = colors[i];
    input.addEventListener('input', () => {
      colors[i] = input.value;
      mode = 'letters';
      presetId = null;
      renderPreview();
      notifyChange();
    });
    const span = document.createElement('span');
    span.textContent = ch === ' ' ? '␣' : ch;
    letterInputs.push(input);
    wrap.append(input, span);
    lettersBox.appendChild(wrap);
  });

  root.querySelectorAll('.name-preset').forEach((b) => {
    b.addEventListener('click', () => {
      if (b.dataset.preset === 'none') {
        mode = 'none';
        presetId = null;
        chars.forEach((_, i) => {
          colors[i] = '#ffffff';
          if (letterInputs[i]) letterInputs[i].value = '#ffffff';
        });
      } else {
        mode = 'preset';
        presetId = b.dataset.preset;
        if (PRESET_STOPS[presetId]) {
          const sampled = sampleGradient(PRESET_STOPS[presetId], chars.length);
          sampled.forEach((hex, i) => {
            colors[i] = hex;
            if (letterInputs[i]) letterInputs[i].value = hex;
          });
        }
      }
      renderPreview();
      notifyChange();
    });
  });

  if (saveBtn) {
    saveBtn.addEventListener('click', async () => {
      saveBtn.disabled = true;
      if (statusEl) {
        statusEl.textContent = 'Kaydediliyor…';
        statusEl.className = 'avatar-status';
      }
      try {
        const body = serializeState();
        const res = await fetch('/api/profile/name-style', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Kaydedilemedi.');
        savedSnapshot = JSON.stringify(body);
        if (statusEl) statusEl.textContent = 'Kaydedildi';
        setTimeout(() => window.location.reload(), 600);
      } catch (err) {
        if (statusEl) {
          statusEl.textContent = err.message;
          statusEl.className = 'avatar-status err';
        }
        saveBtn.disabled = false;
      }
    });
  }

  window.CroshyNameStyle = {
    getState: serializeState,
    renderInto,
    isDirty: () => JSON.stringify(serializeState()) !== savedSnapshot,
    markSaved: (nextStyle) => {
      if (nextStyle !== undefined) applyState(nextStyle || { type: 'none' });
      savedSnapshot = JSON.stringify(serializeState());
    },
    resetToSaved: () => {
      let parsed = { type: 'none' };
      try { parsed = JSON.parse(savedSnapshot); } catch {}
      applyState(parsed);
    },
    onChange: (fn) => listeners.push(fn),
  };

  renderPreview();
})();
