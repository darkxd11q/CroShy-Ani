(function () {
  const msg = document.getElementById('listMsg');
  const say = (m) => msg && (msg.textContent = m || '');
  async function post(url, body) {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(d.error || 'İşlem başarısız.');
    return d;
  }

  const form = document.getElementById('newListForm');
  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = document.getElementById('newListName').value.trim();
      if (!name) return;
      try {
        await post('/api/collections', { name });
        location.reload();
      } catch (err) {
        say(err.message);
      }
    });
  }

  const rename = document.getElementById('renameList');
  if (rename) {
    rename.addEventListener('click', async () => {
      const name = prompt('Listenin yeni adı:', rename.dataset.name);
      if (name === null || !name.trim()) return;
      try {
        await post('/api/collections/' + rename.dataset.id + '/rename', { name: name.trim() });
        location.reload();
      } catch (err) {
        say(err.message);
      }
    });
  }
  const del = document.getElementById('deleteList');
  if (del) {
    del.addEventListener('click', async () => {
      if (!confirm('Bu liste silinsin mi? (İçindeki anılar silinmez, sadece liste kalkar.)')) return;
      try {
        await post('/api/collections/' + del.dataset.id + '/delete');
        location.href = '/koleksiyonlar';
      } catch (err) {
        say(err.message);
      }
    });
  }
  const pubBtn = document.getElementById('togglePublicList');
  const copyBtn = document.getElementById('copyCollectionLink');
  if (pubBtn) {
    pubBtn.addEventListener('click', async () => {
      const prev = pubBtn.dataset.public === '1';
      const next = !prev;
      pubBtn.dataset.public = next ? '1' : '0';
      pubBtn.textContent = next ? 'Herkese Açık (Gizle)' : 'Gizli (Herkese Aç)';
      if (copyBtn) copyBtn.hidden = !next;
      try {
        await post('/api/collections/' + pubBtn.dataset.id + '/visibility', { isPublic: next });
        if (window.showToast) window.showToast(next ? 'Koleksiyon herkese açıldı.' : 'Koleksiyon gizli yapıldı.', 'ok');
      } catch (err) {
        pubBtn.dataset.public = prev ? '1' : '0';
        pubBtn.textContent = prev ? 'Herkese Açık (Gizle)' : 'Gizli (Herkese Aç)';
        if (copyBtn) copyBtn.hidden = !prev;
        say(err.message);
      }
    });
  }
  if (copyBtn) {
    copyBtn.addEventListener('click', async () => {
      const full = location.origin + (copyBtn.dataset.url || '');
      try {
        await navigator.clipboard.writeText(full);
        if (window.showToast) window.showToast('Koleksiyon bağlantısı kopyalandı.', 'ok');
        else say('Kopyalandı: ' + full);
      } catch {
        say(full);
      }
    });
  }

  document.querySelectorAll('[data-remove]').forEach((b) =>
    b.addEventListener('click', async () => {
      const colId = document.querySelector('[data-col]').dataset.col;
      try {
        await post('/api/collections/' + colId + '/items/' + b.dataset.remove + '/remove');
        b.closest('.collection-item').remove();
      } catch (err) {
        say(err.message);
      }
    })
  );
})();
