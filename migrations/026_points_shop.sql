-- 026: CroShy Puanı (ücretsiz topluluk aktiflik puanı) ve Profil Stüdyosu Mağazası.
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
create unique index if not exists idx_point_tx_dedupe
  on point_transactions (dedupe_key)
  where dedupe_key is not null;
create index if not exists idx_point_tx_user
  on point_transactions (user_id, created_at desc);

create table if not exists user_unlocked_items (
  id bigserial primary key,
  user_id text not null,
  item_type text not null,
  item_id text not null,
  cost integer not null default 0,
  unlocked_at bigint not null,
  unique (user_id, item_type, item_id)
);
create index if not exists idx_unlocked_items_user
  on user_unlocked_items (user_id);
