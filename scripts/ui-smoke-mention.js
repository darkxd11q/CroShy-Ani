// @kullanıcı / #etiket otomatik tamamlama ve beğenenler penceresi için jsdom testi. Çalıştır: npm run test:ui
const { JSDOM } = require('jsdom');
const ejs = require('ejs');
const fs = require('fs');
const path = require('path');
const P = path.join(__dirname, '..');
const results = [];
const check = (name, ok, extra = '') => { results.push(ok); console.log((ok ? '✅' : '❌') + ' ' + name + (extra ? ' — ' + extra : '')); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tick = (n = 8) => new Promise((r) => { let i = 0; const f = () => (++i >= n ? r() : setTimeout(f, 0)); setTimeout(f, 0); });
const read = (f) => fs.readFileSync(path.join(P, f), 'utf8');
const strip = (h) => h.replace(/<script[^>]*src=[^>]*><\/script>/g, '');
const resp = (status, body) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });
const win = (html, url) => new JSDOM(html, { url: url || 'http://localhost/', pretendToBeVisual: true, runScripts: 'outside-only' }).window;

const USERS = [{ username: 'alice', avatarUrl: 'https://x/a.jpg', count: 5 }, { username: 'ali', avatarUrl: null, count: 3 }, { username: 'halil', avatarUrl: null, count: 1 }];
const TAGS = [{ tag: 'yaz', count: 4 }, { tag: 'yazilim', count: 2 }];

