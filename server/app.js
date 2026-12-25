import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { ZodError } from 'zod';
import { config } from './config.js';
import { AppError, errorBody } from './errors.js';
import { languageMiddleware, t } from './i18n.js';
import { auditApiCalls, apiCors } from './middleware.js';
import { changeEvents } from './services/events.js';
import { zodDetails } from './validate.js';
import authRouter from './routes/auth.js';
import appRouter from './routes/app.js';
import apiV1Router from './routes/v1.js';
import shareRouter from './routes/share.js';
import webhooksRouter from './routes/webhooks.js';
import mcpRouter from './routes/mcp.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);
  app.use(languageMiddleware);

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          baseUri: ["'self'"],
          fontSrc: ["'self'", 'data:'],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
          imgSrc: ["'self'", 'data:'],
          objectSrc: ["'none'"],
          scriptSrc: ["'self'"],
          scriptSrcAttr: ["'none'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          connectSrc: ["'self'"],
          workerSrc: ["'self'"],
          manifestSrc: ["'self'"],
          upgradeInsecureRequests: config.secureCookies ? [] : null,
        },
      },
      crossOriginEmbedderPolicy: false,
      crossOriginOpenerPolicy: { policy: 'same-origin' },
      crossOriginResourcePolicy: { policy: 'same-origin' },
      referrerPolicy: { policy: 'no-referrer' },
      strictTransportSecurity: config.secureCookies
        ? { maxAge: 15552000, includeSubDomains: false }
        : false,
    }),
  );
  app.use(cookieParser());

  app.get('/healthz', (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ status: 'ok' });
  });

  // API responses carry sessions, CSRF tokens, keys or audit data: never cache them.
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  app.use('/api/auth', authRouter);
  app.use('/api/share', shareRouter);
  app.use('/api/webhooks', changeEvents, webhooksRouter);
  app.use('/api/app', changeEvents, appRouter);

  // Audit wraps CORS and auth so rejected calls are logged too.
  app.use('/api/v1', auditApiCalls, apiCors, changeEvents, apiV1Router);
  app.use('/api/mcp', changeEvents, mcpRouter);

  app.use('/api', (req, res, next) => {
    next(new AppError(404, 'not_found', t('errors.routeApi')));
  });

  const distDir = path.resolve(process.cwd(), 'dist');
  const indexFile = path.join(distDir, 'index.html');
  app.use(
    express.static(distDir, {
      index: false,
      fallthrough: true,
      setHeaders(res, filePath) {
        if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        }
        // PWA files must always be revalidated so updates reach installed devices.
        if (filePath.endsWith(`${path.sep}sw.js`)) {
          res.setHeader('Cache-Control', 'no-cache');
          res.setHeader('Service-Worker-Allowed', '/');
        }
        if (filePath.endsWith(`${path.sep}manifest.webmanifest`)) {
          res.setHeader('Cache-Control', 'no-cache');
          res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
        }
      },
    }),
  );

  // SPA fallback: only public static shell, never project data.
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return next(new AppError(404, 'not_found', t('errors.routeUnknown')));
    }
    if (!fs.existsSync(indexFile)) {
      return res
        .status(503)
        .type('text/plain; charset=utf-8')
        .send(t('errors.frontendNotBuilt'));
    }
    res.setHeader('Cache-Control', 'no-cache');
    // Relative path + root avoids dotfile checks on the absolute workspace path.
    return res.sendFile('index.html', { root: distDir, dotfiles: 'deny' });
  });

  // Central error handler. Never leak stack traces or internals to clients.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    let status = 500;
    let code = 'internal_error';
    let message = t('errors.internal');
    let details;

    if (err instanceof AppError) {
      status = err.status;
      code = err.code;
      message = err.message;
      details = err.details;
    } else if (err instanceof ZodError) {
      status = 422;
      code = 'validation_error';
      message = t('errors.validation');
      details = zodDetails(err);
    } else if (err?.type === 'entity.too.large' || err?.status === 413) {
      status = 413;
      code = 'payload_too_large';
      message = t('errors.payloadTooLarge');
    } else if (err?.type === 'entity.parse.failed' || (err instanceof SyntaxError && err?.status === 400)) {
      status = 400;
      code = 'invalid_json';
      message = t('errors.invalidJson');
    } else if (err?.type === 'charset.unsupported' || err?.type === 'encoding.unsupported' || err?.status === 415) {
      status = 415;
      code = 'unsupported_media_type';
      message = t('errors.unsupportedEncoding');
    } else if (typeof err?.code === 'string' && err.code.startsWith('SQLITE_CONSTRAINT')) {
      status = 409;
      code = 'constraint_violation';
      message = t('errors.constraint');
    } else {
      console.error('[erreur]', err);
    }

    const isApi = req.path.startsWith('/api') || req.originalUrl.startsWith('/api');
    if (isApi) {
      return res.status(status).json(errorBody(code, message, details));
    }
    return res.status(status).type('text/plain; charset=utf-8').send(message);
  });

  return app;
}
