-- 029: İnce Bildirim Tercihleri & Sessiz Saatler (Türkiye saati UTC+3).
alter table app_users add column if not exists notification_prefs jsonb not null default '{}'::jsonb;
