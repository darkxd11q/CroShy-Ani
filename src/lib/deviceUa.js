// User-Agent dizgisinden kısa, okunaklı tarayıcı / cihaz özeti üretir.
function parseUserAgent(rawUa) {
  const ua = String(rawUa || '').trim();
  if (!ua) return 'Bilinmeyen Cihaz';

  let browser = 'Tarayıcı';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/Firefox\//i.test(ua) || /FxiOS/i.test(ua)) browser = 'Firefox';
  else if (/Chrome\/|CriOS/i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
  else if (/Safari\//i.test(ua) && !/Chrome\/|CriOS/i.test(ua)) browser = 'Safari';
  else if (/Mobile/i.test(ua)) browser = 'Mobil Tarayıcı';

  let os = '';
  if (/iPhone/i.test(ua)) os = 'iPhone';
  else if (/iPad/i.test(ua)) os = 'iPad';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Macintosh|Mac OS X/i.test(ua)) os = 'macOS';
  else if (/CrOS/i.test(ua)) os = 'ChromeOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  const label = os ? `${browser} · ${os}` : browser;
  return label.slice(0, 60);
}

module.exports = { parseUserAgent };
