import express from 'express';
import multer from 'multer';
import path from 'node:path';
import { supabaseAdmin } from '../config/supabase.js';
import { requireStaffAuth, sanitizeStaffProfile } from '../middleware/auth.js';
import { broadcastDepartmentEvent } from '../realtime/messageHub.js';
import { recordAuditLog } from '../utils/audit.js';
import {
  fetchNoticesWithCompat,
  fetchStaffAvatarsMapWithCompat,
} from '../utils/schemaCompat.js';
import {
  createSignedUploadTarget,
  uploadBufferToStorage,
} from '../utils/storageUpload.js';

const router = express.Router();

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

function optionalSingleFileUpload(req, res, next) {
  const ct = String(req.headers['content-type'] || '').toLowerCase();
  if (!ct.includes('multipart/form-data')) {
    return next();
  }
  return uploadMiddleware.single('file')(req, res, (err) => {
    if (err) {
      const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
      const message =
        err.code === 'LIMIT_FILE_SIZE'
          ? 'File is larger than the 25 MB upload limit.'
          : err.message || 'Invalid file upload.';
      return res.status(status).json({ error: message });
    }
    return next();
  });
}

const COURSE_OPTIONS = [
  'BCA',
  'MCA',
  'B.TECH',
  'M.TECH',
  'DIPLOMA',
  'B.PHARMACY',
  'M.PHARMACY',
  'BBA',
  'MBA',
  'BBA-MBA',
  'B.COM',
  'M.COM',
  'B.SC',
  'B.SC-AGRICULTURE',
  'M.SC',
  'BA-LLB',
  'BBA-LLB',
  'LLB',
  'LLM',
  'BA',
  'MA',
  'BJMC',
  'BHM',
  'BHMCT',
  'BPED',
  'ALL',
];

// Accessible to Teachers (and HOD/Chief Admin for note publishing)
router.use(requireStaffAuth(['teacher', 'hod', 'chief_admin']));

/**
 * GET /api/teacher/overview
 * Supports teachers who teach across multiple departments, courses, and years.
 */
