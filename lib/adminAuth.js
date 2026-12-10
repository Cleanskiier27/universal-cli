import { timingSafeEqual } from 'node:crypto';

export function requireAdmin(req, res, next) {
  const expected = process.env.ADMIN_TOKEN || '';
  if (!expected) return res.status(403).json({ error: 'Admin token not configured' });

  const auth = req.headers.authorization || '';
  const provided = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length === b.length && timingSafeEqual(a, b)) return next();
  return res.status(401).json({ error: 'Unauthorized' });
}
