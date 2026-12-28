// CroShy Puanı (ücretsiz topluluk aktiflik ekonomisi) ve Profil Stüdyosu Mağazası.
// Gerçek para yoktur: yalnızca topluluk içi aktiflikten kazanılan puanlarla ekstra kozmetikler açılır.
const supabase = require('../../supabaseClient');

const POINT_RULES = {
  approve: { delta: 25, label: 'Anın onaylandı' },
  comment: { delta: 5, label: 'Yorum yazıldı', dailyCap: 10 },
  like: { delta: 2, label: 'Anın beğenildi' },
  weekly_badge: { delta: 100, label: 'Haftalık rozet kazanıldı' },
  feedback_accepted: { delta: 50, label: 'Geri bildirimin kabul edildi' },
};

// Profil Stüdyosu Mağazası — mevcut tüm ücretsiz öğeler ücretsiz kalır; bunlar ekstra açılabilir öğelerdir.
const SHOP_DECORATIONS = [
  { id: 'starlight-crown', type: 'avatarDecoration', label: 'Yıldız Işığı Tacı', cost: 150 },
  { id: 'void-flame', type: 'avatarDecoration', label: 'Boşluk Alevi', cost: 200 },
  { id: 'holo-pulse', type: 'avatarDecoration', label: 'Holo Nabız', cost: 180 },
  { id: 'pixel-spark', type: 'avatarDecoration', label: 'Piksel Kıvılcım', cost: 120 },
];

const SHOP_EFFECTS = [
  { id: 'meteor-shower', type: 'profileEffect', label: 'Meteor Yağmuru', cost: 250 },
  { id: 'sakura-drift', type: 'profileEffect', label: 'Sakura Esintisi', cost: 220 },
  { id: 'matrix-glow', type: 'profileEffect', label: 'Dijital Akış', cost: 200 },
];

const SHOP_NAMEPLATES = [
  { id: 'obsidian', type: 'nameplate', label: 'Obsidyen', cost: 120 },
  { id: 'sakura', type: 'nameplate', label: 'Sakura', cost: 140 },
  { id: 'solar', type: 'nameplate', label: 'Güneş Parıltısı', cost: 160 },
];

const SHOP_ITEMS = [...SHOP_DECORATIONS, ...SHOP_EFFECTS, ...SHOP_NAMEPLATES];
const SHOP_ITEM_MAP = new Map(SHOP_ITEMS.map((it) => [`${it.type}:${it.id}`, it]));

function shopKey(type, id) {
  return `${type}:${id}`;
}

function getShopItem(type, id) {
  return SHOP_ITEM_MAP.get(shopKey(type, id)) || null;
}

function isShopItem(type, id) {
  return SHOP_ITEM_MAP.has(shopKey(type, id));
}

function isSchemaMissingError(err) {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '');
  return (
    code === '42P01' ||
    code === '42703' ||
    code === 'PGRST204' ||
    code === 'PGRST205' ||
    /does not exist|Could not find the/i.test(msg)
  );
}

// Türkiye saatiyle bugünün başlangıcı (UTC+3)
function todayStartTRMs(now = Date.now()) {
  const offset = 3 * 60 * 60 * 1000;
  const shifted = now + offset;
  return shifted - (shifted % (24 * 60 * 60 * 1000)) - offset;
}

function findLockedShopItems(customization, unlockedSet) {
  if (!customization || typeof customization !== 'object') return [];
  const owned = unlockedSet instanceof Set ? unlockedSet : new Set(Array.isArray(unlockedSet) ? unlockedSet : []);
  const checks = [
    ['avatarDecoration', customization.avatarDecoration],
    ['profileEffect', customization.profileEffect],
    ['nameplate', customization.nameplate],
  ];
  const locked = [];
  for (const [type, id] of checks) {
    if (!id || id === 'none') continue;
    const item = getShopItem(type, id);
    if (item && !owned.has(shopKey(type, id))) {
      locked.push(item);
    }
  }
  return locked;
}

async function getUserPointsBalance(userId) {
  if (!userId) return 0;
  const { data, error } = await supabase.from('app_users').select('points').eq('id', userId).maybeSingle();
  if (error) {
    if (isSchemaMissingError(error)) return 0;
    throw error;
  }
  return Math.max(0, Number(data && data.points) || 0);
}

async function getUnlockedKeys(userId) {
  if (!userId) return [];
  const { data, error } = await supabase
    .from('user_unlocked_items')
    .select('item_type, item_id, unlocked_at')
    .eq('user_id', userId);
  if (error) {
    if (isSchemaMissingError(error)) return [];
    throw error;
  }
  return (data || []).map((r) => shopKey(r.item_type, r.item_id));
}

async function listTransactions(userId, limit = 30) {
  if (!userId) return [];
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 30));
  const { data, error } = await supabase
    .from('point_transactions')
    .select('id, delta, reason, label, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(safeLimit);
  if (error) {
    if (isSchemaMissingError(error)) return [];
    throw error;
  }
  return (data || []).map((r) => ({
    id: r.id,
    delta: Number(r.delta) || 0,
    reason: r.reason || '',
    label: r.label || '',
    createdAt: Number(r.created_at) || 0,
  }));
}