router.get('/overview', async (req, res) => {
  try {
    const primaryDept = req.staff.department_code || 'GEN';

    let notesQuery = supabaseAdmin
      .from('academic_notes')
      .select(
        'id, title, subject_name, unit_label, course_filter, semester, department_code, summary, content_markdown, resource_url, uploaded_by, uploaded_by_name, is_published, created_at, updated_at'
      )
      .order('created_at', { ascending: false });

    if (req.staff.role === 'teacher') {
      notesQuery = notesQuery.eq('uploaded_by', req.staff.id);
    }

    let syllabusQuery = supabaseAdmin
      .from('academic_notes')
      .select(
        'id, title, subject_name, unit_label, course_filter, semester, department_code, summary, resource_url, uploaded_by, uploaded_by_name, is_published, created_at, updated_at'
      )
      .eq('unit_label', '__SYLLABUS__')
      .order('created_at', { ascending: false });

    if (req.staff.role === 'hod') {
      syllabusQuery = syllabusQuery.eq('department_code', primaryDept);
    } else if (req.staff.role === 'teacher') {
      syllabusQuery = syllabusQuery.or(
        `uploaded_by.eq.${req.staff.id},department_code.eq.${primaryDept}`
      );
    }

    const [
      { data: departments },
      { data: mySubjects, error: subjErr },
      { data: ownRawNotes, error: ownNotesErr },
      { data: syllabi, error: sylErr },
      { count: studentCount },
      { data: notices },
    ] = await Promise.all([
      supabaseAdmin
        .from('departments')
        .select('code, name, description')
        .order('name', { ascending: true }),
      req.supabaseUser
        .from('teacher_subjects')
        .select(
          'id, teacher_id, teacher_name, department_code, course_name, target_year, subject_name, created_at'
        )
        .eq('teacher_id', req.staff.id)
        .order('created_at', { ascending: false }),
      notesQuery,
      syllabusQuery,
      supabaseAdmin
        .from('students')
        .select('id', { count: 'exact', head: true })
        .eq('department_code', primaryDept),
      fetchNoticesWithCompat({
        client: supabaseAdmin,
        audienceFilter: ['both', 'teachers_only'],
        departmentCode: primaryDept,
        onlyActive: true,
      }),
    ]);

    if (subjErr) throw subjErr;
    if (ownNotesErr) throw ownNotesErr;
    if (sylErr) throw sylErr;

    const rawOwnNotes = (ownRawNotes || []).filter(
      (n) => n.unit_label !== '__SYLLABUS__'
    );
    const rawSyllabi = syllabi || [];
    const avatarStaffIds = [
      ...rawOwnNotes.map((n) => n.uploaded_by),
      ...rawSyllabi.map((s) => s.uploaded_by),
    ].filter(Boolean);
    const { byId: avatarById, byName: avatarByName } =
      await fetchStaffAvatarsMapWithCompat({ staffIds: avatarStaffIds });
    const profileObj = sanitizeStaffProfile(req.staff);
    const resolveAvatar = (row) =>
      (row.uploaded_by && avatarById.get(row.uploaded_by)) ||
      (row.uploaded_by === req.staff.id ? profileObj.avatarUrl || null : null) ||
      (row.uploaded_by_name &&
        avatarByName.get(String(row.uploaded_by_name).trim().toLowerCase())) ||
      null;

    const ownNotes = rawOwnNotes.map((n) => ({
      ...n,
      uploaded_by_avatar_url: resolveAvatar(n),
    }));
    const enrichedSyllabi = rawSyllabi.map((s) => ({
      ...s,
      uploaded_by_avatar_url: resolveAvatar(s),
    }));

    const primaryDepartmentObj = (departments || []).find(
      (d) => d.code === primaryDept
    ) || { code: primaryDept, name: primaryDept };

    return res.json({
      profile: profileObj,
      department: primaryDepartmentObj,
      departments: departments || [],
      courseOptions: COURSE_OPTIONS,
      subjects: mySubjects || [],
      stats: {
        departmentStudents: studentCount || 0,
        publishedNotes: ownNotes.filter((n) => n.is_published).length,
        totalNotes: ownNotes.length,
        totalSubjects: (mySubjects || []).length,
        totalSyllabi: enrichedSyllabi.length,
      },
      notes: ownNotes,
      syllabi: enrichedSyllabi,
      notices: notices || [],
    });
  } catch (err) {
    console.error('Teacher overview error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to load Teacher dashboard.' });
  }
});

/**
 * POST /api/teacher/subjects
 * Allows a teacher to register a subject they teach in any department, course, and year.
 */
router.post('/subjects', async (req, res) => {
  try {
    const departmentCode = String(
      req.body?.departmentCode || req.staff.department_code || 'GEN'
    )
      .trim()
      .toUpperCase();
    const courseName = String(req.body?.courseName || 'ALL')
      .trim()
      .toUpperCase();
    const targetYear = String(req.body?.targetYear || '1 YEAR')
      .trim()
      .toUpperCase();
    const subjectName = String(req.body?.subjectName || '').trim();

    if (!subjectName) {
      return res.status(400).json({ error: 'Subject Name is required.' });
    }

    const { data: subject, error } = await req.supabaseUser
      .from('teacher_subjects')
      .insert({
        teacher_id: req.staff.id,
        teacher_name: req.staff.display_name,
        department_code: departmentCode,
        course_name: courseName,
        target_year: targetYear,
        subject_name: subjectName,
      })
      .select(
        'id, teacher_id, teacher_name, department_code, course_name, target_year, subject_name, created_at'
      )
      .single();

    if (error) throw error;

    broadcastDepartmentEvent('subject_created', departmentCode, { subject });
    return res.status(201).json({ subject });
  } catch (err) {
    console.error('Add teacher subject error:', err?.message || err);
    return res
      .status(500)
      .json({ error: err.message || 'Failed to add subject.' });
  }
});

/**
 * DELETE /api/teacher/subjects/:id
 */
router.delete('/subjects/:id', async (req, res) => {
  try {
    const { data: deleted, error } = await req.supabaseUser
      .from('teacher_subjects')
      .delete()
      .eq('id', req.params.id)
      .eq('teacher_id', req.staff.id)
      .select('id, department_code')
      .maybeSingle();

    if (error) throw error;
    if (deleted) {
      broadcastDepartmentEvent('subject_deleted', deleted.department_code, {
        id: deleted.id,
      });
    }
    return res.json({ ok: true });
  } catch (err) {
    console.error('Delete teacher subject error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to remove subject.' });
  }
});

