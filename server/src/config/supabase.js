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

function isTransientNetworkError(err) {
  if (!err) return false;
  const name = String(err.name || '');
  const msg = String(err.message || '').toLowerCase();
  const code = String(err.code || err.cause?.code || '').toUpperCase();
  return (
    name === 'AbortError' ||
    name === 'TimeoutError' ||
    msg.includes('fetch failed') ||
    msg.includes('aborted') ||
    msg.includes('timed out') ||
    msg.includes('network') ||
    ['ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN', 'ENOTFOUND', 'UND_ERR_CONNECT_TIMEOUT'].includes(code)
  );
}

async function resilientSupabaseFetch(input, init = {}) {
  const method = String(init?.method || 'GET').toUpperCase();
  const urlStr = typeof input === 'string' ? input : String(input?.url || '');
  const canRetry =
    method === 'GET' ||
    method === 'HEAD' ||
    urlStr.includes('/auth/v1/token') ||
    urlStr.includes('/auth/v1/user');

  const maxAttempts = canRetry ? 2 : 1;
  let lastError = null;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 16000);

    const upstreamSignal = init?.signal;
    const onUpstreamAbort = () => controller.abort();
    if (upstreamSignal) {
      if (upstreamSignal.aborted) {
        clearTimeout(timeoutId);
        throw new DOMException('Aborted', 'AbortError');
      }
      upstreamSignal.addEventListener('abort', onUpstreamAbort, { once: true });
    }

    try {
      const response = await fetch(input, {
        ...init,
        signal: controller.signal,
      });

      if (
        canRetry &&
        attempt === 0 &&
        [502, 503, 504].includes(response.status)
      ) {
        await new Promise((r) => setTimeout(r, 350));
        continue;
      }

      return response;
    } catch (err) {
      lastError = err;
      if (upstreamSignal?.aborted) {
        throw err;
      }
      if (canRetry && attempt === 0 && isTransientNetworkError(err)) {
        await new Promise((r) => setTimeout(r, 350));
        continue;
      }
      throw err;
    } finally {
      clearTimeout(timeoutId);
      if (upstreamSignal) {
        upstreamSignal.removeEventListener('abort', onUpstreamAbort);
      }
    }
  }

  throw lastError || new Error('Supabase request failed');
}

if (isSupabaseConfigured) {
  try {
    if (!/^https?:\/\//i.test(env.supabaseUrl)) {
      throw new Error('SUPABASE_URL must start with http:// or https://');
    }
    realAdmin = createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
      global: {
        fetch: resilientSupabaseFetch,
      },
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
    realAnon = createClient(env.supabaseUrl, env.supabaseAnonKey, {
      global: {
        fetch: resilientSupabaseFetch,
      },
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  } catch (err) {
    console.error(
      `[Mewar Notes Portal] Supabase configuration error (${err?.message || 'invalid'}) — using seeded in-memory database.`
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
      fetch: resilientSupabaseFetch,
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
