// Topluluk liderlik tablosu, genel nabız istatistikleri ve profil seviye/seri hesaplayıcıları.
// Tamamen saf fonksiyonlar: veritabanına ekstra tablo gerektirmez, mevcut anı verisiyle çalışır.
const DAY_MS = 24 * 60 * 60 * 1000;
const TR_OFFSET_MS = 3 * 60 * 60 * 1000; // Europe/Istanbul (UTC+3)

const LEVELS = [
  { level: 1, min: 0, title: 'Yeni Kaşif', icon: '🌱' },
  { level: 2, min: 25, title: 'Anı Biriktirici', icon: '📸' },
  { level: 3, min: 80, title: 'Anı Avcısı', icon: '✨' },
  { level: 4, min: 200, title: 'Topluluk Yıldızı', icon: '⭐' },
  { level: 5, min: 450, title: 'Efsane Arşivci', icon: '🔥' },
  { level: 6, min: 900, title: 'CroShy Ustası', icon: '👑' },
];

// Verilen timestamp'in (TR saatine göre) Pazartesi 00:00 tabanlı hafta numarası
function trWeekIndex(ms) {
  const local = new Date(Number(ms) + TR_OFFSET_MS);
  const utcDay = local.getUTCDay(); // 0=Paz .. 6=Cts
  const daysSinceMon = (utcDay + 6) % 7;
  const monMidnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - daysSinceMon);
  return Math.floor(monMidnight / (7 * DAY_MS));
}

function computeCommunityStats(items, now = Date.now()) {
  const list = Array.isArray(items) ? items : [];
  const weekCutoff = now - 7 * DAY_MS;
  const contributors = new Set();
  let totalLikes = 0;
  let thisWeekMemories = 0;
  let totalVideos = 0;
  let totalCarousels = 0;

  for (const it of list) {
    if (!it) continue;
    const key = it.userId || (it.uploaderName ? 'n:' + String(it.uploaderName).toLowerCase() : null);
    if (key) contributors.add(key);
    totalLikes += Number(it.likes) || 0;
    if (Number(it.createdAt) >= weekCutoff) thisWeekMemories += 1;
    if (it.type === 'video') totalVideos += 1;
    if (Array.isArray(it.mediaItems) && it.mediaItems.length > 1) totalCarousels += 1;
  }

  return {
    totalMemories: list.length,
    totalContributors: contributors.size,
    totalLikes,
    thisWeekMemories,
    totalVideos,
    totalCarousels,
  };
}

function computeLeaderboard(items, { period = 'all', limit = 20, now = Date.now(), viewerId = null } = {}) {
  const list = Array.isArray(items) ? items : [];
  const validPeriod = period === 'week' || period === 'month' ? period : 'all';
  const cutoff = validPeriod === 'week' ? now - 7 * DAY_MS : validPeriod === 'month' ? now - 30 * DAY_MS : 0;

  const byUser = new Map();
  for (const it of list) {
    if (!it || (cutoff && Number(it.createdAt) < cutoff)) continue;
    const key = it.userId || (it.uploaderName ? 'n:' + String(it.uploaderName).toLowerCase() : null);
    if (!key) continue;
    let rec = byUser.get(key);
    if (!rec) {
      rec = {
        key,
        userId: it.userId || null,
        username: it.uploaderName || 'üye',
        avatarUrl: it.uploaderAvatar || null,
        nameStyle: it.uploaderStyle || null,
        count: 0,
        likes: 0,
        latestAt: 0,
      };
      byUser.set(key, rec);
    }
    rec.count += 1;
    rec.likes += Number(it.likes) || 0;
    if (Number(it.createdAt) > rec.latestAt) {
      rec.latestAt = Number(it.createdAt);
      if (it.uploaderName) rec.username = it.uploaderName;
      if (it.uploaderAvatar) rec.avatarUrl = it.uploaderAvatar;
      if (it.uploaderStyle) rec.nameStyle = it.uploaderStyle;
    }
  }

  const all = [...byUser.values()];
  const activeSorted = [...all].sort((a, b) => b.count - a.count || b.likes - a.likes || b.latestAt - a.latestAt);
  const likedSorted = [...all].sort((a, b) => b.likes - a.likes || b.count - a.count || b.latestAt - a.latestAt);

  const decorate = (arr) =>
    arr.slice(0, limit).map((u, idx) => ({
      rank: idx + 1,
      userId: u.userId,
      username: u.username,
      avatarUrl: u.avatarUrl,
      nameStyle: u.nameStyle,
      count: u.count,
      likes: u.likes,
    }));

  let myRank = null;
  if (viewerId) {
    const aIdx = activeSorted.findIndex((u) => u.userId === viewerId);
    const lIdx = likedSorted.findIndex((u) => u.userId === viewerId);
    if (aIdx >= 0 || lIdx >= 0) {
      const me = aIdx >= 0 ? activeSorted[aIdx] : likedSorted[lIdx];
      myRank = {
        activeRank: aIdx >= 0 ? aIdx + 1 : null,
        likedRank: lIdx >= 0 ? lIdx + 1 : null,
        count: me.count,
        likes: me.likes,
        totalRanked: all.length,
      };
    }
  }

  return {
    period: validPeriod,
    totalRanked: all.length,
    topActive: decorate(activeSorted),
    topLiked: decorate(likedSorted),
    myRank,
  };
}

function computeProfileLevel(approvedItems, totalLikes, now = Date.now()) {
  const list = Array.isArray(approvedItems) ? approvedItems : [];
  const count = list.length;
  const likesNum = Number(totalLikes) || 0;
  const score = count * 10 + likesNum;

  let current = LEVELS[0];
  let next = null;
  for (let i = 0; i < LEVELS.length; i++) {
    if (score >= LEVELS[i].min) {
      current = LEVELS[i];
      next = LEVELS[i + 1] || null;
    }
  }

  const progressPct = next
    ? Math.min(100, Math.max(0, Math.round(((score - current.min) / (next.min - current.min)) * 100)))
    : 100;

  // Aktif haftalık paylaşım serisi (bu hafta veya geçen haftadan geriye ardışık haftalar)
  const weeks = new Set(list.map((i) => trWeekIndex(i.createdAt)).filter((w) => Number.isFinite(w)));
  const currentWeek = trWeekIndex(now);
  let streakWeeks = 0;
  let cursor = weeks.has(currentWeek) ? currentWeek : weeks.has(currentWeek - 1) ? currentWeek - 1 : null;
  while (cursor !== null && weeks.has(cursor)) {
    streakWeeks += 1;
    cursor -= 1;
  }

  return {
    level: current.level,
    title: current.title,
    icon: current.icon,
    score,
    nextTitle: next ? next.title : null,
    nextAt: next ? next.min : null,
    remainingScore: next ? Math.max(0, next.min - score) : 0,
    progressPct,
    streakWeeks,
  };
}

module.exports = { LEVELS, computeCommunityStats, computeLeaderboard, computeProfileLevel, trWeekIndex };
