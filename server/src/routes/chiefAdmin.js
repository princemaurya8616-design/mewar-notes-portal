import express from 'express';
import multer from 'multer';
import * as XLSX from 'xlsx';
import {
  getMockStorageFile,
} from '../config/mockSupabase.js';
import { isUsingMockDatabase, supabaseAdmin } from '../config/supabase.js';
import { requireStaffAuth, sanitizeStaffProfile } from '../middleware/auth.js';
import {
  broadcastNoticeCreated,
  broadcastNoticeDeleted,
} from '../realtime/messageHub.js';
import { recordAuditLog } from '../utils/audit.js';
import { deriveDepartmentCode } from '../utils/courseParser.js';
import {
  deleteNoticeWithCompat,
  fetchNoticesWithCompat,
  fetchStaffListWithCompat,
  insertNoticeWithCompat,
} from '../utils/schemaCompat.js';
import { provisionStaffAccount } from '../utils/staffProvisioning.js';
import { BUCKET_NAME, createSignedUploadTarget } from '../utils/storageUpload.js';

const router = express.Router();

const uploadExcel = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

function optionalExcelUpload(req, res, next) {
  const ct = String(req.headers['content-type'] || '').toLowerCase();
  if (!ct.includes('multipart/form-data')) {
    return next();
  }
  return uploadExcel.single('file')(req, res, (err) => {
    if (err) {
      const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
      return res.status(status).json({
        error:
          err.code === 'LIMIT_FILE_SIZE'
            ? 'Excel file exceeds upload limit.'
            : err.message || 'Invalid spreadsheet upload.',
      });
    }
    return next();
  });
}

// Every route here strictly requires verified Chief Admin role
router.use(requireStaffAuth(['chief_admin']));

function pickField(row, candidates) {
  const keys = Object.keys(row || {});
  for (const cand of candidates) {
    const found = keys.find(
      (k) => k.trim().toLowerCase() === cand.toLowerCase()
    );
    if (found && row[found] !== undefined && row[found] !== null) {
      return String(row[found]).trim();
    }
  }
  return '';
}

/**
 * GET /api/chief-admin/overview
 */
router.get('/overview', async (req, res) => {
  try {
    const [
      { count: studentCount },
      { count: notesCount },
      { data: staffList, error: staffErr },
      { data: departments, error: deptErr },
      { data: auditLogs },
      { data: notices },
    ] = await Promise.all([
      req.supabaseUser
        .from('students')
        .select('id', { count: 'exact', head: true }),
      req.supabaseUser
        .from('academic_notes')
        .select('id', { count: 'exact', head: true }),
      fetchStaffListWithCompat((cols) =>
        req.supabaseUser
          .from('staff_profiles')
          .select(cols)
          .order('created_at', { ascending: false })
      ),
      req.supabaseUser
        .from('departments')
        .select('code, name, description')
        .order('name', { ascending: true }),
      req.supabaseUser
        .from('audit_logs')
        .select(
          'id, actor_login_id, actor_role, action, target_id, metadata, created_at'
        )
        .neq('action', '__PORTAL_CHAT_MESSAGE__')
        .neq('action', '__PORTAL_NOTICE__')
        .neq('action', '__PORTAL_NOTICE_META__')
        .order('created_at', { ascending: false })
        .limit(25),
      fetchNoticesWithCompat({
        client: req.supabaseUser,
        onlyActive: false,
        includeChiefAll: true,
      }),
    ]);

    if (staffErr) throw staffErr;
    if (deptErr) throw deptErr;

    const hodCount = (staffList || []).filter((s) => s.role === 'hod').length;
    const teacherCount = (staffList || []).filter(
      (s) => s.role === 'teacher'
    ).length;

    return res.json({
      profile: sanitizeStaffProfile(req.staff),
      stats: {
        totalStudents: studentCount || 0,
        totalNotes: notesCount || 0,
        totalHods: hodCount,
        totalTeachers: teacherCount,
        totalDepartments: (departments || []).length,
      },
      departments: departments || [],
      staff: (staffList || []).map(sanitizeStaffProfile),
      auditLogs: auditLogs || [],
      notices: notices || [],
    });
  } catch (err) {
    console.error('Chief Admin overview error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to load Chief Admin data.' });
  }
});

