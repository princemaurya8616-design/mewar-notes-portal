import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import {
  createUserSupabaseClient,
  supabaseAdmin,
  supabaseAnon,
} from '../config/supabase.js';
import { COOKIE_NAMES, setStaffSessionCookies } from '../utils/cookies.js';
import { fetchStaffProfileWithCompat } from '../utils/schemaCompat.js';

export function getStaffRedirectPath(role) {
  switch (role) {
    case 'chief_admin':
      return '/chief-admin';
    case 'hod':
      return '/hod-dashboard';
    case 'teacher':
      return '/teacher-dashboard';
    default:
      return '/staff-login';
  }
}

export function sanitizeStaffProfile(profile) {
  return {
    id: profile.id,
    loginId: profile.login_id,
    displayName: profile.display_name,
    role: profile.role,
    isTeacher: Boolean(profile.is_teacher),
    avatarUrl: profile.avatar_url || null,
    status: profile.status,
    departmentCode: profile.department_code,
    createdAt: profile.created_at,
  };
}

export function sanitizeStudentProfile(student) {
  return {
    id: student.id,
    murId: student.mur_id,
    rollNo: student.roll_no,
    fullName: student.full_name,
    courseBranchSemYear: student.course_branch_sem_year,
    departmentCode: student.department_code,
    status: student.status,
  };
}

export function parseCookieHeader(cookieHeader = '') {
  const out = {};
  for (const part of String(cookieHeader || '').split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}

function extractQueryToken(req) {
  try {
    const rawUrl = String(req?.url || '');
    const qIndex = rawUrl.indexOf('?');
    if (qIndex < 0) return null;
    const params = new URLSearchParams(rawUrl.slice(qIndex + 1));
    const tok = params.get('token');
    return tok ? tok.trim() : null;
  } catch {
    return null;
  }
}

/**
 * Verifies the staff Supabase Auth JWT (with automatic refresh token rotation)
 * and loads the authoritative role & status from public.staff_profiles.
 */
export async function resolveStaffSession(req, res) {
  const cookies = req.cookies || parseCookieHeader(req.headers?.cookie);
  const bearer = req.headers?.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.slice(7).trim()
    : null;
  const queryToken = extractQueryToken(req);
  const candidates = Array.from(
    new Set([bearer, cookies[COOKIE_NAMES.staffAccess], queryToken].filter(Boolean))
  );
  const refreshToken = cookies[COOKIE_NAMES.staffRefresh] || null;

  let accessToken = null;
  let authUser = null;

  for (const candidate of candidates) {
    const { data, error } = await supabaseAdmin.auth.getUser(candidate);
    if (!error && data?.user) {
      accessToken = candidate;
      authUser = data.user;
      break;
    }
  }

  if (!authUser && refreshToken) {
    const { data, error } = await supabaseAnon.auth.refreshSession({
      refresh_token: refreshToken,
    });
    if (!error && data?.session?.access_token && data?.user) {
      accessToken = data.session.access_token;
      authUser = data.user;
      if (res) {
        setStaffSessionCookies(res, data.session);
      }
    }
  }

  if (!authUser || !accessToken) {
    return null;
  }

  const { data: profile, error: profileErr } =
    await fetchStaffProfileWithCompat({
      client: supabaseAdmin,
      column: 'auth_user_id',
      value: authUser.id,
      authUser,
    });

  if (profileErr || !profile || profile.status !== 'active') {
    return null;
  }

  if (!['chief_admin', 'hod', 'teacher'].includes(profile.role)) {
    return null;
  }

  return { profile, accessToken };
}

/**
 * Verifies the signed student session token (cookie, Bearer header, or WS query)
 * against public.students.
 */
export async function resolveStudentSession(req) {
  const cookies = req.cookies || parseCookieHeader(req.headers?.cookie);
  const bearer = req.headers?.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.slice(7).trim()
    : null;
  const queryToken = extractQueryToken(req);
  const candidates = Array.from(
    new Set([bearer, cookies[COOKIE_NAMES.studentSession], queryToken].filter(Boolean))
  );
  if (candidates.length === 0) return null;

  let verifiedPayload = null;
  for (const token of candidates) {
    try {
      const payload = jwt.verify(token, env.studentSessionSecret);
      if (payload && payload.type === 'student' && payload.sub) {
        verifiedPayload = payload;
        break;
      }
    } catch {
      // Try next token candidate
    }
  }

  if (!verifiedPayload) return null;

  try {
    const { data: student, error } = await supabaseAdmin
      .from('students')
      .select(
        'id, mur_id, roll_no, full_name, course_branch_sem_year, department_code, room_no, status'
      )
      .eq('id', verifiedPayload.sub)
      .eq('status', 'active')
      .maybeSingle();

    if (error || !student) {
      return null;
    }

    return student;
  } catch {
    return null;
  }
}

/**
 * Resolves either an authenticated staff member or an authenticated student
 * from Express req OR a raw Node HTTP upgrade req.
 */
export async function resolvePortalActor(req, res = null) {
  const staffSession = await resolveStaffSession(req, res);
  if (staffSession?.profile) {
    return {
      userType: 'staff',
      staff: staffSession.profile,
      accessToken: staffSession.accessToken,
      id: staffSession.profile.id,
      role: staffSession.profile.role,
      isTeacher: Boolean(staffSession.profile.is_teacher),
      avatarUrl: staffSession.profile.avatar_url || null,
      displayName: staffSession.profile.display_name,
      departmentCode: staffSession.profile.department_code || null,
    };
  }

  const student = await resolveStudentSession(req);
  if (student) {
    return {
      userType: 'student',
      student,
      id: student.id,
      role: 'student',
      isTeacher: false,
      displayName: student.full_name,
      departmentCode: student.department_code || 'GEN',
    };
  }

  return null;
}

/**
 * Route middleware protecting staff endpoints by verified database role.
 */
export function requireStaffAuth(allowedRoles = ['chief_admin', 'hod', 'teacher']) {
  return async (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const resolved = await resolveStaffSession(req, res);
      if (!resolved) {
        return res.status(401).json({
          error: 'Authentication required. Please log in via Staff Login.',
        });
      }

      if (!allowedRoles.includes(resolved.profile.role)) {
        return res.status(403).json({
          error: 'Forbidden. You do not have permission to access this resource.',
        });
      }

      req.staff = resolved.profile;
      req.supabaseAccessToken = resolved.accessToken;
      req.supabaseUser = createUserSupabaseClient(resolved.accessToken);
      return next();
    } catch (err) {
      console.error('Staff auth verification error:', err?.message || err);
      return res.status(500).json({ error: 'Authentication verification failed.' });
    }
  };
}

/**
 * Route middleware protecting student endpoints. Staff tokens are rejected here
 * to keep student and staff sessions strictly isolated.
 */
export async function requireStudentAuth(req, res, next) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const student = await resolveStudentSession(req);
    if (!student) {
      return res.status(401).json({
        error: 'Student session required. Please enter your MUR ID on the homepage.',
      });
    }
    req.student = student;
    return next();
  } catch (err) {
    console.error('Student auth verification error:', err?.message || err);
    return res.status(500).json({ error: 'Student session verification failed.' });
  }
}
