// Uygulamayı bir araya getirir (dinlemeye başlamaz — testler de bunu kullanır).
const { app } = require('./core');
require('./routes/cdn'); // oturum ara katmanından ÖNCE: medya istekleri oturum/veritabanına dokunmasın
require('./routes/seo'); // robots.txt, llms.txt, sitemap.xml: oturum/veritabanına dokunmadan hızlı yanıt
require('./middleware');
require('./auditMiddleware');
require('./routes/media');
require('./routes/auth');
require('./routes/passkeys');
require('./routes/admin');
require('./routes/pages');
require('./routes/profile');
require('./routes/community');
require('./routes/uploads');
require('./routes/social');
require('./routes/notifications');
require('./routes/legal');
require('./routes/reports');
require('./routes/recovery');
require('./routes/push');
require('./routes/discover');
require('./routes/stories');
require('./routes/collections');
require('./routes/drafts');
require('./routes/pins');
require('./routes/whatsnew');
require('./routes/identity');
require('./routes/admin_accounts');
require('./routes/notfound');

module.exports = app;