/**
 * POST /api/chief-admin/staff
 * Chief Admin can create HOD or Teacher accounts (never another Chief Admin).
 */
router.post('/staff', async (req, res) => {
  try {
    const requestedRole = String(req.body?.role || 'hod')
      .trim()
      .toLowerCase();

    if (requestedRole === 'chief_admin') {
      return res.status(403).json({
        error: 'Creating another Chief Admin account is strictly forbidden.',
      });
    }

    const created = await provisionStaffAccount({
      actor: req.staff,
      loginId: req.body?.loginId,
      password: req.body?.password,
      displayName: req.body?.displayName,
      targetRole: requestedRole,
      departmentCode: req.body?.departmentCode,
    });

    return res.status(201).json({ staff: created });
  } catch (err) {
    return res
      .status(err.statusCode || 500)
      .json({ error: err.message || 'Failed to create staff account.' });
  }
});

/**
 * PATCH /api/chief-admin/staff/:id/status
 */
router.patch('/staff/:id/status', async (req, res) => {
  try {
    const targetId = req.params.id;
    const nextStatus = String(req.body?.status || '').trim().toLowerCase();

    if (!['active', 'inactive', 'suspended'].includes(nextStatus)) {
      return res.status(400).json({ error: 'Invalid account status.' });
    }

    const { data: target } = await supabaseAdmin
      .from('staff_profiles')
      .select('id, login_id, role')
      .eq('id', targetId)
      .maybeSingle();

    if (!target) {
      return res.status(404).json({ error: 'Staff account not found.' });
    }

    if (target.role === 'chief_admin') {
      return res
        .status(403)
        .json({ error: 'Chief Admin account status cannot be modified.' });
    }

    const { data: updated, error } = await req.supabaseUser
      .from('staff_profiles')
      .update({ status: nextStatus })
      .eq('id', targetId)
      .select(
        'id, login_id, display_name, role, status, department_code, created_at'
      )
      .single();

    if (error) throw error;

    await recordAuditLog({
      actorStaffId: req.staff.id,
      actorLoginId: req.staff.login_id,
      actorRole: req.staff.role,
      action: 'UPDATE_STAFF_STATUS',
      targetType: 'staff_profiles',
      targetId,
      metadata: { targetLoginId: target.login_id, status: nextStatus },
    });

    return res.json({ staff: sanitizeStaffProfile(updated) });
  } catch (err) {
    console.error('Update staff status error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to update staff status.' });
  }
});

/**
 * POST /api/chief-admin/staff/:id/reset-password
 */
router.post('/staff/:id/reset-password', async (req, res) => {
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
      .select('id, auth_user_id, login_id, role')
      .eq('id', targetId)
      .maybeSingle();

    if (!target) {
      return res.status(404).json({ error: 'Staff account not found.' });
    }

    if (target.role === 'chief_admin') {
      return res.status(403).json({
        error: 'Use Supabase Auth security settings for Chief Admin recovery.',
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
      action: 'RESET_STAFF_PASSWORD',
      targetType: 'staff_profiles',
      targetId,
      metadata: { targetLoginId: target.login_id },
    });

    return res.json({ ok: true });
  } catch (err) {
    console.error('Reset staff password error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to reset staff password.' });
  }
});

/**
 * DELETE /api/chief-admin/staff/:id
 * Chief Admin can delete HOD or Teacher accounts (never Chief Admin).
 */
