import crypto from 'node:crypto';
import dotenv from 'dotenv';

dotenv.config();

export const isSupabaseConfigured = Boolean(
  String(process.env.SUPABASE_URL || '').trim() &&
    String(process.env.SUPABASE_ANON_KEY || '').trim() &&
    String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()
);

export function validateEnv() {
  if (!isSupabaseConfigured) {
    console.info(
      '[Mewar Notes Portal] Supabase env vars not configured — running with seeded in-memory database.'
    );
  }
}

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');
const rawServiceKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const derivedServerSecret = rawServiceKey
  ? crypto
      .createHmac('sha256', rawServiceKey)
      .update('mewar-notes-student-session-v1')
      .digest('hex')
  : EPHEMERAL_FALLBACK_SECRET;

export const env = {
  port: Number(process.env.PORT || 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction:
    process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL),
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:3000',
  supabaseUrl: String(process.env.SUPABASE_URL || '').trim(),
  supabaseAnonKey: String(process.env.SUPABASE_ANON_KEY || '').trim(),
  supabaseServiceRoleKey: rawServiceKey,
  studentSessionSecret:
    String(process.env.STUDENT_SESSION_SECRET || '').trim() ||
    derivedServerSecret,
  staffAuthEmailDomain:
    String(process.env.STAFF_AUTH_EMAIL_DOMAIN || '').trim() ||
    'staff.mewaruniversity.internal',
};

function normalizeHost(rawHost) {
  return String(rawHost || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
}

function parseConfiguredHosts() {
  const origins = new Set();
  const hosts = new Set();
  const candidates = [
    env.clientOrigin,
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '',
    process.env.VERCEL_BRANCH_URL ? `https://${process.env.VERCEL_BRANCH_URL}` : '',
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : '',
  ]
    .filter(Boolean)
    .join(',');

  for (const part of candidates.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const withScheme = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    try {
      const u = new URL(withScheme);
      origins.add(u.origin.toLowerCase());
      origins.add(`https://${u.host.toLowerCase()}`);
      origins.add(`http://${u.host.toLowerCase()}`);
      hosts.add(u.host.toLowerCase());
      hosts.add(u.hostname.toLowerCase());
    } catch {
      // Ignore malformed origin entry
    }
  }
  return { origins, hosts };
}

export function isAllowedAppOrigin(rawOrigin, hostHeader, forwardedHostHeader) {
  if (!rawOrigin) return false;
  let parsed;
  try {
    parsed = new URL(String(rawOrigin));
  } catch {
    return false;
  }

  const originLower = parsed.origin.toLowerCase();
  const originHost = parsed.host.toLowerCase();
  const originHostname = parsed.hostname.toLowerCase();

  const configured = parseConfiguredHosts();
  if (
    configured.origins.has(originLower) ||
    configured.hosts.has(originHost) ||
    configured.hosts.has(originHostname)
  ) {
    return true;
  }

  const hostCandidates = [
    normalizeHost(forwardedHostHeader),
    normalizeHost(hostHeader),
  ].filter(Boolean);

  for (const candidate of hostCandidates) {
    if (originHost === candidate || originHostname === candidate.split(':')[0]) {
      return true;
    }
  }

  if (process.env.VERCEL && originHostname.endsWith('.vercel.app')) {
    return hostCandidates.some((c) => c.endsWith('.vercel.app'));
  }

  return false;
}

