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
    subtitle: 'CroShy Puanı & Stüdyo Mağazası, Özel Topluluk Emojileri, GIF Yorumlar, Fotoğraf/Story Editörü, Anı Takvimi, İnce Bildirimler ve çok daha fazlası.',
    slides: [
      {
        id: 'anlik-stories', short: 'Anlıklar & Puan', icon: 'zap', emoji: '✦', aura: 'spark', particles: ['✦', '·', '○', '◇'],
        title: 'ANLIKLAR, CROSHY PUANI & STÜDYO MAĞAZASI',
        text: '24 saatlik Anlıklar, tepkiler ve profilinde sergileyebileceğin Öne Çıkanlar şimdi CroShy Puanı ile buluştu. Aktifliğinden ücretsiz puan kazanıp Stüdyo Mağazası’ndan özel avatar dekorasyonu, profil efekti ve isim plakası aç.',
        bullets: [
          'CroShy Puanı (ücretsiz aktiflik puanı) ve canlı önizlemeli Stüdyo Mağazası (ekstra dekorasyon, efekt ve plakalar)',
          '24 saatlik Anlıklar (hızlı tepki çubuğu, izleyenler listesi) ve profilinde kapaklı Öne Çıkanlar (Highlights)',
          'Anlık ve anı fotoğrafları için Canvas çizim, metin ve CroShy sticker editörü',
        ],
      },
      {
        id: 'sosyal-kart', short: 'Sosyal & GIF', icon: 'users', emoji: '◈', aura: 'chat', particles: ['◈', '·', '○', '✦'],
        title: 'ÖZEL EMOJİLER, GIF YORUMLAR & ANIYLA YANIT',
        text: 'Yorumlarda :emoji: kısayoluyla özel topluluk emojilerini kullan, aramalı GIF seçiciden GIF paylaş, 15 sn sesli yorum bırak ve beğendiğin bir anıya kendi anınla yanıt ver.',
        bullets: [
          'Özel topluluk emojileri (:emoji: otomatik tamamlama + tepki seçicide Topluluk Emojileri sekmesi) ve yorumlarda GIF desteği',
          'Anıya anı ile yanıt (Quote/Remix), canlı Şu An Aktif şeridi ve sinematik ambiyans ışığı',
          'Hızlı sesli yorumlar (15 sn), canlı "yorum yazıyor…" göstergesi, masaüstünde 350ms hover mini profil kartı ve canlı akış senkronizasyonu',
        ],
      },
      {
        id: 'profil-studyo', short: 'Profil & Takvim', icon: 'palette', emoji: '◇', aura: 'bookmark', particles: ['◇', '✦', '·', '○'],
        title: 'PROFİL STÜDYOSU, ANİ TAKVİMİ & KOLEKSİYONLAR',
        text: 'Sol sabit canlı önizleme, büyük görsel kartlar, GIF uyumlu afiş ayarı ve tek çatı kaydetme çubuğuyla profilini tasarla. Anılarını aylık görsel Anı Takvimi görünümünde gez ve herkese açık koleksiyonlar paylaş.',
        bullets: [
          'Tek çatı alt kaydetme/sıfırlama çubuğu, çıkış onay penceresi ve kendi profil kartında anında canlı yansıma',
          'Aylık görsel Anı Takvimi (Izgara / Takvim geçişi), büyük görsel önizleme kartları ve GIF uyumlu afiş konum/yakınlaştırma',
          'Herkese açık koleksiyonlar (/c/:id), Discord/Twitch/Kick/Instagram rozetleri ve Favori Şarkı kartı',
        ],
      },
      {
        id: 'arama-etiket', short: 'Ara & Etiketler', icon: 'search', emoji: '⌕', aura: 'search', particles: ['⌕', '·', '◇', '○'],
        title: 'ANLIK ARAMA, #ETİKET SAYFALARI & HIZLI ERİŞİM',
        text: 'Hizalanmış Ctrl+K arama çubuğu ve komut paletiyle kullanıcı, etiket ve anılara anında ulaş. /tag/:tag sayfaları, Benzer Anılar ve sağ üstteki hızlı erişim menüsüyle gezinti artık çok daha akıcı.',
        bullets: [
          'Kalıcı canlı arama (kullanıcı, etiket, görselli anı önizlemesi), son aramalar ve Ctrl+K komut paleti',
          'Özel /tag/:tag sayfaları (En Yeni / En Çok Beğenilen, 3 sütunlu ızgara) ve anı altında Benzer Anılar bölümü',
          'Sağ üstte ••• hızlı erişim menüsü, açılır YouTube/Instagram bağlantıları ve pürüzsüz arayüz iyileştirmeleri',
        ],
      },
      {
        id: 'yukleme-studyo', short: 'Yükleme & Medya', icon: 'clipboard', emoji: '⊞', aura: 'draft', particles: ['⊞', '·', '◇', '✦'],
        title: 'KAPAK SEÇİCİ, ÖNCE/SONRA, SPOİLER & FİLTRELER',
        text: 'Videonun istediğin karesini kapak fotoğrafı seç, 2 fotoğrafta Önce/Sonra kıyaslama sürgüsü aç, spoiler içerikleri bulanık perdeyle gizle, 6 renk filtresi uygula ve 30 güne kadar ileri tarihe zamanla.',
        bullets: [
          'Video kapak karesi seçici, 2 fotoğraflı Önce/Sonra kıyaslama sürgüsü ve tıklanınca açılan Spoiler bulanıklaştırma perdesi',
          '6 renk filtresi, fotoğraf/story çizim ve sticker editörü, geniş odak noktası seçici ve kişi etiketleme (5 kişi)',
          'Zamanlanmış paylaşım (30 güne kadar) ve görsel alt metni desteği',
        ],
      },
      {
        id: 'oturum-tasarruf', short: 'Bildirim & Güvenlik', icon: 'video', emoji: '▶', aura: 'bell', particles: ['▶', '·', '○', '◇'],
        title: 'İNCE BİLDİRİMLER, SESSİZ SAATLER, PASSKEY & YEDEK',
        text: 'Hangi bildirimleri almak istediğini tür bazında seç ve Türkiye saatine göre Sessiz Saatler (Rahatsız Etme) belirle. Passkey ile şifresiz giriş yap, anılarını arşivle ve tek tıkla .zip olarak yedekle.',
        bullets: [
          'İnce bildirim ayarları (beğeni, yorum, yanıt, bahsetme, tepki, takip, ortak, anlık, alıntı) ve Sessiz Saatler (Rahatsız Etme)',
          'Passkey (WebAuthn) ile şifresiz giriş + aktif oturumlar ve cihazları tek tek kapatma',
          'Anı arşivleme (silmeden gizleme), tek tıkla .zip anı yedeği ve Veri Tasarrufu Modu',
        ],
      },
    ],
  },
];

const LATEST = RELEASES[RELEASES.length - 1];
module.exports = { RELEASES, LATEST, AURAS };
