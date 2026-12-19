// İlgili (benzer) anılar ve önceki/sonraki anı gezintisi için saf yardımcılar.

function findRelatedMemories(items, target, limit = 6) {
  if (!Array.isArray(items) || !target || !target.id) return [];
  const targetTags = new Set((target.tags || []).map((t) => String(t).toLowerCase()));
  const scored = [];

  for (const it of items) {
    if (!it || it.id === target.id) continue;
    let score = 0;
    const tags = Array.isArray(it.tags) ? it.tags : [];
    for (const t of tags) {
      if (targetTags.has(String(t).toLowerCase())) score += 3;
    }
    if (target.userId && it.userId && it.userId === target.userId) score += 2;
    else if (!target.userId && target.uploaderName && it.uploaderName === target.uploaderName) score += 2;
    if (it.type && target.type && it.type === target.type) score += 0.5;
    // Beğeni ve güncellik hafif eşitlik bozucu olarak eklenir
    score += Math.min(2, (Number(it.likes) || 0) * 0.05);
    scored.push({ item: it, score });
  }

  scored.sort(
    (a, b) =>
      b.score - a.score ||
      (Number(b.item.likes) || 0) - (Number(a.item.likes) || 0) ||
      (Number(b.item.createdAt) || 0) - (Number(a.item.createdAt) || 0)
  );
  return scored.slice(0, Math.max(0, limit)).map((x) => x.item);
}

// Onaylı anılar içinde (yeniden eskiye sıralı) hedef anının hemen önceki (daha yeni)
// ve hemen sonraki (daha eski) komşularını döndürür.
function findNeighborMemories(items, targetId) {
  if (!Array.isArray(items) || !targetId) return { prev: null, next: null };
  const ordered = [...items].sort(
    (a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0) || String(b.id).localeCompare(String(a.id))
  );
  const idx = ordered.findIndex((i) => i && i.id === targetId);
  if (idx < 0) return { prev: null, next: null };
  const pick = (it) =>
    it
      ? {
          id: it.id,
          caption: String(it.caption || '').slice(0, 60),
          uploaderName: it.uploaderName || '',
          type: it.type || 'image',
        }
      : null;
  return {
    prev: idx > 0 ? pick(ordered[idx - 1]) : null,
    next: idx < ordered.length - 1 ? pick(ordered[idx + 1]) : null,
  };
}

module.exports = { findRelatedMemories, findNeighborMemories };
