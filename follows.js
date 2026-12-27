// Kullanıcı takip sistemi veri katmanı (user_follows tablosu).
const supabase = require('./supabaseClient');
const { fetchAll } = require('./pager');

function isMissingTable(err) {
  return !!(err && (err.code === '42P01' || err.code === 'PGRST205'));
}

async function isFollowing(followerId, followingId) {
  if (!followerId || !followingId || followerId === followingId) return false;
  try {
    const { data, error } = await supabase
      .from('user_follows')
      .select('following_id')
      .eq('follower_id', followerId)
      .eq('following_id', followingId)
      .maybeSingle();
    if (error) {
      if (isMissingTable(error)) return false;
      throw error;
    }
    return !!data;
  } catch {
    return false;
  }
}

async function countFollowers(userId) {
  if (!userId) return 0;
  try {
    const { count, error } = await supabase
      .from('user_follows')
      .select('follower_id', { count: 'exact', head: true })
      .eq('following_id', userId);
    if (error) {
      if (isMissingTable(error)) return 0;
      throw error;
    }
    return count || 0;
  } catch {
    return 0;
  }
}

async function countFollowing(userId) {
  if (!userId) return 0;
  try {
    const { count, error } = await supabase
      .from('user_follows')
      .select('following_id', { count: 'exact', head: true })
      .eq('follower_id', userId);
    if (error) {
      if (isMissingTable(error)) return 0;
      throw error;
    }
    return count || 0;
  } catch {
    return 0;
  }
}

async function getFollowingIds(followerId) {
  if (!followerId) return new Set();
  try {
    const rows = await fetchAll(supabase, 'user_follows', 'following_id', (q) => q.eq('follower_id', followerId).order('following_id'));
    return new Set(rows.map((r) => r.following_id));
  } catch {
    return new Set();
  }
}

async function toggle(followerId, followingId) {
  if (!followerId || !followingId || followerId === followingId) {
    throw Object.assign(new Error('Kendini takip edemezsin.'), { status: 400 });
  }
  const { data: existing, error } = await supabase
    .from('user_follows')
    .select('following_id')
    .eq('follower_id', followerId)
    .eq('following_id', followingId)
    .maybeSingle();
  if (error) throw error;

  let following;
  if (existing) {
    const { error: delErr } = await supabase
      .from('user_follows')
      .delete()
      .eq('follower_id', followerId)
      .eq('following_id', followingId);
    if (delErr) throw delErr;
    following = false;
  } else {
    const { error: insErr } = await supabase
      .from('user_follows')
      .insert({ follower_id: followerId, following_id: followingId, created_at: Date.now() });
    if (insErr && insErr.code !== '23505') throw insErr;
    following = true;
  }
  const followersCount = await countFollowers(followingId);
  return { following, followersCount };
}

async function removeAllForUser(userId) {
  if (!userId) return;
  try {
    await supabase.from('user_follows').delete().eq('follower_id', userId);
    await supabase.from('user_follows').delete().eq('following_id', userId);
  } catch {}
}

module.exports = { isFollowing, countFollowers, countFollowing, getFollowingIds, toggle, removeAllForUser };
