// Passkey (WebAuthn: Face ID / Touch ID / Windows Hello) kayıt, yönetim ve giriş uçları.
const {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} = require('@simplewebauthn/server');
const {
  app,
  asyncRoute,
  createRateLimiter,
  crypto,
  issueRememberCookie,
  requireUserApi,
  resolveNext,
  syncThemeCookie,
  users,
} = require('../core');
const passkeys = require('../../passkeys');
const { parseUserAgent } = require('../lib/deviceUa');

const RP_NAME = 'CroShy Anı';
const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const challenges = new Map(); // key -> { challenge, userId, expiresAt }

const pruneTimer = setInterval(() => {
  const now = Date.now();
  for (const [k, v] of challenges) {
    if (v.expiresAt <= now) challenges.delete(k);
  }
}, 60 * 1000);
if (pruneTimer.unref) pruneTimer.unref();

const passkeyLimiter = createRateLimiter({
  name: 'passkeyLimiter',
  windowMs: 10 * 60 * 1000,
  max: 40,
  message: 'Çok fazla passkey denemesi yaptın. Lütfen biraz bekle.',
});

function rpConfigFor(req) {
  const rawProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const proto = rawProto === 'http' || rawProto === 'https' ? rawProto : 'https';
  const rawHost = String(req.headers['x-forwarded-host'] || req.get('host') || 'localhost:3000')
    .split(',')[0]
    .trim();
  const host = /^[a-zA-Z0-9.\-:]+$/.test(rawHost) ? rawHost : 'localhost:3000';
  const hostname = host.replace(/:\d+$/, '').toLowerCase() || 'localhost';
  const rpID = (process.env.WEBAUTHN_RP_ID || hostname).trim();
  const expectedOrigin = process.env.WEBAUTHN_ORIGIN
    ? process.env.WEBAUTHN_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean)
    : `${proto}://${host}`;
  return { rpName: RP_NAME, rpID, expectedOrigin };
}

function saveChallenge(challenge, userId = null) {
  if (challenges.size > 1000) {
    const now = Date.now();
    for (const [k, v] of challenges) if (v.expiresAt <= now) challenges.delete(k);
  }
  const key = crypto.randomBytes(24).toString('base64url');
  challenges.set(key, { challenge, userId, expiresAt: Date.now() + CHALLENGE_TTL_MS });
  return key;
}

function consumeChallenge(key) {
  const rec = challenges.get(String(key || ''));
  challenges.delete(String(key || ''));
  if (!rec || rec.expiresAt <= Date.now()) return null;
  return rec;
}

// ---------- Passkey Yönetimi (girişli kullanıcı) ----------

app.get(
  '/api/passkeys',
  requireUserApi,
  asyncRoute(async (req, res) => {
    const list = await passkeys.listByUser(req.session.userId);
    res.set('Cache-Control', 'no-store');
    res.json({
      passkeys: list.map((p) => ({
        id: p.id,
        deviceName: p.deviceName,
        createdAt: p.createdAt,
        lastUsedAt: p.lastUsedAt,
      })),
    });
  })
);

app.post(
  '/api/passkeys/register/options',
  requireUserApi,
  passkeyLimiter,
  asyncRoute(async (req, res) => {
    const user = await users.findUserById(req.session.userId);
    if (!user) return res.status(401).json({ error: 'Hesap bulunamadı.', loginRequired: true });
    const existing = await passkeys.listByUser(user.id);
    if (existing.length >= 10) {
      return res.status(400).json({ error: 'En fazla 10 passkey ekleyebilirsin.' });
    }
    const { rpName, rpID } = rpConfigFor(req);
    const options = await generateRegistrationOptions({
      rpName,
      rpID,
      userName: user.username,
      userID: new TextEncoder().encode(String(user.id)),
      userDisplayName: user.username,
      attestationType: 'none',
      excludeCredentials: existing.map((p) => ({
        id: p.credentialId,
        transports: Array.isArray(p.transports) ? p.transports : [],
      })),
      authenticatorSelection: {
        residentKey: 'preferred',
        userVerification: 'preferred',
      },
    });
    const challengeId = saveChallenge(options.challenge, user.id);
    req.session.passkeyRegChallengeId = challengeId;
    res.json({ options, challengeId });
  })
);

