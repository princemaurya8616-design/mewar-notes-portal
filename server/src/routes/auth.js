import express from 'express';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { supabaseAdmin, supabaseAnon } from '../config/supabase.js';
import {
  getStaffRedirectPath,
  resolveStaffSession,
  resolveStudentSession,
  sanitizeStaffProfile,
  sanitizeStudentProfile,
} from '../middleware/auth.js';
import { recordAuditLog } from '../utils/audit.js';
import {
  COOKIE_NAMES,
  clearAllAuthCookies,
  setStaffSessionCookies,
  setStudentSessionCookie,
} from '../utils/cookies.js';
import {
  applySelfTeacherFallback,
  fetchStaffProfileWithCompat,
} from '../utils/schemaCompat.js';

const router = express.Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  validate: false,
  keyGenerator: (req) =>
    req.ip ||
    String(req.headers['x-forwarded-for'] || '')
      .split(',')[0]
      .trim() ||
    req.socket?.remoteAddress ||
    'unknown',
  message: {
    error: 'Too many login attempts. Please wait a few minutes and try again.',
  },
});

const STUDENT_NOT_FOUND_MESSAGE =
  'Student Not Found. Please check your MUR ID or contact your department.';

/**
 * POST /api/auth/student-login
 * Public student entry point: validates MUR ID against public.students and issues
 * a signed HttpOnly session cookie (never grants access to staff dashboards).
 */
router.post('/student-login', loginLimiter, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const rawMurId = String(req.body?.murId || '').trim().toUpperCase();
    if (!rawMurId) {
      return res.status(400).json({ error: STUDENT_NOT_FOUND_MESSAGE });
    }

    const { data: student, error } = await supabaseAdmin
      .from('students')
      .select(
        'id, mur_id, roll_no, full_name, course_branch_sem_year, department_code, room_no, status'
      )
      .eq('mur_id', rawMurId)
      .eq('status', 'active')
      .maybeSingle();

    if (error) {
      if (error.code === 'PGRST205') {
        return res.status(503).json({
          error:
            'Database tables are not initialized yet. Please run 001_schema_and_rls.sql in Supabase SQL Editor.',
        });
      }
      throw error;
    }

    if (!student) {
      return res.status(404).json({ error: STUDENT_NOT_FOUND_MESSAGE });
    }

    const sessionToken = jwt.sign(
      {
        sub: student.id,
        murId: student.mur_id,
        type: 'student',
      },
      env.studentSessionSecret,
      { expiresIn: '7d' }
    );

    setStudentSessionCookie(res, sessionToken);

    return res.json({
      student: sanitizeStudentProfile(student),
      sessionToken,
      redirectTo: '/student-dashboard',
    });
  } catch (err) {
    console.error('Student login error:', err?.message || err);
    return res.status(500).json({ error: 'Unable to verify MUR ID right now.' });
  }
});

/**
 * POST /api/auth/staff-login
 * Exclusive staff login for Chief Admin, HOD, and Teacher using Supabase Auth.
 * Rejects students and never accepts client-supplied role overrides.
 */
router.post('/staff-login', loginLimiter, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const loginId = String(req.body?.loginId || '').trim().toUpperCase();
    const password = String(req.body?.password || '');

    if (!loginId || !password) {
      return res
        .status(400)
        .json({ error: 'Please enter both Staff ID / Login ID and Password.' });
    }

    // Explicitly block student MUR IDs from logging in via /staff-login
    if (/^MUR\d+/i.test(loginId)) {
      return res.status(403).json({
        error:
          'Students are not permitted on Staff Login. Please sign in using your MUR ID on the Student Login homepage.',
      });
    }

    const { data: staff, error: lookupErr } =
      await fetchStaffProfileWithCompat({
        client: supabaseAdmin,
        column: 'login_id',
        value: loginId,
      });

    if (lookupErr) {
      if (lookupErr.code === 'PGRST205') {
        return res.status(503).json({
          error:
            'Database tables are not initialized yet. Please run 001_schema_and_rls.sql in Supabase SQL Editor.',
        });
      }
      throw lookupErr;
    }

    if (!staff) {
      return res
        .status(401)
        .json({ error: 'Invalid Staff ID / Login ID or password.' });
    }

    if (!['chief_admin', 'hod', 'teacher'].includes(staff.role)) {
      return res.status(403).json({ error: 'Unauthorized account role.' });
    }

    if (staff.status !== 'active') {
      return res.status(403).json({
        error:
          'This staff account is currently inactive. Please contact your administrator.',
      });
    }

    // Verify password with Supabase Auth (hashed via bcrypt in auth.users)
    const { data: authData, error: authErr } =
      await supabaseAnon.auth.signInWithPassword({
        email: staff.auth_email,
        password,
      });

    if (authErr || !authData?.session?.access_token) {
      return res
        .status(401)
        .json({ error: 'Invalid Staff ID / Login ID or password.' });
    }

    setStaffSessionCookies(res, authData.session);

    await recordAuditLog({
      actorStaffId: staff.id,
      actorLoginId: staff.login_id,
      actorRole: staff.role,
      action: 'STAFF_LOGIN',
      targetType: 'staff_profiles',
      targetId: staff.id,
    });

    return res.json({
      user: sanitizeStaffProfile(applySelfTeacherFallback(staff, authData.user)),
      accessToken: authData.session.access_token,
      redirectTo: getStaffRedirectPath(staff.role),
    });
  } catch (err) {
    console.error('Staff login error:', err?.message || err);
    return res.status(500).json({ error: 'Authentication service error.' });
  }
});

