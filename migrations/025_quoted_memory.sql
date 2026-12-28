-- 025: Anıya anı ile yanıt (Quote / Remix Memory).
alter table items add column if not exists quoted_memory_id text references items(id) on delete set null;
create index if not exists idx_items_quoted_memory on items (quoted_memory_id) where quoted_memory_id is not null;
