// Passkey (WebAuthn: Face ID / Touch ID / Windows Hello) istemci yardımcısı.
(function () {
  if (window.__croshyPasskeyReady) return;
  window.__croshyPasskeyReady = true;

  const toast = (msg, type) => {
    if (window.showToast) window.showToast(msg, type || 'info');
  };

  function b64urlToBuf(str) {
    const pad = '='.repeat((4 - (str.length % 4)) % 4);
    const b64 = (str + pad).replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr.buffer;
  }

  function bufToB64url(buf) {
    const arr = new Uint8Array(buf);
    let bin = '';
    for (let i = 0; i < arr.length; i++) bin += String.fromCharCode(arr[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function supported() {
    return !!(window.PublicKeyCredential && navigator.credentials && typeof navigator.credentials.get === 'function');
  }

  // ---------- 1) Giriş akışı (login.ejs + giriş modalı) ----------
  async function loginWithPasskey(btn) {
    if (!supported()) {
      toast('Bu tarayıcı Passkey girişini desteklemiyor.', 'err');
      return;
    }
    const form = btn.closest('form');
    const unameInput = form && form.querySelector('input[name="username"]');
    const remInput = form && form.querySelector('input[name="remember"]');
    const nextInput = form && form.querySelector('input[name="next"]');
    const username = unameInput ? unameInput.value.trim() : '';
    const remember = !!(remInput && remInput.checked);
    const next = nextInput ? nextInput.value.trim() : '';

    const prevText = btn.innerHTML;
    btn.disabled = true;
    btn.textContent = 'Passkey bekleniyor…';
    try {
      const optRes = await fetch('/api/auth/passkey/login/options', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username }),
      });
      const optData = await optRes.json().catch(() => ({}));
      if (!optRes.ok) throw new Error(optData.error || 'Passkey seçenekleri alınamadı.');

      const pub = optData.options;
      const publicKey = {
        challenge: b64urlToBuf(pub.challenge),
        timeout: pub.timeout || 60000,
        rpId: pub.rpId,
        userVerification: pub.userVerification || 'preferred',
      };
      if (Array.isArray(pub.allowCredentials) && pub.allowCredentials.length > 0) {
        publicKey.allowCredentials = pub.allowCredentials.map((c) => ({
          id: b64urlToBuf(c.id),
          type: c.type || 'public-key',
          transports: c.transports,
        }));
      }

      const cred = await navigator.credentials.get({ publicKey });
      if (!cred) throw new Error('Passkey seçilmedi.');

      const payload = {
        challengeId: optData.challengeId,
        remember,
        next,
        response: {
          id: cred.id,
          rawId: bufToB64url(cred.rawId),
          type: cred.type,
          response: {
            authenticatorData: bufToB64url(cred.response.authenticatorData),
            clientDataJSON: bufToB64url(cred.response.clientDataJSON),
            signature: bufToB64url(cred.response.signature),
            userHandle: cred.response.userHandle ? bufToB64url(cred.response.userHandle) : null,
          },
          clientExtensionResults: cred.getClientExtensionResults ? cred.getClientExtensionResults() : {},
        },
      };

      const verRes = await fetch('/api/auth/passkey/login/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const verData = await verRes.json().catch(() => ({}));
      if (!verRes.ok) throw new Error(verData.error || 'Passkey ile giriş başarısız.');

      toast('Passkey ile giriş yapıldı.', 'ok');
      location.href = verData.redirect || next || '/';
    } catch (err) {
      if (err && err.name === 'NotAllowedError') {
        toast('Passkey işlemi iptal edildi.', 'info');
      } else {
        toast((err && err.message) || 'Passkey ile giriş yapılamadı.', 'err');
      }
      btn.disabled = false;
      btn.innerHTML = prevText;
    }
  }

  document.addEventListener('click', (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('[data-passkey-login]') : null;
    if (!btn) return;
    e.preventDefault();
    loginWithPasskey(btn);
  });

  // ---------- 2) Profil Passkey Yönetimi ----------
  const listEl = document.getElementById('passkeysList');
  const addBtn = document.getElementById('addPasskeyBtn');
  const devInput = document.getElementById('passkeyDeviceName');

  async function loadPasskeys() {
    if (!listEl) return;
    try {
      const res = await fetch('/api/passkeys', { credentials: 'same-origin' });
      if (!res.ok) {
        listEl.innerHTML = '<p class="profile-section-sub">Passkey listesi yüklenemedi.</p>';
        return;
      }
      const d = await res.json();
      const rows = Array.isArray(d.passkeys) ? d.passkeys : [];
      listEl.textContent = '';
      if (rows.length === 0) {
        listEl.innerHTML = '<p class="profile-section-sub">Henüz kayıtlı passkey yok. Face ID, Touch ID veya Windows Hello ekleyebilirsin.</p>';
        return;
      }
      rows.forEach((p) => {
        const row = document.createElement('div');
        row.className = 'session-row passkey-row';
        const main = document.createElement('div');
        main.className = 'session-main';
        const title = document.createElement('strong');
        title.textContent = p.deviceName || 'Cihaz';
        const sub = document.createElement('small');
        const created = p.createdAt ? new Date(p.createdAt).toLocaleDateString('tr-TR') : '';
        const used = p.lastUsedAt ? ' · Son kullanım: ' + new Date(p.lastUsedAt).toLocaleDateString('tr-TR') : '';
        sub.textContent = 'Eklendi: ' + created + used;
        main.append(title, sub);

        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'btn danger small';
        del.textContent = 'Sil';
        del.addEventListener('click', async () => {
          if (!confirm(`"${p.deviceName || 'Bu passkey'}" silinsin mi?`)) return;
          try {
            const r = await fetch('/api/passkeys/' + encodeURIComponent(p.id), { method: 'DELETE', credentials: 'same-origin' });
            const rd = await r.json().catch(() => ({}));
            if (!r.ok) throw new Error(rd.error || 'Silinemedi.');
            toast('Passkey silindi.', 'ok');
            loadPasskeys();
          } catch (err) {
            toast(err.message || 'Passkey silinemedi.', 'err');
          }
        });

        row.append(main, del);
        listEl.appendChild(row);
      });
    } catch {
      listEl.innerHTML = '<p class="profile-section-sub">Passkey listesi yüklenemedi.</p>';
    }
  }

  if (addBtn) {
    if (!supported()) {
      addBtn.disabled = true;
      addBtn.title = 'Bu tarayıcı WebAuthn/Passkey desteklemiyor';
    }
    addBtn.addEventListener('click', async () => {
      if (!supported()) return toast('Bu tarayıcı Passkey desteklemiyor.', 'err');
      const prevHtml = addBtn.innerHTML;
      addBtn.disabled = true;
      addBtn.textContent = 'Cihaz onayı bekleniyor…';
      try {
        const optRes = await fetch('/api/passkeys/register/options', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: '{}',
        });
        const optData = await optRes.json().catch(() => ({}));
        if (!optRes.ok) throw new Error(optData.error || 'Passkey kaydı başlatılamadı.');

        const pub = optData.options;
        const publicKey = {
          challenge: b64urlToBuf(pub.challenge),
          rp: pub.rp,
          user: {
            id: b64urlToBuf(pub.user.id),
            name: pub.user.name,
            displayName: pub.user.displayName,
          },
          pubKeyCredParams: pub.pubKeyCredParams,
          timeout: pub.timeout || 60000,
          attestation: pub.attestation || 'none',
          authenticatorSelection: pub.authenticatorSelection,
          excludeCredentials: (pub.excludeCredentials || []).map((c) => ({
            id: b64urlToBuf(c.id),
            type: c.type || 'public-key',
            transports: c.transports,
          })),
        };

        const cred = await navigator.credentials.create({ publicKey });
        if (!cred) throw new Error('Passkey oluşturulamadı.');

        const transports = cred.response.getTransports ? cred.response.getTransports() : [];
        const deviceName = devInput ? devInput.value.trim() : '';
        const verRes = await fetch('/api/passkeys/register/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({
            challengeId: optData.challengeId,
            deviceName,
            response: {
              id: cred.id,
              rawId: bufToB64url(cred.rawId),
              type: cred.type,
              response: {
                attestationObject: bufToB64url(cred.response.attestationObject),
                clientDataJSON: bufToB64url(cred.response.clientDataJSON),
                transports,
              },
              clientExtensionResults: cred.getClientExtensionResults ? cred.getClientExtensionResults() : {},
            },
          }),
        });
        const verData = await verRes.json().catch(() => ({}));
        if (!verRes.ok) throw new Error(verData.error || 'Passkey kaydedilemedi.');

        if (devInput) devInput.value = '';
        toast('Passkey başarıyla eklendi.', 'ok');
        loadPasskeys();
      } catch (err) {
        if (err && err.name === 'NotAllowedError') {
          toast('Passkey ekleme iptal edildi.', 'info');
        } else if (err && err.name === 'InvalidStateError') {
          toast('Bu cihaz zaten kayıtlı.', 'info');
        } else {
          toast((err && err.message) || 'Passkey eklenemedi.', 'err');
        }
      } finally {
        addBtn.disabled = false;
        addBtn.innerHTML = prevHtml;
      }
    });
    loadPasskeys();
  }
})();
