-- Bu dosya migrations/ klasöründeki tüm güncellemelerin birleşimidir.
-- NORMALDE GEREK YOK: DATABASE_URL tanımlıysa sunucu bunları açılışta kendisi uygular.
-- Elle çalıştırmak istersen Supabase > SQL Editor'e olduğu gibi yapıştırabilirsin (tekrar çalıştırılabilir).

-- ===== 001_base.sql =====
-- 001: Temel şema (daha önce elle çalıştırılan supabase-schema.sql). Tamamen tekrar çalıştırılabilir.
-- CroShy Anı — Supabase şema kurulumu
-- Supabase projende: Dashboard > SQL Editor > New query > bu dosyanın tamamını
-- yapıştırıp "Run" de. Tüm tabloları tek seferde oluşturur.
--
-- Not: "users" yerine "app_users" ismi kullanıldı; Supabase'in kendi
-- Auth sistemiyle (auth.users) karışmasın diye. Biz Supabase Auth
-- kullanmıyoruz, kendi basit kullanıcı/şifre sistemimizi bu tabloda tutuyoruz.

create table if not exists items (
  id text primary key,
  url text not null,
  public_id text not null,
  type text not null check (type in ('image', 'video')),
  uploader_name text not null,
  user_id text,
  ip text,
  caption text default '',
  status text not null default 'pending' check (status in ('pending', 'approved')),
  created_at bigint not null
);
create index if not exists idx_items_status on items (status);
create index if not exists idx_items_ip on items (ip);

create table if not exists app_users (
  id text primary key,
  username text not null,
  username_lower text not null unique,
  password_hash text not null,
  created_at bigint not null,
  size_limit_exempt boolean not null default false
);

create table if not exists bans (
  ip text primary key,
  banned_at bigint not null,
  reason text default '',
  usernames jsonb not null default '[]'::jsonb
);

create table if not exists submission_log (
  id bigserial primary key,
  ip text not null,
  ts bigint not null
);
create index if not exists idx_submission_log_ip_ts on submission_log (ip, ts);

create table if not exists likes (
  item_id text not null,
  ip text not null,
  ts bigint not null,
  primary key (item_id, ip)
);

create table if not exists media_views (
  item_id text not null,
  ip text not null,
  ts bigint not null,
  primary key (item_id, ip)
);

-- "Beni hatırla" / otomatik giriş için uzun ömürlü token'lar.
-- Ham token asla saklanmaz, sadece sha256 hash'i saklanır.
create table if not exists remember_tokens (
  token_hash text primary key,
  subject_type text not null check (subject_type in ('admin', 'user')),
  subject_id text not null,
  username text not null,
  created_at bigint not null,
  expires_at bigint not null
);
create index if not exists idx_remember_expires on remember_tokens (expires_at);

-- Admin oturumları için rol bilgisi ("moderator" veya "superadmin");
-- normal kullanıcı token'larında kullanılmaz (null kalır)
alter table remember_tokens add column if not exists role text;

-- Kullanıcıya özel dosya boyutu/süre sınırları (boşsa genel ayarlar geçerli olur)
alter table app_users add column if not exists custom_image_bytes bigint;
alter table app_users add column if not exists custom_video_bytes bigint;
alter table app_users add column if not exists custom_video_duration_sec int;

-- Profilde gösterilen kısa "hakkımda" metni (herkese açık profilde de görünür)
alter table app_users add column if not exists bio text;

-- Admin panelinden verilebilen rozetler. "founder" ve "croshy" rozetine
-- sahip kullanıcılar TÜM site sınırlarından (boyut/süre/günlük limit) muaf
-- tutulur — bkz. server.js effectiveLimitsFor().
alter table app_users add column if not exists badges jsonb not null default '[]'::jsonb;

