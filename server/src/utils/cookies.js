import { env } from '../config/env.js';

export const COOKIE_NAMES = {
  staffAccess: 'mu_staff_access',
  staffRefresh: 'mu_staff_refresh',
  studentSession: 'mu_student_session',
};

function baseCookieOptions(res) {
  const req = res?.req;
  const forwardedProto = String(req?.headers?.['x-forwarded-proto'] || '').toLowerCase();
  const isHttps = Boolean(req?.secure) || forwardedProto.includes('https');
  return {
    httpOnly: true,
    sameSite: isHttps ? 'none' : 'lax',
    secure: isHttps,
    path: '/',
  };
}

export function setStaffSessionCookies(res, session) {
  const accessMaxAgeMs =
    typeof session?.expires_in === 'number'
      ? session.expires_in * 1000
      : 60 * 60 * 1000;
  const opts = baseCookieOptions(res);

  res.cookie(COOKIE_NAMES.staffAccess, session.access_token, {
    ...opts,
    maxAge: accessMaxAgeMs,
  });

  if (session.refresh_token) {
    res.cookie(COOKIE_NAMES.staffRefresh, session.refresh_token, {
      ...opts,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
  }

  // Clear any student session cookie so sessions never overlap
  res.clearCookie(COOKIE_NAMES.studentSession, opts);
}

export function setStudentSessionCookie(res, token) {
  const opts = baseCookieOptions(res);
  res.cookie(COOKIE_NAMES.studentSession, token, {
    ...opts,
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });

  // Clear any staff session cookies so sessions never overlap
  res.clearCookie(COOKIE_NAMES.staffAccess, opts);
  res.clearCookie(COOKIE_NAMES.staffRefresh, opts);
}

export function clearAllAuthCookies(res) {
  const opts = baseCookieOptions(res);
  res.clearCookie(COOKIE_NAMES.staffAccess, opts);
  res.clearCookie(COOKIE_NAMES.staffRefresh, opts);
  res.clearCookie(COOKIE_NAMES.studentSession, opts);
}
