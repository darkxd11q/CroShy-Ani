const supabase = require('./supabaseClient');

function isMissingCol(err) {
  return !!(err && (err.code === '42703' || err.code === 'PGRST204'));
}

function fromRow(row) {
  return {
    tokenHash: row.token_hash,
    subjectType: row.subject_type,
    subjectId: row.subject_id,
    username: row.username,
    role: row.role || null,
    createdAt: Number(row.created_at),
    expiresAt: Number(row.expires_at),
    deviceInfo: row.device_info || '',
    lastUsedAt: row.last_used_at ? Number(row.last_used_at) : Number(row.created_at),
  };
}

async function create({ tokenHash, subjectType, subjectId, username, role, createdAt, expiresAt, deviceInfo = '' }) {
  const row = {
    token_hash: tokenHash,
    subject_type: subjectType,
    subject_id: subjectId,
    username,
    role: role || null,
    created_at: createdAt,
    expires_at: expiresAt,
    device_info: String(deviceInfo || '').slice(0, 60),
    last_used_at: createdAt,
  };
  let { error } = await supabase.from('remember_tokens').insert(row);
  if (error && isMissingCol(error)) {
    delete row.device_info;
    delete row.last_used_at;
    ({ error } = await supabase.from('remember_tokens').insert(row));
  }
  if (error) throw error;
}

async function touch(tokenHash, deviceInfo) {
  const patch = { last_used_at: Date.now() };
  if (deviceInfo) patch.device_info = String(deviceInfo).slice(0, 60);
  try {
    const { error } = await supabase.from('remember_tokens').update(patch).eq('token_hash', tokenHash);
    if (error && !isMissingCol(error)) throw error;
  } catch {}
}

// Süresi geçmemiş bir token bulur; yoksa/süresi geçmişse null döner.
async function findValid(tokenHash) {
  const { data, error } = await supabase
    .from('remember_tokens')
    .select('*')
    .eq('token_hash', tokenHash)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  if (data.expires_at < Date.now()) {
    remove(tokenHash).catch(() => {});
    return null;
  }
  return fromRow(data);
}

async function remove(tokenHash) {
  const { error } = await supabase.from('remember_tokens').delete().eq('token_hash', tokenHash);
  if (error) throw error;
}

async function expireSoon(tokenHash, ms) {
  const limit = Date.now() + ms;
  const { error } = await supabase.from('remember_tokens').update({ expires_at: limit }).eq('token_hash', tokenHash).gt('expires_at', limit);
  if (error) throw error;
}

async function purgeExpired() {
  const { error } = await supabase.from('remember_tokens').delete().lt('expires_at', Date.now());
  if (error) throw error;
}

async function removeAllForSubject(subjectType, subjectId) {
  const { error } = await supabase
    .from('remember_tokens')
    .delete()
    .eq('subject_type', subjectType)
    .eq('subject_id', subjectId);
  if (error) throw error;
}

async function listForSubject(subjectType, subjectId, currentTokenHash) {
  if (!subjectId) return [];
  try {
    const { data, error } = await supabase
      .from('remember_tokens')
      .select('*')
      .eq('subject_type', subjectType)
      .eq('subject_id', subjectId)
      .gt('expires_at', Date.now())
      .order('created_at', { ascending: false });
    if (error) return [];
    return (data || []).map((r) => {
      const rec = fromRow(r);
      return {
        id: 'r-' + rec.tokenHash.slice(0, 16),
        device: rec.deviceInfo || 'Bilinmeyen Cihaz',
        lastActiveAt: rec.lastUsedAt || rec.createdAt,
        isCurrent: !!(currentTokenHash && rec.tokenHash === currentTokenHash),
        kind: 'remember',
      };
    });
  } catch {
    return [];
  }
}

async function removeOthersForSubject(subjectType, subjectId, currentTokenHash) {
  if (!subjectId) return 0;
  try {
    let q = supabase
      .from('remember_tokens')
      .select('token_hash')
      .eq('subject_type', subjectType)
      .eq('subject_id', subjectId);
    if (currentTokenHash) q = q.neq('token_hash', currentTokenHash);
    const { data, error } = await q;
    if (error || !Array.isArray(data) || data.length === 0) return 0;
    const hashes = data.map((r) => r.token_hash);
    const { error: delErr } = await supabase.from('remember_tokens').delete().in('token_hash', hashes);
    if (delErr) throw delErr;
    return hashes.length;
  } catch {
    return 0;
  }
}

async function removeOneForSubject(subjectType, subjectId, targetId, currentTokenHash) {
  if (!subjectId || !targetId) return { removed: false, isCurrent: false };
  const needle = String(targetId).trim();
  const matches = (h) => h === needle || ('r-' + h.slice(0, 16)) === needle || h.slice(0, 12) === needle;
  try {
    const { data, error } = await supabase
      .from('remember_tokens')
      .select('token_hash')
      .eq('subject_type', subjectType)
      .eq('subject_id', subjectId);
    if (error || !Array.isArray(data)) return { removed: false, isCurrent: false };
    const hit = data.find((r) => r && r.token_hash && matches(r.token_hash));
    if (!hit) return { removed: false, isCurrent: false };
    if (currentTokenHash && hit.token_hash === currentTokenHash) {
      return { removed: false, isCurrent: true };
    }
    const { error: delErr } = await supabase.from('remember_tokens').delete().eq('token_hash', hit.token_hash);
    if (delErr) throw delErr;
    return { removed: true, isCurrent: false };
  } catch {
    return { removed: false, isCurrent: false };
  }
}

module.exports = {
  create,
  touch,
  findValid,
  remove,
  removeAllForSubject,
  listForSubject,
  removeOthersForSubject,
  removeOneForSubject,
  expireSoon,
  purgeExpired,
};
