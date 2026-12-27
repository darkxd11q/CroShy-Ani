-- 018: Kullanıcı takip sistemi (user_follows), Anlık (Story) tepkileri ve Öne Çıkanlar (Highlights).

create table if not exists user_follows (
  follower_id text not null,
  following_id text not null,
  created_at bigint not null,
  primary key (follower_id, following_id)
);
create index if not exists idx_user_follows_following on user_follows (following_id, created_at desc);
create index if not exists idx_user_follows_follower on user_follows (follower_id);

alter table stories add column if not exists archived boolean not null default false;

create table if not exists story_reactions (
  story_id text not null references stories (id) on delete cascade,
  user_id text not null,
  emoji text not null,
  created_at bigint not null,
  primary key (story_id, user_id)
);
create index if not exists idx_story_reactions_story on story_reactions (story_id);

create table if not exists story_highlights (
  id text primary key,
  user_id text not null,
  title text not null,
  cover_url text,
  created_at bigint not null
);
create index if not exists idx_story_highlights_user on story_highlights (user_id, created_at desc);

create table if not exists story_highlight_items (
  highlight_id text not null references story_highlights (id) on delete cascade,
  story_id text not null references stories (id) on delete cascade,
  added_at bigint not null,
  primary key (highlight_id, story_id)
);
create index if not exists idx_story_highlight_items_story on story_highlight_items (story_id);
