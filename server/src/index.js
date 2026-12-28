import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env, validateEnv } from './config/env.js';
import authRoutes from './routes/auth.js';
import chiefAdminRoutes from './routes/chiefAdmin.js';
import hodRoutes from './routes/hod.js';
import studentRoutes from './routes/student.js';
import teacherRoutes from './routes/teacher.js';

import { supabaseAdmin } from './config/supabase.js';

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
    origin: env.isProduction ? true : env.clientOrigin,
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
    return res.json({
      status: 'ok',
      service: 'mewar-university-notes-portal',
      supabaseConnected: true,
      schemaReady,
      studentsSeeded: studentCount || 0,
      chiefAdminInitialized: Boolean(boot?.chief_admin_initialized),
    });
  } catch (err) {
    return res.status(500).json({
      status: 'error',
      service: 'mewar-university-notes-portal',
      error: err?.message || 'Health check failed',
    });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/student', studentRoutes);
app.use('/api/chief-admin', chiefAdminRoutes);
app.use('/api/hod', hodRoutes);
app.use('/api/teacher', teacherRoutes);

app.use((_req, res) => {
  res.status(404).json({ error: 'API route not found.' });
});

if (!process.env.VERCEL) {
  app.listen(env.port, () => {
    console.log(
      `[Mewar Notes Portal API] Listening on http://localhost:${env.port}`
    );
  });
}

export default app;
