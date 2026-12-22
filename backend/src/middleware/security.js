const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { env } = require('../config/env');

// Helmet with a conservative default CSP. Tighten `connectSrc`/`imgSrc` to
// your real Supabase project domain and CDN(s) before going to production.
const helmetMiddleware = helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", 'https://cdnjs.cloudflare.com', 'https://js.paystack.co'],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'https:'],
      connectSrc: ["'self'", env.supabase.url, 'https://api.paystack.co'].filter(Boolean),
      frameSrc: ['https://js.paystack.co', 'https://checkout.paystack.com'],
    },
  },
  crossOriginResourcePolicy: { policy: 'cross-origin' },
});

const LIVE_ROUTES = /^\/api\/v1\/(rider|deliveries|stream|orders\/[^/?]+\/tracking)(?=[/?]|$)/;

// General API rate limiter.
const apiLimiter = rateLimit({
  // Live tracking calls often, so those routes have their own limits below and
  // don't use up the allowance for ordering and browsing.
  skip: (req) => LIVE_ROUTES.test(req.originalUrl),
  windowMs: env.rateLimit.windowMs,
  max: env.rateLimit.max,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many requests. Please try again later.' } },
});

// Stricter limiter for auth endpoints (login, register, password reset)
// to slow down brute-force and credential-stuffing attempts.
const authLimiter = rateLimit({
  windowMs: env.rateLimit.windowMs,
  max: env.rateLimit.authMax,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many attempts. Please wait before trying again.' } },
});

// Very strict limiter for payment initialization to blunt automated abuse.
const paymentLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many payment attempts. Please wait and try again.' } },
});

// Chat-specific limiter — a bit looser than auth but still protects
// against runaway costs from a single client hammering the AI endpoint.
const aiChatLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: { code: 'RATE_LIMITED', message: 'You are sending messages too quickly. Please slow down.' } },
});

const tooFast = { success: false, error: { code: 'RATE_LIMITED', message: 'Too many requests. Please slow down.' } };

// Per address, and generous because phones on one mobile network share one.
const liveLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 240,
  standardHeaders: true,
  legacyHeaders: false,
  message: tooFast,
});

// Per rider. The page sends about six positions a minute.
const locationLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user.id,
  message: tooFast,
});

module.exports = { helmetMiddleware, liveLimiter, locationLimiter, apiLimiter, authLimiter, paymentLimiter, aiChatLimiter };
