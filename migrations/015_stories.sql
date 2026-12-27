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
