-- 020: Hatırla belirteçlerinde cihaz bilgisi ve son kullanım zamanı (Aktif Oturumlar & Cihaz Yönetimi).

alter table remember_tokens add column if not exists device_info text not null default '';
alter table remember_tokens add column if not exists last_used_at bigint;
