import express from 'express';
import { supabaseAdmin } from '../config/supabase.js';
import { requireStaffAuth, sanitizeStaffProfile } from '../middleware/auth.js';
import {
  broadcastDepartmentEvent,
  broadcastNoticeCreated,
  broadcastNoticeDeleted,
} from '../realtime/messageHub.js';
import { recordAuditLog } from '../utils/audit.js';
import {
  applySelfTeacherFallback,
  deleteNoticeWithCompat,
  fetchNoticesWithCompat,
  fetchStaffAvatarsMapWithCompat,
  fetchStaffListWithCompat,
  insertNoticeWithCompat,
  isSchemaMismatchError,
  setSelfTeacherFallback,
} from '../utils/schemaCompat.js';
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
      { data: departments },
      { data: teachers, error: teacherErr },
      { data: notes, error: notesErr },
      { data: mySubjects },
      { count: studentCount },
      { data: notices },
    ] = await Promise.all([
      req.supabaseUser
        .from('departments')
        .select('code, name, description')
        .eq('code', deptCode)
        .maybeSingle(),
      supabaseAdmin
        .from('departments')
        .select('code, name, description')
        .order('name', { ascending: true }),
      fetchStaffListWithCompat((cols) =>
        req.supabaseUser
          .from('staff_profiles')
          .select(cols)
          .eq('role', 'teacher')
          .eq('department_code', deptCode)
          .order('created_at', { ascending: false })
      ),
      req.supabaseUser
        .from('academic_notes')
        .select(
          'id, title, subject_name, unit_label, course_filter, semester, department_code, summary, content_markdown, resource_url, uploaded_by, uploaded_by_name, is_published, created_at'
        )
        .eq('department_code', deptCode)
        .order('created_at', { ascending: false }),
      req.supabaseUser
        .from('teacher_subjects')
        .select(
          'id, teacher_id, teacher_name, department_code, course_name, target_year, subject_name, created_at'
        )
        .eq('teacher_id', req.staff.id)
        .order('created_at', { ascending: false }),
      req.supabaseUser
        .from('students')
        .select('id', { count: 'exact', head: true })
        .eq('department_code', deptCode),
      fetchNoticesWithCompat({
        client: supabaseAdmin,
        audienceFilter: ['both', 'teachers_only'],
        departmentCode: deptCode,
        onlyActive: true,
      }),
    ]);

    if (teacherErr) throw teacherErr;
    if (notesErr) throw notesErr;

    const allRows = notes || [];
    const { byId: avatarById, byName: avatarByName } =
      await fetchStaffAvatarsMapWithCompat({
        staffIds: allRows.map((r) => r.uploaded_by).filter(Boolean),
      });
    const resolveAvatar = (row) =>
      (row.uploaded_by && avatarById.get(row.uploaded_by)) ||
      (row.uploaded_by_name &&
        avatarByName.get(String(row.uploaded_by_name).trim().toLowerCase())) ||
      null;

    const enrichedRows = allRows.map((row) => ({
      ...row,
      uploaded_by_avatar_url: resolveAvatar(row),
    }));
    const studyNotes = enrichedRows.filter((n) => n.unit_label !== '__SYLLABUS__');
    const deptSyllabi = enrichedRows.filter((n) => n.unit_label === '__SYLLABUS__');

    const profileObj = sanitizeStaffProfile(req.staff);
    const teacherList = (teachers || []).map(sanitizeStaffProfile);

    return res.json({
      profile: profileObj,
      department: department || { code: deptCode, name: deptCode },
      departments: departments || [],
      stats: {
        departmentStudents: studentCount || 0,
        departmentTeachers: teacherList.length + (profileObj.isTeacher ? 1 : 0),
        departmentNotes: studyNotes.length,
        departmentSyllabi: deptSyllabi.length,
      },
      teachers: teacherList,
      subjects: mySubjects || [],
      notes: studyNotes,
      syllabi: deptSyllabi,
      notices: notices || [],
    });
  } catch (err) {
    console.error('HOD overview error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to load HOD dashboard.' });
  }
});