-- Genel (site geneli) varsayılan ayarlar — tek satırlık basit bir ayar tablosu.
-- Admin panelinden değiştirilebilir; kullanıcıya özel sınır yoksa buradaki
-- değerler kullanılır.
create table if not exists app_settings (
  id int primary key default 1,
  daily_submit_limit int not null default 2,
  max_image_bytes bigint not null default 8912896,
  max_video_bytes bigint not null default 41943040,
  max_video_duration_sec int not null default 150,
  updated_at bigint not null default 0
);
insert into app_settings (id, daily_submit_limit, max_image_bytes, max_video_bytes, max_video_duration_sec, updated_at)
values (1, 2, 8912896, 41943040, 150, 0)
on conflict (id) do nothing;

-- Yeni kayıt olan herkese otomatik verilen rozet zaten kod tarafında
-- ekleniyor; bu satır daha önce kayıt olmuş kullanıcıları da güncelleyip
-- rozeti olmayanlara "member" ekler. Script tekrar çalıştırılsa da
-- güvenlidir (zaten sahip olanları tekrar eklemez).
update app_users
set badges = badges || '["member"]'::jsonb
where not (badges @> '["member"]'::jsonb);

-- Silme işlemleri artık "yumuşak silme" — bir anı silindiğinde hemen
-- kalıcı olarak kaldırılmaz, 24 saat boyunca geri alınabilir durumda
-- bekletilir, süre dolunca Cloudinary'den ve veritabanından tamamen silinir.
alter table items add column if not exists deleted_at bigint;
create index if not exists idx_items_deleted_at on items (deleted_at);

-- ÖZEL/Plus üyelerin seçebildiği alternatif site teması (boşsa varsayılan)
alter table app_users add column if not exists theme text;

-- Tek kullanımlık, 24 saat geçerli rozet kodları (admin panelinde
-- oluşturulur, "/redeem" sayfasından kullanılır).
create table if not exists redeem_codes (
  code text primary key,
  badge text not null check (badge in ('special', 'plus')),
  created_at bigint not null,
  expires_at bigint not null,
  redeemed_by text,
  redeemed_at bigint
);
create index if not exists idx_redeem_expires on redeem_codes (expires_at);

-- Profil fotoğrafı (statik görsel ya da ÖZEL/Plus için GIF)
alter table app_users add column if not exists avatar_url text;
alter table app_users add column if not exists avatar_public_id text;

-- Haftalık rozet ödülleri (her Cuma 17:15'te otomatik dağıtılır).
-- "seen" = ödül kutlama ekranı kullanıcıya gösterildi mi; theme_expires_at =
-- ödül temalarının (Aurora/Kraliyet) bitiş zamanı (ödülden 15 gün sonra).
create table if not exists weekly_awards (
  id bigserial primary key,
  user_id text not null,
  username text not null,
  badge text not null check (badge in ('weekly_active', 'weekly_liked')),
  week_end bigint not null,
  submissions int not null default 0,
  likes int not null default 0,
  awarded_at bigint not null,
  theme_expires_at bigint not null,
  seen boolean not null default false
);
create index if not exists idx_weekly_awards_user on weekly_awards (user_id, seen);
create index if not exists idx_weekly_awards_theme on weekly_awards (user_id, theme_expires_at);

-- Son haftalık dağıtımın zamanı (aynı hafta iki kez dağıtılmasın diye)
alter table app_settings add column if not exists last_weekly_award bigint not null default 0;

-- İsim rengi (ÖZEL/Plus/haftalık rozet sahipleri): hazır gradyan ya da harf harf renkler
alter table app_users add column if not exists name_style jsonb;

-- Kullanıcı adı değişiklik geçmişi (kullanıcı 14 günde en fazla 2 kez değiştirebilir;
-- admin değişiklikleri sayılmaz)
create table if not exists name_changes (
  id bigserial primary key,
  user_id text not null,
  old_name text not null,
  new_name text not null,
  changed_at bigint not null,
  by_admin boolean not null default false
);
create index if not exists idx_name_changes_user on name_changes (user_id, changed_at);

-- Geri bildirimler (sağ alttaki widget'tan gelir, süper admin görür).
-- thanks_seen=false -> kullanıcı onaylanan/çok beğenilen bildirimi için
-- teşekkür ekranını henüz görmedi.
create table if not exists feedback (
  id bigserial primary key,
  user_id text not null,
  username text not null,
  message text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'loved', 'dismissed')),
  created_at bigint not null,
  reviewed_at bigint,
  thanks_seen boolean not null default true
);
create index if not exists idx_feedback_status on feedback (status, created_at);
create index if not exists idx_feedback_user on feedback (user_id, thanks_seen);

