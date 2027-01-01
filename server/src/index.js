import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { env, isAllowedAppOrigin, validateEnv } from './config/env.js';
import { getMockStorageFile, saveMockStorageFile } from './config/mockSupabase.js';
import { attachRealtimeServer } from './realtime/messageHub.js';
import authRoutes from './routes/auth.js';
import chiefAdminRoutes from './routes/chiefAdmin.js';
import hodRoutes from './routes/hod.js';
import messageRoutes from './routes/messages.js';
import studentRoutes from './routes/student.js';
import teacherRoutes from './routes/teacher.js';

import { isUsingMockDatabase, supabaseAdmin } from './config/supabase.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDistDir = path.resolve(__dirname, '../../client/dist');

validateEnv();

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    xFrameOptions: false,
  })
);

app.use((req, res, next) => {
  const origin = req.headers.origin;
  const allowed =
    !origin ||
    isAllowedAppOrigin(origin, req.headers.host, req.headers['x-forwarded-host']);
  cors({
    origin: allowed ? origin || false : false,
    credentials: true,
  })(req, res, next);
});

app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

// Strict same-origin / CSRF protection for all API requests
app.use('/api', (req, res, next) => {
  const secFetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (secFetchSite === 'cross-site') {
    return res
      .status(403)
      .json({ error: 'Cross-site backend access is not permitted.' });
  }

  const origin = req.headers.origin;
  if (
    origin &&
    !isAllowedAppOrigin(origin, req.headers.host, req.headers['x-forwarded-host'])
  ) {
    return res
      .status(403)
      .json({ error: 'Origin not authorized to access backend API.' });
  }

  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const referer = req.headers.referer;
    if (!origin && referer) {
      let refererOrigin = '';
      try {
        refererOrigin = new URL(referer).origin;
      } catch {
        refererOrigin = '';
      }
      if (
        !refererOrigin ||
        !isAllowedAppOrigin(
          refererOrigin,
          req.headers.host,
          req.headers['x-forwarded-host']
        )
      ) {
        return res
          .status(403)
          .json({ error: 'Cross-origin state-changing request blocked.' });
      }
    }
    const hasSessionCookie = Boolean(
      req.cookies?.mu_staff_access ||
        req.cookies?.mu_staff_refresh ||
        req.cookies?.mu_student_session
    );
    if (
      !origin &&
      !referer &&
      hasSessionCookie &&
      secFetchSite &&
      secFetchSite !== 'same-origin' &&
      secFetchSite !== 'same-site'
    ) {
      return res
        .status(403)
        .json({ error: 'Missing request origin verification.' });
    }
  }

  if (req.path !== '/mock-storage' && !req.path.startsWith('/mock-storage/')) {
    res.setHeader('Cache-Control', 'no-store');
  }
  return next();
});

const apiWriteLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  skip: (req) => ['GET', 'HEAD', 'OPTIONS'].includes(req.method),
  standardHeaders: true,
  legacyHeaders: false,
  validate: false,
  keyGenerator: (req) =>
    req.ip ||
    String(req.headers['x-forwarded-for'] || '')
      .split(',')[0]
      .trim() ||
    req.socket?.remoteAddress ||
    'unknown',
  message: {
    error: 'Too many requests. Please wait a moment and try again.',
  },
});

app.use('/api', apiWriteLimiter);