router.delete('/staff/:id', async (req, res) => {
  try {
    const targetId = req.params.id;
    const { data: target } = await supabaseAdmin
      .from('staff_profiles')
      .select('id, auth_user_id, login_id, display_name, role')
      .eq('id', targetId)
      .maybeSingle();

    if (!target) {
      return res.status(404).json({ error: 'Staff account not found.' });
    }

    if (target.role === 'chief_admin') {
      return res
        .status(403)
        .json({ error: 'Chief Admin account cannot be deleted.' });
    }

    const { error: authDelErr } =
      await supabaseAdmin.auth.admin.deleteUser(target.auth_user_id);
    if (authDelErr) throw authDelErr;

    await recordAuditLog({
      actorStaffId: req.staff.id,
      actorLoginId: req.staff.login_id,
      actorRole: req.staff.role,
      action: 'DELETE_STAFF',
      targetType: 'staff_profiles',
      targetId,
      metadata: {
        deletedLoginId: target.login_id,
        deletedRole: target.role,
        displayName: target.display_name,
      },
    });

    return res.json({ ok: true });
  } catch (err) {
    console.error('Delete staff error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to delete staff account.' });
  }
});

/**
 * GET /api/chief-admin/students
 */
router.get('/students', async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    const department = String(req.query.department || '').trim().toUpperCase();
    const limit = Math.min(Number(req.query.limit || 25), 100);

    let query = req.supabaseUser
      .from('students')
      .select(
        'id, mur_id, roll_no, full_name, course_branch_sem_year, department_code, room_no, status'
      )
      .order('s_no', { ascending: true })
      .limit(limit);

    if (department) {
      query = query.eq('department_code', department);
    }

    if (q) {
      const safe = q.replace(/[%_(),]/g, '');
      query = query.or(
        `mur_id.ilike.%${safe}%,full_name.ilike.%${safe}%,roll_no.ilike.%${safe}%,course_branch_sem_year.ilike.%${safe}%`
      );
    }

    const { data, error } = await query;
    if (error) throw error;

    return res.json({ students: data || [] });
  } catch (err) {
    console.error('Chief Admin student search error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to search students.' });
  }
});

/**
 * POST /api/chief-admin/students
 * Upsert a single student by MUR ID (updates if already exists, never duplicates).
 */
router.post('/students', async (req, res) => {
  try {
    const murId = String(req.body?.murId || '').trim().toUpperCase();
    const fullName = String(req.body?.fullName || '').trim();
    const rollNo = String(req.body?.rollNo || '').trim() || null;
    const courseBranchSemYear =
      String(req.body?.courseBranchSemYear || '').trim().toUpperCase() || null;
    const departmentCode =
      String(req.body?.departmentCode || '').trim().toUpperCase() ||
      deriveDepartmentCode(courseBranchSemYear);
    const roomNo = String(req.body?.roomNo || '').trim() || null;
    const status = String(req.body?.status || 'active').trim().toLowerCase();

    if (!murId || !fullName) {
      return res
        .status(400)
        .json({ error: 'MUR ID and Student Name are required.' });
    }

    const { data: student, error } = await req.supabaseUser
      .from('students')
      .upsert(
        {
          mur_id: murId,
          roll_no: rollNo,
          full_name: fullName,
          course_branch_sem_year: courseBranchSemYear,
          department_code: departmentCode,
          room_no: roomNo,
          status: status === 'inactive' ? 'inactive' : 'active',
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'mur_id' }
      )
      .select(
        'id, mur_id, roll_no, full_name, course_branch_sem_year, department_code, room_no, status'
      )
      .single();

    if (error) throw error;

    await recordAuditLog({
      actorStaffId: req.staff.id,
      actorLoginId: req.staff.login_id,
      actorRole: req.staff.role,
      action: 'UPSERT_STUDENT',
      targetType: 'students',
      targetId: student.id,
      metadata: { murId: student.mur_id, course: student.course_branch_sem_year },
    });

    return res.status(201).json({ student });
  } catch (err) {
    console.error('Upsert student error:', err?.message || err);
    return res
      .status(500)
      .json({ error: err.message || 'Failed to save student record.' });
  }
});

