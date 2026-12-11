// Cloudinary engeli algılama + otomatik vekile geçiş (cdn-fallback.js) için jsdom testi. Çalıştır: npm run test:ui
const { JSDOM } = require('jsdom');
const fs = require('fs');
const path = require('path');
const P = path.join(__dirname, '..');
const results = [];
const check = (name, ok, extra = '') => { results.push(ok); console.log((ok ? '✅' : '❌') + ' ' + name + (extra ? ' — ' + extra : '')); };
const tick = (n = 6) => new Promise((r) => { let i = 0; const f = () => (++i >= n ? r() : setTimeout(f, 0)); setTimeout(f, 0); });
const src = fs.readFileSync(path.join(P, 'public/js/cdn-fallback.js'), 'utf8');
const URL1 = 'https://res.cloudinary.com/c/image/upload/v1/a.jpg';
const VID = 'https://res.cloudinary.com/c/video/upload/v1/v.mp4';

function page(opts = {}) {
  const w = new JSDOM(opts.html || '<body></body>', { url: 'http://localhost/', pretendToBeVisual: true, runScripts: 'outside-only' }).window;
  const fetches = []; const loads = [];
  w.HTMLMediaElement.prototype.load = function () { loads.push(this.getAttribute('src')); };
  w.fetch = (u, o) => { fetches.push(String(u)); return opts.reach === false ? Promise.reject(new TypeError('Failed to fetch')) : Promise.resolve({ type: 'opaque' }); };
  if (opts.flag) w.localStorage.setItem('croshy_cdn', JSON.stringify(opts.flag));
  if (opts.okStamp) w.localStorage.setItem('croshy_cdn_ok', String(opts.okStamp));
  w.eval(src);
  return { w, fetches, loads, flag: () => w.localStorage.getItem('croshy_cdn') };
}
const attr = (el) => el.getAttribute('src');