async function getUserPointsSummary(userId, { limit = 30 } = {}) {
  const [balance, unlockedKeys, transactions] = await Promise.all([
    getUserPointsBalance(userId).catch(() => 0),
    getUnlockedKeys(userId).catch(() => []),
    listTransactions(userId, limit).catch(() => []),
  ]);
  return { balance, unlockedKeys, transactions };
}

// Suistimal korumalı puan kazandırma:
// - dedupeKey benzersiz indeksle çift sayımı ve sil-tekrar-beğen döngüsünü önler.
// - dailyCap günlük kazanım üst sınırını (ör. yorum başına günde en fazla 10 kez) uygular.
async function awardPoints(userId, ruleKey, { dedupeKey = null, label = null, now = Date.now() } = {}) {
  if (!userId) return { awarded: false, reason: 'no_user' };
  const rule = POINT_RULES[ruleKey];
  if (!rule || rule.delta <= 0) return { awarded: false, reason: 'unknown_rule' };

  try {
    if (rule.dailyCap) {
      const start = todayStartTRMs(now);
      const { count, error: cntErr } = await supabase
        .from('point_transactions')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .eq('reason', ruleKey)
        .gte('created_at', start);
      if (cntErr) {
        if (isSchemaMissingError(cntErr)) return { awarded: false, reason: 'schema_missing' };
        throw cntErr;
      }
      if ((count || 0) >= rule.dailyCap) {
        return { awarded: false, reason: 'daily_cap' };
      }
    }

    const { error: txErr } = await supabase.from('point_transactions').insert({
      user_id: userId,
      delta: rule.delta,
      reason: ruleKey,
      label: label || rule.label,
      dedupe_key: dedupeKey || null,
      created_at: now,
    });
    if (txErr) {
      if (txErr.code === '23505') return { awarded: false, duplicate: true };
      if (isSchemaMissingError(txErr)) return { awarded: false, reason: 'schema_missing' };
      throw txErr;
    }

    const current = await getUserPointsBalance(userId);
    const nextBalance = current + rule.delta;
    const { error: upErr } = await supabase.from('app_users').update({ points: nextBalance }).eq('id', userId);
    if (upErr && !isSchemaMissingError(upErr)) throw upErr;

    return { awarded: true, delta: rule.delta, balance: nextBalance };
  } catch (e) {
    console.error('Puan ekleme hatası:', e && e.message);
    return { awarded: false, error: e && e.message };
  }
}

async function unlockShopItem(userId, itemType, itemId, { now = Date.now() } = {}) {
  const item = getShopItem(itemType, itemId);
  if (!item) return { ok: false, status: 404, error: 'Mağaza öğesi bulunamadı.' };

  const unlocked = await getUnlockedKeys(userId);
  const key = shopKey(item.type, item.id);
  const currentBalance = await getUserPointsBalance(userId);

  if (unlocked.includes(key)) {
    return { ok: true, alreadyUnlocked: true, balance: currentBalance, item, unlockedKeys: unlocked };
  }
  if (currentBalance < item.cost) {
    return {
      ok: false,
      status: 400,
      error: `Yeterli CroShy Puanın yok. (${currentBalance} / ${item.cost} Puan)`,
      balance: currentBalance,
      needed: item.cost - currentBalance,
    };
  }

  const { error: insErr } = await supabase.from('user_unlocked_items').insert({
    user_id: userId,
    item_type: item.type,
    item_id: item.id,
    cost: item.cost,
    unlocked_at: now,
  });
  if (insErr) {
    if (insErr.code === '23505') {
      return { ok: true, alreadyUnlocked: true, balance: currentBalance, item, unlockedKeys: [...new Set([...unlocked, key])] };
    }
    if (isSchemaMissingError(insErr)) {
      return { ok: false, status: 503, error: 'Puan mağazası henüz etkinleştirilmemiş (026 migration gerekir).' };
    }
    throw insErr;
  }

  const nextBalance = Math.max(0, currentBalance - item.cost);
  const { error: upErr } = await supabase.from('app_users').update({ points: nextBalance }).eq('id', userId);
  if (upErr && !isSchemaMissingError(upErr)) throw upErr;

  await supabase
    .from('point_transactions')
    .insert({
      user_id: userId,
      delta: -item.cost,
      reason: 'shop_unlock',
      label: `Stüdyo Mağazası: ${item.label}`,
      dedupe_key: `unlock:${userId}:${key}`,
      created_at: now,
    })
    .then(() => {}, () => {});

  return {
    ok: true,
    alreadyUnlocked: false,
    balance: nextBalance,
    item,
    unlockedKeys: [...unlocked, key],
  };
}

module.exports = {
  POINT_RULES,
  SHOP_DECORATIONS,
  SHOP_EFFECTS,
  SHOP_NAMEPLATES,
  SHOP_ITEMS,
  shopKey,
  getShopItem,
  isShopItem,
  findLockedShopItems,
  todayStartTRMs,
  getUserPointsBalance,
  getUnlockedKeys,
  listTransactions,
  getUserPointsSummary,
  awardPoints,
  unlockShopItem,
};