/**
 * PUT /api/chief-admin/students/:id
 * Update an existing student record (e.g., promote semester/year, update room/status).
 */
router.put('/students/:id', async (req, res) => {
  try {
    const fullName = String(req.body?.fullName || '').trim();
    const rollNo = String(req.body?.rollNo || '').trim() || null;
    const courseBranchSemYear =
      String(req.body?.courseBranchSemYear || '').trim().toUpperCase() || null;
    const departmentCode =
      String(req.body?.departmentCode || '').trim().toUpperCase() ||
      deriveDepartmentCode(courseBranchSemYear);
    const roomNo = String(req.body?.roomNo || '').trim() || null;
    const status = String(req.body?.status || 'active').trim().toLowerCase();

    if (!fullName) {
      return res.status(400).json({ error: 'Student Name is required.' });
    }

    const { data: student, error } = await req.supabaseUser
      .from('students')
      .update({
        roll_no: rollNo,
        full_name: fullName,
        course_branch_sem_year: courseBranchSemYear,
        department_code: departmentCode,
        room_no: roomNo,
        status: status === 'inactive' ? 'inactive' : 'active',
        updated_at: new Date().toISOString(),
      })
      .eq('id', req.params.id)
      .select(
        'id, mur_id, roll_no, full_name, course_branch_sem_year, department_code, room_no, status'
      )
      .maybeSingle();

    if (error) throw error;
    if (!student) {
      return res.status(404).json({ error: 'Student record not found.' });
    }

    await recordAuditLog({
      actorStaffId: req.staff.id,
      actorLoginId: req.staff.login_id,
      actorRole: req.staff.role,
      action: 'UPDATE_STUDENT',
      targetType: 'students',
      targetId: student.id,
      metadata: { murId: student.mur_id, course: student.course_branch_sem_year },
    });

    return res.json({ student });
  } catch (err) {
    console.error('Update student error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to update student record.' });
  }
});

/**
 * POST /api/chief-admin/students/import-url
 * Generates a direct signed upload URL for large Excel/CSV student rosters.
 */
router.post('/students/import-url', async (req, res) => {
  try {
    const rawFileName = String(req.body?.fileName || '').trim();
    if (!rawFileName) {
      return res.status(400).json({ error: 'Spreadsheet file name is required.' });
    }
    const target = await createSignedUploadTarget({
      folder: 'imports',
      ownerId: req.staff.id,
      originalName: rawFileName,
      contentType: req.body?.contentType,
      fileSize: req.body?.fileSize,
    });
    return res.json(target);
  } catch (err) {
    console.error('Student import URL error:', err?.message || err);
    return res
      .status(err.statusCode || 500)
      .json({ error: err.message || 'Failed to prepare Excel upload.' });
  }
});

/**
 * POST /api/chief-admin/students/import
 * Direct Excel (.xlsx, .xls, .csv) import from Chief Admin Dashboard.
 * Supports either direct multipart upload or a signed-storage storagePath.
 */
