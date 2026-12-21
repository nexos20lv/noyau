import { Router } from 'express';
import { createRateLimiter } from '../middleware.js';
import { t } from '../i18n.js';
import { resolveShare } from '../services/shares.js';

const router = Router();

const shareLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 120,
  name: 'share',
});

router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  res.set('X-Robots-Tag', 'noindex, nofollow');
  const result = shareLimiter.check(req.ip || req.socket.remoteAddress || 'unknown');
  if (!result.allowed) {
    res.set('Retry-After', String(result.retryAfterSec));
    return res.status(429).json({ error: { code: 'rate_limited', message: t('api.ipRateLimited') } });
  }
  return next();
});

router.get('/:token', (req, res) => {
  res.json({ data: resolveShare(req.params.token) });
});

router.use((req, res) => {
  res.status(404).json({ error: { code: 'not_found', message: t('shares.notFound') } });
});

export default router;