(async () => {
  // ================= OTOMATİK TAMAMLAMA =================
  function setup(opts = {}) {
    const w = win('<body><form><textarea id="commentBody" maxlength="300"></textarea></form><textarea id="caption" maxlength="200"></textarea><div class="reply-form"><textarea></textarea></div><div class="comment-edit-form"><textarea></textarea></div><textarea id="baska"></textarea></body>');
    const calls = [];
    w.fetch = opts.fetch || (async (url) => {
      calls.push(String(url));
      if (opts.status) return resp(opts.status, {});
      const q = new URL(url, 'http://x').searchParams.get('q');
      if (url.startsWith('/api/suggest/users')) return resp(200, { users: USERS.filter((u) => !q || u.username.includes(q.toLowerCase())) });
      return resp(200, { tags: TAGS.filter((t) => !q || t.tag.startsWith(q)) });
    });
    w.HTMLElement.prototype.scrollIntoView = function () {};
    w.eval(read('public/js/mention-autocomplete.js'));
    const d = w.document;
    return {
      w, d, calls,
      ta: (sel) => d.querySelector(sel || '#commentBody'),
      type(el, v, caret) { el.value = v; const c = caret == null ? v.length : caret; el.setSelectionRange(c, c); el.dispatchEvent(new w.Event('input', { bubbles: true })); },
      key(el, k) { const e = new w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }); el.dispatchEvent(e); return e; },
      pop: () => d.querySelector('.mention-pop'),
      rows: () => [...d.querySelectorAll('.mention-item')],
      active: () => d.querySelector('.mention-item.active'),
    };
  }
  let t = setup(); let ta = t.ta();
  t.type(ta, 'merhaba @'); await sleep(250);
  check('[otomatik] "@" yazılınca hemen öneri listesi açılır (boş sorgu: en aktif kişiler)', t.calls[0] === '/api/suggest/users?q=' && t.rows().length === 3 && t.pop().getAttribute('role') === 'listbox');
  t.type(ta, 'merhaba @al'); await sleep(250);
  check('[otomatik] "@al" -> /api/suggest/users?q=al; ilk sonuç seçili; erişilebilirlik öznitelikleri', t.calls[t.calls.length - 1] === '/api/suggest/users?q=al' && t.rows().map((r) => r.textContent).join('|').startsWith('@alice') && t.rows()[0].classList.contains('active') && ta.getAttribute('aria-expanded') === 'true' && ta.getAttribute('aria-activedescendant') === 'mention-opt-0' && t.rows()[0].getAttribute('role') === 'option');
  check('[otomatik] kişi önerisinde avatar (ya da baş harf) ve anı sayısı görünür', !!t.d.querySelector('.mention-item img.mention-avatar') && !!t.d.querySelector('.mention-avatar.fallback') && /5 anı/.test(t.rows()[0].textContent));
  t.key(ta, 'ArrowDown');
  check('[klavye] ↓ sonraki öneriyi seçer', t.rows()[1].classList.contains('active') && ta.getAttribute('aria-activedescendant') === 'mention-opt-1');
  t.key(ta, 'ArrowUp'); t.key(ta, 'ArrowUp');
  check('[klavye] ↑ başa gelince sona sarar (döngü)', t.rows()[2].classList.contains('active'));
  t.key(ta, 'ArrowDown');
  let inputs = 0; ta.addEventListener('input', () => inputs++);
  const before = t.calls.length;
  const ev = t.key(ta, 'Enter');
  check('[klavye] Enter seçimi ekler: "@alice " yazılır, imleç sonda, Enter yeni satır AÇMAZ, liste kapanır', ta.value === 'merhaba @alice ' && ta.selectionStart === ta.value.length && ev.defaultPrevented && !t.pop() && t.calls.length === before);
  check('[klavye] ekleme sonrası "input" olayı tetiklenir (karakter sayacı güncellensin) ama liste YENİDEN açılmaz', inputs === 1 && !t.pop());
  t.type(ta, 'selam @al'); await sleep(250);
  let esc = 0; ta.addEventListener('keydown', (e) => e.key === 'Escape' && esc++);
  const ev2 = t.key(ta, 'Escape');
  check('[klavye] Esc listeyi kapatır; olay kutunun kendi işleyicilerine (örn. düzenlemeden vazgeç) ULAŞMAZ', !t.pop() && ev2.defaultPrevented && esc === 0 && ta.value === 'selam @al');
  t.type(ta, 'selam @al'); await sleep(250);
  t.rows()[1].dispatchEvent(new t.w.MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  check('[fare] öneriye tıklayınca (mousedown) seçilir: "@ali "', ta.value === 'selam @ali ' && !t.pop());

  t.type(ta, 'güzel gün #ya'); await sleep(250);
  check('[etiket] "#ya" -> /api/suggest/tags?q=ya; "#yaz" ve "#yazilim" önerilir', t.calls[t.calls.length - 1] === '/api/suggest/tags?q=ya' && t.rows().map((r) => r.querySelector('.mention-name').textContent).join(',') === '#yaz,#yazilim');
  t.key(ta, 'Enter');
  check('[etiket] seçince "#yaz " eklenir', ta.value === 'güzel gün #yaz ');

  // imleç ortadayken
  t.type(ta, 'selam @al nasılsın', 'selam @al'.length); await sleep(250);
  t.key(ta, 'Enter');
  check('[imleç] metnin ortasında çalışır; devamındaki metin korunur ve fazladan boşluk eklenmez', ta.value === 'selam @alice nasılsın' && ta.selectionStart === 'selam @alice '.length);

  // tetiklenmemesi gerekenler
  const n0 = t.calls.length;
  for (const v of ['ali@yahoo.com', 'abc#def', 'merhaba dünya', 'fiyat 5#', '@@x', 'a b@c']) { t.type(ta, v); await sleep(200); }
  check('[tetik] e-posta, kelime ortasındaki #, düz metin için öneri AÇILMAZ ve istek atılmaz', !t.pop() && t.calls.length === n0, t.calls.slice(n0).join(','));
  t.type(ta, 'selam @al'); await sleep(250);
  t.type(ta, 'selam @al '); await sleep(200);
  check('[tetik] boşluk yazılınca (kelime bitince) liste kapanır', !t.pop());

  // önbellek
  const n1 = t.calls.length;
  t.type(ta, 'x @al'); await sleep(250);
  check('[önbellek] aynı sorgu 60 sn içinde yeniden istenmez ama liste yine açılır', t.calls.length === n1 && t.rows().length === 3);
  t.key(ta, 'Escape');

  // dinamik / diğer kutular
  const reply = t.ta('.reply-form textarea'); t.type(reply, 'yanıt @ha'); await sleep(250);
  check('[kutular] sonradan açılan yanıt kutusunda da çalışır', t.rows().map((r) => r.querySelector('.mention-name').textContent).join(',') === '@halil');
  t.key(reply, 'Enter');
  check('[kutular] yanıt kutusuna ekler', reply.value === 'yanıt @halil ');
  const edit = t.ta('.comment-edit-form textarea'); t.type(edit, 'düzelt #ya'); await sleep(250);
  check('[kutular] düzenleme kutusunda da çalışır', t.rows().length === 2); t.key(edit, 'Escape');
  const cap = t.ta('#caption'); t.type(cap, 'harika bir gün #ya'); await sleep(250);
  check('[kutular] anı yükleme açıklamasında (#caption) çalışır', t.rows().length === 2);
  t.key(cap, 'Enter');
  check('[kutular] açıklamaya etiket ekler', cap.value === 'harika bir gün #yaz ');
  const other = t.ta('#baska'); const n2 = t.calls.length; t.type(other, '@al'); await sleep(200);
  check('[kutular] ilgisiz metin kutularına dokunmaz', !t.pop() && t.calls.length === n2);

  // maxlength
  t = setup(); ta = t.ta(); ta.maxLength = 14;
  t.type(ta, 'merhaba @a'); await sleep(250); t.key(ta, 'Enter');
  check('[sınır] karakter sınırı doluyorsa sondaki boşluktan vazgeçilir, metin sınırı AŞMAZ', ta.value === 'merhaba @alice' && ta.value.length <= 14);
  t = setup(); ta = t.ta(); ta.maxLength = 12;
  t.type(ta, 'merhaba @a'); await sleep(250); t.key(ta, 'Enter');
  check('[sınır] sığmıyorsa hiçbir şey yazılmaz, liste kapanır', ta.value === 'merhaba @a' && !t.pop());

  // eski yanıt
  let release;
  t = setup({ fetch: async (url) => {
    const q = new URL(url, 'http://x').searchParams.get('q');
    if (q === 'a') { await new Promise((r) => { release = r; }); return resp(200, { users: [{ username: 'YAVAS', avatarUrl: null, count: 1 }] }); }
    return resp(200, { users: [{ username: 'hizli', avatarUrl: null, count: 1 }] });
  } });
  ta = t.ta(); t.type(ta, '@a'); await sleep(200); t.type(ta, '@ab'); await sleep(250); release(); await sleep(50);
  check('[yarış] yavaş gelen ESKİ sorgunun yanıtı yeni listeyi ezmez', t.rows().map((r) => r.querySelector('.mention-name').textContent).join(',') === '@hizli');

  // giriş yok / boş sonuç / hata
  t = setup({ status: 401 }); ta = t.ta(); t.type(ta, '@al'); await sleep(250);
  const c401 = t.calls.length; t.type(ta, '@ali'); await sleep(250);
  check('[misafir] 401: öneri açılmaz ve sonraki yazımlarda boşuna istek atılmaz', !t.pop() && t.calls.length === c401 && c401 === 1);
  t = setup({ fetch: async () => resp(200, { users: [] }) }); ta = t.ta(); t.type(ta, '@zzz'); await sleep(250);
  check('[boş] sonuç yoksa liste açılmaz', !t.pop());
  t = setup({ fetch: async () => { throw new Error('ağ'); } }); ta = t.ta(); t.type(ta, '@al'); await sleep(250);
  check('[hata] ağ hatasında sessizce kapalı kalır (yazmayı bozmaz)', !t.pop() && ta.value === '@al');

  // ================= BEĞENENLER PENCERESİ =================
  const { renderRich } = require(P + '/src/lib/richtext'); const { cloudImg } = require(P + '/src/lib/cloud');
  const html = ejs.render(read('views/memory.ejs'), {
    item: { id: 'abc', url: 'https://res.cloudinary.com/c/image/upload/v1/a.jpg', type: 'image', caption: 'x', createdAt: Date.now(), status: 'approved', userId: 'u9' },
    owner: { username: 'o', avatarUrl: null, nameStyle: null }, ownerNameHtml: 'o', likeTotal: 7, likedByMe: false, reactions: { counts: {}, mine: [] }, EMOJIS: [], comments: [], commentTotal: 0,
    tags: [], loggedIn: true, isOwner: false, canInteract: true, pageUrl: 'x', ogImage: '', ogTitle: 't', ogDescription: 'd', renderRich, cloudImg,
  }, { filename: P + '/views/memory.ejs' });
  function page(likesReply) {
    const w = win(strip(html), 'http://localhost/m/abc'); const calls = [];
    w.openAuthModal = () => {}; w.alert = () => {};
    w.fetch = async (url, o = {}) => {
      calls.push({ url, method: o.method || 'GET' });
      if (url === '/api/memory/abc/likes') return typeof likesReply === 'function' ? likesReply() : likesReply;
      if (url === '/api/like/abc') return resp(200, { liked: true, count: 8 });
      return resp(200, {});
    };
    w.eval(read('public/js/memory-page.js'));
    return { w, calls, $: (s) => w.document.querySelector(s), $$: (s) => [...w.document.querySelectorAll(s)] };
  }
  const likersOk = resp(200, { total: 7, others: 4, users: [
    { username: 'ali', avatarUrl: 'https://x/ali.jpg', nameHtml: 'ali' },
    { username: 'zeynep', avatarUrl: null, nameHtml: '<span class="name-grad">zeynep</span>' },
    { username: 'ayşe müge', avatarUrl: null, nameHtml: 'ayşe müge' } ] });
  let p = page(likersOk);
  check('[beğenenler] beğeni sayısı kalp düğmesinden AYRI bir düğme (#likeCount), pencere başta kapalı', p.$('#likeCount').tagName === 'BUTTON' && !p.$('#memoryLike').contains(p.$('#likeCount')) && p.$('#likeCount').textContent === '7' && p.$('#likersModal').hidden === true && p.$('#likeCount').getAttribute('aria-haspopup') === 'dialog');
  p.$('#likeCount').click(); await tick();
  check('[beğenenler] sayıya tıklayınca pencere açılır ve GET /api/memory/abc/likes istenir (beğeni toggle EDİLMEZ)', p.$('#likersModal').hidden === false && p.calls.some((c) => c.url === '/api/memory/abc/likes' && c.method === 'GET') && !p.calls.some((c) => c.url === '/api/like/abc') && p.$('#memoryLike').getAttribute('aria-pressed') === 'false');
  check('[beğenenler] her kişi profil bağlantısıyla (/u/...) listelenir; adı kodlanır', p.$$('#likersList a.liker').map((a) => a.getAttribute('href')).join(',') === '/u/ali,/u/zeynep,/u/ay%C5%9Fe%20m%C3%BCge');
  check('[beğenenler] avatar yoksa baş harf, renkli isim HTML\'i korunur, başlıkta toplam', !!p.$('.liker-avatar.fallback') && p.$('img.liker-avatar').getAttribute('src') === 'https://x/ali.jpg' && !!p.$('.name-grad') && /\(7\)/.test(p.$('#likersTitle').textContent));
  check('[beğenenler] gösterilemeyenler için "ve 4 kişi daha"', p.$('#likersMore').hidden === false && p.$('#likersMore').textContent === 've 4 kişi daha');
  p.w.document.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Escape' }));
  check('[beğenenler] Esc ile kapanır, odak sayı düğmesine döner', p.$('#likersModal').hidden === true && p.w.document.activeElement === p.$('#likeCount'));
  p.$('#likeCount').click(); await tick(); p.$('#likersModal').dispatchEvent(new p.w.MouseEvent('click', { bubbles: true }));
  check('[beğenenler] dışarı (arka plana) tıklayınca kapanır', p.$('#likersModal').hidden === true);
  p.$('#likeCount').click(); await tick(); p.$('#likersClose').click();
  check('[beğenenler] ✕ ile kapanır', p.$('#likersModal').hidden === true);
  p.$('#memoryLike').click(); await tick();
  check('[beğenenler] kalp düğmesi hâlâ beğenir ve pencereyi AÇMAZ', p.calls.some((c) => c.url === '/api/like/abc' && c.method === 'POST') && p.$('#likersModal').hidden === true && p.$('#likeCount').textContent === '8');

  p = page(resp(200, { total: 0, others: 0, users: [] })); p.$('#likeCount').click(); await tick();
  check('[beğenenler] hiç beğeni yoksa davetkâr boş durum', /Henüz beğenen yok/.test(p.$('#likersList').textContent) && p.$('#likersMore').hidden === true);
  p = page(resp(200, { total: 3, others: 3, users: [] })); p.$('#likeCount').click(); await tick();
  check('[beğenenler] sayı var ama hesaplar gösterilemiyorsa açıklama', /3 kişi beğendi/.test(p.$('#likersList').textContent));
  p = page(resp(404, { error: 'Bulunamadı.' })); p.$('#likeCount').click(); await tick();
  check('[beğenenler] hata durumunda mesaj gösterilir', p.$('.likers-note.err').textContent === 'Bulunamadı.');
  p = page(likersOk); p.$('#likeCount').click(); await tick();
  const fx = p.$$('#likersModal button, #likersModal a[href]'); fx[fx.length - 1].focus();
  const tabEv = new p.w.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }); p.w.document.dispatchEvent(tabEv);
  check('[beğenenler] Tab odağı pencere içinde döndürür (son öğeden ilke)', tabEv.defaultPrevented && p.w.document.activeElement === fx[0]);

  const ok = results.every(Boolean);
  console.log('\n' + (ok ? 'OTOMATİK TAMAMLAMA / BEĞENENLER KONTROLLERİ GEÇTİ ✅' : 'BAŞARISIZ KONTROLLER VAR ❌') + ` (${results.filter(Boolean).length}/${results.length})`);
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('HATA', e); process.exit(2); });