router.post(
  '/students/import',
  optionalExcelUpload,
  async (req, res) => {
    try {
      let fileBuffer = req.file?.buffer || null;
      let importFileName = req.file?.originalname || String(req.body?.fileName || 'students.xlsx').trim();
      const storagePath = String(req.body?.storagePath || '').trim();

      if (!fileBuffer && storagePath) {
        const safeOwner = String(req.staff.id || '').replace(/[^a-zA-Z0-9_-]/g, '_');
        if (
          storagePath.includes('..') ||
          !storagePath.startsWith(`imports/${safeOwner}/`)
        ) {
          return res.status(400).json({ error: 'Invalid import file reference.' });
        }

        if (isUsingMockDatabase()) {
          const stored = getMockStorageFile(storagePath);
          if (!stored?.buffer) {
            return res.status(404).json({ error: 'Uploaded spreadsheet not found.' });
          }
          fileBuffer = stored.buffer;
        } else {
          const { data: blobData, error: dlErr } = await supabaseAdmin.storage
            .from(BUCKET_NAME)
            .download(storagePath);
          if (dlErr || !blobData) {
            return res.status(404).json({
              error: dlErr?.message || 'Could not download uploaded spreadsheet.',
            });
          }
          fileBuffer = Buffer.from(await blobData.arrayBuffer());
          // Clean up temporary spreadsheet after reading
          supabaseAdmin.storage.from(BUCKET_NAME).remove([storagePath]).catch(() => {});
        }
      }

      if (!fileBuffer || fileBuffer.length === 0) {
        return res
          .status(400)
          .json({ error: 'Please select an Excel (.xlsx/.xls) or CSV file.' });
      }

      const workbook = XLSX.read(fileBuffer, { type: 'buffer' });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) {
        return res
          .status(400)
          .json({ error: 'The uploaded Excel file has no sheets.' });
      }

      const rows = XLSX.utils.sheet_to_json(
        workbook.Sheets[firstSheetName],
        { defval: '' }
      );

      if (!rows.length) {
        return res
          .status(400)
          .json({ error: 'The uploaded file contains no student rows.' });
      }

      const targetDeptOverride = String(req.body?.targetDepartment || '')
        .trim()
        .toUpperCase();

      const dedup = new Map();
      let skippedBlank = 0;
      let duplicateInFile = 0;

      for (const row of rows) {
        const murId = pickField(row, [
          'Enrollment No.',
          'Enrollment No',
          'MUR ID',
          'mur_id',
          'MUR_ID',
        ]).toUpperCase();

        if (!murId) {
          skippedBlank++;
          continue;
        }

        const fullName = pickField(row, [
          'Name of Student',
          'Student Name',
          'Name',
          'full_name',
        ]);
        if (!fullName) {
          skippedBlank++;
          continue;
        }

        const rollNo =
          pickField(row, ['Roll No.', 'Roll No', 'roll_no']) || null;
        const courseRaw =
          pickField(row, [
            'Course-Branch-Sem-Year',
            'Course',
            'course_branch_sem_year',
          ]).toUpperCase() || null;
        const roomNo =
          pickField(row, ['Room No.', 'Room No', 'room_no']) || null;
        const sNoRaw = pickField(row, ['S.No.', 'S.No', 's_no']);
        const sNo = sNoRaw ? Number(sNoRaw) || null : null;

        if (dedup.has(murId)) {
          duplicateInFile++;
        }

        dedup.set(murId, {
          s_no: sNo,
          mur_id: murId,
          roll_no: rollNo,
          full_name: fullName,
          course_branch_sem_year: courseRaw,
          department_code:
            targetDeptOverride || deriveDepartmentCode(courseRaw),
          room_no: roomNo,
          status: 'active',
          updated_at: new Date().toISOString(),
        });
      }

      const studentsToUpsert = Array.from(dedup.values());
      if (!studentsToUpsert.length) {
        return res.status(400).json({
          error:
            'No valid student rows found. Ensure columns include "Enrollment No." and "Name of Student".',
        });
      }

      // Count how many MUR IDs already exist in DB so we report exact inserted vs updated counts
      const existingMurSet = new Set();
      const murIds = studentsToUpsert.map((s) => s.mur_id);
      for (let i = 0; i < murIds.length; i += 500) {
        const chunk = murIds.slice(i, i + 500);
        const { data: found, error: findErr } = await supabaseAdmin
          .from('students')
          .select('mur_id')
          .in('mur_id', chunk);
        if (findErr) throw findErr;
        for (const r of found || []) {
          existingMurSet.add(r.mur_id);
        }
      }

      // Upsert in batches of 500 (updates existing students in-place, zero duplicates)
      for (let i = 0; i < studentsToUpsert.length; i += 500) {
        const batch = studentsToUpsert.slice(i, i + 500);
        const { error: upsertErr } = await req.supabaseUser
          .from('students')
          .upsert(batch, { onConflict: 'mur_id' });
        if (upsertErr) throw upsertErr;
      }

      const updatedCount = existingMurSet.size;
      const insertedCount = studentsToUpsert.length - updatedCount;

      await recordAuditLog({
        actorStaffId: req.staff.id,
        actorLoginId: req.staff.login_id,
        actorRole: req.staff.role,
        action: 'IMPORT_STUDENTS_EXCEL',
        targetType: 'students',
        targetId: importFileName,
        metadata: {
          totalRows: rows.length,
          uniqueValid: studentsToUpsert.length,
          insertedCount,
          updatedCount,
          skippedBlank,
          duplicateInFile,
        },
      });

      return res.json({
        summary: {
          fileName: importFileName,
          totalRows: rows.length,
          processed: studentsToUpsert.length,
          insertedCount,
          updatedCount,
          skippedBlank,
          duplicateInFile,
        },
      });
    } catch (err) {
      console.error('Excel import error:', err?.message || err);
      return res.status(500).json({
        error: err.message || 'Failed to import Excel student data.',
      });
    }
  }
);

