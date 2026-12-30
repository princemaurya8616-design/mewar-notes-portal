import express from 'express';
import path from 'node:path';
import { supabaseAdmin } from '../config/supabase.js';
import { requireStaffAuth, sanitizeStaffProfile } from '../middleware/auth.js';
import { recordAuditLog } from '../utils/audit.js';

const router = express.Router();

const ALLOWED_EXTENSIONS = new Set([
  '.pdf',
  '.doc',
  '.docx',
  '.ppt',
  '.pptx',
  '.txt',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
]);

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

    let notesQuery = req.supabaseUser
      .from('academic_notes')
      .select(
        'id, title, subject_name, unit_label, course_filter, semester, department_code, summary, content_markdown, resource_url, uploaded_by, uploaded_by_name, is_published, created_at, updated_at'
      )
      .order('created_at', { ascending: false });

    if (req.staff.role === 'teacher') {
      notesQuery = notesQuery.eq('uploaded_by', req.staff.id);
    }

    const nowIso = new Date().toISOString();

    const [
      { data: departments },
      { data: mySubjects, error: subjErr },
      { data: ownNotes, error: ownNotesErr },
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
      supabaseAdmin
        .from('students')
        .select('id', { count: 'exact', head: true })
        .eq('department_code', primaryDept),
      supabaseAdmin
        .from('notices')
        .select('id, title, message, audience, expires_at, created_by_name, created_at')
        .eq('is_active', true)
        .gt('expires_at', nowIso)
        .in('audience', ['both', 'teachers_only'])
        .order('created_at', { ascending: false }),
    ]);

    if (subjErr) throw subjErr;
    if (ownNotesErr) throw ownNotesErr;

    const primaryDepartmentObj = (departments || []).find(
      (d) => d.code === primaryDept
    ) || { code: primaryDept, name: primaryDept };

    return res.json({
      profile: sanitizeStaffProfile(req.staff),
      department: primaryDepartmentObj,
      departments: departments || [],
      courseOptions: COURSE_OPTIONS,
      subjects: mySubjects || [],
      stats: {
        departmentStudents: studentCount || 0,
        publishedNotes: (ownNotes || []).filter((n) => n.is_published).length,
        totalNotes: (ownNotes || []).length,
        totalSubjects: (mySubjects || []).length,
      },
      notes: ownNotes || [],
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
    const { error } = await req.supabaseUser
      .from('teacher_subjects')
      .delete()
      .eq('id', req.params.id)
      .eq('teacher_id', req.staff.id);

    if (error) throw error;
    return res.json({ ok: true });
  } catch (err) {
    console.error('Delete teacher subject error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to remove subject.' });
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

    const ext = path.extname(rawFileName).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      return res.status(400).json({
        error:
          'Unsupported file type. Allowed: PDF, DOC, DOCX, PPT, PPTX, TXT, PNG, JPG, WEBP.',
      });
    }

    const baseName = path
      .basename(rawFileName, ext)
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 60);
    const deptFolder = String(
      req.body?.departmentCode || req.staff.department_code || 'GEN'
    )
      .trim()
      .toUpperCase();
    const storagePath = `${deptFolder}/${req.staff.id}/${Date.now()}-${baseName}${ext}`;

    const { data, error } = await supabaseAdmin.storage
      .from('academic-notes')
      .createSignedUploadUrl(storagePath);

    if (error || !data?.signedUrl) {
      throw new Error(error?.message || 'Could not create upload URL.');
    }

    const { data: pub } = supabaseAdmin.storage
      .from('academic-notes')
      .getPublicUrl(storagePath);

    return res.json({
      signedUrl: data.signedUrl,
      token: data.token,
      path: storagePath,
      publicUrl: pub.publicUrl,
    });
  } catch (err) {
    console.error('Upload URL error:', err?.message || err);
    return res
      .status(500)
      .json({ error: err.message || 'Failed to prepare file upload.' });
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
    unit_label: unitLabel,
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

    const { data: note, error } = await req.supabaseUser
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

    let query = req.supabaseUser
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
    let query = req.supabaseUser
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
    let query = req.supabaseUser
      .from('academic_notes')
      .delete()
      .eq('id', req.params.id);

    if (req.staff.role === 'teacher') {
      query = query.eq('uploaded_by', req.staff.id);
    } else if (req.staff.role === 'hod') {
      query = query.eq('department_code', req.staff.department_code);
    }

    const { data: deleted, error } = await query.select('id, title').maybeSingle();
    if (error) throw error;
    if (!deleted) {
      return res.status(404).json({
        error: 'Note not found or you can only delete notes you uploaded.',
      });
    }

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
