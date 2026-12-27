// Passkey (WebAuthn) kimlik bilgileri veri katmanı (user_passkeys tablosu).
const supabase = require('./supabaseClient');

function isMissingTable(err) {
  return !!(err && (err.code === '42P01' || err.code === 'PGRST205'));
}

function fromRow(r) {
  return {
    id: r.id,
    userId: r.user_id,
    credentialId: r.credential_id,
    publicKey: r.public_key,
    counter: Number(r.counter || 0),
    transports: Array.isArray(r.transports) ? r.transports : [],
    deviceName: r.device_name || 'Cihaz',
    createdAt: Number(r.created_at || 0),
    lastUsedAt: r.last_used_at ? Number(r.last_used_at) : null,
  };
}

async function listByUser(userId) {
  const { data, error } = await supabase
    .from('user_passkeys')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error) {
    if (isMissingTable(error)) return [];
    throw error;
  }
  return (data || []).map(fromRow);
}

async function findByCredentialId(credentialId) {
  const { data, error } = await supabase
    .from('user_passkeys')
    .select('*')
    .eq('credential_id', String(credentialId || ''))
    .maybeSingle();
  if (error) {
    if (isMissingTable(error)) return null;
    throw error;
  }
  return data ? fromRow(data) : null;
}

async function create({ id, userId, credentialId, publicKey, counter = 0, transports = [], deviceName = '' }) {
  const row = {
    id,
    user_id: userId,
    credential_id: credentialId,
    public_key: publicKey,
    counter: Number(counter || 0),
    transports: Array.isArray(transports) ? transports : [],
    device_name: String(deviceName || 'Cihaz').trim().slice(0, 60) || 'Cihaz',
    created_at: Date.now(),
    last_used_at: null,
  };
  const { data, error } = await supabase.from('user_passkeys').insert(row).select().single();
  if (error) throw error;
  return fromRow(data);
}

async function updateCounter(credentialId, counter) {
  const { error } = await supabase
    .from('user_passkeys')
    .update({ counter: Number(counter || 0), last_used_at: Date.now() })
    .eq('credential_id', credentialId);
  if (error && !isMissingTable(error)) throw error;
}

async function remove(id, userId) {
  const { data, error } = await supabase
    .from('user_passkeys')
    .delete()
    .eq('id', id)
    .eq('user_id', userId)
    .select('id');
  if (error) {
    if (isMissingTable(error)) return false;
    throw error;
  }
  return (data || []).length === 1;
}

module.exports = { listByUser, findByCredentialId, create, updateCounter, remove };