(async () => {
  // ---- erişilemiyor: sınama başarısız -> vekil modu açılır, hatırlanır, mevcut ve yeni öğeler çevrilir ----
  let t = page({ reach: false, html: `<body><img id="a" src="${URL1}"><video id="v" src="${VID}#t=0.1"></video><img id="x" src="https://example.com/b.jpg"></body>` });
  await tick();
  const d = t.w.document;
  check('[engel] erişim sınaması Cloudinary ana adresine yapılır', t.fetches[0] === 'https://res.cloudinary.com/');
  check('[engel] erişilemiyorsa vekil modu AÇILIR ve hatırlanır (localStorage)', t.w.CroshyCdn.isProxy() === true && JSON.parse(t.flag()).mode === 'proxy');
  check('[engel] sayfadaki fotoğraf ve video /cdn/ üzerinden yüklenir (video # parçası korunur, video yeniden yüklenir)', attr(d.getElementById('a')) === '/cdn/c/image/upload/v1/a.jpg' && attr(d.getElementById('v')) === '/cdn/c/video/upload/v1/v.mp4#t=0.1' && t.loads.length === 1);
  check('[engel] başka sitelerin görselleri DOKUNULMAZ', attr(d.getElementById('x')) === 'https://example.com/b.jpg');
  const im = d.createElement('img'); im.src = URL1; const vd = d.createElement('video'); vd.src = VID + '#t=0.1'; const ext = d.createElement('img'); ext.src = 'https://example.com/z.png';
  check('[engel] kodla yapılan img.src / video.src atamaları da otomatik vekile çevrilir', attr(im) === '/cdn/c/image/upload/v1/a.jpg' && attr(vd) === '/cdn/c/video/upload/v1/v.mp4#t=0.1' && attr(ext) === 'https://example.com/z.png');
  d.body.insertAdjacentHTML('beforeend', `<div><img id="late" src="${URL1}"></div>`); await tick();
  check('[engel] sonradan eklenen (sunucudan gelen HTML vb.) öğeler de çevrilir', attr(d.getElementById('late')) === '/cdn/c/image/upload/v1/a.jpg');

  // ---- erişilebiliyor: hiçbir şey değişmez ----
  t = page({ reach: true, html: `<body><img id="a" src="${URL1}"></body>` });
  await tick();
  const im2 = t.w.document.createElement('img'); im2.src = URL1;
  check('[normal ağ] erişilebiliyorsa doğrudan Cloudinary (vekil kapalı, bayrak yok)', !t.w.CroshyCdn.isProxy() && !t.flag() && attr(t.w.document.getElementById('a')) === URL1 && attr(im2) === URL1);
  check('[normal ağ] sınama sonucu 10 dk hatırlanır: hemen sonraki sayfada yeniden sınama yok', page({ reach: true, okStamp: Date.now() - 60 * 1000 }).fetches.length === 0);

  // ---- tek medya hatası ----
  t = page({ reach: true, html: `<body><img id="a" src="${URL1}"><img id="b" src="${URL1}"></body>` });
  await tick();
  const a = t.w.document.getElementById('a');
  a.dispatchEvent(new t.w.Event('error')); await tick();
  check('[tek hata] yüklenemeyen öğe hemen vekille yeniden denenir; Cloudinary erişilebiliyorsa diğerleri doğrudan kalır', attr(a) === '/cdn/c/image/upload/v1/a.jpg' && attr(t.w.document.getElementById('b')) === URL1 && !t.w.CroshyCdn.isProxy());
  const before = t.fetches.length;
  a.dispatchEvent(new t.w.Event('error')); await tick();
  check('[tek hata] vekilden gelen medya hata verirse döngüye girmez (yeniden deneme/sınama yok)', attr(a) === '/cdn/c/image/upload/v1/a.jpg' && t.fetches.length === before);

  t = page({ reach: true, okStamp: Date.now(), html: `<body><img id="a" src="${URL1}"><img id="b" src="${URL1}"></body>` });
  t.w.fetch = () => Promise.reject(new TypeError('x'));
  t.w.document.getElementById('a').dispatchEvent(new t.w.Event('error')); await tick();
  check('[tek hata] hata + sınama da başarısızsa tüm sayfa vekile alınır', t.w.CroshyCdn.isProxy() && attr(t.w.document.getElementById('b')) === '/cdn/c/image/upload/v1/a.jpg');

  // ---- bayrak süresi ve engel kalkınca geri dönüş ----
  t = page({ reach: true, flag: { mode: 'proxy', at: Date.now() - 7 * 3600 * 1000 } });
  await tick();
  check('[süre] 6 saati geçen bayrak yok sayılır ve silinir', !t.w.CroshyCdn.isProxy() && !t.flag());
  t = page({ reach: true, flag: { mode: 'proxy', at: Date.now() - 5 * 60 * 1000 }, html: `<body><img id="a" src="${URL1}"></body>` });
  await tick();
  check('[süre] taze bayrak: açılışta HEMEN vekil (sınama beklemeden) ve yeniden sınama yok', t.w.CroshyCdn.isProxy() && attr(t.w.document.getElementById('a')).startsWith('/cdn/') && t.fetches.length === 0);
  t = page({ reach: true, flag: { mode: 'proxy', at: Date.now() - 31 * 60 * 1000 } });
  await tick();
  const im3 = t.w.document.createElement('img'); im3.src = URL1;
  check('[geri dönüş] 30 dk sonra yeniden sınanır; engel kalkmışsa (örn. mobil veri) doğrudan Cloudinary\'ye döner', !t.w.CroshyCdn.isProxy() && !t.flag() && attr(im3) === URL1);

  const ok = results.every(Boolean);
  console.log('\n' + (ok ? 'CDN ENGEL ALGILAMA / VEKİL KONTROLLERİ GEÇTİ ✅' : 'BAŞARISIZ KONTROLLER VAR ❌') + ` (${results.filter(Boolean).length}/${results.length})`);
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('HATA', e); process.exit(2); });
