const supabase = require('./supabaseClient');

// Bir normal hesap tek bir yönetici kimliğine bağlanabilir (ve tersi).
async function findByUser(userId) {
  if (!userId) return null;
  const { data, error } = await supabase.from('identity_links').select('admin_key').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return data ? { adminKey: data.admin_key } : null;
}
async function findByAdmin(adminKey) {
  if (!adminKey) return null;
  const { data, error } = await supabase.from('identity_links').select('user_id').eq('admin_key', adminKey).maybeSingle();
  if (error) throw error;
  return data ? { userId: data.user_id } : null;
}
async function link(adminKey, userId) {
  const a = await supabase.from('identity_links').delete().eq('admin_key', adminKey);
  if (a.error) throw a.error;
  const b = await supabase.from('identity_links').delete().eq('user_id', userId);
  if (b.error) throw b.error;
  const { error } = await supabase.from('identity_links').insert({ admin_key: adminKey, user_id: userId, created_at: Date.now() });
  if (error) throw error;
}
async function unlink(adminKey) {
  const { error } = await supabase.from('identity_links').delete().eq('admin_key', adminKey);
  if (error) throw error;
}
async function deleteForUser(userId) {
  const { error } = await supabase.from('identity_links').delete().eq('user_id', userId);
  if (error) throw error;
}

module.exports = { findByUser, findByAdmin, link, unlink, deleteForUser };
