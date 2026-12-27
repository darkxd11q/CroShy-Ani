// "🔖 Kaydet": kullanıcının kendi listelerine anı ekle/çıkar, yeni liste oluştur (0 ms iyimser UI + son-istek koruması).
(function () {
  let pop = null;
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  async function call(url, body) {
    const res = await fetch(url, body === undefined ? undefined : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      if (window.openAuthModal) window.openAuthModal('login');
      else location.href = '/login?next=' + encodeURIComponent(location.pathname);
      throw Object.assign(new Error('Giriş gerekli'), { auth: true });
    }
    if (!res.ok) throw new Error(data.error || 'İşlem başarısız.');
    return data;
  }
  function onDoc(e) {
    if (pop && !pop.contains(e.target) && !e.target.closest('.save-open, #saveBtn')) close();
  }
  function onKey(e) {
    if (e.key === 'Escape') close();
  }
  function close() {
    if (pop) pop.remove();
    pop = null;
    document.removeEventListener('click', onDoc, true);
    document.removeEventListener('keydown', onKey);
  }

  async function open(anchor, itemId, { onChange } = {}) {
    close();
    pop = el('div', 'save-pop');
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Listeye kaydet');
    const title = el('div', 'save-title', '🔖 Listeye kaydet');
    const rows = el('div', 'save-rows');
    const msg = el('div', 'save-msg');
    msg.setAttribute('role', 'status');
    const create = el('form', 'save-create');
    const input = el('input');
    input.type = 'text';
    input.maxLength = 30;
    input.placeholder = 'Yeni liste (örn. Komik Anlar)';
    input.setAttribute('aria-label', 'Yeni liste adı');
    const add = el('button', 'btn small primary', 'Ekle');
    add.type = 'submit';
    create.append(input, add);
    const link = el('a', 'save-link', 'Tüm listelerim →');
    link.href = '/koleksiyonlar';
    pop.append(title, rows, msg, create, link);
    document.body.appendChild(pop);

    let r = anchor.getBoundingClientRect();
    if (!r || (r.width === 0 && r.height === 0)) {
      const fb = document.getElementById('memoryMoreBtn');
      r = fb ? fb.getBoundingClientRect() : { left: window.innerWidth / 2, top: window.innerHeight / 2, bottom: window.innerHeight / 2, width: 0, height: 0 };
    }
    const w = 270;
    const estH = 300;
    pop.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
    const prefTop = r.top > 320 ? r.top - 8 - estH : r.bottom + 8;
    pop.style.top = Math.max(8, Math.min(Math.max(8, window.innerHeight - estH - 8), prefTop)) + 'px';

    const state = { lists: [] };
    const rowSeq = new Map();
    const notify = () => onChange && onChange({ saved: state.lists.some((l) => l.hasItem) });
    function paint() {
      rows.textContent = '';
      if (state.lists.length === 0) rows.appendChild(el('div', 'save-empty', 'Henüz listen yok. İlk listeni oluştur — örn. "Favoriler".'));
      state.lists.forEach((l) => {
        const b = el('button', 'save-row' + (l.hasItem ? ' on' : ''));
        b.type = 'button';
        b.dataset.id = l.id;
        b.setAttribute('aria-pressed', l.hasItem ? 'true' : 'false');
        b.append(el('span', 'save-check', l.hasItem ? '✓' : ''), el('span', 'save-name', l.name), el('small', null, String(Math.max(0, l.count))));
        rows.appendChild(b);
      });
    }
    try {
      state.lists = (await call('/api/collections?item=' + encodeURIComponent(itemId))).collections;
      paint();
      notify();
    } catch (e) {
      close();
      if (!e.auth && window.showToast) window.showToast(e.message, 'err');
      return;
    }

    rows.addEventListener('click', async (e) => {
      const b = e.target.closest('.save-row');
      if (!b) return;
      const colId = b.dataset.id;
      const l = state.lists.find((x) => String(x.id) === colId);
      if (!l || String(colId).startsWith('tmp-')) return;
      msg.textContent = '';

      const prevHas = l.hasItem;
      const prevCount = l.count;
      const mySeq = (rowSeq.get(colId) || 0) + 1;
      rowSeq.set(colId, mySeq);

      // 0 ms iyimser güncelleme
      l.hasItem = !prevHas;
      l.count = Math.max(0, prevCount + (l.hasItem ? 1 : -1));
      paint();
      notify();

      try {
        const d = await call('/api/collections/' + colId + '/toggle', { itemId });
        if ((rowSeq.get(colId) || 0) !== mySeq) return;
        l.hasItem = d.saved;
        l.count = Math.max(0, prevCount + (d.saved === prevHas ? 0 : d.saved ? 1 : -1));
        paint();
        notify();
      } catch (err) {
        if ((rowSeq.get(colId) || 0) !== mySeq) return;
        l.hasItem = prevHas;
        l.count = prevCount;
        paint();
        notify();
        msg.textContent = err.message;
        if (!err.auth && window.showToast) window.showToast(err.message, 'err');
      }
    });

    create.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = input.value.trim();
      if (!name) return;
      msg.textContent = '';
      const tempId = 'tmp-' + Date.now();
      const tempList = { id: tempId, name, count: 1, hasItem: true };
      state.lists.push(tempList);
      input.value = '';
      paint();
      notify();

      try {
        const d = await call('/api/collections', { name, itemId });
        const idx = state.lists.findIndex((x) => x.id === tempId);
        if (idx >= 0) state.lists[idx] = { id: d.collection.id, name: d.collection.name, count: 1, hasItem: true };
        paint();
        notify();
        if (window.showToast) window.showToast('"' + d.collection.name + '" listesine kaydedildi 🔖', 'ok');
      } catch (err) {
        const idx = state.lists.findIndex((x) => x.id === tempId);
        if (idx >= 0) state.lists.splice(idx, 1);
        input.value = name;
        paint();
        notify();
        msg.textContent = err.message;
        if (!err.auth && window.showToast) window.showToast(err.message, 'err');
      }
    });
    setTimeout(() => {
      document.addEventListener('click', onDoc, true);
      document.addEventListener('keydown', onKey);
    }, 0);
  }

  window.CroshySave = { open, close };
})();
