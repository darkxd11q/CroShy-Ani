-- 027: Özel Topluluk Emojileri (:shortcode:).
create table if not exists custom_emojis (
  id bigserial primary key,
  shortcode text not null unique,
  image_url text not null,
  public_id text not null default '',
  created_by text,
  created_at bigint not null
);
create index if not exists idx_custom_emojis_created
  on custom_emojis (created_at desc);
