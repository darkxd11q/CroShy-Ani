// Aynı anıya kısa sürede gelen aynı tür bildirimleri gruplar
// Örn: "ahmet ve 3 kişi daha anını beğendi ❤️"
const DEFAULT_WINDOW_MS = 6 * 60 * 60 * 1000; // 6 saat

function parseNotif(n) {
  if (!n || !n.link || !n.text) return null;
  const link = String(n.link);
  const memMatch = link.match(/^(\/m\/[^#?]+)/);
  if (!memMatch) return null;
  const basePath = memMatch[1];
  const text = String(n.text);

  let m;
  if (n.type === 'like' && (m = text.match(/^(.+?)\s+anını beğendi/))) {
    return { key: `${basePath}|memory_like`, kind: 'memory_like', actor: m[1].trim() };
  }
  if (n.type === 'like' && (m = text.match(/^(.+?)\s+yorumunu beğendi/))) {
    return { key: `${link}|comment_like`, kind: 'comment_like', actor: m[1].trim() };
  }
  if (n.type === 'reaction' && (m = text.match(/^(.+?)\s+anına\s+.+?\s+tepkisi verdi/))) {
    return { key: `${basePath}|reaction`, kind: 'reaction', actor: m[1].trim() };
  }
  if (n.type === 'comment' && (m = text.match(/^(.+?)\s+anına yorum yaptı/))) {
    return { key: `${basePath}|memory_comment`, kind: 'memory_comment', actor: m[1].trim() };
  }
  if (n.type === 'comment' && (m = text.match(/^(.+?)\s+yorumuna yanıt verdi/))) {
    return { key: `${basePath}|comment_reply`, kind: 'comment_reply', actor: m[1].trim() };
  }
  return null;
}

function formatGroupedText(kind, actors) {
  const first = actors[0];
  const others = actors.length - 1;
  switch (kind) {
    case 'memory_like':
      return `${first} ve ${others} kişi daha anını beğendi ❤️`;
    case 'comment_like':
      return `${first} ve ${others} kişi daha yorumunu beğendi ❤️`;
    case 'reaction':
      return `${first} ve ${others} kişi daha anına tepki verdi`;
    case 'memory_comment':
      return `${first} ve ${others} kişi daha anına yorum yaptı`;
    case 'comment_reply':
      return `${first} ve ${others} kişi daha yorumuna yanıt verdi`;
    default:
      return `${first} ve ${others} kişi daha etkileşimde bulundu`;
  }
}

function groupNotifications(items, windowMs = DEFAULT_WINDOW_MS) {
  if (!Array.isArray(items) || items.length === 0) return [];
  const sorted = [...items].sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
  const out = [];
  const activeGroups = new Map();

  for (const n of sorted) {
    const parsed = parseNotif(n);
    if (!parsed || !parsed.actor) {
      out.push({ ...n });
      continue;
    }

    const existing = activeGroups.get(parsed.key);
    const ts = Number(n.createdAt || 0);
    if (existing && existing.oldestAt - ts <= windowMs) {
      existing.items.push(n);
      existing.oldestAt = Math.min(existing.oldestAt, ts);
      if (!existing.actors.includes(parsed.actor)) existing.actors.push(parsed.actor);
      existing.read = existing.read && !!n.read;
    } else {
      const grp = {
        kind: parsed.kind,
        items: [n],
        actors: [parsed.actor],
        latest: n,
        oldestAt: ts,
        read: !!n.read,
      };
      activeGroups.set(parsed.key, grp);
      out.push(grp);
    }
  }

  return out.map((entry) => {
    if (!entry.items) return entry;
    if (entry.actors.length <= 1) {
      return { ...entry.latest, read: entry.read };
    }
    return {
      id: entry.latest.id,
      type: entry.latest.type,
      text: formatGroupedText(entry.kind, entry.actors),
      link: entry.latest.link,
      createdAt: entry.latest.createdAt,
      read: entry.read,
      groupedCount: entry.actors.length,
    };
  });
}

module.exports = { groupNotifications, DEFAULT_WINDOW_MS };