app.post(
  '/api/passkeys/register/verify',
  requireUserApi,
  passkeyLimiter,
  asyncRoute(async (req, res) => {
    const challengeId = req.body.challengeId || req.session.passkeyRegChallengeId;
    delete req.session.passkeyRegChallengeId;
    const ch = consumeChallenge(challengeId);
    if (!ch || ch.userId !== req.session.userId) {
      return res.status(400).json({ error: 'Kayıt oturumu süresi doldu. Lütfen tekrar dene.' });
    }
    const { rpID, expectedOrigin } = rpConfigFor(req);
    let verification;
    try {
      verification = await verifyRegistrationResponse({
        response: req.body.response,
        expectedChallenge: ch.challenge,
        expectedOrigin,
        expectedRPID: rpID,
        requireUserVerification: false,
      });
    } catch (err) {
      return res.status(400).json({ error: 'Passkey doğrulaması başarısız: ' + (err && err.message ? err.message : 'geçersiz yanıt') });
    }
    if (!verification || !verification.verified || !verification.registrationInfo) {
      return res.status(400).json({ error: 'Passkey doğrulanamadı.' });
    }
    const cred = verification.registrationInfo.credential;
    const deviceName = String(req.body.deviceName || '').trim().slice(0, 60) || parseUserAgent(req.headers['user-agent']);
    const saved = await passkeys.create({
      id: crypto.randomUUID(),
      userId: req.session.userId,
      credentialId: cred.id,
      publicKey: Buffer.from(cred.publicKey).toString('base64url'),
      counter: cred.counter || 0,
      transports: Array.isArray(cred.transports) ? cred.transports : [],
      deviceName,
    });
    res.json({
      ok: true,
      passkey: {
        id: saved.id,
        deviceName: saved.deviceName,
        createdAt: saved.createdAt,
        lastUsedAt: saved.lastUsedAt,
      },
    });
  })
);

async function handleDeletePasskey(req, res) {
  const removed = await passkeys.remove(req.params.id, req.session.userId);
  if (!removed) return res.status(404).json({ error: 'Passkey bulunamadı.' });
  res.json({ ok: true });
}
app.delete('/api/passkeys/:id', requireUserApi, asyncRoute(handleDeletePasskey));
app.post('/api/passkeys/:id/delete', requireUserApi, asyncRoute(handleDeletePasskey));

// ---------- Passkey ile Giriş ----------

app.post(
  '/api/auth/passkey/login/options',
  passkeyLimiter,
  asyncRoute(async (req, res) => {
    const username = String((req.body && req.body.username) || '').trim();
    const { rpID } = rpConfigFor(req);
    let allowCredentials = [];
    let userId = null;

    if (username) {
      const user = await users.findUserByUsername(username);
      if (user) {
        userId = user.id;
        const list = await passkeys.listByUser(user.id);
        allowCredentials = list.map((p) => ({
          id: p.credentialId,
          transports: Array.isArray(p.transports) ? p.transports : [],
        }));
      }
      if (allowCredentials.length === 0) {
        return res.status(404).json({ error: 'Bu kullanıcı için kayıtlı passkey bulunamadı.' });
      }
    }

    const options = await generateAuthenticationOptions({
      rpID,
      allowCredentials,
      userVerification: 'preferred',
    });
    const challengeId = saveChallenge(options.challenge, userId);
    res.json({ options, challengeId });
  })
);

app.post(
  '/api/auth/passkey/login/verify',
  passkeyLimiter,
  asyncRoute(async (req, res) => {
    const ch = consumeChallenge(req.body && req.body.challengeId);
    if (!ch) return res.status(400).json({ error: 'Giriş isteğinin süresi doldu. Tekrar dene.' });

    const response = req.body && req.body.response;
    const credId = response && response.id;
    if (!credId) return res.status(400).json({ error: 'Geçersiz passkey yanıtı.' });

    const pk = await passkeys.findByCredentialId(credId);
    if (!pk) return res.status(401).json({ error: 'Bu passkey kayıtlı değil.' });
    if (ch.userId && pk.userId !== ch.userId) {
      return res.status(401).json({ error: 'Passkey bu hesapla eşleşmiyor.' });
    }

    const user = await users.findUserById(pk.userId);
    if (!user) return res.status(401).json({ error: 'Hesap bulunamadı.' });

    const { rpID, expectedOrigin } = rpConfigFor(req);
    let verification;
    try {
      verification = await verifyAuthenticationResponse({
        response,
        expectedChallenge: ch.challenge,
        expectedOrigin,
        expectedRPID: rpID,
        credential: {
          id: pk.credentialId,
          publicKey: new Uint8Array(Buffer.from(pk.publicKey, 'base64url')),
          counter: Number(pk.counter || 0),
          transports: Array.isArray(pk.transports) ? pk.transports : [],
        },
        requireUserVerification: false,
      });
    } catch (err) {
      return res.status(401).json({ error: 'Passkey doğrulanamadı.' });
    }
    if (!verification || !verification.verified) {
      return res.status(401).json({ error: 'Passkey doğrulanamadı.' });
    }

    const newCounter = verification.authenticationInfo ? verification.authenticationInfo.newCounter : pk.counter;
    passkeys.updateCounter(pk.credentialId, newCounter).catch(() => {});

    req.session.regenerate(async (err) => {
      try {
        if (err) return res.status(500).json({ error: 'Oturum başlatılamadı.' });
        req.session.userId = user.id;
        req.session.username = user.username;
        req.session.device = parseUserAgent(req.headers['user-agent']);
        req.session.lastActiveAt = Date.now();
        if (req.body && req.body.remember) {
          issueRememberCookie(res, { subjectType: 'user', subjectId: user.id, username: user.username }, req);
        }
        await syncThemeCookie(res, user, req);
        const redirect = resolveNext(req, res);
        res.json({ ok: true, redirect });
      } catch (e) {
        console.error('Passkey giriş sonrası hata:', e.message);
        if (!res.headersSent) res.status(500).json({ error: 'Giriş tamamlanamadı.' });
      }
    });
  })
);

module.exports = { rpConfigFor };
