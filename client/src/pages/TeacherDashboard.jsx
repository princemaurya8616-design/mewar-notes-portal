import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Building2,
  CheckCircle2,
  Edit3,
  Eye,
  FilePlus2,
  Layers,
  Paperclip,
  PlusCircle,
  Search,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import DashboardHeader from '../components/DashboardHeader.jsx';
import DashboardSkeleton from '../components/DashboardSkeleton.jsx';
import NoteViewerModal from '../components/NoteViewerModal.jsx';
import NoticeBanner from '../components/NoticeBanner.jsx';
import { apiRequest } from '../services/api.js';

const YEAR_OPTIONS = [
  '1 YEAR',
  '2 YEAR',
  '3 YEAR',
  '4 YEAR',
  '1 SEM',
  '2 SEM',
  '3 SEM',
  '4 SEM',
  '5 SEM',
  '6 SEM',
  '7 SEM',
  '8 SEM',
  'ALL',
];

const EMPTY_FORM = {
  title: '',
  subjectName: '',
  unitLabel: '',
  departmentCode: 'CSE',
  courseFilter: 'BCA',
  semester: '1 YEAR',
  summary: '',
  contentMarkdown: '',
  resourceUrl: '',
};

async function uploadFileToSupabase(file, departmentCode) {
  const { signedUrl, publicUrl } = await apiRequest(
    '/teacher/notes/upload-url',
    {
      method: 'POST',
      body: JSON.stringify({
        fileName: file.name,
        contentType: file.type || 'application/octet-stream',
        departmentCode,
      }),
    }
  );

  const uploadRes = await fetch(signedUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': file.type || 'application/octet-stream',
    },
    body: file,
  });

  if (!uploadRes.ok) {
    throw new Error('File upload to storage failed. Please try again.');
  }

  return publicUrl;
}

