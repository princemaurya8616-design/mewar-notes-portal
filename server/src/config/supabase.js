import { createClient } from '@supabase/supabase-js';
import { env, isSupabaseConfigured } from './env.js';
import { createMockSupabaseClient } from './mockSupabase.js';

let useMock = !isSupabaseConfigured;
let mockClientInstance = null;

function getMockClient() {
  if (!mockClientInstance) {
    mockClientInstance = createMockSupabaseClient();
  }
  return mockClientInstance;
}

let realAdmin = null;
let realAnon = null;

async function probeSupabaseConnection(client, timeoutMs = 8000) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const probe = await client
        .from('system_bootstrap_state')
        .select('id')
        .limit(1)
        .abortSignal(controller.signal);

      const msg = String(probe.error?.message || '');
      if (probe.error && msg.includes('AbortError') && attempt === 0) {
        continue;
      }
      return probe;
    } catch (err) {
      if (err?.name === 'AbortError' && attempt === 0) {
        continue;
      }
      return { error: err };
    } finally {
      clearTimeout(timer);
    }
  }
  return { error: new Error('Supabase connection probe timed out') };
}

if (isSupabaseConfigured) {
  try {
    if (!/^https?:\/\//i.test(env.supabaseUrl)) {
      throw new Error('SUPABASE_URL must start with http:// or https://');
    }
    realAdmin = createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
    realAnon = createClient(env.supabaseUrl, env.supabaseAnonKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    // Probe connectivity with generous cold-start timeout; fall back to seeded in-memory DB if unreachable
    const probe = await probeSupabaseConnection(realAdmin, 8000);

    if (probe.error) {
      const msg = String(probe.error.message || '');
      if (
        msg.includes('fetch failed') ||
        msg.includes('AbortError') ||
        msg.includes('timed out') ||
        msg.includes('ENOTFOUND') ||
        msg.includes('ECONNREFUSED') ||
        probe.error.code === 'PGRST205'
      ) {
        console.info(
          '[Mewar Notes Portal] Supabase unreachable or schema not initialized — using seeded in-memory database.'
        );
        useMock = true;
      }
    }
  } catch (err) {
    console.info(
      `[Mewar Notes Portal] Supabase initialization skipped (${err?.message || 'unavailable'}) — using seeded in-memory database.`
    );
    useMock = true;
  }
}

export function isUsingMockDatabase() {
  return useMock;
}

/**
 * Service-role client for trusted server-side operations (bootstrap, student lookup,
 * loginId -> auth_email resolution, admin user provisioning). Never expose to frontend.
 */
export const supabaseAdmin = useMock ? getMockClient() : realAdmin;

/**
 * Anon-key client for Supabase Auth signInWithPassword and refreshSession calls.
 */
export const supabaseAnon = useMock ? getMockClient() : realAnon;

/**
 * User-scoped Supabase client carrying the authenticated staff member's JWT.
 * Ensures PostgreSQL Row-Level Security (RLS) policies execute under auth.uid().
 */
export function createUserSupabaseClient(accessToken) {
  if (useMock) {
    return getMockClient();
  }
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
