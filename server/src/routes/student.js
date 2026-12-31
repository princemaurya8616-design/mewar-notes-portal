import express from 'express';
import { supabaseAdmin } from '../config/supabase.js';
import {
  requireStudentAuth,
  sanitizeStudentProfile,
} from '../middleware/auth.js';
import {
  doesNoteMatchStudent,
  getFacultyNameByDepartmentCode,
  parseNoteTerm,
  parseStudentCourseInfo,
} from '../utils/courseParser.js';
import { fetchNoticesWithCompat } from '../utils/schemaCompat.js';

const router = express.Router();

router.use(requireStudentAuth);

/**
 * GET /api/student/dashboard
 * Returns authenticated student profile (with Roll No., without Room No.),
 * strictly filtered notes across the student's full course duration,
 * grouped subject-wise with Teacher Name(s) and term metadata.
 */
router.get('/dashboard', async (req, res) => {
  try {
    const student = req.student;
    const courseInfo = parseStudentCourseInfo(student.course_branch_sem_year);
    const deptCodes = ['GEN'];
    if (student.department_code && student.department_code !== 'GEN') {
      deptCodes.push(student.department_code);
    }

    const nowIso = new Date().toISOString();

    const [
      { data: department },
      { data: rawNotes, error: notesErr },
      { data: registeredSubjects },
      { data: notices },
    ] = await Promise.all([
      supabaseAdmin
        .from('departments')
        .select('code, name, description')
        .eq('code', student.department_code || 'GEN')
        .maybeSingle(),
      supabaseAdmin
        .from('academic_notes')
        .select(
          'id, title, subject_name, unit_label, course_filter, semester, department_code, summary, content_markdown, resource_url, uploaded_by_name, created_at'
        )
        .eq('is_published', true)
        .in('department_code', deptCodes)
        .order('subject_name', { ascending: true })
        .order('created_at', { ascending: false }),
      supabaseAdmin
        .from('teacher_subjects')
        .select('subject_name, teacher_name, course_name, target_year, department_code')
        .in('department_code', deptCodes),
      fetchNoticesWithCompat({
        client: supabaseAdmin,
        audienceFilter: 'both',
        departmentCode: student.department_code || 'GEN',
        onlyActive: true,
      }),
    ]);

    if (notesErr) {
      throw notesErr;
    }

    const syllabusRows = [];
    const noteRows = [];
    for (const row of rawNotes || []) {
      if (row.unit_label === '__SYLLABUS__') {
        syllabusRows.push(row);
      } else {
        noteRows.push(row);
      }
    }

    const matchedNotes = noteRows
      .filter((note) =>
        doesNoteMatchStudent(note, courseInfo, student.department_code)
      )
      .map((note) => {
        const term = parseNoteTerm(note.semester);
        return {
          ...note,
          termYear: term.noteYear,
          termSemester: term.noteSem,
          isAllYears: term.isAllYears,
        };
      });

    const matchedSyllabi = syllabusRows
      .filter((syl) =>
        doesNoteMatchStudent(syl, courseInfo, student.department_code)
      )
      .map((syl) => {
        const term = parseNoteTerm(syl.semester);
        return {
          ...syl,
          termYear: term.noteYear,
          termSemester: term.noteSem,
          isAllYears: term.isAllYears,
        };
      });

    // Build subject-wise map with Teacher names, target terms, & notes
    const subjectMap = new Map();

    // Seed with matching teacher_subjects entries across the course duration
    for (const ts of registeredSubjects || []) {
      const pseudoNote = {
        department_code: ts.department_code,
        course_filter: ts.course_name,
        semester: ts.target_year,
      };
      if (doesNoteMatchStudent(pseudoNote, courseInfo, student.department_code)) {
        const key = ts.subject_name.trim();
        if (!subjectMap.has(key)) {
          subjectMap.set(key, { teachers: new Set(), targetTerms: new Set(), notes: [] });
        }
        if (ts.teacher_name) {
          subjectMap.get(key).teachers.add(ts.teacher_name);
        }
        if (ts.target_year) {
          subjectMap.get(key).targetTerms.add(String(ts.target_year).trim().toUpperCase());
        }
      }
    }

    for (const note of matchedNotes) {
      const key = (note.subject_name || 'General').trim();
      if (!subjectMap.has(key)) {
        subjectMap.set(key, { teachers: new Set(), targetTerms: new Set(), notes: [] });
      }
      if (note.uploaded_by_name) {
        subjectMap.get(key).teachers.add(note.uploaded_by_name);
      }
      if (note.semester) {
        subjectMap.get(key).targetTerms.add(String(note.semester).trim().toUpperCase());
      }
      subjectMap.get(key).notes.push(note);
    }

    const subjects = Array.from(subjectMap.entries())
      .filter(([, entry]) => entry.notes.length > 0 || entry.teachers.size > 0)
      .map(([subjectName, entry]) => ({
        subjectName,
        teacherNames: Array.from(entry.teachers),
        targetTerms: Array.from(entry.targetTerms),
        noteCount: entry.notes.length,
        notes: entry.notes,
      }));

    const resolvedDept = department || {
      code: student.department_code || 'GEN',
      name: 'General Academic Studies',
    };

    return res.json({
      student: sanitizeStudentProfile(student),
      courseInfo,
      department: {
        ...resolvedDept,
        facultyName: getFacultyNameByDepartmentCode(
          resolvedDept.code || student.department_code
        ),
      },
      notes: matchedNotes,
      syllabi: matchedSyllabi,
      subjects,
      notices: notices || [],
    });
  } catch (err) {
    console.error('Student dashboard error:', err?.message || err);
    return res
      .status(500)
      .json({ error: 'Unable to load academic notes at this time.' });
  }
});

export default router;