export default function TeacherDashboard() {
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState({ type: '', text: '' });
  const [activeTab, setActiveTab] = useState('notes');
  const [searchQuery, setSearchQuery] = useState('');

  // Add Subject form state
  const [subjDept, setSubjDept] = useState('CSE');
  const [subjCourse, setSubjCourse] = useState('BCA');
  const [subjYear, setSubjYear] = useState('1 YEAR');
  const [subjName, setSubjName] = useState('');
  const [addingSubject, setAddingSubject] = useState(false);

  // Create Note form state
  const [form, setForm] = useState(EMPTY_FORM);
  const [selectedFile, setSelectedFile] = useState(null);
  const [publishing, setPublishing] = useState(false);

  // View & Edit modals
  const [viewNote, setViewNote] = useState(null);
  const [editNote, setEditNote] = useState(null);
  const [editForm, setEditForm] = useState(EMPTY_FORM);
  const [editFile, setEditFile] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest('/teacher/overview');
      setOverview(res);
      const primaryCode = res.department?.code || 'CSE';
      setSubjDept((prev) => prev || primaryCode);
      setForm((prev) => ({
        ...prev,
        departmentCode: prev.departmentCode || primaryCode,
      }));
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.message || 'Failed to load Teacher dashboard.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const filteredNotes = useMemo(() => {
    const notes = overview?.notes || [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return notes;
    return notes.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        n.subject_name.toLowerCase().includes(q) ||
        (n.course_filter || '').toLowerCase().includes(q) ||
        (n.semester || '').toLowerCase().includes(q)
    );
  }, [overview, searchQuery]);

  const handleAddSubject = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', text: '' });
    setAddingSubject(true);
    try {
      await apiRequest('/teacher/subjects', {
        method: 'POST',
        body: JSON.stringify({
          departmentCode: subjDept,
          courseName: subjCourse,
          targetYear: subjYear,
          subjectName: subjName,
        }),
      });
      setFeedback({
        type: 'success',
        text: `Added subject "${subjName}" for ${subjCourse} (${subjYear}).`,
      });
      setSubjName('');
      await loadOverview();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setAddingSubject(false);
    }
  };

  const handleDeleteSubject = async (id) => {
    try {
      await apiRequest(`/teacher/subjects/${id}`, { method: 'DELETE' });
      await loadOverview();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const applySavedSubject = (subjectId) => {
    const found = (overview?.subjects || []).find((s) => s.id === subjectId);
    if (!found) return;
    setForm((prev) => ({
      ...prev,
      departmentCode: found.department_code,
      courseFilter: found.course_name,
      semester: found.target_year,
      subjectName: found.subject_name,
    }));
  };

  const handlePublish = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', text: '' });
    setPublishing(true);
    try {
      let finalResourceUrl = form.resourceUrl.trim();
      if (selectedFile) {
        finalResourceUrl = await uploadFileToSupabase(
          selectedFile,
          form.departmentCode
        );
      }

      await apiRequest('/teacher/notes', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          resourceUrl: finalResourceUrl,
        }),
      });

      setFeedback({
        type: 'success',
        text: `Published "${form.title}" for ${form.courseFilter} (${form.semester}).`,
      });
      setForm((prev) => ({
        ...EMPTY_FORM,
        departmentCode: prev.departmentCode,
        courseFilter: prev.courseFilter,
        semester: prev.semester,
      }));
      setSelectedFile(null);
      setActiveTab('notes');
      await loadOverview();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setPublishing(false);
    }
  };

  const openEditModal = (note) => {
    setEditNote(note);
    setEditFile(null);
    setEditForm({
      title: note.title || '',
      subjectName: note.subject_name || '',
      unitLabel: note.unit_label || '',
      departmentCode: note.department_code || 'CSE',
      courseFilter: note.course_filter || 'ALL',
      semester: note.semester || '1 YEAR',
      summary: note.summary || '',
      contentMarkdown: note.content_markdown || '',
      resourceUrl: note.resource_url || '',
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editNote) return;
    setFeedback({ type: '', text: '' });
    setSavingEdit(true);
    try {
      let finalResourceUrl = editForm.resourceUrl.trim();
      if (editFile) {
        finalResourceUrl = await uploadFileToSupabase(
          editFile,
          editForm.departmentCode
        );
      }

      await apiRequest(`/teacher/notes/${editNote.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          ...editForm,
          resourceUrl: finalResourceUrl,
        }),
      });

      setFeedback({
        type: 'success',
        text: `Updated "${editForm.title}".`,
      });
      setEditNote(null);
      setEditFile(null);
      await loadOverview();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleNote = async (note) => {
    setFeedback({ type: '', text: '' });
    try {
      await apiRequest(`/teacher/notes/${note.id}/toggle`, {
        method: 'PATCH',
        body: JSON.stringify({ isPublished: !note.is_published }),
      });
      await loadOverview();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleDeleteNote = async (note) => {
    const confirmed = window.confirm(
      `Delete "${note.title}"? Students will no longer see this note.`
    );
    if (!confirmed) return;

    setFeedback({ type: '', text: '' });
    try {
      await apiRequest(`/teacher/notes/${note.id}`, { method: 'DELETE' });
      setFeedback({
        type: 'success',
        text: `Deleted "${note.title}".`,
      });
      if (viewNote?.id === note.id) setViewNote(null);
      await loadOverview();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  if (loading && !overview) {
    return (
      <div className="mu-dash-shell">
        <DashboardHeader subtitle="Faculty Teaching Portal" />
        <DashboardSkeleton variant="staff" />
      </div>
    );
  }

  const navItems = [
    { id: 'notes', label: `My Notes (${overview?.notes?.length || 0})` },
    { id: 'publish', label: 'Upload / Publish Note' },
    { id: 'subjects', label: `My Subjects (${overview?.subjects?.length || 0})` },
  ];

  const departments = overview?.departments || [];
  const courseOptions = overview?.courseOptions || ['BCA', 'B.TECH', 'ALL'];

  return (
    <div className="mu-dash-shell">
      <DashboardHeader
        subtitle="Faculty Notes & Subjects Portal"
        navItems={navItems}
        activeNav={activeTab}
        onSelectNav={setActiveTab}
      />

      <main className="mu-dash-container">
        <section className="mu-hero-banner">
          <div>
            <span style={{ fontSize: '0.82rem', opacity: 0.9, fontWeight: 600 }}>
              Faculty Member
            </span>
            <h2 className="font-serif">
              {overview?.profile?.displayName || 'Teacher'}
            </h2>
            <div className="mu-hero-meta">
              <span className="mu-hero-chip">
                <Building2 size={14} />
                Primary Dept: {overview?.department?.code}
              </span>
              <span className="mu-hero-chip">
                Login ID: {overview?.profile?.loginId}
              </span>
            </div>
          </div>
        </section>

        {feedback.text && (
          <div
            className={`mu-alert ${
              feedback.type === 'error' ? 'mu-alert-error' : 'mu-alert-success'
            }`}
          >
            {feedback.type === 'error' ? (
              <AlertCircle size={18} />
            ) : (
              <CheckCircle2 size={18} />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        <NoticeBanner notices={overview?.notices} />

        <section className="mu-stats-grid">
          <div className="mu-stat-card">
            <div className="mu-stat-label">My Subjects</div>
            <div className="mu-stat-value">
              {overview?.stats?.totalSubjects ?? 0}
            </div>
          </div>
          <div className="mu-stat-card">
            <div className="mu-stat-label">Published Notes</div>
            <div className="mu-stat-value">
              {overview?.stats?.publishedNotes ?? 0}
            </div>
          </div>
          <div className="mu-stat-card">
            <div className="mu-stat-label">Total Notes</div>
            <div className="mu-stat-value">
              {overview?.stats?.totalNotes ?? 0}
            </div>
          </div>
        </section>

        <div className="mu-tabs">
          {navItems.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`mu-tab ${activeTab === tab.id ? 'active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* TAB 1: Compact Attractive Note Cards */}
        {activeTab === 'notes' && (
          <section className="mu-card">
            <div className="mu-card-header">
              <h3 className="mu-card-title">
                <BookOpen size={18} />
                My Uploaded Notes ({filteredNotes.length})
              </h3>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <div className="mu-input-wrap" style={{ minWidth: 210 }}>
                  <input
                    type="search"
                    className="mu-input mu-input-with-icon"
                    placeholder="Search title, subject, year..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                  <Search
                    size={15}
                    style={{
                      position: 'absolute',
                      right: '0.75rem',
                      color: 'var(--text-muted)',
                      pointerEvents: 'none',
                    }}
                  />
                </div>
                <button
                  type="button"
                  className="mu-btn mu-btn-primary mu-btn-sm"
                  onClick={() => setActiveTab('publish')}
                >
                  <FilePlus2 size={15} />
                  Add Note
                </button>
              </div>
            </div>

            {filteredNotes.length === 0 ? (
              <div className="mu-alert mu-alert-info">
                <span>
                  No notes uploaded yet. Click <strong>Upload / Publish Note</strong>{' '}
                  to add notes for your students!
                </span>
              </div>
            ) : (
              <div className="mu-notes-grid">
                {filteredNotes.map((n) => (
                  <article key={n.id} className="mu-note-card">
                    <div>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '0.4rem',
                          flexWrap: 'wrap',
                          marginBottom: '0.45rem',
                        }}
                      >
                        <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                          <span className="mu-badge">{n.course_filter}</span>
                          {n.semester && (
                            <span className="mu-badge">{n.semester}</span>
                          )}
                          {n.resource_url && (
                            <span className="mu-badge">
                              <Paperclip size={10} style={{ marginRight: 3 }} />
                              File
                            </span>
                          )}
                        </div>
                        <span
                          className={`mu-badge ${
                            n.is_published
                              ? 'mu-badge-active'
                              : 'mu-badge-inactive'
                          }`}
                        >
                          {n.is_published ? 'Published' : 'Hidden'}
                        </span>
                      </div>

                      <h4
                        style={{
                          margin: '0 0 0.25rem',
                          color: 'var(--magenta-800)',
                          fontSize: '0.96rem',
                          lineHeight: 1.3,
                        }}
                      >
                        {n.title}
                      </h4>
                      <div
                        style={{
                          fontSize: '0.79rem',
                          fontWeight: 600,
                          color: 'var(--magenta-600)',
                          marginBottom: '0.35rem',
                        }}
                      >
                        {n.subject_name} • {n.department_code}
                      </div>
                      {n.summary && (
                        <p
                          style={{
                            margin: 0,
                            fontSize: '0.81rem',
                            color: 'var(--text-muted)',
                            display: '-webkit-box',
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: 'vertical',
                            overflow: 'hidden',
                          }}
                        >
                          {n.summary}
                        </p>
                      )}
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: '0.38rem',
                        paddingTop: '0.55rem',
                        borderTop: '1px solid var(--surface-soft)',
                      }}
                    >
                      <button
                        type="button"
                        className="mu-btn mu-btn-primary mu-btn-sm"
                        onClick={() => setViewNote(n)}
                      >
                        <Eye size={13} />
                        View
                      </button>
                      <button
                        type="button"
                        className="mu-btn mu-btn-secondary mu-btn-sm"
                        onClick={() => openEditModal(n)}
                      >
                        <Edit3 size={13} />
                        Edit
                      </button>
                      <button
                        type="button"
                        className="mu-btn mu-btn-secondary mu-btn-sm"
                        onClick={() => handleToggleNote(n)}
                      >
                        {n.is_published ? 'Hide' : 'Show'}
                      </button>
                      <button
                        type="button"
                        className="mu-btn mu-btn-danger mu-btn-sm"
                        onClick={() => handleDeleteNote(n)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {/* TAB 2: Publish Note (Multi-Department, Course, Target Year & File Upload) */}
        {activeTab === 'publish' && (
          <section className="mu-card" style={{ maxWidth: 680 }}>
            <div className="mu-card-header">
              <h3 className="mu-card-title">
                <FilePlus2 size={18} />
                Upload / Publish Academic Note
              </h3>
            </div>

            {(overview?.subjects || []).length > 0 && (
              <div className="mu-field">
                <label className="mu-label" htmlFor="tch-quick-subject">
                  Quick-Select from My Registered Subjects (Optional)
                </label>
                <select
                  id="tch-quick-subject"
                  className="mu-select"
                  defaultValue=""
                  onChange={(e) => applySavedSubject(e.target.value)}
                >
                  <option value="">-- Choose a saved subject --</option>
                  {(overview?.subjects || []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.subject_name} ({s.course_name} • {s.target_year} •{' '}
                      {s.department_code})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <form onSubmit={handlePublish}>
              <div className="mu-grid-2" style={{ gap: '0.75rem' }}>
                <div className="mu-field">
                  <label className="mu-label" htmlFor="tch-dept">
                    Department
                  </label>
                  <select
                    id="tch-dept"
                    className="mu-select"
                    value={form.departmentCode}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, departmentCode: e.target.value }))
                    }
                    required
                  >
                    {departments.map((d) => (
                      <option key={d.code} value={d.code}>
                        {d.code} — {d.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="mu-field">
                  <label className="mu-label" htmlFor="tch-course">
                    Course / Program
                  </label>
                  <select
                    id="tch-course"
                    className="mu-select"
                    value={form.courseFilter}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, courseFilter: e.target.value }))
                    }
                    required
                  >
                    {courseOptions.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="mu-grid-2" style={{ gap: '0.75rem' }}>
                <div className="mu-field">
                  <label className="mu-label" htmlFor="tch-year">
                    Target Year / Semester
                  </label>
                  <select
                    id="tch-year"
                    className="mu-select"
                    value={form.semester}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, semester: e.target.value }))
                    }
                    required
                  >
                    {YEAR_OPTIONS.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="mu-field">
                  <label className="mu-label" htmlFor="tch-unit">
                    Unit / Module
                  </label>
                  <input
                    id="tch-unit"
                    type="text"
                    className="mu-input"
                    placeholder="e.g. Unit 2"
                    value={form.unitLabel}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, unitLabel: e.target.value }))
                    }
                  />
                </div>
              </div>

              <div className="mu-field">
                <label className="mu-label" htmlFor="tch-subject">
                  Subject Name
                </label>
                <input
                  id="tch-subject"
                  type="text"
                  className="mu-input"
                  placeholder="e.g. Operating Systems"
                  value={form.subjectName}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, subjectName: e.target.value }))
                  }
                  required
                />
              </div>

              <div className="mu-field">
                <label className="mu-label" htmlFor="tch-title">
                  Note Title
                </label>
                <input
                  id="tch-title"
                  type="text"
                  className="mu-input"
                  placeholder="e.g. CPU Scheduling Algorithms"
                  value={form.title}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, title: e.target.value }))
                  }
                  required
                />
              </div>

              <div className="mu-field">
                <label className="mu-label" htmlFor="tch-file">
                  Upload File from Computer (PDF, DOCX, PPTX, Image — max 20MB)
                </label>
                <label
                  htmlFor="tch-file"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.65rem',
                    padding: '0.85rem 1rem',
                    border: '1.5px dashed var(--border-strong)',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--surface-soft)',
                    cursor: 'pointer',
                    color: 'var(--magenta-800)',
                    fontSize: '0.88rem',
                    fontWeight: 600,
                  }}
                >
                  <UploadCloud size={20} style={{ flexShrink: 0 }} />
                  <span>
                    {selectedFile
                      ? `${selectedFile.name} (${(
                          selectedFile.size /
                          (1024 * 1024)
                        ).toFixed(2)} MB)`
                      : 'Click to select PDF / Notes file from your device'}
                  </span>
                </label>
                <input
                  id="tch-file"
                  type="file"
                  accept=".pdf,.doc,.docx,.ppt,.pptx,.txt,.png,.jpg,.jpeg,.webp"
                  style={{ display: 'none' }}
                  onChange={(e) =>
                    setSelectedFile(e.target.files?.[0] || null)
                  }
                />
                {selectedFile && (
                  <button
                    type="button"
                    className="mu-btn mu-btn-secondary mu-btn-sm"
                    style={{ marginTop: '0.45rem' }}
                    onClick={() => setSelectedFile(null)}
                  >
                    Clear File
                  </button>
                )}
              </div>

              <div className="mu-field">
                <label className="mu-label" htmlFor="tch-summary">
                  Short Summary
                </label>
                <textarea
                  id="tch-summary"
                  rows={2}
                  className="mu-textarea"
                  value={form.summary}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, summary: e.target.value }))
                  }
                />
              </div>

              <div className="mu-field">
                <label className="mu-label" htmlFor="tch-content">
                  Lecture Notes Content (Optional if uploading a file)
                </label>
                <textarea
                  id="tch-content"
                  rows={4}
                  className="mu-textarea"
                  placeholder="Key topics, formulas, or exam revision notes..."
                  value={form.contentMarkdown}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, contentMarkdown: e.target.value }))
                  }
                />
              </div>

              <button
                type="submit"
                className="mu-btn mu-btn-primary mu-btn-full"
                disabled={publishing}
              >
                {publishing
                  ? selectedFile
                    ? 'Uploading File & Publishing...'
                    : 'Publishing...'
                  : 'Publish Note'}
              </button>
            </form>
          </section>
        )}

        {/* TAB 3: My Subjects (Multi-Department / Course / Year) */}
        {activeTab === 'subjects' && (
          <div className="mu-grid-2" style={{ alignItems: 'start' }}>
            <section className="mu-card">
              <div className="mu-card-header">
                <h3 className="mu-card-title">
                  <PlusCircle size={18} />
                  Add Subject You Teach
                </h3>
              </div>
              <form onSubmit={handleAddSubject}>
                <div className="mu-field">
                  <label className="mu-label" htmlFor="sub-dept">
                    Department
                  </label>
                  <select
                    id="sub-dept"
                    className="mu-select"
                    value={subjDept}
                    onChange={(e) => setSubjDept(e.target.value)}
                  >
                    {departments.map((d) => (
                      <option key={d.code} value={d.code}>
                        {d.code} — {d.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="mu-grid-2" style={{ gap: '0.75rem' }}>
                  <div className="mu-field">
                    <label className="mu-label" htmlFor="sub-course">
                      Course / Program
                    </label>
                    <select
                      id="sub-course"
                      className="mu-select"
                      value={subjCourse}
                      onChange={(e) => setSubjCourse(e.target.value)}
                    >
                      {courseOptions.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="mu-field">
                    <label className="mu-label" htmlFor="sub-year">
                      Year / Semester
                    </label>
                    <select
                      id="sub-year"
                      className="mu-select"
                      value={subjYear}
                      onChange={(e) => setSubjYear(e.target.value)}
                    >
                      {YEAR_OPTIONS.map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="mu-field">
                  <label className="mu-label" htmlFor="sub-name">
                    Subject Name
                  </label>
                  <input
                    id="sub-name"
                    type="text"
                    className="mu-input"
                    placeholder="e.g. Database Management Systems"
                    value={subjName}
                    onChange={(e) => setSubjName(e.target.value)}
                    required
                  />
                </div>

                <button
                  type="submit"
                  className="mu-btn mu-btn-primary mu-btn-full"
                  disabled={addingSubject}
                >
                  {addingSubject ? 'Adding Subject...' : 'Save Subject'}
                </button>
              </form>
            </section>

            <section className="mu-card">
              <div className="mu-card-header">
                <h3 className="mu-card-title">
                  <Layers size={18} />
                  My Registered Subjects ({overview?.subjects?.length || 0})
                </h3>
              </div>

              {(overview?.subjects || []).length === 0 ? (
                <div className="mu-alert mu-alert-info">
                  <span>
                    Add the subjects you teach across courses & years. Students
                    in those courses will see your name and subject!
                  </span>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                  {(overview?.subjects || []).map((s) => (
                    <div
                      key={s.id}
                      className="mu-note-card"
                      style={{ padding: '0.85rem 1rem' }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '0.5rem',
                        }}
                      >
                        <div>
                          <div
                            style={{
                              fontWeight: 700,
                              color: 'var(--magenta-800)',
                              fontSize: '0.96rem',
                            }}
                          >
                            {s.subject_name}
                          </div>
                          <div
                            style={{
                              display: 'flex',
                              gap: '0.35rem',
                              marginTop: '0.3rem',
                              flexWrap: 'wrap',
                            }}
                          >
                            <span className="mu-badge">{s.department_code}</span>
                            <span className="mu-badge">{s.course_name}</span>
                            <span className="mu-badge">{s.target_year}</span>
                          </div>
                        </div>

                        <div style={{ display: 'flex', gap: '0.35rem' }}>
                          <button
                            type="button"
                            className="mu-btn mu-btn-primary mu-btn-sm"
                            onClick={() => {
                              applySavedSubject(s.id);
                              setActiveTab('publish');
                            }}
                          >
                            Add Note
                          </button>
                          <button
                            type="button"
                            className="mu-btn mu-btn-danger mu-btn-sm"
                            onClick={() => handleDeleteSubject(s.id)}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      {/* Internal Note + PDF/File Viewer Modal */}
      <NoteViewerModal note={viewNote} onClose={() => setViewNote(null)} />

      {/* Edit Note Modal */}
      {editNote && (
        <div
          className="mu-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="teacher-edit-title"
        >
          <div className="mu-modal">
            <div className="mu-card-header">
              <h3 id="teacher-edit-title" className="mu-card-title">
                <Edit3 size={18} />
                Edit Academic Note
              </h3>
              <button
                type="button"
                className="mu-btn mu-btn-secondary mu-btn-sm"
                onClick={() => setEditNote(null)}
              >
                Cancel
              </button>
            </div>

            <form onSubmit={handleSaveEdit}>
              <div className="mu-grid-2" style={{ gap: '0.75rem' }}>
                <div className="mu-field">
                  <label className="mu-label" htmlFor="edit-dept">
                    Department
                  </label>
                  <select
                    id="edit-dept"
                    className="mu-select"
                    value={editForm.departmentCode}
                    onChange={(e) =>
                      setEditForm((p) => ({
                        ...p,
                        departmentCode: e.target.value,
                      }))
                    }
                  >
                    {departments.map((d) => (
                      <option key={d.code} value={d.code}>
                        {d.code} — {d.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="mu-field">
                  <label className="mu-label" htmlFor="edit-course">
                    Course / Program
                  </label>
                  <select
                    id="edit-course"
                    className="mu-select"
                    value={editForm.courseFilter}
                    onChange={(e) =>
                      setEditForm((p) => ({
                        ...p,
                        courseFilter: e.target.value,
                      }))
                    }
                  >
                    {courseOptions.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="mu-grid-2" style={{ gap: '0.75rem' }}>
                <div className="mu-field">
                  <label className="mu-label" htmlFor="edit-year">
                    Target Year / Semester
                  </label>
                  <select
                    id="edit-year"
                    className="mu-select"
                    value={editForm.semester}
                    onChange={(e) =>
                      setEditForm((p) => ({ ...p, semester: e.target.value }))
                    }
                  >
                    {YEAR_OPTIONS.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="mu-field">
                  <label className="mu-label" htmlFor="edit-unit">
                    Unit / Module
                  </label>
                  <input
                    id="edit-unit"
                    type="text"
                    className="mu-input"
                    value={editForm.unitLabel}
                    onChange={(e) =>
                      setEditForm((p) => ({ ...p, unitLabel: e.target.value }))
                    }
                  />
                </div>
              </div>

              <div className="mu-field">
                <label className="mu-label" htmlFor="edit-subject">
                  Subject Name
                </label>
                <input
                  id="edit-subject"
                  type="text"
                  className="mu-input"
                  value={editForm.subjectName}
                  onChange={(e) =>
                    setEditForm((p) => ({ ...p, subjectName: e.target.value }))
                  }
                  required
                />
              </div>

              <div className="mu-field">
                <label className="mu-label" htmlFor="edit-title">
                  Note Title
                </label>
                <input
                  id="edit-title"
                  type="text"
                  className="mu-input"
                  value={editForm.title}
                  onChange={(e) =>
                    setEditForm((p) => ({ ...p, title: e.target.value }))
                  }
                  required
                />
              </div>

              <div className="mu-field">
                <label className="mu-label" htmlFor="edit-file">
                  Replace / Upload File from Computer (Optional)
                </label>
                <input
                  id="edit-file"
                  type="file"
                  accept=".pdf,.doc,.docx,.ppt,.pptx,.txt,.png,.jpg,.jpeg,.webp"
                  className="mu-input"
                  onChange={(e) => setEditFile(e.target.files?.[0] || null)}
                />
              </div>

              <div className="mu-field">
                <label className="mu-label" htmlFor="edit-summary">
                  Short Summary
                </label>
                <textarea
                  id="edit-summary"
                  rows={2}
                  className="mu-textarea"
                  value={editForm.summary}
                  onChange={(e) =>
                    setEditForm((p) => ({ ...p, summary: e.target.value }))
                  }
                />
              </div>

              <div className="mu-field">
                <label className="mu-label" htmlFor="edit-content">
                  Lecture Notes Content
                </label>
                <textarea
                  id="edit-content"
                  rows={4}
                  className="mu-textarea"
                  value={editForm.contentMarkdown}
                  onChange={(e) =>
                    setEditForm((p) => ({
                      ...p,
                      contentMarkdown: e.target.value,
                    }))
                  }
                />
              </div>

              <button
                type="submit"
                className="mu-btn mu-btn-primary mu-btn-full"
                disabled={savingEdit}
              >
                {savingEdit ? 'Saving Changes...' : 'Save Changes'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
