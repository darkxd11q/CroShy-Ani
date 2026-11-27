// Yönetici kimliği: veritabanındaki kişisel yönetici hesapları VE .env'deki ana (acil durum) hesaplar.
const admins = require('../../admins');
const identityLinks = require('../../identityLinks');

// Oturumdaki yönetici için bağlantı anahtarı: "db:<id>" ya da "env:<kullanıcı adı>"
function adminKeyOf(sess) {
  if (!sess || !sess.isAdmin) return null;
  if (sess.adminId) return 'db:' + sess.adminId;
  if (sess.envAdminKey) return sess.envAdminKey;
  return sess.username ? 'env:' + String(sess.username).toLowerCase() : null; // .env hesabı (veritabanı kaydı yok)
}

function envAdmins() {
  return [
    { name: process.env.ADMIN_USERNAME || 'admin', role: 'moderator', enabled: !!process.env.ADMIN_PASSWORD },
    { name: process.env.SUPERADMIN_USERNAME || 'dxrks91', role: 'superadmin', enabled: !!process.env.SUPERADMIN_PASSWORD },
  ];
}

// Anahtardan oturum açılacak yönetici bilgisini üretir (devre dışı / yapılandırması kalkmışsa null)
async function resolveAdmin(adminKey) {
  if (!adminKey) return null;
  if (adminKey.startsWith('db:')) {
    const a = await admins.findById(adminKey.slice(3));
    if (!a || a.disabled) return null;
    return { kind: 'db', adminId: a.id, username: a.username, role: a.role, totpEnabled: !!a.totpEnabled, totpSecret: a.totpSecret };
  }
  if (adminKey.startsWith('env:')) {
    const name = adminKey.slice(4);
    const e = envAdmins().find((x) => x.enabled && x.name.toLowerCase() === name);
    return e ? { kind: 'env', envAdminKey: adminKey, username: e.name, role: e.role, totpEnabled: false } : null;
  }
  return null;
}

async function computeSwitchInfo(sess) {
  const none = { canSwitch: null, switchNeedsTotp: false };
  if (!sess) return none;
  if (sess.userId) {
    const link = await identityLinks.findByUser(sess.userId);
    const a = link && (await resolveAdmin(link.adminKey));
    return a ? { canSwitch: 'admin', switchNeedsTotp: !!a.totpEnabled } : none;
  }
  const key = adminKeyOf(sess);
  if (key) {
    const link = await identityLinks.findByAdmin(key);
    if (link) return { canSwitch: 'user', switchNeedsTotp: false };
  }
  return none;
}

module.exports = { adminKeyOf, resolveAdmin, computeSwitchInfo };
