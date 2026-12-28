import { createClient } from '@supabase/supabase-js';
import { env } from './env.js';

/**
 * Service-role client for trusted server-side operations (bootstrap, student lookup,
 * loginId -> auth_email resolution, admin user provisioning). Never expose to frontend.
 */
export const supabaseAdmin = createClient(
  env.supabaseUrl,
  env.supabaseServiceRoleKey,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  }
);

/**
 * Anon-key client for Supabase Auth signInWithPassword and refreshSession calls.
 */
export const supabaseAnon = createClient(env.supabaseUrl, env.supabaseAnonKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
  },
});

/**
 * User-scoped Supabase client carrying the authenticated staff member's JWT.
 * Ensures PostgreSQL Row-Level Security (RLS) policies execute under auth.uid().
 */
export function createUserSupabaseClient(accessToken) {
  return createClient(env.supabaseUrl, env.supabaseAnonKey, {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

/**
 * Maps a normalized Staff Login ID to a deterministic internal Supabase Auth email.
 */
export function loginIdToInternalEmail(loginId) {
  const sanitized = String(loginId || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '');
  if (!sanitized) {
    throw new Error('Invalid Login ID format.');
  }
  return `${sanitized}@${env.staffAuthEmailDomain}`;
}
