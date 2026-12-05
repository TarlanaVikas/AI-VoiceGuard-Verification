const rateLimit = require('express-rate-limit');
const config = require('../config/env');

function createRateLimiter() {
  return rateLimit({
    windowMs: config.rateLimitWindowMs,
    max: config.rateLimitMax,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => config.nodeEnv === 'test',
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Too many requests, please slow down and retry shortly.',
        },
      });
    },
  });
}

module.exports = {
  createRateLimiter,
};
