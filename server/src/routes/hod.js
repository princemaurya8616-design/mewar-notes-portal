import express from 'express';
import { supabaseAdmin } from '../config/supabase.js';
import { requireStaffAuth, sanitizeStaffProfile } from '../middleware/auth.js';
import { recordAuditLog } from '../utils/audit.js';
import { provisionStaffAccount } from '../utils/staffProvisioning.js';

const router = express.Router();

// Strictly requires verified HOD role
router.use(requireStaffAuth(['hod']));

/**
 * GET /api/hod/overview
 * Scoped strictly to the HOD's own assigned department.
 */
router.get('/overview', async (req, res) => {
  try {
    const deptCode = req.staff.department_code;

    const nowIso = new Date().toISOString();

    const [
      { data: department },
      { data: teachers, error: teacherErr },
      { data: notes, error: notesErr },
      { count: studentCount },
      { data: notices },
    ] = await Promise.all([
      req.supabaseUser
        .from('departments')
        .select('code, name, description')
        .eq('code', deptCode)
        .maybeSingle(),
      req.supabaseUser
        .from('staff_profiles')
        .select(
          'id, login_id, display_name, role, status, department_code, created_at'
        )
        .eq('role', 'teacher')
        .eq('department_code', deptCode)
        .order('created_at', { ascending: false }),
      req.supabaseUser
        .from('academic_notes')
        .select(
          'id, title, subject_name, unit_label, course_filter, semester, department_code, summary, resource_url, uploaded_by_name, is_published, created_at'
        )
        .eq('department_code', deptCode)
        .order('created_at', { ascending: false }),
      req.supabaseUser
        .from('students')
        .select('id', { count: 'exact', head: true })
        .eq('department_code', deptCode),
      supabaseAdmin
        .from('notices')
        .select('id, title, message, audience, expires_at, created_by_name, created_at')
        .eq('is_active', true)
        .gt('expires_at', nowIso)
        .in('audience', ['both', 'teachers_only'])
        .order('created_at', { ascending: false }),
    ]);

    if (teacherErr) throw teacherErr;
    if (notesErr) throw notesErr;

    return res.json({
      profile: sanitizeStaffProfile(req.staff),
      department: department || { code: deptCode, name: deptCode },
      stats: {
        departmentStudents: studentCount || 0,
        departmentTeachers: (teachers || []).length,
        departmentNotes: (notes || []).length,
      },
      teachers: (teachers || []).map(sanitizeStaffProfile),
      notes: notes || [],
      notices: notices || [],
    });
  } catch (err) {
    console.error('HOD overview error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to load HOD dashboard.' });
  }
});

/**
 * POST /api/hod/teachers
 * HOD can create Teacher accounts ONLY for their own assigned department.
 * Any role or cross-department parameter in req.body is ignored/rejected.
 */
router.post('/teachers', async (req, res) => {
  try {
    if (req.body?.role && String(req.body.role).toLowerCase() !== 'teacher') {
      return res.status(403).json({
        error: 'HODs are only authorized to create Teacher accounts.',
      });
    }

    if (
      req.body?.departmentCode &&
      String(req.body.departmentCode).trim().toUpperCase() !==
        req.staff.department_code
    ) {
      return res.status(403).json({
        error: `You may only create Teacher accounts for your assigned department (${req.staff.department_code}).`,
      });
    }

    const created = await provisionStaffAccount({
      actor: req.staff,
      loginId: req.body?.loginId,
      password: req.body?.password,
      displayName: req.body?.displayName,
      targetRole: 'teacher',
      departmentCode: req.staff.department_code,
    });

    return res.status(201).json({ teacher: created });
  } catch (err) {
    return res
      .status(err.statusCode || 500)
      .json({ error: err.message || 'Failed to create Teacher account.' });
  }
});

/**
 * PATCH /api/hod/teachers/:id/status
 * Activate/deactivate a Teacher in the HOD's own department.
 */
