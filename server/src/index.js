import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env, validateEnv } from './config/env.js';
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

app.use(
  helmet({
    contentSecurityPolicy: false,
  })
);
app.use(
  cors({
    origin: true,
    credentials: true,
  })
);
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

app.get('/api/health', async (_req, res) => {
  try {
    const [{ count: studentCount, error: stErr }, { data: boot, error: bootErr }] =
      await Promise.all([
        supabaseAdmin
          .from('students')
          .select('id', { count: 'exact', head: true }),
        supabaseAdmin
          .from('system_bootstrap_state')
          .select('chief_admin_initialized, bootstrap_locked')
          .eq('id', 1)
          .maybeSingle(),
      ]);

    const schemaReady = !stErr && !bootErr;
    const mockMode = isUsingMockDatabase();
    return res.json({
      status: 'ok',
      service: 'mewar-university-notes-portal',
      supabaseConnected: !mockMode,
      mode: mockMode ? 'in-memory' : 'supabase',
      schemaReady,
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

if (isUsingMockDatabase()) {
  app.put(
    '/api/mock-storage/:storagePath',
    express.raw({ type: '*/*', limit: '25mb' }),
    (req, res) => {
      const storagePath = decodeURIComponent(req.params.storagePath || '');
      if (!storagePath) {
        return res.status(400).json({ error: 'Missing storage path' });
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
    const file = getMockStorageFile(storagePath);
    if (!file) {
      return res.status(404).json({ error: 'File not found' });
    }
    res.setHeader('Content-Type', file.contentType);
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

if (fs.existsSync(clientDistDir)) {
  app.use(express.static(clientDistDir));
  app.get(/.*/, (_req, res) => {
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
