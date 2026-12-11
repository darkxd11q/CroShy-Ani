// "Günlük" haklar Türkiye saatine göre GECE YARISI sıfırlanır (Europe/Istanbul = UTC+3, yaz saati yok).
const TR_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function startOfTodayTR(now = Date.now()) {
  return Math.floor((now + TR_OFFSET_MS) / DAY_MS) * DAY_MS - TR_OFFSET_MS;
}
function nextMidnightTR(now = Date.now()) {
  return startOfTodayTR(now) + DAY_MS;
}

// Göreceli zaman: tarayıcıdaki public/js/time-ago.js ile AYNI kod (tek kaynak)
const timeAgo = require('../../public/js/time-ago.js');
const formatRelativeTime = timeAgo.formatRelativeTime;
// Sunucuda <time title="..."> için tam tarih-saat Türkiye saatiyle yazılır
const formatFullDate = (date) => timeAgo.formatFullDate(date, { timeZone: 'Europe/Istanbul' });

module.exports = { startOfTodayTR, nextMidnightTR, TR_OFFSET_MS, DAY_MS, formatRelativeTime, formatFullDate };
