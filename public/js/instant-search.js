// Üst menüde 250ms debounce ile çalışan canlı anlık arama (en fazla 4 kişi, 4 #etiket, 4 anı)
(function () {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const SKIP_PATH = /^\/(?:admin|login|register|forgot|reset)(?:\/|$)/i;
  if (SKIP_PATH.test(location.pathname)) return;

  function init() {
    if (document.getElementById('instantSearch')) return;
    const header = document.querySelector('header.site');
    const nav = header && header.querySelector('nav.site-nav');
    if (!header || !nav) return;

    const wrap = document.createElement('div');
    wrap.className = 'instant-search';
    wrap.id = 'instantSearch';
    wrap.setAttribute('role', 'search');

    const form = document.createElement('form');
    form.className = 'instant-search-form';
    form.action = '/search';
    form.method = 'GET';

    const ico = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    ico.setAttribute('viewBox', '0 0 24 24');
    ico.setAttribute('width', '16');
    ico.setAttribute('height', '16');
    ico.setAttribute('fill', 'none');
    ico.setAttribute('stroke', 'currentColor');
    ico.setAttribute('stroke-width', '1.8');
    ico.setAttribute('aria-hidden', 'true');
    ico.classList.add('instant-search-ico');
    ico.innerHTML = '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5" stroke-linecap="round"/>';

    const input = document.createElement('input');
    input.type = 'search';
    input.id = 'instantSearchInput';
    input.name = 'q';
    input.className = 'instant-search-input';
    input.placeholder = 'Ara: kişi, #etiket, anı…';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.maxLength = 60;
    input.setAttribute('aria-label', 'Anı, kullanıcı veya etiket ara');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-expanded', 'false');
    input.setAttribute('aria-controls', 'instantSearchPop');

    const pop = document.createElement('div');
    pop.className = 'instant-search-pop';
    pop.id = 'instantSearchPop';
    pop.setAttribute('role', 'listbox');
    pop.hidden = true;

    const kbdHint = document.createElement('button');
    kbdHint.type = 'button';
    kbdHint.className = 'is-kbd-hint';
    kbdHint.title = 'Hızlı Komut Paleti (Ctrl+K)';
    kbdHint.setAttribute('aria-label', 'Komut paletini aç (Ctrl+K)');
    const kbdTag = document.createElement('kbd');
    kbdTag.textContent = 'Ctrl K';
    kbdHint.appendChild(kbdTag);
    kbdHint.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      closePop();
      if (window.CroshyPalette && window.CroshyPalette.open) window.CroshyPalette.open();
    });

    form.appendChild(ico);
    form.appendChild(input);
    form.appendChild(kbdHint);
    wrap.appendChild(form);
    wrap.appendChild(pop);
    const brand = header.querySelector('a.brand');
    if (brand) {
      let group = header.querySelector('.header-brand-search');
      if (!group) {
        group = document.createElement('div');
        group.className = 'header-brand-search';
        header.insertBefore(group, brand);
        group.appendChild(brand);
      }
      group.appendChild(wrap);
    } else {
      header.insertBefore(wrap, nav);
    }

    const RECENT_KEY = 'croshy_recent_searches';
    function getRecent() {
      try {
        const arr = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
        return Array.isArray(arr) ? arr.filter((x) => typeof x === 'string' && x.trim()).slice(0, 5) : [];
      } catch {
        return [];
      }
    }
    function saveRecent(arr) {
      try { localStorage.setItem(RECENT_KEY, JSON.stringify(arr.slice(0, 5))); } catch {}
    }
    function addRecent(q) {
      const clean = String(q || '').trim().slice(0, 60);
      if (!clean) return;
      const next = [clean, ...getRecent().filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(0, 5);
      saveRecent(next);
    }
    function removeRecent(q) {
      saveRecent(getRecent().filter((x) => x !== q));
    }
    function clearRecent() {
      saveRecent([]);
    }

    function renderRecent() {
      const list = getRecent();
      if (list.length === 0) {
        hasContent = false;
        closePop();
        return;
      }
      pop.innerHTML = '';
      activeIdx = -1;
      const g = document.createElement('div');
      g.className = 'is-group';
      const head = document.createElement('div');
      head.className = 'is-recent-head';
      const title = document.createElement('span');
      title.className = 'is-group-title';
      title.textContent = 'Son Aramalar';
      const clr = document.createElement('button');
      clr.type = 'button';
      clr.className = 'is-recent-clear';
      clr.textContent = 'Temizle';
      clr.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        clearRecent();
        renderRecent();
      });
      head.append(title, clr);
      g.appendChild(head);

      list.forEach((term) => {
        const row = document.createElement('div');
        row.className = 'is-recent-row';
        const a = document.createElement('a');
        a.className = 'is-item is-recent-link';
        a.setAttribute('role', 'option');
        a.href = '/search?q=' + encodeURIComponent(term);
        if (window.CroshyIcons) a.innerHTML = window.CroshyIcons.svg('clock', 13) + ' ';
        a.appendChild(document.createTextNode(term));
        a.addEventListener('click', () => addRecent(term));
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'is-recent-del';
        del.setAttribute('aria-label', term + ' aramasını kaldır');
        del.textContent = '✕';
        del.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          removeRecent(term);
          renderRecent();
        });
        row.append(a, del);
        g.appendChild(row);
      });
      pop.appendChild(g);
      hasContent = true;
      openPop();
    }

    let timer = null;
    let reqSeq = 0;
    let aborter = null;
    let activeIdx = -1;
    let lastQuery = '';
    let hasContent = false;

    const safeUrl = (u) => typeof u === 'string' && /^(?:https?:\/\/|\/)/.test(u);

    function getOptions() {
      return Array.from(pop.querySelectorAll('.is-item'));
    }

    function setActive(idx) {
      const opts = getOptions();
      opts.forEach((el, i) => {
        const on = i === idx;
        el.classList.toggle('is-active', on);
        el.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      activeIdx = idx;
      if (idx >= 0 && opts[idx] && typeof opts[idx].scrollIntoView === 'function') {
        opts[idx].scrollIntoView({ block: 'nearest' });
      }
    }

    function openPop() {
      if (!hasContent) return;
      pop.hidden = false;
      input.setAttribute('aria-expanded', 'true');
    }

    function closePop() {
      pop.hidden = true;
      input.setAttribute('aria-expanded', 'false');
      activeIdx = -1;
    }

    function makeGroup(title) {
      const g = document.createElement('div');
      g.className = 'is-group';
      const h = document.createElement('div');
      h.className = 'is-group-title';
      h.textContent = title;
      g.appendChild(h);
      return g;
    }

    function renderResults(q, data) {
      pop.innerHTML = '';
      activeIdx = -1;
      const users = Array.isArray(data && data.users) ? data.users.slice(0, 4) : [];
      const tags = Array.isArray(data && data.tags) ? data.tags.slice(0, 4) : [];
      const items = Array.isArray(data && data.items) ? data.items.slice(0, 4) : [];

      if (users.length > 0) {
        const g = makeGroup('Kullanıcılar');
        users.forEach((u) => {
          const a = document.createElement('a');
          a.className = 'is-item';
          a.setAttribute('role', 'option');
          a.href = '/u/' + encodeURIComponent(u.username);
          if (safeUrl(u.avatarUrl)) {
            const img = document.createElement('img');
            img.className = 'is-avatar';
            img.src = u.avatarUrl;
            img.alt = '';
            a.appendChild(img);
          } else {
            const fb = document.createElement('span');
            fb.className = 'is-avatar is-avatar-fb';
            fb.textContent = (u.username || '?').charAt(0).toUpperCase();
            a.appendChild(fb);
          }
          const txt = document.createElement('span');
          txt.className = 'is-text';
          const main = document.createElement('strong');
          main.textContent = '@' + u.username;
          const sub = document.createElement('small');
          sub.textContent = (u.count || 0) + ' anı';
          txt.appendChild(main);
          txt.appendChild(sub);
          a.appendChild(txt);
          g.appendChild(a);
        });
        pop.appendChild(g);
      }

      if (tags.length > 0) {
        const g = makeGroup('Etiketler');
        tags.forEach((t) => {
          const a = document.createElement('a');
          a.className = 'is-item';
          a.setAttribute('role', 'option');
          a.href = '/tag/' + encodeURIComponent(t.tag);
          const hash = document.createElement('span');
          hash.className = 'is-tag-ico';
          hash.textContent = '#';
          const txt = document.createElement('span');
          txt.className = 'is-text';
          const main = document.createElement('strong');
          main.textContent = '#' + t.tag;
          const sub = document.createElement('small');
          sub.textContent = (t.count || 0) + ' anı';
          txt.appendChild(main);
          txt.appendChild(sub);
          a.appendChild(hash);
          a.appendChild(txt);
          g.appendChild(a);
        });
        pop.appendChild(g);
      }

      if (items.length > 0) {
        const g = makeGroup('Anılar');
        items.forEach((it) => {
          const a = document.createElement('a');
          a.className = 'is-item';
          a.setAttribute('role', 'option');
          a.href = '/m/' + encodeURIComponent(it.id);
          const thumbWrap = document.createElement('span');
          thumbWrap.className = 'is-thumb-wrap';
          if (safeUrl(it.thumbUrl)) {
            const img = document.createElement('img');
            img.className = 'is-thumb';
            img.src = it.thumbUrl;
            img.alt = '';
            img.loading = 'lazy';
            thumbWrap.appendChild(img);
          } else {
            const fb = document.createElement('span');
            fb.className = 'is-thumb is-thumb-fb';
            if (window.CroshyIcons) fb.innerHTML = window.CroshyIcons.svg(it.type === 'video' ? 'video' : 'image', 15);
            else fb.textContent = it.type === 'video' ? '▶' : '•';
            thumbWrap.appendChild(fb);
          }
          if (it.type === 'video') {
            const play = document.createElement('span');
            play.className = 'is-thumb-play';
            play.textContent = '▶';
            thumbWrap.appendChild(play);
          }
          a.appendChild(thumbWrap);

          const txt = document.createElement('span');
          txt.className = 'is-text';
          const main = document.createElement('strong');
          main.textContent = it.caption || ('@' + (it.uploaderName || 'Anı'));
          const sub = document.createElement('small');
          sub.textContent = '@' + (it.uploaderName || '') + ' · ❤️ ' + (it.likes || 0);
          txt.appendChild(main);
          txt.appendChild(sub);
          a.appendChild(txt);
          g.appendChild(a);
        });
        pop.appendChild(g);
      }

      if (users.length === 0 && tags.length === 0 && items.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'is-empty';
        empty.textContent = '“' + q + '” için sonuç bulunamadı.';
        pop.appendChild(empty);
      }

      const all = document.createElement('a');
      all.className = 'is-item is-all-link';
      all.setAttribute('role', 'option');
      all.href = '/search?q=' + encodeURIComponent(q);
      all.textContent = '“' + q + '” için tüm sonuçları gör →';
      all.addEventListener('click', () => addRecent(q));
      pop.appendChild(all);

      hasContent = true;
      openPop();
    }

    async function runSearch(q) {
      const seq = ++reqSeq;
      if (aborter) {
        try { aborter.abort(); } catch {}
      }
      aborter = typeof AbortController !== 'undefined' ? new AbortController() : null;
      try {
        const res = await fetch('/api/search/instant?q=' + encodeURIComponent(q), {
          signal: aborter ? aborter.signal : undefined,
          credentials: 'same-origin',
        });
        if (!res.ok || seq !== reqSeq) return;
        const data = await res.json();
        if (seq !== reqSeq) return;
        renderResults(q, data);
      } catch (e) {
        if (e && e.name === 'AbortError') return;
      }
    }

    input.addEventListener('input', () => {
      const q = input.value.trim();
      if (timer) clearTimeout(timer);
      const cleaned = q.replace(/[#@]/g, '').trim();
      if (cleaned.length < 1 || (cleaned.length < 2 && !q.startsWith('@') && !q.startsWith('#'))) {
        lastQuery = '';
        if (!q) renderRecent();
        else {
          hasContent = false;
          closePop();
        }
        return;
      }
      lastQuery = q;
      timer = setTimeout(() => {
        if (input.value.trim() === q) runSearch(q);
      }, 250);
    });

    input.addEventListener('focus', () => {
      const q = input.value.trim();
      if (!q) renderRecent();
      else if (hasContent && q === lastQuery) openPop();
    });

    input.addEventListener('keydown', (e) => {
      const opts = getOptions();
      if (e.key === 'ArrowDown') {
        if (pop.hidden && hasContent) openPop();
        if (opts.length > 0) {
          e.preventDefault();
          setActive((activeIdx + 1) % opts.length);
        }
      } else if (e.key === 'ArrowUp') {
        if (opts.length > 0 && !pop.hidden) {
          e.preventDefault();
          setActive(activeIdx <= 0 ? opts.length - 1 : activeIdx - 1);
        }
      } else if (e.key === 'Escape') {
        if (!pop.hidden) {
          e.preventDefault();
          closePop();
        }
      } else if (e.key === 'Enter') {
        if (!pop.hidden && activeIdx >= 0 && opts[activeIdx]) {
          e.preventDefault();
          if (input.value.trim()) addRecent(input.value.trim());
          location.href = opts[activeIdx].href;
        } else {
          const q = input.value.trim();
          e.preventDefault();
          if (q) {
            addRecent(q);
            location.href = '/search?q=' + encodeURIComponent(q);
          } else {
            location.href = '/search';
          }
        }
      }
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const q = input.value.trim();
      if (q) {
        addRecent(q);
        location.href = '/search?q=' + encodeURIComponent(q);
      } else {
        location.href = '/search';
      }
    });

    document.addEventListener('click', (e) => {
      if (!wrap.contains(e.target)) closePop();
    });

    // Global '/' kısayolu: sayfayı terk etmeden doğrudan üst arama kutusuna odaklan
    document.addEventListener('keydown', (e) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.querySelector('.memory-page')) return; // /m/:id kendi işleyicisinde odaklanır
      const tag = (document.activeElement && document.activeElement.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (document.activeElement && document.activeElement.isContentEditable)) return;
      if (document.querySelector('#authModal, .wn-overlay, .story-modal, .lightbox-overlay.open, .cmd-palette-overlay')) return;
      e.preventDefault();
      input.focus();
      input.select();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
