// GÜNCELLEME DUYURULARI — yeni bir güncelleme geldiğinde BU DİZİNİN SONUNA yeni bir giriş ekle.
// Her kişi, siteye güncellemeden sonraki İLK girişinde bunu bir kez görür (hesabı varsa bir kez, tüm cihazlarda).
//
// Her slayt = bir özellik. aura: o özelliğe özgü renk/animasyon (aşağıdaki AURAS listesinden):
//   bookmark (üstten düşen), chat (balon gibi yükselen), draft (yana kayan), search (radar), bell (patlayan), spark (genel)
// particles: o slaytın arka planında uçuşan emojiler. short: üstteki menüde görünen kısa ad.
const AURAS = ['bookmark', 'chat', 'draft', 'search', 'bell', 'spark'];

const RELEASES = [
  {
    id: '2026-11-b',
    title: 'DEV GÜNCELLEME GELDİ! 🚀',
    subtitle: 'CroShy Anı bu hafta sonu resmen seviye atladı. 5 durak, hepsi bomba 💣',
    slides: [
      {
        id: 'koleksiyon', short: 'Koleksiyon', emoji: '🔖', aura: 'bookmark', particles: ['🔖', '✨', '📌'],
        title: 'KOLEKSİYONLAR: Anılar artık RAFTA!',
        text: 'Favoriler, Komik Anlar, Yaz Tatili… 20 özel listeye kadar, sadece sana görünür. Beğeniyle yetinen devir kapandı!',
        bullets: ['🔖 Her anıda tek tuşla kaydet', '📌 Profilinde VİTRİN ANISI: ziyaretçi önce gözbebeğini görür'],
      },
      {
        id: 'sohbet', short: 'Sohbet', emoji: '💬', aura: 'chat', particles: ['💬', '😂', '🔥', '👏', '🎉'],
        title: 'YORUMLAR artık tam bir SOHBET!',
        text: 'Yanıtla, zincir kur, anı sahibi en efsane yorumu 📌 tepeye çaksın. 16 emojili tepki seçici geldi; kartın köşesinde en çok verilen 2 emoji parlıyor.',
        bullets: ['↩ Yorum zinciri + 📌 sabit yorum', '😊 Bir tuşla tepki seçici', '⚡ Bir anıya tıkla → yorumlar & tepkiler DİREKT karşında'],
      },
      {
        id: 'taslak', short: 'Taslak', emoji: '📝', aura: 'draft', particles: ['📝', '✏️', '🏷️'],
        title: 'TASLAKLAR + ETİKETLER = kusursuz paylaşım',
        text: 'Hakkın mı bitti? Hazırla, taslağa at, sonra bas yayınla! Her anıya en az 1 etiket — sık kullanılanlar gerçek topluluktan geliyor.',
        bullets: ['💾 Taslak günlük hakkından düşmez', '🏷️ Etiketi seç ya da kendin yaz'],
      },
      {
        id: 'kesif', short: 'Keşfet', emoji: '🔍', aura: 'search', particles: ['🔍', '#️⃣', '📅', '🎁'],
        title: 'KEŞİF MODU: sonuna kadar AÇIK',
        text: 'Kişi, #etiket, açıklama… hepsini ara. Trend etiketler, "Geçen yıl bugün" şeridi ve sana özel paylaşılabilir YIL ÖZETİ kartı seni bekliyor!',
        bullets: ['🔍 Anında arama', '📅 Geçen yıl bugün nostaljisi', '🎁 Yıl özetin: hikayende paylaş'],
      },
      {
        id: 'bildirim', short: 'Bildirim', emoji: '📲', aura: 'bell', particles: ['📲', '🔔', '🌴', '🌅'],
        title: 'Telefonuna BİLDİRİM + GTA 6 TEMASI 🌴',
        text: 'Ana ekrana ekle; onay, yorum, etiket bildirimleri anında cebinde. Herkese açık GTA 6 gün batımı teması profilinde seni bekliyor!',
        bullets: ['📲 Cihaz başına aç/kapat (çanın içinden)', '🌴 Profil → Görünüm → GTA 6', '🔑 Şifreni mi unuttun? Kurtarma kodlarıyla e-postasız kurtar'],
      },
    ],
  },
  {
    id: '2026-12-a',
    title: 'SÜPER HIZ & MOBİL GÜNCELLEMESİ! ⚡',
    subtitle: 'CroShy Anı artık çok daha hızlı, çoklu medyalı ve mobilde bambaşka. 6 büyük yenilik seni bekliyor ✨',
    slides: [
      {
        id: 'hiz', short: '0 ms Hız', emoji: '⚡', aura: 'spark', particles: ['⚡', '❤️', '✨', '🚀'],
        title: '0 ms ANLIK TEPKİ: Bekleme devri bitti!',
        text: 'Beğeni, tepki, kaydetme, sabitleme ve yorumlar artık tıkladığın anda 0 ms gecikmeyle güncellenir. Bilgi ve hata mesajları şık toast bildirimleriyle köşeden akar.',
        bullets: ['⚡ Beğeni, tepki ve yorumlarda sıfır bekleme', '🛡️ Hızlı ardışık tıklamalarda akıllı son-istek koruması', '✨ Koyu temaya uyumlu modern toast bildirimleri'],
      },
      {
        id: 'karusel', short: 'Karusel', emoji: '🖼️', aura: 'draft', particles: ['🖼️', '📸', '🎬', '✨'],
        title: 'ÇOKLU MEDYA: Tek anıda 3’e kadar paylaşım!',
        text: 'Artık tek bir anıya 3 fotoğraf ya da 1 video + 2 fotoğraf ekleyebilirsin. Yüklerken sürükleyip sırala; akışta sağa sola kaydırarak incele.',
        bullets: ['📸 3 fotoğraf veya 1 video + 2 fotoğraf desteği', '↔️ Dokunmatik kaydırma, oklar, noktalar ve 1/3 sayacı', '🔀 Yükleme ekranında sürükle-bırak ve oklarla sıralama'],
      },
      {
        id: 'video', short: 'Video', emoji: '🎬', aura: 'chat', particles: ['🎬', '🔊', '🔇', '▶️'],
        title: 'AKILLI VİDEO: Ekrana gelince otomatik oynar!',
        text: 'Akışta gezerken videolar sessizce otomatik başlar, ekrandan çıkınca duraklar. Sağ alttaki ses ikonuyla tek dokunuşla sesi aç; tercihin diğer videolarda hatırlanır.',
        bullets: ['▶️ Görünür olunca sessiz otomatik oynatma', '🔊 Tek dokunuşla ses aç/kapat + kalıcı tercih', '🔋 Ekrandan çıkınca otomatik duraklama'],
      },
      {
        id: 'mobil', short: 'Mobil Bar', emoji: '📱', aura: 'search', particles: ['📱', '🏠', '🔍', '➕', '⚡'],
        title: 'MOBİL ALT ÇUBUK & ANINDA AÇILAN KARTLAR',
        text: 'Telefonda tam ekran konforu: Ana Sayfa, Ara, Anı Ekle, Bildirimler ve Profil tek başparmak mesafesinde. Kartların üzerine gelince sayfa arka planda hazırlanır.',
        bullets: ['📱 Mobilde sabit alt gezinme çubuğu + okunmamış rozeti', '⚡ Akıllı ön yükleme (prefetch) ile anında açılan anılar', '🔍 Tek dokunuşta arama ve keşif'],
      },
      {
        id: 'gizlilik', short: 'Kontrol', emoji: '🛡️', aura: 'bookmark', particles: ['🛡️', '❤️', '🚫', '👤'],
        title: 'ENGELLEME & PROFİLDE “BEĞENDİKLERİM”',
        text: 'İstemediğin kullanıcıları profilinden tek tıkla engelle; anı ve yorumları akışta, aramada ve anı sayfalarında karşına çıkmasın. Beğendiğin tüm anılar artık profilinde!',
        bullets: ['🚫 Profilde Engelle / Engeli Kaldır (akış + arama + yorum filtresi)', '❤️ Profilim → Beğendiklerim sekmesi', '⚙️ Hesap ayarlarından engellenenleri kolayca yönet'],
      },
      {
        id: 'bildirimler', short: 'Bildirim', emoji: '🔔', aura: 'bell', particles: ['🔔', '💬', '❤️', '✨'],
        title: 'GRUPLANMIŞ BİLDİRİMLER & YORUM VURGULAMA',
        text: 'Aynı anıya gelen beğeniler ve tepkiler artık “ahmet ve 3 kişi daha anını beğendi” şeklinde derli toplu görünür. Yorum bildirimine tıklayınca doğrudan o yoruma kayar ve parlar!',
        bullets: ['🔔 Aynı anıdaki beğeni/tepki/yorumlar akıllıca gruplanır', '🎯 Yorum bildiriminde doğrudan hedef yoruma kaydırma', '✨ Katlı yanıtları otomatik açıp 2 sn vurgulama'],
      },
    ],
  },
  {
    id: '2026-12-b',
    title: 'LİDERLİK, KEŞİF & HIZ GÜNCELLEMESİ! 🏆',
    subtitle: 'Topluluk özellikleri, hikâye kartı, akıllı filtreler ve performans hızlandırmaları bir arada.',
    slides: [
      {
        id: 'liderlik-seviye', short: 'Liderler', emoji: '🏆', aura: 'bookmark', particles: ['🏆', '⭐', '🔥', '👑'],
        title: 'TOPLULUK LİDERLİK TABLOSU & PROFİL SEVİYESİ',
        text: 'Yeni /liderler sayfasında Bu Hafta, Bu Ay ve Tüm Zamanlar filtreleriyle En Aktifler ve En Çok Beğenilenler listesini keşfet; profilinde katkı seviyeni (Yeni Kaşif → CroShy Ustası) ve haftalık paylaşım serini takip et!',
        bullets: [
          '🏆 Topluluk Liderlik Tablosu (/liderler): İlk 3 podyum kartları, girişli kullanıcılara özel "Senin Sıran" çubuğu ve engellenen kullanıcı filtresi',
          '⭐ Profil Katkı Seviyesi & Haftalık Seri Rozeti: Onaylı anı ve beğenilere göre ilerleme çubuğu + TR saatine göre haftalık paylaşım serisi',
        ],
      },
      {
        id: 'gezinme-benzer', short: 'Gezinme', emoji: '⌨️', aura: 'search', particles: ['⌨️', '✨', '⬅️', '➡️'],
        title: 'ANILAR ARASI HIZLI GEZİNME, KISAYOLLAR & BENZER ANILAR',
        text: 'Anı sayfalarında (/m/:id) Önceki/Sonraki geçiş düğmeleri, klavye kısayolları ve tam ekran büyütme geldi. Alt bölümde ise ortak etiket, paylaşımcı ve etkileşim skoruna göre 6 ilgili anı önbellekten anında listelenir.',
        bullets: [
          '⌨️ Anılar Arası Hızlı Gezinme & Kısayollar (/m/:id): ←/→, L, C, /, ?, Esc kısayolları ve tam ekran büyütme önizlemesi',
          '✨ Benzer Anılar Bölümü (/m/:id): Ortak etiket, aynı paylaşımcı ve etkileşim skoruna göre önbellekten hızlıca gösterilen 6 ilgili anı',
        ],
      },
      {
        id: 'hikaye-karti', short: 'Hikâye', emoji: '🎨', aura: 'draft', particles: ['🎨', '📲', '🖼️', '✨'],
        title: 'PAYLAŞILABİLİR HİKÂYE KARTI İNDİRİCİ',
        text: 'Beğendiğin veya paylaştığın anıları seçili tema renklerinle 1080×1920 (9:16) dikey PNG hikâye kartı olarak oluştur, önizle, tek tıkla indir ya da Web Share API ile doğrudan paylaş!',
        bullets: [
          '🎨 Seçili tema renklerine uyumlu 1080×1920 (9:16) PNG kart üretimi',
          '📲 Anında önizleme, tek tıkla indirme ve Web Share API ile paylaşım',
        ],
      },
      {
        id: 'filtre-nabiz', short: 'Filtreler', emoji: '🎛️', aura: 'chat', particles: ['🎛️', '📷', '🎬', '🖼️'],
        title: 'MEDYA TÜRÜ FİLTRESİ, CANLI İSTATİSTİK & YUKARI ÇIK',
        text: 'Ana akışta Tümü, Fotoğraf, Video ve Karusel filtreleriyle istediğin içerik türüne anında odaklan. Canlı topluluk nabız şeridini takip et ve uzun gezintilerde tek dokunuşla başa dön.',
        bullets: [
          '🎛️ Medya Türü Filtresi: Tümü / Fotoğraf / Video / Karusel seçimi',
          '📊 Canlı topluluk istatistik (nabız) şeridi + 500px kaydırma sonrası beliren Yukarı Çık düğmesi',
        ],
      },
      {
        id: 'performans-hiz', short: 'Hız', emoji: '⚡', aura: 'spark', particles: ['⚡', '🚀', '✨', '💨'],
        title: 'HIZ VE SAYFA GEÇİŞ OPTİMİZASYONU',
        text: 'Anılar sayfası açılışı ve sayfalar arası geçişlerdeki bekleme süreleri minimuma indirildi. Daha hafif veritabanı sorguları, arka planda yenilenen önbellek ve görsel/video optimizasyonuyla site artık çok daha akıcı.',
        bullets: [
          '⚡ Sayfa geçişlerinde üst ilerleme çubuğu, akıllı ön yükleme (prefetch) ve anında açılan iskelet görünüm',
          '🚀 Paralel ve daraltılmış veritabanı sorguları + f_auto, q_auto / lazy görsel optimizasyonu',
        ],
      },
    ],
  },
  {
    id: '2026-12-v2.0',
    title: 'v2.0 DEV GÜNCELLEME YAYINDA',
    subtitle: 'Profil Stüdyosu, tek çatı profil kaydetme, Anlıklar & Öne Çıkanlar, Hover Kartları, hızlı sesli yorum, Passkey, zamanlanmış paylaşım ve çok daha fazlası.',
    slides: [
      {
        id: 'anlik-stories', short: 'Anlıklar', icon: 'zap', emoji: '✦', aura: 'spark', particles: ['✦', '·', '○', '◇'],
        title: 'ANLIKLAR, TEPKİLER & ÖNE ÇIKANLAR',
        text: 'Ana sayfanın üstünde herkesin paylaşabileceği 24 saatlik Anlıklar artık hızlı emoji tepkilerini destekliyor. Süresi dolsa bile beğendiğin anlıklarını profilinde yuvarlak Öne Çıkanlar şeridinde sergile.',
        bullets: [
          '24 saatlik fotoğraf ve kısa video Anlıkları (tam ekran izleyici + izleyenler çekmecesi)',
          'Hızlı tepki çubuğu ve izleyenler listesinde tepki rozetleri',
          'Profilinde arşiv destekli, kapaklı Öne Çıkanlar (Highlights) şeridi',
        ],
      },
      {
        id: 'sosyal-kart', short: 'Sosyal & Ses', icon: 'users', emoji: '◈', aura: 'chat', particles: ['◈', '·', '○', '✦'],
        title: 'HOVER PROFİL KARTI, HIZLI SESLİ YORUM & CANLI YAZIYOR',
        text: 'Kullanıcı linklerinin üzerine geldiğinde açılan mini profil kartından tek tıkla takip et. Düşük gecikmeli 15 saniyelik sesli yorum kaydı ve canlı "yorum yazıyor…" göstergesi sohbeti canlandırır.',
        bullets: [
          'Hızlı sesli yorumlar (15 sn): anında başlayan mikrofon kaydı, önizleme ve tek aktif oynatıcı',
          'Canlı "yorum yazıyor…" göstergesi ve masaüstünde 350ms hover mini profil kartı',
          'Ortak gönderi (Collab) daveti ve canlı akış / bildirim sayacı senkronizasyonu',
        ],
      },
      {
        id: 'profil-studyo', short: 'Profil Stüdyosu', icon: 'palette', emoji: '◇', aura: 'bookmark', particles: ['◇', '✦', '·', '○'],
        title: 'PROFİL STÜDYOSU, TEK ÇATI KAYIT & KOLEKSİYONLAR',
        text: 'Sabit canlı önizleme, dinamik kategori kaydırma/vurgulama ve kendi profil kartında anında görünümle afiş, avatar dekorasyonu, isim plakası, efekt ve temanı tasarla. Bio, isim rengi ve stüdyo değişikliklerini tek çubuktan kaydet; çıkmadan önce kaydedilmemiş değişiklik uyarısı seni korur.',
        bullets: [
          'Tek çatı Discord tarzı alt kaydetme/sıfırlama çubuğu, çıkış onay penceresi ve kendi profil kartında anında canlı yansıma',
          'Sol sabit canlı önizleme, büyük görsel önizleme kartları, GIF uyumlu afiş yakınlaştırma/konumlandırma ve Taslaklarım sekmesi',
          'Herkese açık koleksiyonlar (/c/:id), Discord/Twitch/Kick/Instagram rozetleri ve Favori Şarkı kartı',
        ],
      },
      {
        id: 'arama-etiket', short: 'Ara & Arayüz', icon: 'search', emoji: '⌕', aura: 'search', particles: ['⌕', '·', '◇', '○'],
        title: 'ANLIK ARAMA, #ETİKET SAYFALARI & ARAYÜZ İYİLEŞTİRMELERİ',
        text: 'Hizalanmış Ctrl+K arama çubuğu ve komut paletiyle her şeye anında ulaş. #Etiket sayfaları, Benzer Anılar, açılır Bağlantılar alt menüleri ve akıcı buton geçişleriyle gezinti artık çok daha pürüzsüz.',
        bullets: [
          'Kalıcı canlı arama (kullanıcı, etiket, görselli anı önizlemesi), son aramalar ve Ctrl+K komut paleti',
          'Özel /tag/:tag sayfaları (En Yeni / En Çok Beğenilen, 3 sütunlu ızgara) ve anı altında Benzer Anılar bölümü',
          'Sağ üstte ••• hızlı erişim menüsü, açılır YouTube/Instagram bağlantıları ve canlı arayüz/hizalama iyileştirmeleri',
        ],
      },
      {
        id: 'yukleme-studyo', short: 'Yükleme', icon: 'clipboard', emoji: '⊞', aura: 'draft', particles: ['⊞', '·', '◇', '✦'],
        title: 'RENK FİLTRELERİ, GENİŞ ODAK SEÇİCİ & ZAMANLAMA',
        text: 'Yüklerken fotoğraflarına 6 hazır renk filtresi uygula, geniş sahnede tıklayıp sürükleyerek odak noktasını seç, üzerine tıklayarak kişi etiketle ve 30 güne kadar ileri tarihte yayınlanmasını zamanla.',
        bullets: [
          'Yükleme öncesi 6 Canvas renk filtresi (Doğal, Sıcak, Retro, Siyah-Beyaz, Neon, Film)',
          'Geniş önizlemede görsel odak noktası seçici ve fotoğraf üzerinde en fazla 5 kişi etiketleme',
          'Güvenli zamanlanmış paylaşım (yayın saatine kadar tam gizlilik), alt metni desteği ve Ctrl+V yapıştırma',
        ],
      },
      {
        id: 'oturum-tasarruf', short: 'Güvenlik & Yedek', icon: 'video', emoji: '▶', aura: 'bell', particles: ['▶', '·', '○', '◇'],
        title: 'PASSKEY, TEKİL CİHAZ KAPATMA, ARŞİV & .ZİP YEDEK',
        text: 'Face ID / Touch ID / Windows Hello ile şifresiz Passkey girişi yap, açık cihazlarını tek tek veya topluca kapat, anılarını silmeden arşivle ve tek tıkla .zip olarak yedekle.',
        bullets: [
          'Passkey (WebAuthn) ile şifresiz giriş + aktif oturumlar ve cihazları tek tek kapatma',
          'Anı arşivleme (silmeden gizleme, profilde Arşivlenenler sekmesi) ve tek tıkla .zip anı yedeği',
          'Veri Tasarrufu Modu, profil fotoğraflı üst bar ve kusursuz video sığma iyileştirmesi',
        ],
      },
    ],
  },
];

const LATEST = RELEASES[RELEASES.length - 1];
module.exports = { RELEASES, LATEST, AURAS };