/**
 * POST /api/teacher/notes/upload
 * Fast same-origin multipart file upload supporting all file formats.
 */
router.post('/notes/upload', optionalSingleFileUpload, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Please select a file to upload.' });
    }
    const deptFolder = String(
      req.body?.departmentCode || req.staff.department_code || 'GEN'
    )
      .trim()
      .toUpperCase();
    const uploaded = await uploadBufferToStorage({
      folder: deptFolder,
      ownerId: req.staff.id,
      originalName: req.file.originalname,
      contentType: req.file.mimetype,
      buffer: req.file.buffer,
    });
    return res.json(uploaded);
  } catch (err) {
    console.error('Note direct upload error:', err?.message || err);
    return res
      .status(err.statusCode || 500)
      .json({ error: err.message || 'Failed to upload file.' });
  }
});

/**
 * POST /api/teacher/notes/upload-url
 */
router.post('/notes/upload-url', async (req, res) => {
  try {
    const rawFileName = String(req.body?.fileName || '').trim();
    if (!rawFileName) {
      return res.status(400).json({ error: 'File name is required.' });
    }

    const deptFolder = String(
      req.body?.departmentCode || req.staff.department_code || 'GEN'
    )
      .trim()
      .toUpperCase();
    const scope = String(req.body?.scope || '').trim().toLowerCase();
    const folder = scope === 'syllabus' ? `syllabus/${deptFolder}` : deptFolder;

    const target = await createSignedUploadTarget({
      folder,
      ownerId: req.staff.id,
      originalName: rawFileName,
      contentType: req.body?.contentType,
      fileSize: req.body?.fileSize,
    });

    return res.json(target);
  } catch (err) {
    console.error('Upload URL error:', err?.message || err);
    return res
      .status(err.statusCode || 500)
      .json({ error: err.message || 'Failed to prepare file upload.' });
  }
});

/**
 * POST /api/teacher/syllabus
 * Prevents duplicate syllabus for the same (department_code, course_filter, semester)
 * unless replace=true is requested, in which case any authorized Teacher (dept),
 * HOD (dept), or Chief Admin can replace the existing slot cleanly.
 */
