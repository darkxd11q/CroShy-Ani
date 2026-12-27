-- 023: Kısa sesli yorumlar (en fazla 15 sn).
alter table comments add column if not exists audio_url text;
alter table comments add column if not exists audio_duration_sec real;
