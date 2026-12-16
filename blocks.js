// Kullanıcı engelleme / sessize alma veri katmanı (user_blocks tablosu).
const supabase = require('./supabaseClient');
const { fetchAll } = require('./pager');

async function getBlockedIds(blockerId) {
  if (!blockerId) return new Set();
  try {
    const rows = await fetchAll(supabase, 'user_blocks', 'blocked_id', (q) => q.eq('blocker_id', blockerId).order('blocked_id'));
    return new Set(rows.map((r) => r.blocked_id));
  } catch {
    return new Set();
  }
}

async function isBlocked(blockerId, blockedId) {
  if (!blockerId || !blockedId || blockerId === blockedId) return false;
  try {
    const { data, error } = await supabase
      .from('user_blocks')
      .select('blocked_id')
      .eq('blocker_id', blockerId)
      .eq('blocked_id', blockedId)
      .maybeSingle();
    if (error) throw error;
    return !!data;
  } catch {
    return false;
  }
}

async function toggleBlock(blockerId, blockedId) {
  const { data: existing, error } = await supabase
    .from('user_blocks')
    .select('blocked_id')
    .eq('blocker_id', blockerId)
    .eq('blocked_id', blockedId)
    .maybeSingle();
  if (error) throw error;

  if (existing) {
    const { error: delErr } = await supabase
      .from('user_blocks')
      .delete()
      .eq('blocker_id', blockerId)
      .eq('blocked_id', blockedId);
    if (delErr) throw delErr;
    return { blocked: false };
  }

  const { error: insErr } = await supabase
    .from('user_blocks')
    .insert({ blocker_id: blockerId, blocked_id: blockedId, created_at: Date.now() });
  if (insErr && insErr.code !== '23505') throw insErr;
  return { blocked: true };
}

async function listBlocked(blockerId) {
  if (!blockerId) return [];
  const { data, error } = await supabase
    .from('user_blocks')
    .select('blocked_id, created_at')
    .eq('blocker_id', blockerId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []).map((r) => ({ blockedId: r.blocked_id, createdAt: Number(r.created_at) }));
}

async function removeAllForUser(userId) {
  if (!userId) return;
  await supabase.from('user_blocks').delete().eq('blocker_id', userId);
  await supabase.from('user_blocks').delete().eq('blocked_id', userId);
}

module.exports = { getBlockedIds, isBlocked, toggleBlock, listBlocked, removeAllForUser };
