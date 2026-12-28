import { env } from '../config/env.js';

export const COOKIE_NAMES = {
  staffAccess: 'mu_staff_access',
  staffRefresh: 'mu_staff_refresh',
  studentSession: 'mu_student_session',
};

function baseCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.isProduction,
    path: '/',
  };
}

export function setStaffSessionCookies(res, session) {
  const accessMaxAgeMs =
    typeof session?.expires_in === 'number'
      ? session.expires_in * 1000
      : 60 * 60 * 1000;

  res.cookie(COOKIE_NAMES.staffAccess, session.access_token, {
    ...baseCookieOptions(),
    maxAge: accessMaxAgeMs,
  });

  if (session.refresh_token) {
    res.cookie(COOKIE_NAMES.staffRefresh, session.refresh_token, {
      ...baseCookieOptions(),
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
  }

  // Clear any student session cookie so sessions never overlap
  res.clearCookie(COOKIE_NAMES.studentSession, baseCookieOptions());
}

export function setStudentSessionCookie(res, token) {
  res.cookie(COOKIE_NAMES.studentSession, token, {
    ...baseCookieOptions(),
    maxAge: 4 * 60 * 60 * 1000,
  });

  // Clear any staff session cookies so sessions never overlap
  res.clearCookie(COOKIE_NAMES.staffAccess, baseCookieOptions());
  res.clearCookie(COOKIE_NAMES.staffRefresh, baseCookieOptions());
}

export function clearAllAuthCookies(res) {
  const opts = baseCookieOptions();
  res.clearCookie(COOKIE_NAMES.staffAccess, opts);
  res.clearCookie(COOKIE_NAMES.staffRefresh, opts);
  res.clearCookie(COOKIE_NAMES.studentSession, opts);
}
