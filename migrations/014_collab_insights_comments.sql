-- 014: Ortak gönderi (Collab), anı yorum kapatma/açma ve paylaşım sayacı (Mini İstatistikler).
alter table items add column if not exists collaborator_id text;
alter table items add column if not exists collab_status text check (collab_status in ('pending', 'accepted', 'declined'));
alter table items add column if not exists comments_disabled boolean not null default false;
alter table items add column if not exists share_count integer not null default 0;
create index if not exists idx_items_collaborator on items (collaborator_id) where collaborator_id is not null;