-- Bu tablolara sadece sunucumuz (service_role anahtarıyla) erişiyor;
-- service_role zaten Row Level Security'yi atlar, bu yüzden RLS'i
-- kapalı bırakmak (varsayılan) yeterli ve en basit seçenektir.


-- ===== 002_features.sql =====
-- 002: Hesap bazlı yasak, süreli rozetler, red nedeni, etiketler, oturumlar,
-- bildirimler, yorumlar ve emoji tepkileri.

-- Hesap bazlı yasak (IP yasakları yerine; ortak IP'li mobil kullanıcıları etkilemez)
alter table app_users add column if not exists banned boolean not null default false;
alter table app_users add column if not exists banned_reason text;
alter table app_users add column if not exists banned_at bigint;

-- Süreli rozetler (ör. ÖZEL/Plus 30 gün): { "special": <bitiş ms> }; boş = süresiz
alter table app_users add column if not exists badge_expiry jsonb not null default '{}'::jsonb;
alter table redeem_codes add column if not exists duration_days int;

-- Anılar: red/kaldırma nedeni ve etiketler (#etiket)
alter table items add column if not exists reject_reason text;
alter table items add column if not exists tags text[] not null default '{}';
create index if not exists idx_items_tags on items using gin (tags);

-- Kalıcı oturumlar (sunucu uyuyup uyansa/yeniden başlasa kimse çıkış yapmaz)
create table if not exists sessions (
  sid text primary key,
  sess jsonb not null,
  expire bigint not null
);
create index if not exists idx_sessions_expire on sessions (expire);

-- Bildirimler (çan)
create table if not exists notifications (
  id bigserial primary key,
  user_id text not null,
  type text not null,
  text text not null,
  link text,
  created_at bigint not null,
  read boolean not null default false,
  dedupe_key text
);
create index if not exists idx_notif_user on notifications (user_id, read, created_at desc);
create unique index if not exists uq_notif_dedupe on notifications (user_id, dedupe_key) where dedupe_key is not null;

-- Yorumlar
create table if not exists comments (
  id bigserial primary key,
  item_id text not null,
  user_id text not null,
  body text not null,
  created_at bigint not null
);
create index if not exists idx_comments_item on comments (item_id, created_at);
create index if not exists idx_comments_user on comments (user_id);

-- Emoji tepkileri (bir kullanıcı bir anıya her emojiyle en fazla 1 kez)
create table if not exists reactions (
  item_id text not null,
  user_id text not null,
  emoji text not null,
  created_at bigint not null,
  primary key (item_id, user_id, emoji)
);
create index if not exists idx_reactions_item on reactions (item_id);


-- ===== 003_weekly_award_cron.sql =====
-- 003: Haftalık rozetler artık VERİTABANININ KENDİSİNDE (pg_cron) dağıtılır:
-- Render uyuyor olsa bile her Cuma 17:15'te (Türkiye saati) çalışır.
-- Sunucudaki yedek zamanlayıcı aynı "last_weekly_award" kaydını kullandığı için
-- iki taraf birlikte çalışsa da aynı hafta için ödül ikinci kez verilmez.

create or replace function public.run_weekly_award() returns void
language plpgsql
as $fn$
declare
  local_now timestamp := (now() at time zone 'Europe/Istanbul');
  fri_local timestamp;
  t_ms bigint;
  from_ms bigint;
  now_ms bigint := (extract(epoch from now()) * 1000)::bigint;
  claimed int;
  w record;
begin
  fri_local := date_trunc('week', local_now) + interval '4 days 17 hours 15 minutes';
  if fri_local > local_now then
    fri_local := fri_local - interval '7 days';
  end if;
  t_ms := (extract(epoch from (fri_local at time zone 'Europe/Istanbul')) * 1000)::bigint;
  from_ms := t_ms - 604800000;

  update app_settings set last_weekly_award = t_ms where id = 1 and last_weekly_award < t_ms;
  get diagnostics claimed = row_count;
  if claimed = 0 then
    return;
  end if;

  -- geçen haftanın sahiplerinden rozetleri al
  update app_users
     set badges = (badges - 'weekly_active') - 'weekly_liked'
   where badges ? 'weekly_active' or badges ? 'weekly_liked';

  -- Haftanın Aktifi: dönemde en çok ONAYLI anı paylaşan
  select i.user_id as user_id, count(*)::int as subs, coalesce(sum(l.cnt), 0)::int as like_total
    into w
    from items i
    left join (select item_id, count(*) as cnt from likes group by item_id) l on l.item_id = i.id
   where i.status = 'approved' and i.deleted_at is null and i.user_id is not null
     and i.created_at >= from_ms and i.created_at < t_ms
   group by i.user_id
   order by count(*) desc, coalesce(sum(l.cnt), 0) desc, i.user_id asc
   limit 1;
  if found and exists (select 1 from app_users where id = w.user_id) then
    update app_users set badges = badges || '["weekly_active"]'::jsonb
     where id = w.user_id and not (badges ? 'weekly_active');
    insert into weekly_awards (user_id, username, badge, week_end, submissions, likes, awarded_at, theme_expires_at, seen)
    select u.id, u.username, 'weekly_active', t_ms, w.subs, w.like_total, now_ms, now_ms + 1296000000, false
      from app_users u where u.id = w.user_id;
    insert into notifications (user_id, type, text, link, created_at)
    values (w.user_id, 'badge', 'Haftanın Aktifi rozetini kazandın! 🔥 Ödül temaların profilinde seni bekliyor.', '/profile', now_ms);
  end if;

  -- Haftanın Beğenileni: dönemde paylaştığı anıların beğeni toplamı en yüksek olan
  select i.user_id as user_id, count(*)::int as subs, coalesce(sum(l.cnt), 0)::int as like_total
    into w
    from items i
    left join (select item_id, count(*) as cnt from likes group by item_id) l on l.item_id = i.id
   where i.status = 'approved' and i.deleted_at is null and i.user_id is not null
     and i.created_at >= from_ms and i.created_at < t_ms
   group by i.user_id
   having coalesce(sum(l.cnt), 0) >= 1
   order by coalesce(sum(l.cnt), 0) desc, count(*) desc, i.user_id asc
   limit 1;
  if found and exists (select 1 from app_users where id = w.user_id) then
    update app_users set badges = badges || '["weekly_liked"]'::jsonb
     where id = w.user_id and not (badges ? 'weekly_liked');
    insert into weekly_awards (user_id, username, badge, week_end, submissions, likes, awarded_at, theme_expires_at, seen)
    select u.id, u.username, 'weekly_liked', t_ms, w.subs, w.like_total, now_ms, now_ms + 1296000000, false
      from app_users u where u.id = w.user_id;
    insert into notifications (user_id, type, text, link, created_at)
    values (w.user_id, 'badge', 'Haftanın Beğenileni rozetini kazandın! ⭐ Ödül temaların profilinde seni bekliyor.', '/profile', now_ms);
  end if;
end
$fn$;

-- Her Cuma 14:15 UTC = 17:15 Türkiye saati (pg_cron UTC çalışır). Eklenti
-- kurulamazsa (yetki vb.) sunucu içi zamanlayıcı yedek olarak çalışmaya devam eder.
do $cron$
begin
  create extension if not exists pg_cron;
  begin
    perform cron.unschedule('croshy-weekly-award');
  exception when others then
    null;
  end;
  perform cron.schedule('croshy-weekly-award', '15 14 * * 5', 'select public.run_weekly_award()');
exception when others then
  raise notice 'pg_cron kurulamadi (sunucu yedegi calisacak): %', sqlerrm;
end
$cron$;


-- ===== 004_privacy.sql =====
-- 004: IP adreslerinin saklanma süresini kısalt (KVKK).
-- Yeni sistemde limitler/beğeniler HESABA bağlıdır; IP sadece kısa süreli güvenlik kaydıdır.
update items set ip = null where ip is not null and created_at < (extract(epoch from now()) * 1000 - 2592000000);
delete from submission_log where ts < (extract(epoch from now()) * 1000 - 259200000);
-- eski (IP'ye bağlı) beğenileri geri döndürülemez şekilde takma adlandır; sayıları korunur
update likes set ip = 'h:' || md5('croshy-v1:' || ip) where ip not like 'u:%' and ip not like 'h:%';
-- eski ham IP'li "görüldü" kayıtlarını sil (sadece öneri sıralaması içindi)
delete from media_views where ip not like 'u:%' and ip not like 'h:%';


-- ===== 005_admin_safety.sql =====
-- 005: işlem kaydı (audit log), şikayetler ve kişisel yönetici hesapları (2 adımlı doğrulamalı).

-- Yönetici işlem kaydı: kim, ne zaman, neyi yaptı
create table if not exists audit_log (
  id bigserial primary key,
  actor text not null,
  role text,
  action text not null,
  label text,
  target text,
  details text,
  status int,
  created_at bigint not null
);
create index if not exists idx_audit_created on audit_log (created_at desc);

-- Kullanıcı şikayetleri (anı ya da yorum)
create table if not exists reports (
  id bigserial primary key,
  item_id text not null,
  comment_id bigint,
  reporter_id text not null,
  reason text not null,
  details text,
  status text not null default 'open' check (status in ('open', 'resolved', 'dismissed')),
  created_at bigint not null,
  resolved_by text,
  resolved_at bigint
);
create unique index if not exists uq_reports_once on reports (reporter_id, item_id, coalesce(comment_id, 0));
create index if not exists idx_reports_status on reports (status, created_at);

-- Kişisel yönetici hesapları (ortak şifre yerine); TOTP gizli anahtarı şifreli saklanır
create table if not exists admins (
  id text primary key,
  username text not null,
  username_lower text not null unique,
  password_hash text not null,
  role text not null check (role in ('moderator', 'superadmin')),
  totp_secret text,
  totp_enabled boolean not null default false,
  disabled boolean not null default false,
  must_change_password boolean not null default false,
  created_at bigint not null,
  last_login_at bigint
);


-- ===== 006_scale_recovery.sql =====
-- 006: ölçek (özet görünümleri), kurtarma kodları ve kalıcı hız sınırı sayaçları.

-- Beğeni / yorum sayıları: tüm satırları çekmek yerine öğe başına TEK satır (1000 satır sınırına takılmaz)
create or replace view like_counts as
  select item_id, count(*)::bigint as cnt from likes group by item_id;
create or replace view comment_counts as
  select item_id, count(*)::bigint as cnt from comments group by item_id;

-- Kurtarma kodları (e-postasız şifre sıfırlama): kodlar HASH'li saklanır, bir kez kullanılır
create table if not exists recovery_codes (
  id bigserial primary key,
  user_id text not null,
  code_hash text not null,
  created_at bigint not null,
  used_at bigint
);
create index if not exists idx_recovery_user on recovery_codes (user_id, used_at);

-- Giriş denemesi / hız sınırı sayaçları: sunucu yeniden başlasa da sıfırlanmasın
create table if not exists rate_state (
  name text not null,
  key text not null,
  state jsonb not null,
  expires_at bigint not null,
  primary key (name, key)
);
create index if not exists idx_rate_state_exp on rate_state (expires_at);


-- ===== 007_push.sql =====
-- 007: telefona/tarayıcıya bildirim (web push) abonelikleri.
create table if not exists push_subscriptions (
  id bigserial primary key,
  user_id text not null,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at bigint not null,
  last_used_at bigint
);
create index if not exists idx_push_user on push_subscriptions (user_id);


-- ===== 008_collections_drafts_threads.sql =====
-- 008: koleksiyonlar, taslaklar, yorum zinciri/sabitleme, vitrin anısı, tepki özeti.

-- Taslaklar: items.status artık 'draft' da olabilir (eski CHECK kısıtını kaldırıp genişletir)
do $$
declare r record;
begin
  for r in
    select conname from pg_constraint
    where conrelid = 'items'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%status%'
  loop
    execute format('alter table items drop constraint %I', r.conname);
  end loop;
end $$;
alter table items add constraint items_status_check check (status in ('pending', 'approved', 'draft'));

-- Yorumlar: yanıt zinciri + sabitleme
alter table comments add column if not exists parent_id bigint;
alter table comments add column if not exists pinned_at bigint;
create index if not exists idx_comments_parent on comments (parent_id);

-- Profilde vitrin (sabitlenmiş) anı
alter table app_users add column if not exists pinned_item_id text;

-- Koleksiyonlar (kaydetme listeleri; sadece sahibi görür)
create table if not exists collections (
  id bigserial primary key,
  user_id text not null,
  name text not null,
  name_lower text not null,
  created_at bigint not null,
  unique (user_id, name_lower)
);
create index if not exists idx_collections_user on collections (user_id);
create table if not exists collection_items (
  collection_id bigint not null references collections (id) on delete cascade,
  item_id text not null,
  added_at bigint not null,
  primary key (collection_id, item_id)
);
create index if not exists idx_collection_items_item on collection_items (item_id);

-- Anı başına emoji sayıları (kartlarda "en çok verilen 2 tepki" için)
create or replace view reaction_counts as
  select item_id, emoji, count(*)::bigint as cnt from reactions group by item_id, emoji;


-- ===== 009_release_identity.sql =====
-- 009: güncelleme duyurusu (kim hangi sürümü gördü) ve admin <-> normal hesap bağlantısı.
alter table app_users add column if not exists seen_release text;
alter table admins add column if not exists linked_user_id text;
create index if not exists idx_admins_linked on admins (linked_user_id);


-- ===== 010_identity_links.sql =====
-- 010: normal hesap <-> yönetici hesabı bağlantısı (şifresiz geçiş). admin_key: "db:<yönetici kimliği>" ya da "env:<kullanıcı adı>".
create table if not exists identity_links (
  admin_key text primary key,
  user_id text not null unique,
  created_at bigint not null
);


-- ===== 011_comment_likes_edit.sql =====
-- 011: yorum beğenme (comment_likes) ve yorum düzenleme (comments.edited_at).
alter table comments add column if not exists edited_at bigint;

create table if not exists comment_likes (
  id bigserial primary key,
  comment_id bigint not null references comments (id) on delete cascade, -- yorum silinirse beğenileri de silinir
  user_id text not null,
  created_at bigint not null,
  constraint comment_likes_unique unique (comment_id, user_id) -- bir kişi bir yorumu bir kez beğenir
);
create index if not exists idx_comment_likes_comment on comment_likes (comment_id);


-- ===== 012_multi_media.sql =====
-- 012: Çoklu medya (karusel) desteği — mevcut tekli url/public_id/type kayıtlarıyla %100 geriye dönük uyumlu.
-- Bir anıda en fazla 3 medya (video yoksa en fazla 3 fotoğraf; video varsa en fazla 1 video + en fazla 2 fotoğraf).
alter table items add column if not exists media_items jsonb not null default '[]'::jsonb;


-- ===== 013_user_blocks.sql =====
-- 013: Kullanıcı engelleme / sessize alma (user_blocks).
create table if not exists user_blocks (
  blocker_id text not null,
  blocked_id text not null,
  created_at bigint not null,
  primary key (blocker_id, blocked_id)
);
create index if not exists idx_user_blocks_blocker on user_blocks (blocker_id);


-- ===== 014_collab_insights_comments.sql =====
-- 014: Ortak gönderi (Collab), anı yorum kapatma/açma ve paylaşım sayacı (Mini İstatistikler).
alter table items add column if not exists collaborator_id text;
alter table items add column if not exists collab_status text check (collab_status in ('pending', 'accepted', 'declined'));
alter table items add column if not exists comments_disabled boolean not null default false;
alter table items add column if not exists share_count integer not null default 0;
create index if not exists idx_items_collaborator on items (collaborator_id) where collaborator_id is not null;


-- ===== 015_stories.sql =====
-- 015: 24 saatlik "Anlık" şeridi (Stories) ve izlenme kayıtları (herkese açık).
create table if not exists stories (
  id text primary key,
  user_id text not null,
  username text not null,
  url text not null,
  public_id text,
  type text not null check (type in ('image', 'video')),
  caption text not null default '',
  created_at bigint not null,
  expires_at bigint not null
);
create index if not exists idx_stories_active on stories (expires_at desc, created_at desc);
create index if not exists idx_stories_user on stories (user_id, created_at desc);

create table if not exists story_views (
  story_id text not null references stories (id) on delete cascade,
  viewer_id text not null,
  viewed_at bigint not null,
  primary key (story_id, viewer_id)
);
create index if not exists idx_story_views_story on story_views (story_id, viewed_at desc);


-- ===== 016_profile_socials_song.sql =====
-- 016: Profil sosyal medya bağlantıları ve favori şarkı kartı.
alter table app_users add column if not exists social_links jsonb not null default '{}'::jsonb;
alter table app_users add column if not exists favorite_song jsonb;


-- ===== 017_profile_customization.sql =====
-- 017: Discord Nitro tarzı profil özelleştirme (afiş, avatar dekorasyonu, profil efekti, çift renkli tema, isim plakası, yazı tipi/efekt, özel durum).
alter table app_users add column if not exists profile_customization jsonb not null default '{}'::jsonb;


-- ===== 018_follows_story_highlights.sql =====
-- 018: Kullanıcı takip sistemi (user_follows), Anlık (Story) tepkileri ve Öne Çıkanlar (Highlights).
create table if not exists user_follows (
  follower_id text not null,
  following_id text not null,
  created_at bigint not null,
  primary key (follower_id, following_id)
);
create index if not exists idx_user_follows_following on user_follows (following_id, created_at desc);
create index if not exists idx_user_follows_follower on user_follows (follower_id);

alter table stories add column if not exists archived boolean not null default false;

create table if not exists story_reactions (
  story_id text not null references stories (id) on delete cascade,
  user_id text not null,
  emoji text not null,
  created_at bigint not null,
  primary key (story_id, user_id)
);
create index if not exists idx_story_reactions_story on story_reactions (story_id);

create table if not exists story_highlights (
  id text primary key,
  user_id text not null,
  title text not null,
  cover_url text,
  created_at bigint not null
);
create index if not exists idx_story_highlights_user on story_highlights (user_id, created_at desc);

create table if not exists story_highlight_items (
  highlight_id text not null references story_highlights (id) on delete cascade,
  story_id text not null references stories (id) on delete cascade,
  added_at bigint not null,
  primary key (highlight_id, story_id)
);
create index if not exists idx_story_highlight_items_story on story_highlight_items (story_id);


-- ===== 019_collections_tags_schedule.sql =====
-- 019: Herkese açık koleksiyonlar, fotoğraf üzerinde kişi etiketleme, odak noktası, alt metni ve zamanlanmış paylaşım.
alter table collections add column if not exists is_public boolean not null default false;

create table if not exists memory_photo_tags (
  id text primary key,
  memory_id text not null,
  media_index int not null default 0,
  tagged_user_id text not null,
  x_pct real not null,
  y_pct real not null,
  created_at bigint not null
);
create index if not exists idx_memory_photo_tags_memory on memory_photo_tags (memory_id, media_index);
create index if not exists idx_memory_photo_tags_user on memory_photo_tags (tagged_user_id);

alter table items add column if not exists focal_x real not null default 50;
alter table items add column if not exists focal_y real not null default 50;
alter table items add column if not exists alt_text text not null default '';
alter table items add column if not exists scheduled_at bigint;
create index if not exists idx_items_scheduled_at on items (scheduled_at) where scheduled_at is not null;


-- ===== 020_session_devices.sql =====
-- 020: Hatırla belirteçlerinde cihaz bilgisi ve son kullanım zamanı (Aktif Oturumlar & Cihaz Yönetimi).
alter table remember_tokens add column if not exists device_info text not null default '';
alter table remember_tokens add column if not exists last_used_at bigint;

-- 021: Anı arşivleme (silmeden gizleme: beğeni, yorum, tepki ve istatistikler korunur).
alter table items add column if not exists archived_at timestamptz;
create index if not exists idx_items_archived_at on items (archived_at) where archived_at is not null;

-- 022: Passkey (WebAuthn: Face ID / Touch ID / Windows Hello) kimlik bilgileri.
create table if not exists user_passkeys (
  id text primary key,
  user_id text not null,
  credential_id text not null unique,
  public_key text not null,
  counter bigint not null default 0,
  transports jsonb not null default '[]'::jsonb,
  device_name text not null default '',
  created_at bigint not null,
  last_used_at bigint
);
create index if not exists idx_user_passkeys_user on user_passkeys (user_id, created_at desc);

-- 023: Kısa sesli yorumlar (en fazla 15 sn).
alter table comments add column if not exists audio_url text;
alter table comments add column if not exists audio_duration_sec real;

-- 024: Video özel kapak karesi, Spoiler/Sürpriz bulanıklaştırma ve Önce/Sonra karşılaştırma modu.
alter table items add column if not exists thumbnail_url text;
alter table items add column if not exists thumbnail_public_id text;
alter table items add column if not exists is_spoiler boolean not null default false;
alter table items add column if not exists spoiler_label text not null default '';
alter table items add column if not exists display_mode text not null default 'carousel';
alter table items add column if not exists compare_labels jsonb not null default '[]'::jsonb;

-- 025: Anıya anı ile yanıt (Quote / Remix Memory).
alter table items add column if not exists quoted_memory_id text references items(id) on delete set null;
create index if not exists idx_items_quoted_memory on items (quoted_memory_id) where quoted_memory_id is not null;

-- 026: CroShy Puanı ve Profil Stüdyosu Mağazası.
alter table app_users add column if not exists points integer not null default 0;
create table if not exists point_transactions (
  id bigserial primary key,
  user_id text not null,
  delta integer not null,
  reason text not null,
  label text not null default '',
  dedupe_key text,
  created_at bigint not null
);
create unique index if not exists idx_point_tx_dedupe on point_transactions (dedupe_key) where dedupe_key is not null;
create index if not exists idx_point_tx_user on point_transactions (user_id, created_at desc);

create table if not exists user_unlocked_items (
  id bigserial primary key,
  user_id text not null,
  item_type text not null,
  item_id text not null,
  cost integer not null default 0,
  unlocked_at bigint not null,
  unique (user_id, item_type, item_id)
);
create index if not exists idx_unlocked_items_user on user_unlocked_items (user_id);

-- 027: Özel Topluluk Emojileri (:shortcode:).
create table if not exists custom_emojis (
  id bigserial primary key,
  shortcode text not null unique,
  image_url text not null,
  public_id text not null default '',
  created_by text,
  created_at bigint not null
);
create index if not exists idx_custom_emojis_created on custom_emojis (created_at desc);

-- 028: Yorumlarda GIF desteği.
alter table comments add column if not exists gif_url text;

-- 029: İnce Bildirim Tercihleri & Sessiz Saatler.
alter table app_users add column if not exists notification_prefs jsonb not null default '{}'::jsonb;

-- 030: Kopya Görsel Tespiti (dHash) & Akıllı Moderasyon Uyarıları.
alter table items add column if not exists media_hash text;
alter table items add column if not exists mod_flags jsonb not null default '[]'::jsonb;
create index if not exists idx_items_media_hash on items (media_hash) where media_hash is not null;