/**
 * POST /api/chief-admin/departments
 * Create a new Department (e.g. CSE, AI_DS, BIOTECH).
 */
router.post('/departments', async (req, res) => {
  try {
    const code = String(req.body?.code || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '');
    const name = String(req.body?.name || '').trim();
    const description = String(req.body?.description || '').trim() || null;

    if (!code || !name) {
      return res
        .status(400)
        .json({ error: 'Department Code and Name are required.' });
    }

    const { data: department, error } = await req.supabaseUser
      .from('departments')
      .insert({ code, name, description })
      .select('code, name, description')
      .single();

    if (error) {
      if (error.code === '23505') {
        return res
          .status(409)
          .json({ error: `Department "${code}" or "${name}" already exists.` });
      }
      throw error;
    }

    await recordAuditLog({
      actorStaffId: req.staff.id,
      actorLoginId: req.staff.login_id,
      actorRole: req.staff.role,
      action: 'CREATE_DEPARTMENT',
      targetType: 'departments',
      targetId: department.code,
      metadata: { name: department.name },
    });

    return res.status(201).json({ department });
  } catch (err) {
    console.error('Create department error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to create department.' });
  }
});

/**
 * PATCH /api/chief-admin/departments/:code
 * Update a department's name and/or description.
 */
router.patch('/departments/:code', async (req, res) => {
  try {
    const deptCode = String(req.params.code || '').trim().toUpperCase();
    const name = String(req.body?.name || '').trim();
    const description =
      req.body?.description !== undefined
        ? String(req.body.description || '').trim() || null
        : undefined;

    if (!deptCode || !name) {
      return res
        .status(400)
        .json({ error: 'Department code and name are required.' });
    }

    const updatePayload = { name };
    if (description !== undefined) {
      updatePayload.description = description;
    }

    const { data: department, error } = await req.supabaseUser
      .from('departments')
      .update(updatePayload)
      .eq('code', deptCode)
      .select('code, name, description')
      .maybeSingle();

    if (error) {
      if (error.code === '23505') {
        return res
          .status(409)
          .json({ error: `Another department already uses the name "${name}".` });
      }
      throw error;
    }

    if (!department) {
      return res.status(404).json({ error: `Department "${deptCode}" not found.` });
    }

    await recordAuditLog({
      actorStaffId: req.staff.id,
      actorLoginId: req.staff.login_id,
      actorRole: req.staff.role,
      action: 'UPDATE_DEPARTMENT',
      targetType: 'departments',
      targetId: deptCode,
      metadata: { name: department.name, description: department.description },
    });

    return res.json({ department });
  } catch (err) {
    console.error('Update department error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to update department.' });
  }
});

/**
 * DELETE /api/chief-admin/departments/:code
 * Delete a department if no students, staff, or academic notes are assigned to it.
 */
