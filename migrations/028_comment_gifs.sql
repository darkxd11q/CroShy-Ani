-- 028: Yorumlarda GIF desteği.
alter table comments add column if not exists gif_url text;
