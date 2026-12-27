-- 022: Passkey (WebAuthn: Face ID / Touch ID / Windows Hello) kimlik bilgileri.
create table if not exists user_passkeys (
  id text primary key,
  user_id text not null,
  credential_id text not null unique,
  public_key text not null,
  counter bigint not null default 0,
  transports jsonb not null default '[]'::jsonb,
  device_name text not null default '',
  created_at bigint not null,
  last_used_at bigint
);
create index if not exists idx_user_passkeys_user on user_passkeys (user_id, created_at desc);