router.post('/syllabus', optionalSingleFileUpload, async (req, res) => {
  try {
    const departmentCode =
      req.staff.role === 'hod'
        ? req.staff.department_code
        : String(req.body?.departmentCode || req.staff.department_code || 'GEN')
            .trim()
            .toUpperCase();
    const courseFilter = String(req.body?.courseFilter || 'ALL')
      .trim()
      .toUpperCase();
    const semester = String(req.body?.semester || '1 YEAR')
      .trim()
      .toUpperCase();
    const summaryInput = String(req.body?.summary || '').trim();
    const allowReplace = String(req.body?.replace || '').toLowerCase() === 'true';
    const allowMultiple =
      String(req.body?.allowMultiple || '').toLowerCase() === 'true';

    // Check if this (department_code, course_filter, semester) slot already has a syllabus
    const { data: existingSyl, error: existingErr } = await supabaseAdmin
      .from('academic_notes')
      .select(
        'id, title, subject_name, unit_label, course_filter, semester, department_code, summary, resource_url, uploaded_by, uploaded_by_name, is_published, created_at, updated_at'
      )
      .eq('unit_label', '__SYLLABUS__')
      .eq('department_code', departmentCode)
      .eq('course_filter', courseFilter)
      .eq('semester', semester)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existingErr) throw existingErr;

    if (existingSyl && !allowReplace && !allowMultiple) {
      return res.status(409).json({
        error: `Syllabus for ${courseFilter} (${semester}) in ${departmentCode} is already uploaded by ${existingSyl.uploaded_by_name || 'faculty'}. Use "Replace Syllabus" to update it.`,
        existingSyllabus: existingSyl,
      });
    }

    if (
      existingSyl &&
      req.staff.role === 'teacher' &&
      existingSyl.department_code !== req.staff.department_code &&
      existingSyl.uploaded_by !== req.staff.id
    ) {
      return res.status(403).json({
        error: 'You can only replace syllabus files inside your own department.',
      });
    }

    let resourceUrl = String(req.body?.resourceUrl || '').trim() || null;
    let fileName = String(req.body?.fileName || '').trim() || null;

    if (req.file) {
      const uploaded = await uploadBufferToStorage({
        folder: `syllabus/${departmentCode}`,
        ownerId: req.staff.id,
        originalName: req.file.originalname,
        contentType: req.file.mimetype,
        buffer: req.file.buffer,
      });
      resourceUrl = uploaded.publicUrl;
      fileName = uploaded.fileName;
    }

    if (resourceUrl && !/^(https?:\/\/|\/api\/mock-storage\/)/i.test(resourceUrl)) {
      return res.status(400).json({
        error: 'Resource URL must start with http:// or https://.',
      });
    }

    const rawTitle = String(req.body?.title || '').trim();
    const title =
      rawTitle ||
      (fileName
        ? fileName.replace(/\.[^.]+$/, '')
        : existingSyl?.title || `${courseFilter} ${semester} Syllabus`);

    if (!resourceUrl) {
      return res.status(400).json({
        error: 'Please select a syllabus file (any format supported).',
      });
    }

    const summary =
      summaryInput || (fileName ? `File: ${fileName}` : existingSyl?.summary || 'Official Course Syllabus');
    const uploaderLabel =
      req.staff.role === 'hod'
        ? `${req.staff.display_name} (HOD)`
        : req.staff.role === 'chief_admin'
          ? `${req.staff.display_name} (Chief Admin)`
          : req.staff.display_name;

    if (existingSyl && allowReplace) {
      const { data: updated, error: updateErr } = await supabaseAdmin
        .from('academic_notes')
        .update({
          title,
          summary,
          resource_url: resourceUrl,
          uploaded_by: req.staff.id,
          uploaded_by_name: uploaderLabel,
          is_published: true,
          updated_at: new Date().toISOString(),
        })
        .eq('id', existingSyl.id)
        .select(
          'id, title, subject_name, unit_label, course_filter, semester, department_code, summary, resource_url, uploaded_by, uploaded_by_name, is_published, created_at, updated_at'
        )
        .single();

      if (updateErr) throw updateErr;

      broadcastDepartmentEvent('syllabus_updated', departmentCode, {
        syllabus: updated,
      });

      await recordAuditLog({
        actorStaffId: req.staff.id,
        actorLoginId: req.staff.login_id,
        actorRole: req.staff.role,
        action: 'REPLACE_SYLLABUS',
        targetType: 'academic_notes',
        targetId: updated.id,
        metadata: {
          title: updated.title,
          departmentCode,
          courseFilter,
          semester,
        },
      });

      return res.json({ syllabus: updated, replaced: true });
    }

    const { data: syllabus, error } = await supabaseAdmin
      .from('academic_notes')
      .insert({
        title,
        subject_name: 'Course Syllabus',
        unit_label: '__SYLLABUS__',
        course_filter: courseFilter,
        semester,
        department_code: departmentCode,
        summary,
        content_markdown: null,
        resource_url: resourceUrl,
        uploaded_by: req.staff.id,
        uploaded_by_name: uploaderLabel,
        is_published: true,
      })
      .select(
        'id, title, subject_name, unit_label, course_filter, semester, department_code, summary, resource_url, uploaded_by, uploaded_by_name, is_published, created_at, updated_at'
      )
      .single();

    if (error) throw error;

    broadcastDepartmentEvent('syllabus_created', departmentCode, { syllabus });

    await recordAuditLog({
      actorStaffId: req.staff.id,
      actorLoginId: req.staff.login_id,
      actorRole: req.staff.role,
      action: 'UPLOAD_SYLLABUS',
      targetType: 'academic_notes',
      targetId: syllabus.id,
      metadata: {
        title: syllabus.title,
        departmentCode,
        courseFilter,
        semester,
      },
    });

    return res.status(201).json({ syllabus });
  } catch (err) {
    console.error('Upload syllabus error:', err?.message || err);
    return res
      .status(err.statusCode || 500)
      .json({ error: err.message || 'Failed to upload syllabus.' });
  }
});