router.patch('/teachers/:id/status', async (req, res) => {
  try {
    const targetId = req.params.id;
    const nextStatus = String(req.body?.status || '').trim().toLowerCase();

    if (!['active', 'inactive', 'suspended'].includes(nextStatus)) {
      return res.status(400).json({ error: 'Invalid status value.' });
    }

    const { data: updated, error } = await req.supabaseUser
      .from('staff_profiles')
      .update({ status: nextStatus })
      .eq('id', targetId)
      .eq('role', 'teacher')
      .eq('department_code', req.staff.department_code)
      .select(
        'id, login_id, display_name, role, status, department_code, created_at'
      )
      .maybeSingle();

    if (error) throw error;
    if (!updated) {
      return res.status(404).json({
        error: 'Teacher not found in your assigned department.',
      });
    }

    await recordAuditLog({
      actorStaffId: req.staff.id,
      actorLoginId: req.staff.login_id,
      actorRole: req.staff.role,
      action: 'HOD_UPDATE_TEACHER_STATUS',
      targetType: 'staff_profiles',
      targetId,
      metadata: { status: nextStatus, departmentCode: req.staff.department_code },
    });

    return res.json({ teacher: sanitizeStaffProfile(updated) });
  } catch (err) {
    console.error('HOD update teacher status error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to update teacher status.' });
  }
});

/**
 * POST /api/hod/teachers/:id/reset-password
 * Resets password for a Teacher strictly within the HOD's department.
 */
router.post('/teachers/:id/reset-password', async (req, res) => {
  try {
    const targetId = req.params.id;
    const newPassword = String(req.body?.newPassword || '');
    if (newPassword.length < 8) {
      return res
        .status(400)
        .json({ error: 'New password must be at least 8 characters.' });
    }

    const { data: target } = await supabaseAdmin
      .from('staff_profiles')
      .select('id, auth_user_id, login_id, role, department_code')
      .eq('id', targetId)
      .eq('role', 'teacher')
      .eq('department_code', req.staff.department_code)
      .maybeSingle();

    if (!target) {
      return res.status(404).json({
        error: 'Teacher not found in your assigned department.',
      });
    }

    const { error } = await supabaseAdmin.auth.admin.updateUserById(
      target.auth_user_id,
      { password: newPassword }
    );
    if (error) throw error;

    await recordAuditLog({
      actorStaffId: req.staff.id,
      actorLoginId: req.staff.login_id,
      actorRole: req.staff.role,
      action: 'HOD_RESET_TEACHER_PASSWORD',
      targetType: 'staff_profiles',
      targetId,
      metadata: { targetLoginId: target.login_id },
    });

    return res.json({ ok: true });
  } catch (err) {
    console.error('HOD reset password error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to reset teacher password.' });
  }
});

/**
 * DELETE /api/hod/notes/:id
 * HOD can remove a note in their own department (enforced by RLS).
 */
router.delete('/notes/:id', async (req, res) => {
  try {
    const { error } = await req.supabaseUser
      .from('academic_notes')
      .delete()
      .eq('id', req.params.id)
      .eq('department_code', req.staff.department_code);

    if (error) throw error;
    return res.json({ ok: true });
  } catch (err) {
    console.error('HOD delete note error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to delete note.' });
  }
});

/**
 * GET /api/hod/students
 * Search students strictly in the HOD's department.
 */
router.get('/students', async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    const limit = Math.min(Number(req.query.limit || 25), 100);

    let query = req.supabaseUser
      .from('students')
      .select(
        'id, mur_id, roll_no, full_name, course_branch_sem_year, department_code, room_no, status'
      )
      .eq('department_code', req.staff.department_code)
      .order('s_no', { ascending: true })
      .limit(limit);

    if (q) {
      const safe = q.replace(/[%_(),]/g, '');
      query = query.or(
        `mur_id.ilike.%${safe}%,full_name.ilike.%${safe}%,roll_no.ilike.%${safe}%`
      );
    }

    const { data, error } = await query;
    if (error) throw error;

    return res.json({ students: data || [] });
  } catch (err) {
    console.error('HOD student search error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to search department students.' });
  }
});

export default router;
