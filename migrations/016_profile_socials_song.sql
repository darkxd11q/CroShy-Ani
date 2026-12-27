-- 016: Profil sosyal medya bağlantıları ve favori şarkı kartı.
alter table app_users add column if not exists social_links jsonb not null default '{}'::jsonb;
alter table app_users add column if not exists favorite_song jsonb;