app.get('/api/health', async (_req, res) => {
  try {
    const [
      { count: studentCount, error: stErr },
      { data: boot, error: bootErr },
      { error: msgTableErr },
    ] = await Promise.all([
      supabaseAdmin
        .from('students')
        .select('id', { count: 'exact', head: true }),
      supabaseAdmin
        .from('system_bootstrap_state')
        .select('chief_admin_initialized, bootstrap_locked')
        .eq('id', 1)
        .maybeSingle(),
      supabaseAdmin.from('portal_messages').select('id').limit(1),
    ]);

    const schemaReady = !stErr && !bootErr;
    const mockMode = isUsingMockDatabase();
    return res.json({
      status: 'ok',
      service: 'mewar-university-notes-portal',
      supabaseConnected: !mockMode,
      mode: mockMode ? 'in-memory' : 'supabase',
      supportsWebSocket: !process.env.VERCEL,
      schemaReady,
      messagesPersistence: mockMode
        ? 'in-memory'
        : msgTableErr
          ? 'supabase-audit-compat'
          : 'supabase-portal_messages',
      studentsSeeded: studentCount || 0,
      chiefAdminInitialized: Boolean(boot?.chief_admin_initialized),
      ...(stErr || bootErr
        ? { details: stErr?.message || bootErr?.message }
        : {}),
    });
  } catch (err) {
    return res.status(500).json({
      status: 'error',
      service: 'mewar-university-notes-portal',
      error: err?.message || 'Health check failed',
    });
  }
});

function isSafeStorageKey(rawPath) {
  if (!rawPath || rawPath.length > 512) return false;
  if (rawPath.includes('..') || rawPath.includes('\\') || rawPath.includes('\0')) {
    return false;
  }
  return true;
}

if (isUsingMockDatabase()) {
  app.put(
    '/api/mock-storage/:storagePath',
    express.raw({ type: '*/*', limit: '25mb' }),
    (req, res) => {
      const storagePath = decodeURIComponent(req.params.storagePath || '');
      if (!isSafeStorageKey(storagePath)) {
        return res.status(400).json({ error: 'Invalid storage path' });
      }
      saveMockStorageFile(
        storagePath,
        Buffer.isBuffer(req.body) ? req.body : Buffer.from(req.body || ''),
        req.headers['content-type']
      );
      return res.json({ ok: true });
    }
  );

  app.get('/api/mock-storage/:storagePath', (req, res) => {
    const storagePath = decodeURIComponent(req.params.storagePath || '');
    if (!isSafeStorageKey(storagePath)) {
      return res.status(400).json({ error: 'Invalid storage path' });
    }
    const file = getMockStorageFile(storagePath);
    if (!file) {
      return res.status(404).json({ error: 'File not found' });
    }
    const etag = `"m-${crypto
      .createHash('sha1')
      .update(file.buffer)
      .digest('hex')
      .slice(0, 16)}"`;
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
    if (req.headers['if-none-match'] === etag) {
      return res.status(304).end();
    }
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.send(file.buffer);
  });
}

app.use('/api/auth', authRoutes);
app.use('/api/student', studentRoutes);
app.use('/api/chief-admin', chiefAdminRoutes);
app.use('/api/hod', hodRoutes);
app.use('/api/teacher', teacherRoutes);
app.use('/api/messages', messageRoutes);

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API route not found.' });
});

app.use((err, _req, res, _next) => {
  console.error('Unhandled Express error:', err?.message || err);
  if (res.headersSent) return;
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({
      error: 'Request payload is too large. Please upload the file directly.',
    });
  }
  const status = Number(err?.status || err?.statusCode) || 500;
  res.status(status).json({
    error:
      status >= 500
        ? 'Internal server error. Please try again.'
        : err?.message || 'Request failed.',
  });
});

if (!process.env.VERCEL && fs.existsSync(clientDistDir)) {
  app.use(
    express.static(clientDistDir, {
      setHeaders(res, filePath) {
        const base = path.basename(filePath);
        if (
          base === 'index.html' ||
          base === 'sw.js' ||
          base === 'manifest.webmanifest'
        ) {
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        }
      },
    })
  );
  app.get(/.*/, (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.sendFile(path.join(clientDistDir, 'index.html'));
  });
}

if (!process.env.VERCEL) {
  const httpServer = http.createServer(app);
  attachRealtimeServer(httpServer);
  httpServer.listen(env.port, '0.0.0.0', () => {
    console.log(
      `[Mewar Notes Portal API] Listening on http://0.0.0.0:${env.port} (HTTP + WS /ws/messages)`
    );
  });
}

export default app;
