-- 030: Kopya Görsel Tespiti (dHash) & Akıllı Moderasyon Uyarıları.
alter table items add column if not exists media_hash text;
alter table items add column if not exists mod_flags jsonb not null default '[]'::jsonb;
create index if not exists idx_items_media_hash on items (media_hash) where media_hash is not null;
