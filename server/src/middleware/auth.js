import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import {
  createUserSupabaseClient,
  supabaseAdmin,
  supabaseAnon,
} from '../config/supabase.js';
import { COOKIE_NAMES, setStaffSessionCookies } from '../utils/cookies.js';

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

/**
 * Verifies the staff Supabase Auth JWT (with automatic refresh token rotation)
 * and loads the authoritative role & status from public.staff_profiles.
 */
export async function resolveStaffSession(req, res) {
  const bearer = req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.slice(7).trim()
    : null;
  let accessToken = req.cookies?.[COOKIE_NAMES.staffAccess] || bearer || null;
  const refreshToken = req.cookies?.[COOKIE_NAMES.staffRefresh] || null;

  let authUser = null;

  if (accessToken) {
    const { data, error } = await supabaseAdmin.auth.getUser(accessToken);
    if (!error && data?.user) {
      authUser = data.user;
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

  const { data: profile, error: profileErr } = await supabaseAdmin
    .from('staff_profiles')
    .select(
      'id, auth_user_id, login_id, display_name, role, status, department_code, created_at'
    )
    .eq('auth_user_id', authUser.id)
    .maybeSingle();

  if (profileErr || !profile || profile.status !== 'active') {
    return null;
  }

  if (!['chief_admin', 'hod', 'teacher'].includes(profile.role)) {
    return null;
  }

  return { profile, accessToken };
}

/**
 * Verifies the signed HttpOnly student session cookie against public.students.
 */
export async function resolveStudentSession(req) {
  const token = req.cookies?.[COOKIE_NAMES.studentSession];
  if (!token) return null;

  try {
    const payload = jwt.verify(token, env.studentSessionSecret);
    if (!payload || payload.type !== 'student' || !payload.sub) {
      return null;
    }

    const { data: student, error } = await supabaseAdmin
      .from('students')
      .select(
        'id, mur_id, roll_no, full_name, course_branch_sem_year, department_code, room_no, status'
      )
      .eq('id', payload.sub)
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