/**
 * PATCH /api/hod/self-teacher
 * Allows HOD to self-assign or unassign themselves as teaching faculty in their department
 * while preserving their HOD role and privileges.
 */
router.patch('/self-teacher', async (req, res) => {
  try {
    const isTeacher = Boolean(req.body?.isTeacher);

    let { data: updated, error } = await supabaseAdmin
      .from('staff_profiles')
      .update({ is_teacher: isTeacher })
      .eq('id', req.staff.id)
      .eq('role', 'hod')
      .select(
        'id, login_id, display_name, role, is_teacher, status, department_code, created_at'
      )
      .single();

    if (error && isSchemaMismatchError(error)) {
      setSelfTeacherFallback(req.staff.id, isTeacher);
      if (req.staff.auth_user_id && supabaseAdmin?.auth?.admin?.updateUserById) {
        let existingMeta = {};
        if (supabaseAdmin.auth.admin.getUserById) {
          const cur = await supabaseAdmin.auth.admin
            .getUserById(req.staff.auth_user_id)
            .catch(() => null);
          existingMeta = cur?.data?.user?.user_metadata || {};
        }
        await supabaseAdmin.auth.admin
          .updateUserById(req.staff.auth_user_id, {
            user_metadata: {
              ...existingMeta,
              login_id: req.staff.login_id,
              display_name: req.staff.display_name,
              role: req.staff.role,
              department_code: req.staff.department_code,
              is_teacher: isTeacher,
            },
          })
          .catch(() => {});
      }
      updated = applySelfTeacherFallback({
        ...req.staff,
        is_teacher: isTeacher,
      });
      error = null;
    } else if (!error && updated) {
      updated = {
        ...updated,
        avatar_url: updated.avatar_url ?? req.staff.avatar_url ?? null,
      };
    }

    if (error) throw error;

    await recordAuditLog({
      actorStaffId: req.staff.id,
      actorLoginId: req.staff.login_id,
      actorRole: req.staff.role,
      action: isTeacher ? 'HOD_SELF_ASSIGN_TEACHER' : 'HOD_SELF_UNASSIGN_TEACHER',
      targetType: 'staff_profiles',
      targetId: req.staff.id,
      metadata: { departmentCode: req.staff.department_code, isTeacher },
    });

    return res.json({ profile: sanitizeStaffProfile(updated) });
  } catch (err) {
    console.error('HOD self-teacher toggle error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to update teaching status.' });
  }
});

/**
 * POST /api/hod/notices
 * Draft & publish a Normal or Emergency notice strictly scoped to HOD's own department.
 * Audience: 'teachers_only' OR 'both' (Teachers & Students in HOD's department).
 */
router.post('/notices', async (req, res) => {
  try {
    const title = String(req.body?.title || '').trim();
    const message = String(req.body?.message || '').trim();
    const audience = String(req.body?.audience || 'both').trim().toLowerCase();
    const isEmergency = Boolean(req.body?.isEmergency);
    const durationHours = Number(req.body?.durationHours || 24);

    if (!title || !message) {
      return res
        .status(400)
        .json({ error: 'Notice Title and Message are required.' });
    }

    if (!['both', 'teachers_only'].includes(audience)) {
      return res.status(400).json({ error: 'Invalid notice audience.' });
    }

    const hours = Math.max(0.25, Math.min(durationHours || 24, 720));
    const expiresAtDate = new Date(Date.now() + hours * 60 * 60 * 1000);
    const hodDeptCode = String(req.staff.department_code || '').trim().toUpperCase();
    if (!hodDeptCode) {
      return res.status(403).json({
        error: 'HOD account must be assigned to a department to publish notices.',
      });
    }

    const { data: notice, error } = await insertNoticeWithCompat({
      client: supabaseAdmin,
      createdByRole: req.staff.role,
      payload: {
        title,
        message,
        audience,
        department_code: hodDeptCode,
        is_emergency: isEmergency,
        expires_at: expiresAtDate.toISOString(),
        is_active: true,
        created_by: req.staff.id,
        created_by_name: `${req.staff.display_name} (HOD ${hodDeptCode})`,
      },
    });

    if (error) throw error;

    broadcastNoticeCreated(notice);

    await recordAuditLog({
      actorStaffId: req.staff.id,
      actorLoginId: req.staff.login_id,
      actorRole: req.staff.role,
      action: isEmergency ? 'HOD_PUBLISH_EMERGENCY_NOTICE' : 'HOD_PUBLISH_NOTICE',
      targetType: 'notices',
      targetId: notice.id,
      metadata: {
        departmentCode: hodDeptCode,
        audience,
        isEmergency,
      },
    });

    return res.status(201).json({ notice });
  } catch (err) {
    console.error('HOD publish notice error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to publish department notice.' });
  }
});

