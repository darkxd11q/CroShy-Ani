// Hızlı Erişim Komut Paleti (Ctrl+K / Cmd+K) — tüm kamusal sayfalarda.
(function () {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const SKIP_PATH = /^\/(?:admin|login|register|forgot|reset)(?:\/|$)/i;
  if (SKIP_PATH.test(location.pathname)) return;

  const COMMANDS = [
    { icon: 'home', label: 'Ana Sayfa', hint: 'Akışa git', href: '/', kw: 'home ana akis feed' },
    { icon: 'plus', label: 'Anı Ekle', hint: 'Fotoğraf veya video paylaş', href: '/upload', kw: 'upload yukle paylas yeni' },
    { icon: 'search', label: 'Detaylı Ara', hint: 'Arama sayfasını aç', href: '/search', kw: 'search ara bul etiket' },
    { icon: 'trophy', label: 'Liderlik Tablosu', hint: 'En aktif & en beğenilenler', href: '/liderler', kw: 'leaderboard lider siralama' },
    { icon: 'shuffle', label: 'Rastgele Anı', hint: 'Sürpriz bir anıya git', href: '/random', kw: 'random rastgele surpriz' },
    { icon: 'user', label: 'Profilim', hint: 'Anıların, taslakların ve Profil Stüdyosu', href: '/profile', kw: 'profile profil ayar taslak studio' },
    { icon: 'bookmark', label: 'Kaydettiklerim', hint: 'Koleksiyon listelerin', href: '/koleksiyonlar', kw: 'save kaydet koleksiyon liste' },
    { icon: 'gift', label: 'Yıl Özetim', hint: 'Kişisel özet kartın', href: '/yilim', kw: 'wrapped yil ozet' },
    { icon: 'megaphone', label: 'Neler Yeni?', hint: 'Son güncelleme notlarını aç', action: 'whatsnew', kw: 'release changelog guncelleme yenilik' },
  ];
  const makeIco = (name, size) => {
    const sp = document.createElement('span');
    sp.className = 'cmd-item-ico';
    if (window.CroshyIcons) sp.innerHTML = window.CroshyIcons.svg(name, size || 15);
    else sp.textContent = '•';
    return sp;
  };

  let overlay = null;
  let activeIdx = 0;
  let debounceTimer = null;
  let reqSeq = 0;
  let remote = { users: [], tags: [], items: [] };
  let lastFocus = null;

  const safeUrl = (u) => typeof u === 'string' && /^(?:https?:\/\/|\/)/.test(u);
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const fold = (s) =>
    String(s || '')
      .toLocaleLowerCase('tr')
      .replace(/ı/g, 'i');

  function getOptions() {
    return overlay ? Array.from(overlay.querySelectorAll('.cmd-item')) : [];
  }

  function setActive(idx) {
    const opts = getOptions();
    if (!opts.length) { activeIdx = -1; return; }
    activeIdx = (idx + opts.length) % opts.length;
    opts.forEach((node, i) => {
      const on = i === activeIdx;
      node.classList.toggle('is-active', on);
      node.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    if (opts[activeIdx] && typeof opts[activeIdx].scrollIntoView === 'function') {
      opts[activeIdx].scrollIntoView({ block: 'nearest' });
    }
  }

  function close() {
    if (!overlay) return;
    clearTimeout(debounceTimer);
    reqSeq++;
    overlay.remove();
    overlay = null;
    document.removeEventListener('keydown', onModalKey);
    if (lastFocus && typeof lastFocus.focus === 'function') {
      try { lastFocus.focus(); } catch {}
    }
  }

  function runCommand(cmd) {
    close();
    if (cmd.action === 'whatsnew') {
      fetch('/api/whats-new?force=1')
        .then((r) => r.json())
        .then((d) => d && d.release && window.CroshyWhatsNew && window.CroshyWhatsNew.show(d.release))
        .catch(() => {});
      return;
    }
    if (cmd.href) location.href = cmd.href;
  }

  function paintList(q) {
    if (!overlay) return;
    const list = overlay.querySelector('.cmd-palette-list');
    list.textContent = '';
    const fq = fold(q.trim());

    const matchedCmds = fq
      ? COMMANDS.filter((c) => fold(c.label + ' ' + c.hint + ' ' + c.kw).includes(fq))
      : COMMANDS;

    if (matchedCmds.length > 0) {
      const h = el('div', 'cmd-group-title', 'Hızlı Komutlar');
      list.appendChild(h);
      matchedCmds.forEach((c) => {
        const b = el('button', 'cmd-item');
        b.type = 'button';
        b.setAttribute('role', 'option');
        b.append(makeIco(c.icon, 15));
        const txt = el('span', 'cmd-item-text');
        txt.append(el('strong', null, c.label), el('small', null, c.hint));
        b.appendChild(txt);
        b.addEventListener('click', () => runCommand(c));
        list.appendChild(b);
      });
    }

    if (fq.length >= 1) {
      if (remote.users.length > 0) {
        list.appendChild(el('div', 'cmd-group-title', 'Kullanıcılar'));
        remote.users.slice(0, 4).forEach((u) => {
          const a = el('a', 'cmd-item');
          a.href = '/u/' + encodeURIComponent(u.username);
          a.setAttribute('role', 'option');
          a.append(el('span', 'cmd-item-ico', '@'));
          const txt = el('span', 'cmd-item-text');
          txt.append(el('strong', null, '@' + u.username), el('small', null, (u.count || 0) + ' anı'));
          a.appendChild(txt);
          list.appendChild(a);
        });
      }
      if (remote.tags.length > 0) {
        list.appendChild(el('div', 'cmd-group-title', 'Etiketler'));
        remote.tags.slice(0, 4).forEach((t) => {
          const a = el('a', 'cmd-item');
          a.href = '/search?q=' + encodeURIComponent('#' + t.tag);
          a.setAttribute('role', 'option');
          a.append(el('span', 'cmd-item-ico', '#'));
          const txt = el('span', 'cmd-item-text');
          txt.append(el('strong', null, '#' + t.tag), el('small', null, (t.count || 0) + ' anı'));
          a.appendChild(txt);
          list.appendChild(a);
        });
      }
      if (remote.items.length > 0) {
        list.appendChild(el('div', 'cmd-group-title', 'Anılar'));
        remote.items.slice(0, 4).forEach((it) => {
          const a = el('a', 'cmd-item');
          a.href = '/m/' + encodeURIComponent(it.id);
          a.setAttribute('role', 'option');
          if (safeUrl(it.thumbUrl)) {
            const img = el('img', 'cmd-thumb');
            img.src = it.thumbUrl;
            img.alt = '';
            a.appendChild(img);
          } else {
            a.append(makeIco(it.type === 'video' ? 'video' : 'image', 15));
          }
          const txt = el('span', 'cmd-item-text');
          txt.append(el('strong', null, it.caption || '@' + (it.uploaderName || 'Anı')), el('small', null, '@' + (it.uploaderName || '') + ' · ❤️ ' + (it.likes || 0)));
          a.appendChild(txt);
          list.appendChild(a);
        });
      }
      const searchAll = el('a', 'cmd-item');
      searchAll.href = '/search?q=' + encodeURIComponent(q.trim());
      searchAll.setAttribute('role', 'option');
      searchAll.append(makeIco('search', 15));
      const txt = el('span', 'cmd-item-text');
      txt.append(el('strong', null, '“' + q.trim() + '” için tüm sonuçları ara'));
      searchAll.appendChild(txt);
      list.appendChild(searchAll);
    }

    if (getOptions().length === 0) {
      list.appendChild(el('div', 'cmd-empty', 'Sonuç bulunamadı.'));
    }
    setActive(0);
  }

  function onModalKey(e) {
    if (!overlay) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive(activeIdx + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive(activeIdx - 1);
    } else if (e.key === 'Enter') {
      const opts = getOptions();
      const target = opts[activeIdx];
      if (target) {
        e.preventDefault();
        if (target.tagName === 'A' && target.href) location.href = target.href;
        else target.click();
      }
    }
  }

  function open() {
    if (overlay) {
      const inp = overlay.querySelector('.cmd-palette-input');
      if (inp) inp.focus();
      return;
    }
    lastFocus = document.activeElement;
    remote = { users: [], tags: [], items: [] };

    overlay = el('div', 'cmd-palette-overlay');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Hızlı erişim komut paleti');

    const card = el('div', 'cmd-palette-card');
    const head = el('div', 'cmd-palette-head');
    const ico = el('span', 'cmd-head-ico', '⌘');
    const input = document.createElement('input');
    input.type = 'search';
    input.className = 'cmd-palette-input';
    input.placeholder = 'Sayfa, kişi, #etiket veya anı ara…';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.maxLength = 60;
    const escHint = el('kbd', 'cmd-kbd', 'Esc');
    head.append(ico, input, escHint);

    const list = el('div', 'cmd-palette-list');
    list.setAttribute('role', 'listbox');

    const foot = el('div', 'cmd-palette-foot');
    foot.append(el('span', null, '↑↓ Seç'), el('span', null, 'Enter Aç'), el('span', null, 'Esc Kapat'));

    card.append(head, list, foot);
    overlay.appendChild(card);
    document.body.appendChild(overlay);

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) close();
    });
    document.addEventListener('keydown', onModalKey);

    input.addEventListener('input', () => {
      const q = input.value.trim();
      clearTimeout(debounceTimer);
      paintList(q);
      const cleaned = q.replace(/[#@]/g, '').trim();
      if (cleaned.length < 1 || (cleaned.length < 2 && !q.startsWith('@') && !q.startsWith('#'))) {
        remote = { users: [], tags: [], items: [] };
        paintList(q);
        return;
      }
      const mySeq = ++reqSeq;
      debounceTimer = setTimeout(async () => {
        try {
          const res = await fetch('/api/search/instant?q=' + encodeURIComponent(q), { credentials: 'same-origin' });
          if (!res.ok || mySeq !== reqSeq || !overlay) return;
          const d = await res.json();
          if (mySeq !== reqSeq || !overlay) return;
          remote = {
            users: Array.isArray(d.users) ? d.users : [],
            tags: Array.isArray(d.tags) ? d.tags : [],
            items: Array.isArray(d.items) ? d.items : [],
          };
          paintList(q);
        } catch {}
      }, 220);
    });

    paintList('');
    input.focus();
  }

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && String(e.key).toLowerCase() === 'k') {
      e.preventDefault();
      if (overlay) close();
      else open();
    }
  });

  window.CroshyPalette = { open, close };
})();
