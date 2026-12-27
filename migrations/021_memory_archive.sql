-- 021: Anı arşivleme (silmeden gizleme: beğeni, yorum, tepki ve istatistikler korunur).
alter table items add column if not exists archived_at timestamptz;
create index if not exists idx_items_archived_at on items (archived_at) where archived_at is not null;
