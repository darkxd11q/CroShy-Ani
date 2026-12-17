// Bağlantılar açılır menüsü: masaüstünde fare üzerine gelince tıklamadan açılır ve
// bağlantılar doğrudan seçilebilir; dokunmatik/klavyede tıklama ile açılıp kapanır.
document.querySelectorAll('.social-dropdown').forEach((dropdown) => {
  const trigger = dropdown.querySelector('.social-trigger');
  if (!trigger) return;

  let closeTimer = null;
  let pinnedOpen = false;

  const setOpen = (open) => {
    dropdown.classList.toggle('open', open);
    trigger.setAttribute('aria-expanded', String(open));
    if (!open) pinnedOpen = false;
  };

  const closeOthers = () => {
    document.querySelectorAll('.social-dropdown.open').forEach((d) => {
      if (d !== dropdown) {
        d.classList.remove('open');
        d.querySelector('.social-trigger')?.setAttribute('aria-expanded', 'false');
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
});

// Dışarı tıklayınca tüm açık menüleri kapat
document.addEventListener('click', (e) => {
  document.querySelectorAll('.social-dropdown.open').forEach((dropdown) => {
    if (!dropdown.contains(e.target)) {
      dropdown.classList.remove('open');
      dropdown.querySelector('.social-trigger')?.setAttribute('aria-expanded', 'false');
    }
  });
});

// Esc ile kapat
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    document.querySelectorAll('.social-dropdown.open').forEach((dropdown) => {
      dropdown.classList.remove('open');
      dropdown.querySelector('.social-trigger')?.setAttribute('aria-expanded', 'false');
    });
  }
});