router.delete('/departments/:code', async (req, res) => {
  try {
    const deptCode = String(req.params.code || '').trim().toUpperCase();
    if (!deptCode) {
      return res.status(400).json({ error: 'Department code is required.' });
    }

    const { data: existing } = await supabaseAdmin
      .from('departments')
      .select('code, name')
      .eq('code', deptCode)
      .maybeSingle();

    if (!existing) {
      return res.status(404).json({ error: `Department "${deptCode}" not found.` });
    }

    const [
      { count: studentCount },
      { count: staffCount },
      { count: notesCount },
    ] = await Promise.all([
      supabaseAdmin
        .from('students')
        .select('id', { count: 'exact', head: true })
        .eq('department_code', deptCode),
      supabaseAdmin
        .from('staff_profiles')
        .select('id', { count: 'exact', head: true })
        .eq('department_code', deptCode),
      supabaseAdmin
        .from('academic_notes')
        .select('id', { count: 'exact', head: true })
        .eq('department_code', deptCode),
    ]);

    const blockers = [];
    if (studentCount) blockers.push(`${studentCount} student(s)`);
    if (staffCount) blockers.push(`${staffCount} staff member(s)`);
    if (notesCount) blockers.push(`${notesCount} note(s)`);

    if (blockers.length > 0) {
      return res.status(409).json({
        error: `Cannot delete department "${deptCode}" because ${blockers.join(', ')} are still assigned to it. Please reassign or delete them first.`,
      });
    }

    await supabaseAdmin
      .from('teacher_subjects')
      .delete()
      .eq('department_code', deptCode);

    const { error } = await req.supabaseUser
      .from('departments')
      .delete()
      .eq('code', deptCode);

    if (error) throw error;

    await recordAuditLog({
      actorStaffId: req.staff.id,
      actorLoginId: req.staff.login_id,
      actorRole: req.staff.role,
      action: 'DELETE_DEPARTMENT',
      targetType: 'departments',
      targetId: deptCode,
      metadata: { name: existing.name },
    });

    return res.json({ ok: true, deletedCode: deptCode });
  } catch (err) {
    console.error('Delete department error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to delete department.' });
  }
});

/**
 * PATCH /api/chief-admin/departments/:code/assign-hod
 * Assign a single staff member as HOD for the specified department, or remove HOD if staffId is empty.
 * Ensures at most one HOD exists per department by demoting any previous HOD in that department to teacher.
 */
router.patch('/departments/:code/assign-hod', async (req, res) => {
  try {
    const deptCode = String(req.params.code || '').trim().toUpperCase();
    const staffId = String(req.body?.staffId || '').trim();

    if (!deptCode) {
      return res.status(400).json({ error: 'Department code is required.' });
    }

    // Demote any existing HOD(s) of this department back to teacher so at most 1 HOD exists
    const { error: demoteErr } = await supabaseAdmin
      .from('staff_profiles')
      .update({ role: 'teacher' })
      .eq('department_code', deptCode)
      .eq('role', 'hod');

    if (demoteErr) throw demoteErr;

    if (!staffId) {
      await recordAuditLog({
        actorStaffId: req.staff.id,
        actorLoginId: req.staff.login_id,
        actorRole: req.staff.role,
        action: 'REMOVE_DEPARTMENT_HOD',
        targetType: 'departments',
        targetId: deptCode,
      });

      return res.json({ staff: null, removed: true, departmentCode: deptCode });
    }

    const { data: target } = await supabaseAdmin
      .from('staff_profiles')
      .select('id, login_id, display_name, role')
      .eq('id', staffId)
      .maybeSingle();

    if (!target) {
      return res.status(404).json({ error: 'Staff member not found.' });
    }

    if (target.role === 'chief_admin') {
      return res
        .status(403)
        .json({ error: 'Chief Admin role cannot be changed to HOD.' });
    }

    const { data: updated, error } = await req.supabaseUser
      .from('staff_profiles')
      .update({ role: 'hod', department_code: deptCode, status: 'active' })
      .eq('id', staffId)
      .select('id, login_id, display_name, role, status, department_code, created_at')
      .single();

    if (error) throw error;

    await recordAuditLog({
      actorStaffId: req.staff.id,
      actorLoginId: req.staff.login_id,
      actorRole: req.staff.role,
      action: 'ASSIGN_DEPARTMENT_HOD',
      targetType: 'departments',
      targetId: deptCode,
      metadata: { hodLoginId: updated.login_id, hodName: updated.display_name },
    });

    return res.json({ staff: sanitizeStaffProfile(updated) });
  } catch (err) {
    console.error('Assign HOD error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to assign HOD.' });
  }
});

