// Anı Takvimi — Aylık Görsel Ajanda (/profile ve /u/:username için 7 sütunlu görsel takvim + gün detay modalı).
(function (root) {
  const TR_MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  const TR_DAYS = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
  const TR_OFFSET_MS = 3 * 60 * 60 * 1000;

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function trParts(ts) {
    const d = new Date(Number(ts || 0) + TR_OFFSET_MS);
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() + 1;
    const day = d.getUTCDate();
    const key = `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return { y, m, day, key };
  }

  function thumbFor(it) {
    if (!it) return '';
    const src = it.type === 'video' ? (it.thumbnailUrl || it.url) : it.url;
    const s = String(src || '');
    const m = '/upload/';
    const i = s.indexOf(m);
    if (it.type === 'video' && !it.thumbnailUrl && i >= 0 && /\/video\/upload\//.test(s)) {
      let rest = s.slice(i + m.length);
      let start = 0;
      const t = rest.match(/^so_(\d+),du_\d+\//);
      if (t) { start = Number(t[1]); rest = rest.slice(t[0].length); }
      return s.slice(0, i + m.length) + 'so_' + start + ',f_jpg,q_auto,w_320,c_limit/' + rest.replace(/\.[a-z0-9]+($|\?)/i, '.jpg$1');
    }
    if (i >= 0 && /\/image\/upload\//.test(s) && !/\.gif($|\?)/i.test(s)) {
      return s.slice(0, i + m.length) + 'f_auto,q_auto,w_320,c_limit/' + s.slice(i + m.length);
    }
    return s;
  }

  function groupByDateTR(items) {
    const map = new Map();
    for (const it of items || []) {
      if (!it || !it.createdAt) continue;
      const { key } = trParts(it.createdAt);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(it);
    }
    return map;
  }

  function openDayModal(dateLabel, dayItems) {
    const old = document.getElementById('calendarDayModal');
    if (old) old.remove();

    const ov = el('div', 'report-modal cal-day-modal');
    ov.id = 'calendarDayModal';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-modal', 'true');
    ov.setAttribute('aria-label', dateLabel + ' anıları');

    const card = el('div', 'report-card cal-day-card');
    const head = el('div', 'likers-head');
    head.style.padding = '0 0 10px';
    head.appendChild(el('h3', null, `${dateLabel} (${dayItems.length} anı)`));
    const closeBtn = el('button', 'likers-close', '✕');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Kapat');
    head.appendChild(closeBtn);

    const list = el('div', 'cal-day-list');
    dayItems.forEach((it) => {
      const a = el('a', 'cal-day-item' + (it.isSpoiler ? ' is-spoiler-card' : ''));
      a.href = '/m/' + encodeURIComponent(it.id);
      const tWrap = el('div', 'cal-day-item-thumb');
      const img = document.createElement('img');
      img.src = thumbFor(it);
      img.alt = it.caption || 'Anı';
      img.loading = 'lazy';
      const fx = Number.isFinite(Number(it.focalX)) ? it.focalX : 50;
      const fy = Number.isFinite(Number(it.focalY)) ? it.focalY : 50;
      img.style.objectPosition = `${fx}% ${fy}%`;
      tWrap.appendChild(img);
      if (it.isSpoiler) tWrap.appendChild(el('span', 'spoiler-mini-badge', 'Spoiler'));
      if (it.type === 'video') tWrap.appendChild(el('span', 'cal-day-vid-dot', '▶'));

      const meta = el('div', 'cal-day-item-meta');
      meta.appendChild(el('strong', null, it.caption ? (it.caption.length > 72 ? it.caption.slice(0, 72) + '…' : it.caption) : 'Anıyı görüntüle'));
      const subParts = [];
      if (it.likes != null) subParts.push(`${it.likes} beğeni`);
      if (it.status && it.status !== 'approved') subParts.push('Onay bekliyor');
      if (subParts.length) meta.appendChild(el('small', null, subParts.join(' · ')));

      a.append(tWrap, meta);
      list.appendChild(a);
    });

    card.append(head, list);
    ov.appendChild(card);
    document.body.appendChild(ov);

    const close = () => {
      document.removeEventListener('keydown', onKey);
      ov.remove();
    };
    const onKey = (e) => e.key === 'Escape' && close();
    document.addEventListener('keydown', onKey);
    closeBtn.addEventListener('click', close);
    ov.addEventListener('click', (e) => e.target === ov && close());
    closeBtn.focus();
  }

  function mount({ container, gridEl, toggleWrap, items, isOwn }) {
    if (!container || !toggleWrap) return null;
    const list = Array.isArray(items) ? items : [];
    const byDate = groupByDateTR(list);

    const nowParts = trParts(Date.now());
    let curYear = nowParts.y;
    let curMonth = nowParts.m;
    if (list.length > 0) {
      const latest = list.reduce((a, b) => ((b.createdAt || 0) > (a.createdAt || 0) ? b : a), list[0]);
      const lp = trParts(latest.createdAt);
      curYear = lp.y;
      curMonth = lp.m;
    }

    const yearsSet = new Set([nowParts.y, curYear]);
    list.forEach((it) => { if (it.createdAt) yearsSet.add(trParts(it.createdAt).y); });
    const years = [...yearsSet].sort((a, b) => b - a);

    function render() {
      container.textContent = '';

      const nav = el('div', 'cal-head');
      const prevBtn = el('button', 'btn ghost small cal-nav-btn', '← Önceki Ay');
      prevBtn.type = 'button';
      prevBtn.setAttribute('aria-label', 'Önceki ay');

      const pickers = el('div', 'cal-pickers');
      const monthSel = el('select', 'cal-select');
      monthSel.setAttribute('aria-label', 'Ay seç');
      TR_MONTHS.forEach((name, idx) => {
        const opt = document.createElement('option');
        opt.value = String(idx + 1);
        opt.textContent = name;
        if (idx + 1 === curMonth) opt.selected = true;
        monthSel.appendChild(opt);
      });
      const yearSel = el('select', 'cal-select');
      yearSel.setAttribute('aria-label', 'Yıl seç');
      years.forEach((y) => {
        const opt = document.createElement('option');
        opt.value = String(y);
        opt.textContent = String(y);
        if (y === curYear) opt.selected = true;
        yearSel.appendChild(opt);
      });
      pickers.append(monthSel, yearSel);

      const nextBtn = el('button', 'btn ghost small cal-nav-btn', 'Sonraki Ay →');
      nextBtn.type = 'button';
      nextBtn.setAttribute('aria-label', 'Sonraki ay');

      prevBtn.addEventListener('click', () => {
        curMonth -= 1;
        if (curMonth < 1) { curMonth = 12; curYear -= 1; if (!years.includes(curYear)) years.push(curYear); }
        render();
      });
      nextBtn.addEventListener('click', () => {
        curMonth += 1;
        if (curMonth > 12) { curMonth = 1; curYear += 1; if (!years.includes(curYear)) years.unshift(curYear); }
        render();
      });
      monthSel.addEventListener('change', () => { curMonth = Number(monthSel.value) || 1; render(); });
      yearSel.addEventListener('change', () => { curYear = Number(yearSel.value) || nowParts.y; render(); });

      nav.append(prevBtn, pickers, nextBtn);

      const weekdays = el('div', 'cal-weekdays');
      TR_DAYS.forEach((d) => weekdays.appendChild(el('span', 'cal-weekday', d)));

      const grid = el('div', 'cal-grid');
      const firstDayUtc = new Date(Date.UTC(curYear, curMonth - 1, 1));
      const startOffset = (firstDayUtc.getUTCDay() + 6) % 7; // Pazartesi = 0
      const daysInMonth = new Date(Date.UTC(curYear, curMonth, 0)).getUTCDate();
      let monthCount = 0;

      for (let i = 0; i < startOffset; i++) {
        grid.appendChild(el('div', 'cal-cell is-pad'));
      }

      for (let day = 1; day <= daysInMonth; day++) {
        const key = `${curYear}-${String(curMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const dayItems = byDate.get(key) || [];
        monthCount += dayItems.length;

        if (dayItems.length === 0) {
          const cell = el('div', 'cal-cell is-empty');
          cell.appendChild(el('span', 'cal-day-num', String(day)));
          grid.appendChild(cell);
        } else {
          const first = dayItems[0];
          const cell = el('button', 'cal-cell has-memories' + (first.isSpoiler ? ' is-spoiler-card' : ''));
          cell.type = 'button';
          cell.dataset.calDate = key;
          const dateLabel = `${day} ${TR_MONTHS[curMonth - 1]} ${curYear}`;
          cell.setAttribute('aria-label', `${dateLabel}: ${dayItems.length} anı`);

          const img = document.createElement('img');
          img.className = 'cal-cell-img';
          img.src = thumbFor(first);
          img.alt = '';
          img.loading = 'lazy';
          const fx = Number.isFinite(Number(first.focalX)) ? first.focalX : 50;
          const fy = Number.isFinite(Number(first.focalY)) ? first.focalY : 50;
          img.style.objectPosition = `${fx}% ${fy}%`;
          cell.appendChild(img);

          cell.appendChild(el('span', 'cal-day-num', String(day)));
          if (dayItems.length > 1) {
            cell.appendChild(el('span', 'cal-day-more', '+' + (dayItems.length - 1)));
          }
          if (first.isSpoiler) {
            cell.appendChild(el('span', 'cal-day-spoiler', 'Spoiler'));
          }

          cell.addEventListener('click', () => {
            if (dayItems.length === 1) {
              if (first.status === 'approved' || !isOwn) {
                location.assign('/m/' + encodeURIComponent(first.id));
              } else {
                openDayModal(dateLabel, dayItems);
              }
            } else {
              openDayModal(dateLabel, dayItems);
            }
          });
          grid.appendChild(cell);
        }
      }

      const summary = el('div', 'cal-summary', `${TR_MONTHS[curMonth - 1]} ${curYear} · ${monthCount} anı`);
      container.append(nav, summary, weekdays, grid);
    }

    function setMode(mode) {
      const isCal = mode === 'calendar';
      toggleWrap.querySelectorAll('[data-cal-mode]').forEach((b) => {
        const on = b.dataset.calMode === (isCal ? 'calendar' : 'grid');
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      if (gridEl) gridEl.hidden = isCal;
      container.hidden = !isCal;
      if (isCal) render();
    }

    toggleWrap.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-cal-mode]');
      if (btn) setMode(btn.dataset.calMode);
    });

    return { setMode, render, getState: () => ({ year: curYear, month: curMonth }) };
  }

  function autoMount() {
    const profToggle = document.getElementById('profileCalendarToggle');
    const profCal = document.getElementById('profileCalendarView');
    const profGrid = document.getElementById('profileMineGrid');
    if (profToggle && !profToggle.dataset.calMounted && profCal && Array.isArray(root.PROFILE_CALENDAR_ITEMS)) {
      profToggle.dataset.calMounted = '1';
      mount({ container: profCal, gridEl: profGrid, toggleWrap: profToggle, items: root.PROFILE_CALENDAR_ITEMS, isOwn: true });
    }

    const pubToggle = document.getElementById('publicCalendarToggle');
    const pubCal = document.getElementById('publicCalendarView');
    const pubGrid = document.getElementById('publicMineGrid');
    if (pubToggle && !pubToggle.dataset.calMounted && pubCal && Array.isArray(root.PROFILE_ITEMS)) {
      pubToggle.dataset.calMounted = '1';
      mount({ container: pubCal, gridEl: pubGrid, toggleWrap: pubToggle, items: root.PROFILE_ITEMS, isOwn: false });
    }
  }

  const api = { mount, groupByDateTR, TR_MONTHS, TR_DAYS, openDayModal };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    root.CroshyCalendar = api;
    autoMount();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', autoMount);
  }
})(typeof window !== 'undefined' ? window : globalThis);
