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