/**
 * POST /api/auth/refresh
 * Explicitly refreshes an active staff Supabase session using HttpOnly refresh token.
 */
router.post('/refresh', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const refreshToken = req.cookies?.[COOKIE_NAMES.staffRefresh];
    if (!refreshToken) {
      clearAllAuthCookies(res);
      return res.status(401).json({ error: 'No refresh token available.' });
    }

    const { data, error } = await supabaseAnon.auth.refreshSession({
      refresh_token: refreshToken,
    });

    if (error || !data?.session?.access_token || !data?.user) {
      clearAllAuthCookies(res);
      return res.status(401).json({ error: 'Session expired. Please log in again.' });
    }

    const { data: staff } = await fetchStaffProfileWithCompat({
      client: supabaseAdmin,
      column: 'auth_user_id',
      value: data.user.id,
      authUser: data.user,
    });

    if (!staff || staff.status !== 'active') {
      clearAllAuthCookies(res);
      return res.status(403).json({ error: 'Account inactive or unauthorized.' });
    }

    setStaffSessionCookies(res, data.session);
    return res.json({
      user: sanitizeStaffProfile(staff),
      accessToken: data.session.access_token,
      redirectTo: getStaffRedirectPath(staff.role),
    });
  } catch (err) {
    console.error('Refresh error:', err?.message || err);
    clearAllAuthCookies(res);
    return res.status(500).json({ error: 'Session refresh failed.' });
  }
});

/**
 * GET /api/auth/session
 * Server-authoritative session check used by protected routes on the frontend.
 */
router.get('/session', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const staffResolved = await resolveStaffSession(req, res);
    if (staffResolved) {
      return res.json({
        authenticated: true,
        userType: 'staff',
        user: sanitizeStaffProfile(staffResolved.profile),
        redirectTo: getStaffRedirectPath(staffResolved.profile.role),
      });
    }

    const student = await resolveStudentSession(req);
    if (student) {
      return res.json({
        authenticated: true,
        userType: 'student',
        user: sanitizeStudentProfile(student),
        redirectTo: '/student-dashboard',
      });
    }

    return res.json({
      authenticated: false,
      userType: null,
      user: null,
      redirectTo: null,
    });
  } catch (err) {
    console.error('Session check error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to verify session.' });
  }
});

/**
 * POST /api/auth/forgot-password
 * Logs password reset request without leaking account existence.
 */
router.post('/forgot-password', loginLimiter, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const loginId = String(req.body?.loginId || '').trim().toUpperCase();
  if (loginId && !/^MUR\d+/i.test(loginId)) {
    const { data: staff } = await supabaseAdmin
      .from('staff_profiles')
      .select('id, login_id, role')
      .eq('login_id', loginId)
      .maybeSingle();

    if (staff) {
      await recordAuditLog({
        actorStaffId: staff.id,
        actorLoginId: staff.login_id,
        actorRole: staff.role,
        action: 'PASSWORD_RESET_REQUESTED',
        targetType: 'staff_profiles',
        targetId: staff.id,
      });
    }
  }

  return res.json({
    message:
      'If your Staff ID is registered, please contact your Department HOD (for Teachers) or the Chief Admin Office (for HODs) to issue a secure password reset.',
  });
});

/**
 * POST /api/auth/logout
 * Revokes Supabase Auth session and clears all session cookies.
 */
router.post('/logout', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const accessToken = req.cookies?.[COOKIE_NAMES.staffAccess];
    if (accessToken) {
      await supabaseAdmin.auth.admin.signOut(accessToken).catch(() => {});
    }
  } finally {
    clearAllAuthCookies(res);
  }
  return res.json({ ok: true });
});

export default router;
