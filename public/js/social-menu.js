// Bağlantılar açılır menüsü: masaüstünde fare üzerine gelince tıklamadan açılır ve
// bağlantılar doğrudan seçilebilir; dokunmatik/klavyede tıklama ile açılıp kapanır.
// YouTube ve Instagram alt grupları tıklanınca açılır, menü kapanınca temizce sıfırlanır.
function resetSocialGroups(dropdown) {
  if (!dropdown) return;
  dropdown.querySelectorAll('.social-group').forEach((g) => {
    g.classList.remove('is-open');
    const toggle = g.querySelector('.social-group-toggle');
    if (toggle) toggle.setAttribute('aria-expanded', 'false');
    const sub = g.querySelector('.social-submenu');
    if (sub) sub.hidden = true;
  });
}

document.querySelectorAll('.social-dropdown').forEach((dropdown) => {
  const trigger = dropdown.querySelector('.social-trigger');
  if (!trigger) return;

  let closeTimer = null;
  let pinnedOpen = false;

  const setOpen = (open) => {
    dropdown.classList.toggle('open', open);
    trigger.setAttribute('aria-expanded', String(open));
    if (!open) {
      pinnedOpen = false;
      resetSocialGroups(dropdown);
    }
  };

  const closeOthers = () => {
    document.querySelectorAll('.social-dropdown.open').forEach((d) => {
      if (d !== dropdown) {
        d.classList.remove('open');
        d.querySelector('.social-trigger')?.setAttribute('aria-expanded', 'false');
        resetSocialGroups(d);
      }
    });
  };

  // Masaüstü fare: üstüne gelince anında aç, çıkınca kısa gecikmeyle kapat (aradaki hareketlerde kapanmaz)
  dropdown.addEventListener('pointerenter', (e) => {
    if (e.pointerType === 'touch') return;
    if (closeTimer) {
      clearTimeout(closeTimer);
      closeTimer = null;
    }
    closeOthers();
    setOpen(true);
  });

  dropdown.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'touch' || pinnedOpen) return;
    if (closeTimer) clearTimeout(closeTimer);
    closeTimer = setTimeout(() => {
      closeTimer = null;
      if (!pinnedOpen) setOpen(false);
    }, 220);
  });

  // Tıklama: dokunmatikte veya klavyede aç/kapat; fareyle zaten açılmışsa sabitle (ilk tıkta kapatma)
  trigger.addEventListener('click', (e) => {
    e.stopPropagation();
    const isOpen = dropdown.classList.contains('open');
    if (isOpen && !pinnedOpen && e.detail > 0) {
      pinnedOpen = true;
      return;
    }
    const willOpen = !isOpen;
    if (willOpen) closeOthers();
    pinnedOpen = willOpen;
    setOpen(willOpen);
  });

  // Alt gruplar (YouTube / Instagram): tıklanınca animasyonla aç/kapat, diğer grubu kapat
  dropdown.querySelectorAll('.social-group-toggle').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const group = btn.closest('.social-group');
      const sub = group && group.querySelector('.social-submenu');
      if (!group || !sub) return;
      const willOpen = !group.classList.contains('is-open');
      dropdown.querySelectorAll('.social-group').forEach((other) => {
        if (other !== group) {
          other.classList.remove('is-open');
          other.querySelector('.social-group-toggle')?.setAttribute('aria-expanded', 'false');
          const os = other.querySelector('.social-submenu');
          if (os) os.hidden = true;
        }
      });
      group.classList.toggle('is-open', willOpen);
      btn.setAttribute('aria-expanded', String(willOpen));
      sub.hidden = !willOpen;
      pinnedOpen = true;
    });
  });
});

// Dışarı tıklayınca tüm açık menüleri ve alt grupları kapat
document.addEventListener('click', (e) => {
  document.querySelectorAll('.social-dropdown.open').forEach((dropdown) => {
    if (!dropdown.contains(e.target)) {
      dropdown.classList.remove('open');
      dropdown.querySelector('.social-trigger')?.setAttribute('aria-expanded', 'false');
      resetSocialGroups(dropdown);
    }
  });
});

// Esc ile kapat
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    document.querySelectorAll('.social-dropdown.open').forEach((dropdown) => {
      dropdown.classList.remove('open');
      dropdown.querySelector('.social-trigger')?.setAttribute('aria-expanded', 'false');
      resetSocialGroups(dropdown);
    });
  }
});
