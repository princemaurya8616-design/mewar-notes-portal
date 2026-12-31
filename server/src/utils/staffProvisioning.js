import { loginIdToInternalEmail, supabaseAdmin } from '../config/supabase.js';
import { sanitizeStaffProfile } from '../middleware/auth.js';
import { recordAuditLog } from './audit.js';
import {
  applySelfTeacherFallback,
  isSchemaMismatchError,
} from './schemaCompat.js';

/**
 * Creates a staff account (HOD or Teacher ONLY — never Chief Admin) in Supabase Auth
 * and public.staff_profiles, with rollback if profile insertion fails.
 */
export async function provisionStaffAccount({
  actor,
  loginId,
  password,
  displayName,
  targetRole,
  departmentCode,
}) {
  if (!['hod', 'teacher'].includes(targetRole)) {
    const err = new Error(
      'Invalid target role. Only HOD or Teacher accounts may be provisioned.'
    );
    err.statusCode = 403;
    throw err;
  }

  const normalizedLoginId = String(loginId || '')
    .trim()
    .toUpperCase();
  const trimmedName = String(displayName || '').trim();
  const normalizedDept = String(departmentCode || '')
    .trim()
    .toUpperCase();
  const rawPassword = String(password || '');

  if (!/^[A-Z0-9_.-]{5,40}$/.test(normalizedLoginId)) {
    const err = new Error(
      'Login ID must be 5–40 characters (letters, numbers, underscore, dot, or hyphen).'
    );
    err.statusCode = 400;
    throw err;
  }

  if (/^MUR\d+/i.test(normalizedLoginId)) {
    const err = new Error(
      'Staff Login ID cannot use the student MUR prefix.'
    );
    err.statusCode = 400;
    throw err;
  }

  if (rawPassword.length < 8) {
    const err = new Error('Password must be at least 8 characters long.');
    err.statusCode = 400;
    throw err;
  }

  if (!trimmedName) {
    const err = new Error('Display Name is required.');
    err.statusCode = 400;
    throw err;
  }

  if (!normalizedDept) {
    const err = new Error('Department assignment is required.');
    err.statusCode = 400;
    throw err;
  }

  // Verify department exists
  const { data: dept, error: deptErr } = await supabaseAdmin
    .from('departments')
    .select('code')
    .eq('code', normalizedDept)
    .maybeSingle();

  if (deptErr || !dept) {
    const err = new Error(`Unknown department code: ${normalizedDept}`);
    err.statusCode = 400;
    throw err;
  }

  // Verify Login ID uniqueness
  const { data: existing } = await supabaseAdmin
    .from('staff_profiles')
    .select('id')
    .eq('login_id', normalizedLoginId)
    .maybeSingle();

  if (existing) {
    const err = new Error(`Login ID "${normalizedLoginId}" already exists.`);
    err.statusCode = 409;
    throw err;
  }

  const authEmail = loginIdToInternalEmail(normalizedLoginId);

  const { data: authCreated, error: authErr } =
    await supabaseAdmin.auth.admin.createUser({
      email: authEmail,
      password: rawPassword,
      email_confirm: true,
      user_metadata: {
        login_id: normalizedLoginId,
        display_name: trimmedName,
        role: targetRole,
        is_teacher: targetRole === 'teacher',
        department_code: normalizedDept,
      },
    });

  if (authErr || !authCreated?.user) {
    const err = new Error(
      authErr?.message || 'Failed to provision Supabase Auth account.'
    );
    err.statusCode = 400;
    throw err;
  }

  let { data: profile, error: profileErr } = await supabaseAdmin
    .from('staff_profiles')
    .insert({
      auth_user_id: authCreated.user.id,
      login_id: normalizedLoginId,
      auth_email: authEmail,
      display_name: trimmedName,
      role: targetRole,
      is_teacher: targetRole === 'teacher',
      status: 'active',
      department_code: normalizedDept,
      created_by: actor.id,
    })
    .select(
      'id, login_id, display_name, role, is_teacher, status, department_code, created_at'
    )
    .single();

  if (profileErr && isSchemaMismatchError(profileErr)) {
    const fallbackRes = await supabaseAdmin
      .from('staff_profiles')
      .insert({
        auth_user_id: authCreated.user.id,
        login_id: normalizedLoginId,
        auth_email: authEmail,
        display_name: trimmedName,
        role: targetRole,
        status: 'active',
        department_code: normalizedDept,
        created_by: actor.id,
      })
      .select(
        'id, login_id, display_name, role, status, department_code, created_at'
      )
      .single();
    profile = fallbackRes.data
      ? applySelfTeacherFallback(fallbackRes.data, authCreated.user)
      : null;
    profileErr = fallbackRes.error;
  }

  if (profileErr || !profile) {
    await supabaseAdmin.auth.admin.deleteUser(authCreated.user.id);
    const err = new Error(
      profileErr?.message || 'Failed to save staff profile.'
    );
    err.statusCode = 400;
    throw err;
  }

  await recordAuditLog({
    actorStaffId: actor.id,
    actorLoginId: actor.login_id,
    actorRole: actor.role,
    action: `CREATE_${targetRole.toUpperCase()}`,
    targetType: 'staff_profiles',
    targetId: profile.id,
    metadata: {
      createdLoginId: profile.login_id,
      departmentCode: profile.department_code,
    },
  });

  return sanitizeStaffProfile(profile);
}
