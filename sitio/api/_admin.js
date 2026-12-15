// Helper compartido (el prefijo "_" evita que Vercel lo exponga como endpoint).
// Protege los endpoints de uso interno (create-invoice, invoice-log) con un token
// de administración. Falla cerrado: si ADMIN_API_TOKEN no está configurado, responde 503.
const crypto = require('crypto');

function safeEqual(a, b) {
  const A = Buffer.from(String(a));
  const B = Buffer.from(String(b));
  if (A.length !== B.length) return false;
  return crypto.timingSafeEqual(A, B);
}

function requireAdmin(req, res) {
  const expected = process.env.ADMIN_API_TOKEN;
  if (!expected) {
    res.status(503).json({ error: 'Endpoint administrativo no configurado' });
    return false;
  }
  const got = (req.headers && (req.headers['x-admin-token'] || req.headers['X-Admin-Token'])) || '';
  if (!got || !safeEqual(got, expected)) {
    res.status(401).json({ error: 'No autorizado' });
    return false;
  }
  return true;
}

module.exports = { requireAdmin, safeEqual };