/**
 * PUT /api/teacher/syllabus/:id
 * Allows Teachers (own dept), HOD (own dept), and Chief Admin to replace an existing syllabus.
 */
router.put('/syllabus/:id', optionalSingleFileUpload, async (req, res) => {
  try {
    const { data: existing, error: findErr } = await supabaseAdmin
      .from('academic_notes')
      .select(
        'id, title, subject_name, unit_label, course_filter, semester, department_code, summary, resource_url, uploaded_by, uploaded_by_name'
      )
      .eq('id', req.params.id)
      .eq('unit_label', '__SYLLABUS__')
      .maybeSingle();

    if (findErr) throw findErr;
    if (!existing) {
      return res.status(404).json({ error: 'Syllabus not found.' });
    }

    if (
      req.staff.role === 'hod' &&
      existing.department_code !== req.staff.department_code
    ) {
      return res.status(403).json({
        error: 'You can only replace syllabus files inside your department.',
      });
    }

    if (
      req.staff.role === 'teacher' &&
      existing.department_code !== req.staff.department_code &&
      existing.uploaded_by !== req.staff.id
    ) {
      return res.status(403).json({
        error: 'You can only replace syllabus files inside your department.',
      });
    }

    let resourceUrl = String(req.body?.resourceUrl || existing.resource_url || '').trim();
    let fileName = String(req.body?.fileName || '').trim() || null;

    if (req.file) {
      const uploaded = await uploadBufferToStorage({
        folder: `syllabus/${existing.department_code}`,
        ownerId: req.staff.id,
        originalName: req.file.originalname,
        contentType: req.file.mimetype,
        buffer: req.file.buffer,
      });
      resourceUrl = uploaded.publicUrl;
      fileName = uploaded.fileName;
    }

    if (resourceUrl && !/^(https?:\/\/|\/api\/mock-storage\/)/i.test(resourceUrl)) {
      return res.status(400).json({
        error: 'Resource URL must start with http:// or https://.',
      });
    }

    if (!resourceUrl) {
      return res.status(400).json({
        error: 'Please select a replacement syllabus file.',
      });
    }

    const rawTitle = String(req.body?.title || '').trim();
    const title =
      rawTitle ||
      (fileName ? fileName.replace(/\.[^.]+$/, '') : existing.title);
    const summaryInput = String(req.body?.summary || '').trim();
    const summary =
      summaryInput || (fileName ? `File: ${fileName}` : existing.summary);
    const uploaderLabel =
      req.staff.role === 'hod'
        ? `${req.staff.display_name} (HOD)`
        : req.staff.role === 'chief_admin'
          ? `${req.staff.display_name} (Chief Admin)`
          : req.staff.display_name;

    const { data: updated, error: updateErr } = await supabaseAdmin
      .from('academic_notes')
      .update({
        title,
        summary,
        resource_url: resourceUrl,
        uploaded_by: req.staff.id,
        uploaded_by_name: uploaderLabel,
        is_published: true,
        updated_at: new Date().toISOString(),
      })
      .eq('id', existing.id)
      .select(
        'id, title, subject_name, unit_label, course_filter, semester, department_code, summary, resource_url, uploaded_by, uploaded_by_name, is_published, created_at, updated_at'
      )
      .single();

    if (updateErr) throw updateErr;

    broadcastDepartmentEvent('syllabus_updated', existing.department_code, {
      syllabus: updated,
    });

    await recordAuditLog({
      actorStaffId: req.staff.id,
      actorLoginId: req.staff.login_id,
      actorRole: req.staff.role,
      action: 'REPLACE_SYLLABUS',
      targetType: 'academic_notes',
      targetId: updated.id,
      metadata: {
        title: updated.title,
        departmentCode: existing.department_code,
        courseFilter: existing.course_filter,
        semester: existing.semester,
      },
    });

    return res.json({ syllabus: updated, replaced: true });
  } catch (err) {
    console.error('Replace syllabus error:', err?.message || err);
    return res
      .status(err.statusCode || 500)
      .json({ error: err.message || 'Failed to replace syllabus.' });
  }
});

