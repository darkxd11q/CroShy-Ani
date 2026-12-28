// @kullanıcı, #etiket ve :özel_emoji: otomatik tamamlama: yorum / yanıt / düzenleme kutularında ve anı açıklamasında.
// Olay yetkilendirme (delegation) ile çalışır: sonradan açılan yanıt/düzenleme kutuları da otomatik desteklenir.
(function () {
  const SELECTOR = '#commentBody, #caption, #editMemoryCaption, .reply-form textarea, .comment-edit-form textarea';
  const TOKEN = /(^|[\s(])([@#:])([\p{L}\p{N}_.\-]{0,24})$/u; // imlecin hemen önündeki "@ab" / "#ya" / ":cr"
  const DEBOUNCE_MS = 120;
  const CACHE_MS = 60 * 1000;

  let pop = null;
  let active = null; // şu an önerilen metin kutusu
  let items = [];
  let index = 0;
  let seq = 0;
  let timer = null;
  let skipNext = false;
  let disabled = false; // giriş yoksa (401) boşuna istek atma
  const cache = new Map();

  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  function tokenAt(ta) {
    if (ta.selectionStart !== ta.selectionEnd) return null;
    const caret = ta.selectionStart;
    const m = ta.value.slice(0, caret).match(TOKEN);
    if (!m) return null;
    const type = m[2];
    const query = m[3];
    if (type === '#' && /[.\-]/.test(query)) return null; // etiket yalnızca harf / rakam / _
    if (type === ':' && /[^a-zA-Z0-9_]/.test(query)) return null;
    return { type, query, start: caret - query.length - 1 };
  }

  function hide() {
    if (pop) pop.remove();
    pop = null;
    items = [];
    index = 0;
    if (active) {
      active.setAttribute('aria-expanded', 'false');
      active.removeAttribute('aria-activedescendant');
    }
  }
  function close() {
    clearTimeout(timer);
    seq++;
    hide();
  }

  function place() {
    if (!pop || !active) return;
    const r = active.getBoundingClientRect();
    const width = Math.min(Math.max(r.width, 240), 360);
    pop.style.width = width + 'px';
    pop.style.left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8)) + 'px';
    const below = window.innerHeight - r.bottom;
    if (below < 230 && r.top > 230) {
      pop.style.top = '';
      pop.style.bottom = window.innerHeight - r.top + 4 + 'px'; // altta yer yoksa kutunun ÜSTÜNDE açılır
    } else {
      pop.style.bottom = '';
      pop.style.top = r.bottom + 4 + 'px';
    }
  }

  function render() {
    if (!pop) {
      pop = el('div', 'mention-pop');
      pop.id = 'mention-pop';
      pop.setAttribute('role', 'listbox');
      pop.setAttribute('aria-label', 'Öneriler');
      document.body.appendChild(pop);
    }
    pop.textContent = '';
    items.forEach((it, i) => {
      const row = el('div', 'mention-item' + (i === index ? ' active' : ''));
      row.id = 'mention-opt-' + i;
      row.dataset.i = String(i);
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', i === index ? 'true' : 'false');
      if (it.kind === 'user') {
        let av;
        if (it.avatarUrl) {
          av = el('img', 'mention-avatar');
          av.src = it.avatarUrl;
          av.alt = '';
        } else {
          av = el('span', 'mention-avatar fallback', it.value.charAt(0).toUpperCase());
        }
        row.append(av, el('span', 'mention-name', '@' + it.value), el('small', 'mention-count', it.count + ' anı'));
      } else if (it.kind === 'emoji') {
        const im = el('img', 'custom-emoji mention-emoji-img');
        im.src = it.imageUrl;
        im.alt = ':' + it.value + ':';
        row.append(im, el('span', 'mention-name', ':' + it.value + ':'), el('small', 'mention-count', 'emoji'));
      } else {
        row.append(el('span', 'mention-name', '#' + it.value), el('small', 'mention-count', it.count + ' anı'));
      }
      pop.appendChild(row);
    });
    active.setAttribute('aria-autocomplete', 'list');
    active.setAttribute('aria-controls', 'mention-pop');
    active.setAttribute('aria-expanded', 'true');
    active.setAttribute('aria-activedescendant', 'mention-opt-' + index);
    place();
  }

  function setIndex(i) {
    index = (i + items.length) % items.length;
    pop.querySelectorAll('.mention-item').forEach((row, n) => {
      row.classList.toggle('active', n === index);
      row.setAttribute('aria-selected', n === index ? 'true' : 'false');
    });
    active.setAttribute('aria-activedescendant', 'mention-opt-' + index);
    const cur = pop.children[index];
    if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'nearest' });
  }

  function select(i) {
    const it = items[i];
    const ta = active;
    if (!it || !ta) return;
    const t = tokenAt(ta);
    if (!t) return hide();
    const before = ta.value.slice(0, t.start);
    const after = ta.value.slice(ta.selectionStart);
    const bodyToken = it.kind === 'emoji' ? ':' + it.value + ':' : (it.kind === 'user' ? '@' : '#') + it.value;
    let ins = bodyToken + (after.startsWith(' ') ? '' : ' ');
    let next = before + ins + after;
    if (ta.maxLength > 0 && next.length > ta.maxLength) {
      ins = ins.trimEnd(); // sınır doluysa sondaki boşluktan vazgeç
      next = before + ins + after;
      if (next.length > ta.maxLength) return close(); // yine sığmıyorsa dokunma
    }
    ta.value = next;
    const caret = before.length + ins.length + (after.startsWith(' ') && ins === ins.trimEnd() ? 1 : 0);
    ta.setSelectionRange(caret, caret);
    close();
    skipNext = true; // sayaçlar güncellensin ama öneri yeniden açılmasın
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    ta.focus();
  }

  async function fetchSuggestions(type, q) {
    if (type === ':') {
      const hitAll = cache.get('::all');
      let all = hitAll && Date.now() - hitAll.at < CACHE_MS ? hitAll.list : null;
      if (!all) {
        const res = await fetch('/api/emojis');
        if (!res.ok) return null;
        const d = await res.json();
        all = (d.emojis || []).map((e) => ({ kind: 'emoji', value: e.shortcode, imageUrl: e.imageUrl }));
        cache.set('::all', { at: Date.now(), list: all });
      }
      const ql = String(q || '').toLowerCase();
      return all.filter((e) => !ql || e.value.includes(ql)).slice(0, 8);
    }
    const key = type + ':' + q;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.list;
    const res = await fetch('/api/suggest/' + (type === '@' ? 'users' : 'tags') + '?q=' + encodeURIComponent(q));
    if (res.status === 401) {
      disabled = true;
      return null;
    }
    if (!res.ok) return null;
    const d = await res.json();
    const list =
      type === '@'
        ? (d.users || []).map((u) => ({ kind: 'user', value: u.username, avatarUrl: u.avatarUrl || null, count: u.count }))
        : (d.tags || []).map((t) => ({ kind: 'tag', value: t.tag, count: t.count }));
    cache.set(key, { at: Date.now(), list });
    return list;
  }

  function refresh(ta) {
    const t = tokenAt(ta);
    if (!t || disabled) return close();
    active = ta;
    clearTimeout(timer);
    const mySeq = ++seq;
    timer = setTimeout(async () => {
      let list = null;
      try {
        list = await fetchSuggestions(t.type, t.query);
      } catch (e) {}
      if (mySeq !== seq || active !== ta) return; // daha yeni bir yazım var: eski yanıt yok sayılır
      const cur = tokenAt(ta);
      if (!cur || cur.type !== t.type || cur.query !== t.query) return;
      if (!list || list.length === 0) return hide();
      items = list;
      index = 0;
      render();
    }, DEBOUNCE_MS);
  }

  document.addEventListener('input', (e) => {
    const ta = e.target;
    if (!ta || !ta.matches || !ta.matches(SELECTOR) || e.isComposing) return;
    if (skipNext) {
      skipNext = false;
      return;
    }
    refresh(ta);
  });

  // Yön / Enter / Tab / Esc: yakalama aşamasında, öneri açıkken diğer işleyicilerden ÖNCE
  document.addEventListener(
    'keydown',
    (e) => {
      if (!pop || e.target !== active || items.length === 0) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        setIndex(index + (e.key === 'ArrowDown' ? 1 : -1));
      } else if (e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey)) {
        e.preventDefault();
        e.stopPropagation();
        select(index);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation(); // düzenleme kutusunun kendi Esc (vazgeç) işleyicisi tetiklenmesin
        close();
      }
    },
    true
  );

  // İmleç başka yere taşınınca / kutudan çıkılınca kapat
  document.addEventListener('keyup', (e) => {
    const ta = e.target;
    if (!pop || ta !== active) return;
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) refresh(ta);
  });
  document.addEventListener('click', (e) => {
    if (!pop) return;
    if (e.target === active) refresh(active);
    else if (!pop.contains(e.target)) close();
  });
  document.addEventListener('focusout', (e) => e.target === active && close());
  window.addEventListener('resize', place);
  window.addEventListener('scroll', place, true);
  // Fare ile seçim: mousedown (odak kaybolmasın diye engellenir) ve dokunma
  document.addEventListener('mousedown', (e) => {
    const row = e.target.closest && e.target.closest('.mention-item');
    if (!row || !pop || !pop.contains(row)) return;
    e.preventDefault();
    select(Number(row.dataset.i));
  });

  window.CroshyMention = { close, tokenAt };
})();
