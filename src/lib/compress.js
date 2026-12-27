// Yerleşik Node.js zlib (C/C++ tabanlı) ile sıfır bağımlılıklı Brotli / Gzip HTTP sıkıştırma.
const zlib = require('zlib');

const COMPRESSIBLE_RE = /^text\/|application\/(?:javascript|json|xml|manifest\+json)|image\/svg\+xml/i;

function pickEncoding(acceptHeader) {
  const h = String(acceptHeader || '').toLowerCase();
  if (!h) return null;
  if (/\bbr\b/.test(h) && !/\bbr\s*;\s*q\s*=\s*0(?:\.0+)?\b/.test(h)) return 'br';
  if (/\bgzip\b/.test(h) && !/\bgzip\s*;\s*q\s*=\s*0(?:\.0+)?\b/.test(h)) return 'gzip';
  return null;
}

function appendVary(res, value) {
  const existing = res.getHeader('Vary');
  if (!existing) {
    res.setHeader('Vary', value);
    return;
  }
  const str = Array.isArray(existing) ? existing.join(', ') : String(existing);
  const parts = str.split(',').map((s) => s.trim().toLowerCase());
  if (!parts.includes(value.toLowerCase())) {
    res.setHeader('Vary', str + ', ' + value);
  }
}

function toBuffer(chunk, encoding) {
  if (chunk == null) return null;
  if (Buffer.isBuffer(chunk)) return chunk;
  return Buffer.from(String(chunk), typeof encoding === 'string' ? encoding : 'utf8');
}

function createCompressionMiddleware({ threshold = 1024 } = {}) {
  return function compressionMiddleware(req, res, next) {
    if (req.method === 'HEAD') return next();
    const enc = pickEncoding(req.headers['accept-encoding']);
    if (!enc) return next();

    const origWrite = res.write;
    const origEnd = res.end;
    let stream = null;
    let decided = false;

    function cleanup() {
      res.write = origWrite;
      res.end = origEnd;
    }

    function shouldCompress(firstLen) {
      if (res.headersSent) return false;
      if (res.statusCode < 200 || res.statusCode === 204 || res.statusCode === 304) return false;
      if (res.getHeader('Content-Encoding')) return false;
      const ct = String(res.getHeader('Content-Type') || '');
      if (!COMPRESSIBLE_RE.test(ct)) return false;
      const clHeader = res.getHeader('Content-Length');
      const cl = clHeader != null ? Number(clHeader) : NaN;
      if (Number.isFinite(cl) && cl < threshold) return false;
      if (firstLen != null && firstLen < threshold && !Number.isFinite(cl)) return false;
      return true;
    }

    function initStream() {
      res.removeHeader('Content-Length');
      res.setHeader('Content-Encoding', enc);
      appendVary(res, 'Accept-Encoding');

      stream =
        enc === 'br'
          ? zlib.createBrotliCompress({ params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } })
          : zlib.createGzip({ level: 6 });

      stream.on('data', (buf) => {
        if (!res.destroyed) origWrite.call(res, buf);
      });
      stream.on('drain', () => {
        if (!res.destroyed) res.emit('drain');
      });
      stream.on('end', () => {
        if (!res.destroyed) origEnd.call(res);
      });
      stream.on('error', () => {
        if (!res.destroyed) origEnd.call(res);
      });
      res.once('close', () => {
        if (stream && !stream.destroyed) stream.destroy();
      });
    }

    res.write = function patchedWrite(chunk, encoding, cb) {
      if (!decided) {
        decided = true;
        const buf = toBuffer(chunk, encoding);
        const clHeader = res.getHeader('Content-Length');
        const totalHint = clHeader != null ? Number(clHeader) : NaN;
        if (!shouldCompress(Number.isFinite(totalHint) ? totalHint : (buf ? buf.length : 0))) {
          cleanup();
          return origWrite.call(res, chunk, encoding, cb);
        }
        initStream();
      }
      if (stream) return stream.write(chunk, encoding, cb);
      return origWrite.call(res, chunk, encoding, cb);
    };

    res.end = function patchedEnd(chunk, encoding, cb) {
      if (typeof chunk === 'function') {
        cb = chunk;
        chunk = undefined;
        encoding = undefined;
      } else if (typeof encoding === 'function') {
        cb = encoding;
        encoding = undefined;
      }
      if (!decided) {
        decided = true;
        const buf = toBuffer(chunk, encoding);
        const knownLen = buf ? buf.length : 0;
        if (!shouldCompress(knownLen)) {
          cleanup();
          return origEnd.call(res, chunk, encoding, cb);
        }
        initStream();
      }
      if (stream) {
        if (chunk !== undefined) stream.end(chunk, encoding, cb);
        else stream.end(cb);
        return res;
      }
      return origEnd.call(res, chunk, encoding, cb);
    };

    next();
  };
}

module.exports = { createCompressionMiddleware, pickEncoding };
