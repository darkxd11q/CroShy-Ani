-- 017: Discord Nitro tarzı profil özelleştirme (afiş, avatar dekorasyonu, profil efekti, çift renkli tema, isim plakası, yazı tipi/efekt, özel durum).
alter table app_users add column if not exists profile_customization jsonb not null default '{}'::jsonb;
