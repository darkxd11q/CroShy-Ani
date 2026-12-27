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
