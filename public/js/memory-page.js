(function () {
  const page = document.querySelector('.memory-page');
  if (!page) return;
  const id = page.dataset.id;
  const canInteract = page.dataset.canInteract === '1';
  const loggedIn = page.dataset.loggedIn === '1';

  async function api(url, body) {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      if (window.openAuthModal) window.openAuthModal('login');
      else location.href = '/login?next=' + encodeURIComponent(location.pathname);
      throw new Error('Giriş gerekli');
    }
    if (!res.ok) throw new Error(data.error || 'İşlem başarısız.');
    return data;
  }
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  // Galeriden gelindiyse (#tepkiler) doğrudan tepki + yorum bölümüne kaydır; görsel yüklenince yer kaymasın diye tekrar hizala
  if (location.hash === '#tepkiler') {
    const info = document.getElementById('tepkiler');
    let userMoved = false;
    ['wheel', 'touchmove', 'keydown'].forEach((t) => window.addEventListener(t, () => (userMoved = true), { once: true, passive: true }));
    const align = () => !userMoved && info && info.scrollIntoView({ block: 'start' });
    align();
    const media = document.querySelector('.memory-media img, .memory-media video');
    if (media) {
      media.addEventListener('load', align, { once: true });
      media.addEventListener('loadedmetadata', align, { once: true });
    }
    setTimeout(align, 400);
  }

  // ---- Beğeni (düğme ve fotoğrafa çift tıklama AYNI işlevi kullanır) ----
  const likeBtn = document.getElementById('memoryLike');
  async function toggleLike() {
    if (!likeBtn || likeBtn.disabled) return null;
    likeBtn.disabled = true;
    let liked = null;
    try {
      const d = await api('/api/like/' + id);
      likeBtn.classList.toggle('liked', d.liked);
      likeBtn.setAttribute('aria-pressed', d.liked ? 'true' : 'false');
      likeBtn.querySelector('.heart').textContent = d.liked ? '❤️' : '🤍';
      document.getElementById('likeCount').textContent = d.count;
      liked = d.liked;
    } catch {}
    likeBtn.disabled = false;
    return liked;
  }
  if (likeBtn) likeBtn.addEventListener('click', () => toggleLike());

  // Fotoğrafa çift tıkla / çift dokun = beğen (zaten beğenilmişse beğeniyi KALDIRMAZ, yalnızca kalp animasyonu)
  const HEART_SVG = '<svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true"><defs><linearGradient id="dtg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fb7185"/><stop offset="1" stop-color="#ec4899"/></linearGradient></defs><path fill="url(#dtg)" d="M12 21s-7.5-4.7-10-9.5C.4 8 2.4 4.5 6 4.5c2 0 3.4 1 4 2.2.6-1.2 2-2.2 4-2.2 3.6 0 5.6 3.5 4 7C19.5 16.3 12 21 12 21z"/></svg>';
  function showHeart(box) {
    const h = el('span', 'dt-heart');
    h.setAttribute('aria-hidden', 'true');
    h.innerHTML = HEART_SVG;
    box.appendChild(h);
    setTimeout(() => h.remove(), 1000);
  }
  const photoBox = document.querySelector('.memory-media');
  if (photoBox && photoBox.querySelector('img')) {
    let lastTap = 0;
    photoBox.addEventListener('click', async () => {
      const now = Date.now();
      if (now - lastTap > 300) {
        lastTap = now;
        return;
      }
      lastTap = 0;
      if (likeBtn && likeBtn.classList.contains('liked')) return showHeart(photoBox);
      if ((await toggleLike()) === true) showHeart(photoBox);
    });
  }

  // ---- Emoji tepkileri: sayısı olanlar çip olarak görünür; "Tepki ver" ile seçici açılır ----
  const chips = document.getElementById('reactChips');
  function paintChips(summary) {
    if (!chips) return;
    chips.textContent = '';
    const order = window.CroshyReact ? window.CroshyReact.EMOJIS : [];
    Object.entries(summary.counts || {})
      .filter(([, n]) => n > 0)
      .sort((a, b) => b[1] - a[1] || order.indexOf(a[0]) - order.indexOf(b[0]))
      .forEach(([emoji, n]) => {
        const b = el('button', 'react-chip' + ((summary.mine || []).includes(emoji) ? ' active' : ''));
        b.type = 'button';
        b.dataset.emoji = emoji;
        b.setAttribute('aria-pressed', (summary.mine || []).includes(emoji) ? 'true' : 'false');
        b.append(el('span', null, emoji), el('span', 'react-count', String(n)));
        chips.appendChild(b);
      });
  }
  if (chips) {
    chips.addEventListener('click', async (e) => {
      const b = e.target.closest('.react-chip');
      if (!b) return;
      b.disabled = true;
      try {
        paintChips((await api('/api/memory/' + id + '/react', { emoji: b.dataset.emoji })).summary);
      } catch (err) {
        if (err.message !== 'Giriş gerekli') alert(err.message);
        b.disabled = false;
      }
    });
  }
  const reactOpen = document.getElementById('reactOpen');
  if (reactOpen) reactOpen.addEventListener('click', () => window.CroshyReact && window.CroshyReact.open(reactOpen, id, { onSummary: paintChips }));

  // ---- Kaydet (koleksiyon) ----
  const saveBtn = document.getElementById('saveBtn');
  if (saveBtn) saveBtn.addEventListener('click', () => window.CroshySave && window.CroshySave.open(saveBtn, id, { onChange: ({ saved }) => saveBtn.classList.toggle('saved', saved) }));

  // ---- Profilimde sabitle (vitrin anısı) ----
  const pinBtn = document.getElementById('pinProfileBtn');
  if (pinBtn) {
    pinBtn.addEventListener('click', async () => {
      pinBtn.disabled = true;
      const pinned = pinBtn.dataset.pinned === '1';
      try {
        await api(pinned ? '/api/profile/unpin' : '/api/profile/pin', { itemId: id });
        pinBtn.dataset.pinned = pinned ? '0' : '1';
        pinBtn.textContent = pinned ? '📌 Profilimde sabitle' : '📌 Vitrinden kaldır';
      } catch (err) {
        if (err.message !== 'Giriş gerekli') alert(err.message);
      }
      pinBtn.disabled = false;
    });
  }

  // ---- Paylaş ----
  const shareBtn = document.getElementById('shareBtn');
  if (shareBtn) {
    shareBtn.addEventListener('click', async () => {
      const url = shareBtn.dataset.url;
      try {
        if (navigator.share) await navigator.share({ title: document.title, url });
        else {
          await navigator.clipboard.writeText(url);
          shareBtn.textContent = '✅ Bağlantı kopyalandı';
          setTimeout(() => (shareBtn.textContent = '🔗 Paylaş'), 2000);
        }
      } catch {}
    });
  }

  // ---- Yorumlar: üst yorum + yanıt zinciri + sabitleme ----
  const list = document.getElementById('commentList');
  const countEl = document.getElementById('commentCount');
  const setCount = (delta) => (countEl.textContent = Math.max(0, Number(countEl.textContent) + delta));

  const HEART = (liked) => (liked ? '❤️' : '🤍');
  function setLikeUi(btn, liked, count) {
    btn.classList.toggle('liked', !!liked);
    btn.setAttribute('aria-pressed', liked ? 'true' : 'false');
    btn.querySelector('.heart').textContent = HEART(liked);
    btn.querySelector('.clike-count').textContent = String(count);
  }
  const fullDate = (ts) => (window.CroshyTime ? window.CroshyTime.formatFullDate(ts) : new Date(ts).toLocaleString('tr-TR'));
  function editedTag(ts) {
    const tag = el('span', 'comment-edited', '(düzenlendi)');
    tag.title = 'Düzenlenme: ' + fullDate(ts);
    return tag;
  }
  // Silik "(düzenlendi)" etiketi (yoksa ekler, varsa tarihini günceller)
  function markEdited(li, ts) {
    if (!ts) return;
    const head = li.querySelector('.comment-head');
    const old = head.querySelector('.comment-edited');
    if (old) {
      old.title = 'Düzenlenme: ' + fullDate(ts);
      return;
    }
    const t = head.querySelector('time');
    if (t) t.after(editedTag(ts));
    else head.appendChild(editedTag(ts));
  }

  // 2'den fazla yanıt: "── X yanıtı gör" düğmesiyle katlanır; yanıt eklenince/silinince otomatik güncellenir
  function syncReplies(rootLi, opts) {
    const ul = rootLi.querySelector('.replies');
    if (!ul) return;
    const n = ul.children.length;
    let btn = rootLi.querySelector('[data-toggle-replies]');
    if (n <= 2) {
      if (btn) btn.remove();
      ul.hidden = false;
      return;
    }
    const open = opts && opts.open !== undefined ? opts.open : !ul.hidden;
    if (!btn) {
      btn = el('button', 'replies-toggle');
      btn.type = 'button';
      btn.dataset.toggleReplies = rootLi.dataset.id;
      ul.before(btn);
    }
    btn.dataset.count = String(n);
    ul.hidden = !open;
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    btn.textContent = open ? '── Yanıtları gizle' : '── ' + n + ' yanıtı gör';
  }

  function commentEl(c, isReply) {
    const li = el('li', 'comment' + (isReply ? ' is-reply' : '') + (c.pinnedAt ? ' is-pinned' : ''));
    li.dataset.id = c.id;
    let avatar;
    if (c.avatarUrl) {
      avatar = el('img', 'comment-avatar');
      avatar.src = c.avatarUrl;
      avatar.alt = '';
    } else {
      avatar = el('span', 'comment-avatar fallback', c.username.charAt(0).toUpperCase());
    }
    const main = el('div', 'comment-main');
    if (c.pinnedAt) main.appendChild(el('div', 'comment-pinned-label', '📌 Sabitlenmiş yorum'));

    const head = el('div', 'comment-head');
    const a = el('a', 'comment-author');
    a.href = '/u/' + encodeURIComponent(c.username);
    a.innerHTML = c.nameHtml; // sunucu tarafında kaçışlanmış
    head.appendChild(a);
    if (c.byOwner) head.appendChild(el('span', 'comment-owner-tag', 'anı sahibi'));
    const T = window.CroshyTime;
    const time = el('time', null, T ? T.formatRelativeTime(c.createdAt) : new Date(c.createdAt).toLocaleDateString('tr-TR'));
    time.dateTime = new Date(c.createdAt).toISOString();
    time.title = T ? T.formatFullDate(c.createdAt) : new Date(c.createdAt).toLocaleString('tr-TR');
    time.dataset.ts = String(c.createdAt);
    head.appendChild(time);
    if (c.editedAt) head.appendChild(editedTag(c.editedAt));
    if (loggedIn && !c.isMine) {
      const r = el('button', 'comment-report', '🚩');
      r.type = 'button';
      r.dataset.reportComment = c.id;
      r.setAttribute('aria-label', 'Yorumu şikayet et');
      head.appendChild(r);
    }
    if (c.canDelete) {
      const del = el('button', 'comment-del', '🗑️');
      del.type = 'button';
      del.dataset.del = c.id;
      del.setAttribute('aria-label', 'Yorumu sil');
      head.appendChild(del);
    }
    const body = el('div', 'comment-body');
    body.innerHTML = c.bodyHtml; // sunucu tarafında kaçışlanmış

    const actions = el('div', 'comment-actions');
    if (canInteract) {
      const rb = el('button', 'comment-act', '↩ Yanıtla');
      rb.type = 'button';
      rb.dataset.reply = c.id;
      rb.dataset.name = c.username;
      actions.appendChild(rb);
    }
    if (c.canEdit) {
      const eb = el('button', 'comment-act', '✏️ Düzenle');
      eb.type = 'button';
      eb.dataset.editComment = c.id;
      eb.dataset.body = c.body || '';
      actions.appendChild(eb);
    }
    if (c.canPin && !isReply) {
      const pb = el('button', 'comment-act', c.pinnedAt ? '📌 Sabitlemeyi kaldır' : '📌 Sabitle');
      pb.type = 'button';
      pb.dataset.pinComment = c.id;
      pb.dataset.pinned = c.pinnedAt ? '1' : '0';
      actions.appendChild(pb);
    }
    main.append(head, body, actions);
    if (!isReply) {
      const replies = el('ul', 'replies');
      replies.dataset.repliesOf = c.id;
      (c.replies || []).forEach((r) => replies.appendChild(commentEl(r, true)));
      main.appendChild(replies);
    }
    const like = el('button', 'comment-like' + (c.likedByMe ? ' liked' : ''));
    like.type = 'button';
    like.dataset.likeComment = c.id;
    like.setAttribute('aria-pressed', c.likedByMe ? 'true' : 'false');
    like.setAttribute('aria-label', 'Yorumu beğen');
    like.append(el('span', 'heart', HEART(c.likedByMe)), el('span', 'clike-count', String(c.likes || 0)));
    li.append(avatar, main, like);
    if (!isReply && (c.replies || []).length > 2) syncReplies(li, { open: false });
    return li;
  }

  // Satır içi düzenleme kutusu (yalnızca yorum sahibi); Esc ya da "Vazgeç" ile kapanır
  function openEditForm(li, btn) {
    if (li.querySelector('.comment-edit-form')) return;
    const bodyEl = li.querySelector('.comment-body');
    const f = el('form', 'comment-edit-form');
    const ta = el('textarea');
    ta.maxLength = 300;
    ta.rows = 3;
    ta.value = btn.dataset.body || '';
    ta.setAttribute('aria-label', 'Yorumu düzenle');
    const row = el('div', 'comment-form-row');
    const count = el('span', 'fb-count', ta.value.length + '/300');
    const msg = el('span', 'fb-status');
    const save = el('button', 'btn primary small', 'Kaydet');
    save.type = 'submit';
    const cancel = el('button', 'btn ghost small', 'Vazgeç');
    cancel.type = 'button';
    row.append(count, msg, save, cancel);
    f.append(ta, row);
    bodyEl.hidden = true;
    bodyEl.after(f);
    ta.focus();
    const close = () => {
      f.remove();
      bodyEl.hidden = false;
    };
    ta.addEventListener('input', () => (count.textContent = ta.value.length + '/300'));
    ta.addEventListener('keydown', (e) => e.key === 'Escape' && close());
    cancel.addEventListener('click', close);
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const body = ta.value.trim();
      if (!body) {
        msg.textContent = 'Yorum boş olamaz.';
        msg.className = 'fb-status err';
        return;
      }
      save.disabled = true;
      try {
        const d = await api('/api/comments/' + btn.dataset.editComment + '/edit', { body });
        bodyEl.innerHTML = d.comment.bodyHtml; // sunucu tarafında kaçışlanmış
        btn.dataset.body = d.comment.body;
        markEdited(li, d.comment.editedAt);
        close();
      } catch (err) {
        msg.textContent = err.message;
        msg.className = 'fb-status err';
        save.disabled = false;
      }
    });
  }

  const form = document.getElementById('commentForm');
  if (form && canInteract) {
    const ta = document.getElementById('commentBody');
    const chars = document.getElementById('commentChars');
    const status = document.getElementById('commentStatus');
    ta.addEventListener('input', () => (chars.textContent = ta.value.length + '/300'));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const body = ta.value.trim();
      if (!body) return;
      form.querySelector('button[type=submit]').disabled = true;
      status.textContent = '';
      try {
        const d = await api('/api/memory/' + id + '/comments', { body });
        const none = document.getElementById('noComments');
        if (none) none.remove();
        list.appendChild(commentEl(d.comment, false));
        setCount(1);
        ta.value = '';
        chars.textContent = '0/300';
      } catch (err) {
        status.textContent = err.message;
        status.className = 'fb-status err';
      }
      form.querySelector('button[type=submit]').disabled = false;
    });
  }

  function closeReplyForms() {
    document.querySelectorAll('.reply-form').forEach((f) => f.remove());
  }
  function openReplyForm(li, target) {
    closeReplyForms();
    const isReplyTarget = li.classList.contains('is-reply');
    const rootLi = isReplyTarget ? li.closest('.comment:not(.is-reply)') : li;
    const f = el('form', 'reply-form');
    const ta = el('textarea');
    ta.maxLength = 300;
    ta.rows = 2;
    ta.setAttribute('aria-label', 'Yanıtın');
    ta.value = isReplyTarget ? '@' + target.name + ' ' : '';
    const row = el('div', 'comment-form-row');
    const msg = el('span', 'fb-status');
    const send = el('button', 'btn primary small', 'Yanıtla');
    send.type = 'submit';
    const cancel = el('button', 'btn ghost small', 'Vazgeç');
    cancel.type = 'button';
    cancel.addEventListener('click', () => f.remove());
    row.append(msg, send, cancel);
    f.append(ta, row);
    li.querySelector('.comment-main').appendChild(f);
    ta.focus();
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const body = ta.value.trim();
      if (!body) return;
      send.disabled = true;
      try {
        const d = await api('/api/memory/' + id + '/comments', { body, parentId: target.id });
        rootLi.querySelector('.replies').appendChild(commentEl(d.comment, true));
        syncReplies(rootLi, { open: true }); // yeni yanıt görünsün: kapalı liste açılır
        setCount(1);
        f.remove();
      } catch (err) {
        msg.textContent = err.message;
        msg.className = 'fb-status err';
        send.disabled = false;
      }
    });
  }

  list.addEventListener('click', async (e) => {
    // Yanıtları aç / kapat
    const toggle = e.target.closest('[data-toggle-replies]');
    if (toggle) {
      const rootLi = toggle.closest('.comment');
      syncReplies(rootLi, { open: rootLi.querySelector('.replies').hidden });
      return;
    }
    // Yorum beğen / geri al
    const lk = e.target.closest('[data-like-comment]');
    if (lk) {
      if (lk.disabled) return;
      lk.disabled = true;
      try {
        const d = await api('/api/comments/' + lk.dataset.likeComment + '/like');
        setLikeUi(lk, d.liked, d.count);
      } catch (err) {
        if (err.message !== 'Giriş gerekli') alert(err.message);
      }
      lk.disabled = false;
      return;
    }
    // Yorumu düzenle (satır içi)
    const ed = e.target.closest('[data-edit-comment]');
    if (ed) return openEditForm(ed.closest('.comment'), ed);

    const del = e.target.closest('[data-del]');
    if (del) {
      if (!confirm('Bu yorum silinsin mi?')) return;
      try {
        await api('/api/comments/' + del.dataset.del + '/delete');
        const li = del.closest('.comment');
        const removed = li.classList.contains('is-reply') ? 1 : 1 + li.querySelectorAll('.comment').length;
        const parentLi = li.classList.contains('is-reply') ? li.closest('.comment:not(.is-reply)') : null;
        li.remove();
        if (parentLi) syncReplies(parentLi); // yanıt sayısı 2'ye inerse katlama düğmesi kalkar
        setCount(-removed);
      } catch (err) {
        alert(err.message);
      }
      return;
    }
    const reply = e.target.closest('[data-reply]');
    if (reply) return openReplyForm(reply.closest('.comment'), { id: reply.dataset.reply, name: reply.dataset.name });
    const pin = e.target.closest('[data-pin-comment]');
    if (pin) {
      pin.disabled = true;
      try {
        await api('/api/comments/' + pin.dataset.pinComment + '/pin', { pinned: pin.dataset.pinned !== '1' });
        location.reload(); // sabit yorum en üste çıkar
      } catch (err) {
        alert(err.message);
        pin.disabled = false;
      }
    }
  });

  // ---- Şikayet et (anı ya da yorum) ----
  const reportModal = document.getElementById('reportModal');
  if (reportModal) {
    let target = null;
    const status = document.getElementById('reportStatus');
    const send = document.getElementById('reportSend');
    const open = (t) => {
      target = t;
      status.textContent = '';
      status.className = 'fb-status';
      document.getElementById('reportDetails').value = '';
      reportModal.hidden = false;
      document.getElementById('reportReason').focus();
    };
    const close = () => (reportModal.hidden = true);
    const reportBtn = document.getElementById('reportBtn');
    if (reportBtn) reportBtn.addEventListener('click', () => open({ type: 'item' }));
    list.addEventListener('click', (e) => {
      const b = e.target.closest('[data-report-comment]');
      if (b) open({ type: 'comment', id: b.dataset.reportComment });
    });
    document.getElementById('reportCancel').addEventListener('click', close);
    reportModal.addEventListener('click', (e) => e.target === reportModal && close());
    document.addEventListener('keydown', (e) => e.key === 'Escape' && !reportModal.hidden && close());
    send.addEventListener('click', async () => {
      send.disabled = true;
      try {
        const url = target.type === 'comment' ? '/api/comments/' + target.id + '/report' : '/api/memory/' + id + '/report';
        const d = await api(url, { reason: document.getElementById('reportReason').value, details: document.getElementById('reportDetails').value });
        status.textContent = d.duplicate ? 'Bu içeriği zaten şikayet etmiştin. Teşekkürler.' : 'Şikayetin iletildi. Teşekkürler 🙏';
        status.className = 'fb-status ok';
        setTimeout(close, 1600);
      } catch (err) {
        status.textContent = err.message;
        status.className = 'fb-status err';
      }
      send.disabled = false;
    });
  }
})();
