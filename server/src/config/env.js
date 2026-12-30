import dotenv from 'dotenv';

dotenv.config();

export const isSupabaseConfigured = Boolean(
  process.env.SUPABASE_URL &&
    process.env.SUPABASE_ANON_KEY &&
    process.env.SUPABASE_SERVICE_ROLE_KEY
);

export function validateEnv() {
  if (!isSupabaseConfigured) {
    console.warn(
      '[AI Studio] Supabase env vars not configured — running with seeded in-memory database.'
    );
  }
}

export const env = {
  port: Number(process.env.PORT || 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:3000',
  supabaseUrl: process.env.SUPABASE_URL || '',
  supabaseAnonKey: process.env.SUPABASE_ANON_KEY || '',
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  studentSessionSecret:
    process.env.STUDENT_SESSION_SECRET ||
    'dev-only-change-student-session-secret-in-production',
  staffAuthEmailDomain:
    process.env.STAFF_AUTH_EMAIL_DOMAIN || 'staff.mewaruniversity.internal',
};