/**
 * DELETE /api/teacher/syllabus/:id
 */
router.delete('/syllabus/:id', async (req, res) => {
  try {
    let query = supabaseAdmin
      .from('academic_notes')
      .delete()
      .eq('id', req.params.id)
      .eq('unit_label', '__SYLLABUS__');

    if (req.staff.role === 'teacher') {
      query = query.eq('uploaded_by', req.staff.id);
    } else if (req.staff.role === 'hod') {
      query = query.eq('department_code', req.staff.department_code);
    }

    const { data: deleted, error } = await query
      .select('id, department_code')
      .maybeSingle();

    if (error) throw error;
    if (!deleted) {
      return res.status(404).json({
        error: 'Syllabus not found or you do not have permission to remove it.',
      });
    }

    broadcastDepartmentEvent('syllabus_deleted', deleted.department_code, {
      id: deleted.id,
    });
    return res.json({ ok: true, id: deleted.id });
  } catch (err) {
    console.error('Delete syllabus error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to delete syllabus.' });
  }
});

function validateNotePayload(body, fallbackDept) {
  const title = String(body?.title || '').trim();
  const subjectName = String(body?.subjectName || '').trim();
  const unitLabel = String(body?.unitLabel || '').trim() || null;
  const courseFilter = String(body?.courseFilter || 'ALL')
    .trim()
    .toUpperCase();
  const semester = String(body?.semester || body?.targetYear || 'ALL')
    .trim()
    .toUpperCase();
  const departmentCode = String(body?.departmentCode || fallbackDept || 'GEN')
    .trim()
    .toUpperCase();
  const summary = String(body?.summary || '').trim() || null;
  const contentMarkdown = String(body?.contentMarkdown || '').trim() || null;
  const resourceUrl = String(body?.resourceUrl || '').trim() || null;

  if (!title || !subjectName) {
    const err = new Error('Note Title and Subject Name are required.');
    err.statusCode = 400;
    throw err;
  }

  if (resourceUrl && !/^(https?:\/\/|\/api\/mock-storage\/)/i.test(resourceUrl)) {
    const err = new Error(
      'Resource URL must start with http:// or https://.'
    );
    err.statusCode = 400;
    throw err;
  }

  return {
    title,
    subject_name: subjectName,
    unit_label: unitLabel === '__SYLLABUS__' ? null : unitLabel,
    course_filter: courseFilter,
    semester,
    department_code: departmentCode,
    summary,
    content_markdown: contentMarkdown,
    resource_url: resourceUrl,
  };
}

/**
 * POST /api/teacher/notes
 * Teachers can publish notes for any department, course, and target year/semester they teach.
 */
router.post('/notes', async (req, res) => {
  try {
    const payload = validateNotePayload(
      req.body,
      req.staff.department_code || 'GEN'
    );

    const { data: note, error } = await supabaseAdmin
      .from('academic_notes')
      .insert({
        ...payload,
        uploaded_by: req.staff.id,
        uploaded_by_name: req.staff.display_name,
        is_published: true,
      })
      .select(
        'id, title, subject_name, unit_label, course_filter, semester, department_code, summary, content_markdown, resource_url, uploaded_by, uploaded_by_name, is_published, created_at, updated_at'
      )
      .single();

    if (error) throw error;

    broadcastDepartmentEvent('note_created', note.department_code, { note });

    await recordAuditLog({
      actorStaffId: req.staff.id,
      actorLoginId: req.staff.login_id,
      actorRole: req.staff.role,
      action: 'PUBLISH_NOTE',
      targetType: 'academic_notes',
      targetId: note.id,
      metadata: {
        title: note.title,
        departmentCode: note.department_code,
        courseFilter: note.course_filter,
        semester: note.semester,
      },
    });

    return res.status(201).json({ note });
  } catch (err) {
    console.error('Publish note error:', err?.message || err);
    return res
      .status(err.statusCode || 500)
      .json({ error: err.message || 'Failed to publish academic note.' });
  }
});

/**
 * PUT /api/teacher/notes/:id
 */
