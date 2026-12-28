-- 024: Video özel kapak karesi, Spoiler/Sürpriz bulanıklaştırma ve Önce/Sonra karşılaştırma modu.
alter table items add column if not exists thumbnail_url text;
alter table items add column if not exists thumbnail_public_id text;
alter table items add column if not exists is_spoiler boolean not null default false;
alter table items add column if not exists spoiler_label text not null default '';
alter table items add column if not exists display_mode text not null default 'carousel';
alter table items add column if not exists compare_labels jsonb not null default '[]'::jsonb;
