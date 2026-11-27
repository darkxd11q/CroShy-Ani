-- 010: normal hesap <-> yönetici hesabı bağlantısı (şifresiz geçiş). admin_key: "db:<yönetici kimliği>" ya da "env:<kullanıcı adı>".
create table if not exists identity_links (
  admin_key text primary key,
  user_id text not null unique,
  created_at bigint not null
);