/**
 * POST /api/chief-admin/notices
 * Publish a timed notice for Teachers & Students ('both') or Teachers Only ('teachers_only').
 */
router.post('/notices', async (req, res) => {
  try {
    const title = String(req.body?.title || '').trim();
    const message = String(req.body?.message || '').trim();
    const audience = String(req.body?.audience || 'both').trim().toLowerCase();
    const departmentCode = req.body?.departmentCode
      ? String(req.body.departmentCode).trim().toUpperCase()
      : null;
    const isEmergency = Boolean(req.body?.isEmergency);
    const durationHours = Number(req.body?.durationHours || 24);
    const customExpiresAt = req.body?.expiresAt
      ? new Date(req.body.expiresAt)
      : null;

    if (!title || !message) {
      return res
        .status(400)
        .json({ error: 'Notice Title and Message are required.' });
    }

    if (!['both', 'teachers_only'].includes(audience)) {
      return res.status(400).json({ error: 'Invalid notice audience.' });
    }

    let expiresAtDate;
    if (customExpiresAt && !Number.isNaN(customExpiresAt.getTime())) {
      expiresAtDate = customExpiresAt;
    } else {
      const hours = Math.max(0.25, Math.min(durationHours || 24, 720));
      expiresAtDate = new Date(Date.now() + hours * 60 * 60 * 1000);
    }

    if (expiresAtDate.getTime() <= Date.now()) {
      return res
        .status(400)
        .json({ error: 'Notice expiration time must be in the future.' });
    }

    const { data: notice, error } = await insertNoticeWithCompat({
      client: req.supabaseUser,
      createdByRole: req.staff.role,
      payload: {
        title,
        message,
        audience,
        department_code: departmentCode,
        is_emergency: isEmergency,
        expires_at: expiresAtDate.toISOString(),
        is_active: true,
        created_by: req.staff.id,
        created_by_name: req.staff.display_name,
      },
    });

    if (error) throw error;

    broadcastNoticeCreated(notice);

    await recordAuditLog({
      actorStaffId: req.staff.id,
      actorLoginId: req.staff.login_id,
      actorRole: req.staff.role,
      action: isEmergency ? 'PUBLISH_EMERGENCY_NOTICE' : 'PUBLISH_NOTICE',
      targetType: 'notices',
      targetId: notice.id,
      metadata: {
        title: notice.title,
        audience,
        departmentCode,
        isEmergency,
        expiresAt: notice.expires_at,
      },
    });

    return res.status(201).json({ notice });
  } catch (err) {
    console.error('Publish notice error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to publish notice.' });
  }
});

/**
 * DELETE /api/chief-admin/notices/:id
 */
router.delete('/notices/:id', async (req, res) => {
  try {
    const { data: deleted, error } = await deleteNoticeWithCompat({
      client: req.supabaseUser,
      noticeId: req.params.id,
    });

    if (error) throw error;
    if (deleted) {
      broadcastNoticeDeleted(deleted.id, deleted.department_code || null);
    }
    return res.json({ ok: true });
  } catch (err) {
    console.error('Delete notice error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to delete notice.' });
  }
});

export default router;
