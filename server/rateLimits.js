import { config } from './config.js';
import { createRateLimiter } from './middleware.js';

/**
 * Shared limiters for every API-key surface (/api/v1 and /api/mcp): a key or
 * an IP gets one quota no matter which endpoint it calls.
 */
export const apiIpLimiter = createRateLimiter({
  windowMs: config.apiRateLimit.windowMs,
  max: config.apiRateLimit.max * 2,
  name: 'api-ip',
});

export const apiKeyLimiter = createRateLimiter({
  windowMs: config.apiRateLimit.windowMs,
  max: config.apiRateLimit.max,
  name: 'api-key',
});
