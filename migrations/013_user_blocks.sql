-- 013: Kullanıcı engelleme / sessize alma (user_blocks).
create table if not exists user_blocks (
  blocker_id text not null,
  blocked_id text not null,
  created_at bigint not null,
  primary key (blocker_id, blocked_id)
);
create index if not exists idx_user_blocks_blocker on user_blocks (blocker_id);