/**
 * DELETE /api/hod/notices/:id
 * HOD can only delete notices belonging to their own department.
 */
router.delete('/notices/:id', async (req, res) => {
  try {
    const hodDeptCode = String(req.staff.department_code || '').trim().toUpperCase();
    const { data: deleted, error } = await deleteNoticeWithCompat({
      client: supabaseAdmin,
      noticeId: req.params.id,
      departmentCode: hodDeptCode,
      actorStaffId: req.staff.id,
    });

    if (error) throw error;
    if (!deleted) {
      return res.status(404).json({
        error: 'Department notice not found or cannot be deleted by HOD.',
      });
    }

    broadcastNoticeDeleted(deleted.id, hodDeptCode);
    return res.json({ ok: true, id: deleted.id });
  } catch (err) {
    console.error('HOD delete notice error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to delete department notice.' });
  }
});

/**
 * POST /api/hod/teachers
 * HOD can create Teacher accounts ONLY for their own assigned department.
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

    broadcastDepartmentEvent('staff_updated', req.staff.department_code, {
      teacher: created,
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
 */
router.patch('/teachers/:id/status', async (req, res) => {
  try {
    const targetId = req.params.id;
    const nextStatus = String(req.body?.status || '').trim().toLowerCase();

    if (!['active', 'inactive', 'suspended'].includes(nextStatus)) {
      return res.status(400).json({ error: 'Invalid status value.' });
    }

    let { data: updated, error } = await req.supabaseUser
      .from('staff_profiles')
      .update({ status: nextStatus })
      .eq('id', targetId)
      .eq('role', 'teacher')
      .eq('department_code', req.staff.department_code)
      .select(
        'id, login_id, display_name, role, is_teacher, status, department_code, created_at'
      )
      .maybeSingle();

    if (error && isSchemaMismatchError(error)) {
      const fb = await req.supabaseUser
        .from('staff_profiles')
        .update({ status: nextStatus })
        .eq('id', targetId)
        .eq('role', 'teacher')
        .eq('department_code', req.staff.department_code)
        .select(
          'id, login_id, display_name, role, status, department_code, created_at'
        )
        .maybeSingle();
      updated = fb.data ? applySelfTeacherFallback(fb.data) : null;
      error = fb.error;
    }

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

    broadcastDepartmentEvent('staff_updated', req.staff.department_code, {
      teacher: sanitizeStaffProfile(updated),
    });
    return res.json({ teacher: sanitizeStaffProfile(updated) });
  } catch (err) {
    console.error('HOD update teacher status error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to update teacher status.' });
  }
});

/**
 * POST /api/hod/teachers/:id/reset-password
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
 */
router.delete('/notes/:id', async (req, res) => {
  try {
    const { data: deleted, error } = await req.supabaseUser
      .from('academic_notes')
      .delete()
      .eq('id', req.params.id)
      .eq('department_code', req.staff.department_code)
      .select('id, unit_label, department_code')
      .maybeSingle();

    if (error) throw error;
    if (deleted) {
      broadcastDepartmentEvent(
        deleted.unit_label === '__SYLLABUS__' ? 'syllabus_deleted' : 'note_deleted',
        deleted.department_code,
        { id: deleted.id }
      );
    }
    return res.json({ ok: true });
  } catch (err) {
    console.error('HOD delete note error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to delete note.' });
  }
});

/**
 * GET /api/hod/students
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