router.put('/notes/:id', async (req, res) => {
  try {
    const payload = validateNotePayload(
      req.body,
      req.staff.department_code || 'GEN'
    );

    let query = supabaseAdmin
      .from('academic_notes')
      .update(payload)
      .eq('id', req.params.id);

    if (req.staff.role === 'teacher') {
      query = query.eq('uploaded_by', req.staff.id);
    } else if (req.staff.role === 'hod') {
      query = query.eq('department_code', req.staff.department_code);
    }

    const { data: note, error } = await query
      .select(
        'id, title, subject_name, unit_label, course_filter, semester, department_code, summary, content_markdown, resource_url, uploaded_by, uploaded_by_name, is_published, created_at, updated_at'
      )
      .maybeSingle();

    if (error) throw error;
    if (!note) {
      return res
        .status(404)
        .json({ error: 'Note not found or permission denied.' });
    }

    broadcastDepartmentEvent('note_updated', note.department_code, { note });

    await recordAuditLog({
      actorStaffId: req.staff.id,
      actorLoginId: req.staff.login_id,
      actorRole: req.staff.role,
      action: 'EDIT_NOTE',
      targetType: 'academic_notes',
      targetId: note.id,
      metadata: { title: note.title },
    });

    return res.json({ note });
  } catch (err) {
    console.error('Edit note error:', err?.message || err);
    return res
      .status(err.statusCode || 500)
      .json({ error: err.message || 'Failed to update academic note.' });
  }
});

/**
 * PATCH /api/teacher/notes/:id/toggle
 */
router.patch('/notes/:id/toggle', async (req, res) => {
  try {
    const isPublished = Boolean(req.body?.isPublished);
    let query = supabaseAdmin
      .from('academic_notes')
      .update({ is_published: isPublished })
      .eq('id', req.params.id);

    if (req.staff.role === 'teacher') {
      query = query.eq('uploaded_by', req.staff.id);
    } else if (req.staff.role === 'hod') {
      query = query.eq('department_code', req.staff.department_code);
    }

    const { data: note, error } = await query
      .select(
        'id, title, subject_name, unit_label, course_filter, semester, department_code, summary, content_markdown, resource_url, uploaded_by, uploaded_by_name, is_published, created_at, updated_at'
      )
      .maybeSingle();

    if (error) throw error;
    if (!note) {
      return res.status(404).json({ error: 'Note not found.' });
    }

    broadcastDepartmentEvent('note_updated', note.department_code, { note });

    return res.json({ note });
  } catch (err) {
    console.error('Toggle note error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to update note visibility.' });
  }
});

/**
 * DELETE /api/teacher/notes/:id
 */
router.delete('/notes/:id', async (req, res) => {
  try {
    let query = supabaseAdmin
      .from('academic_notes')
      .delete()
      .eq('id', req.params.id);

    if (req.staff.role === 'teacher') {
      query = query.eq('uploaded_by', req.staff.id);
    } else if (req.staff.role === 'hod') {
      query = query.eq('department_code', req.staff.department_code);
    }

    const { data: deleted, error } = await query
      .select('id, title, department_code')
      .maybeSingle();
    if (error) throw error;
    if (!deleted) {
      return res.status(404).json({
        error: 'Note not found or you can only delete notes you uploaded.',
      });
    }

    broadcastDepartmentEvent('note_deleted', deleted.department_code, {
      id: deleted.id,
    });

    await recordAuditLog({
      actorStaffId: req.staff.id,
      actorLoginId: req.staff.login_id,
      actorRole: req.staff.role,
      action: 'DELETE_NOTE',
      targetType: 'academic_notes',
      targetId: deleted.id,
      metadata: { title: deleted.title },
    });

    return res.json({ ok: true });
  } catch (err) {
    console.error('Delete note error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to delete academic note.' });
  }
});

/**
 * GET /api/teacher/students
 */
router.get('/students', async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    const limit = Math.min(Number(req.query.limit || 25), 100);

    let query = req.supabaseUser
      .from('students')
      .select(
        'id, mur_id, roll_no, full_name, course_branch_sem_year, department_code, status'
      )
      .order('s_no', { ascending: true })
      .limit(limit);

    if (req.staff.role !== 'chief_admin') {
      query = query.eq('department_code', req.staff.department_code);
    }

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
    console.error('Teacher student search error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to search students.' });
  }
});

export default router;
