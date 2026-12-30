import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  FileText,
  GraduationCap,
  Layers,
  Search,
  User,
  UserCheck,
} from 'lucide-react';
import DashboardHeader from '../components/DashboardHeader.jsx';
import NoteViewerModal from '../components/NoteViewerModal.jsx';
import NoticeBanner from '../components/NoticeBanner.jsx';
import { apiRequest } from '../services/api.js';

export default function StudentDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSubject, setSelectedSubject] = useState('ALL');
  const [selectedNote, setSelectedNote] = useState(null);

  useEffect(() => {
    let active = true;
    apiRequest('/student/dashboard')
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err.message || 'Unable to load academic notes.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredSubjects = useMemo(() => {
    const subjects = data?.subjects || [];
    const q = searchQuery.trim().toLowerCase();

    return subjects
      .filter(
        (sub) =>
          selectedSubject === 'ALL' || sub.subjectName === selectedSubject
      )
      .map((sub) => {
        if (!q) return sub;
        const matched = sub.notes.filter(
          (n) =>
            n.title.toLowerCase().includes(q) ||
            n.subject_name.toLowerCase().includes(q) ||
            (n.uploaded_by_name || '').toLowerCase().includes(q) ||
            (n.unit_label || '').toLowerCase().includes(q) ||
            (n.summary || '').toLowerCase().includes(q)
        );
        return { ...sub, notes: matched, noteCount: matched.length };
      })
      .filter(
        (sub) => sub.notes.length > 0 || (!q && sub.teacherNames?.length > 0)
      );
  }, [data, searchQuery, selectedSubject]);

  const totalVisibleNotes = useMemo(
    () => filteredSubjects.reduce((acc, s) => acc + s.notes.length, 0),
    [filteredSubjects]
  );

  if (loading) {
    return (
      <div className="mu-dash-shell">
        <DashboardHeader subtitle="Student Academic Portal" />
        <div className="mu-spinner-wrap">Loading your academic notes...</div>
      </div>
    );
  }

  const student = data?.student;
  const courseInfo = data?.courseInfo;
  const department = data?.department;
  const allSubjects = data?.subjects || [];

  return (
    <div className="mu-dash-shell">
      <DashboardHeader subtitle="Student Academic Notes Dashboard" />

      <main className="mu-dash-container">
        {error && (
          <div className="mu-alert mu-alert-error">
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}

        <NoticeBanner notices={data?.notices} />

        {student && (
          <section className="mu-hero-banner">
            <div>
              <span
                style={{ fontSize: '0.82rem', opacity: 0.9, fontWeight: 600 }}
              >
                Welcome back, Student
              </span>
              <h2 className="font-serif">{student.fullName}</h2>
              <div className="mu-hero-meta">
                <span className="mu-hero-chip">
                  <User size={14} />
                  MUR ID: {student.murId}
                </span>
                {student.rollNo && (
                  <span className="mu-hero-chip">Roll No: {student.rollNo}</span>
                )}
                {student.courseBranchSemYear && (
                  <span className="mu-hero-chip">
                    <GraduationCap size={14} />
                    {student.courseBranchSemYear}
                  </span>
                )}
              </div>
            </div>

            <div
              style={{
                background: 'rgba(255,255,255,0.16)',
                borderRadius: '14px',
                padding: '0.85rem 1.1rem',
                border: '1px solid rgba(255,255,255,0.28)',
              }}
            >
              <div style={{ fontSize: '0.75rem', opacity: 0.9 }}>
                {courseInfo?.program || 'Program'} •{' '}
                {courseInfo?.year || courseInfo?.semester || 'Current Term'}
              </div>
              {department?.facultyName && (
                <div style={{ fontSize: '0.8rem', fontWeight: 600, opacity: 0.95, marginTop: '0.2rem' }}>
                  {department.facultyName}
                </div>
              )}
              <div style={{ fontWeight: 700, fontSize: '0.98rem', marginTop: '0.1rem' }}>
                {department?.name || student.departmentCode}
              </div>
            </div>
          </section>
        )}

        <section className="mu-card">
          <div className="mu-card-header">
            <h3 className="mu-card-title">
              <BookOpen size={19} />
              Subjects & Notes ({totalVisibleNotes})
            </h3>
            <div className="mu-input-wrap" style={{ minWidth: 220, flex: '0 1 280px' }}>
              <input
                type="search"
                className="mu-input mu-input-with-icon"
                placeholder="Search subject, teacher, title..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <Search
                size={16}
                style={{
                  position: 'absolute',
                  right: '0.8rem',
                  color: 'var(--text-muted)',
                  pointerEvents: 'none',
                }}
              />
            </div>
          </div>

          {allSubjects.length > 0 && (
            <div className="mu-tabs" style={{ marginBottom: '1.15rem' }}>
              <button
                type="button"
                className={`mu-tab ${selectedSubject === 'ALL' ? 'active' : ''}`}
                onClick={() => setSelectedSubject('ALL')}
              >
                All Subjects ({data?.notes?.length || 0})
              </button>
              {allSubjects.map((sub) => (
                <button
                  key={sub.subjectName}
                  type="button"
                  className={`mu-tab ${
                    selectedSubject === sub.subjectName ? 'active' : ''
                  }`}
                  onClick={() => setSelectedSubject(sub.subjectName)}
                >
                  {sub.subjectName} ({sub.noteCount})
                </button>
              ))}
            </div>
          )}

          {filteredSubjects.length === 0 ? (
            <div className="mu-alert mu-alert-info">
              <span>
                No published notes found for{' '}
                <strong>
                  {student?.courseBranchSemYear || 'your current year'}
                </strong>
                . Please check back soon or contact your faculty.
              </span>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
              {filteredSubjects.map((subjectGroup) => (
                <div
                  key={subjectGroup.subjectName}
                  style={{
                    background: 'var(--surface-soft)',
                    border: '1px solid var(--border)',
                    borderRadius: 'var(--radius-md)',
                    padding: '1rem 1.15rem',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '0.6rem',
                      marginBottom: '0.85rem',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div>
                      <h4
                        style={{
                          margin: 0,
                          fontSize: '1.04rem',
                          color: 'var(--magenta-800)',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.45rem',
                        }}
                      >
                        <Layers size={16} />
                        {subjectGroup.subjectName}
                      </h4>
                      {subjectGroup.teacherNames?.length > 0 && (
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.35rem',
                            fontSize: '0.8rem',
                            color: 'var(--magenta-600)',
                            fontWeight: 600,
                            marginTop: '0.2rem',
                          }}
                        >
                          <UserCheck size={13} />
                          Faculty: {subjectGroup.teacherNames.join(', ')}
                        </div>
                      )}
                    </div>
                    <span className="mu-badge">
                      {subjectGroup.notes.length}{' '}
                      {subjectGroup.notes.length === 1 ? 'Note' : 'Notes'}
                    </span>
                  </div>

                  {subjectGroup.notes.length === 0 ? (
                    <div
                      style={{
                        fontSize: '0.84rem',
                        color: 'var(--text-muted)',
                        padding: '0.4rem 0',
                      }}
                    >
                      Subject registered by faculty — notes will appear here once uploaded.
                    </div>
                  ) : (
                    <div className="mu-notes-grid">
                      {subjectGroup.notes.map((note) => (
                        <article key={note.id} className="mu-note-card">
                          <div>
                            <div
                              style={{
                                display: 'flex',
                                gap: '0.35rem',
                                flexWrap: 'wrap',
                                marginBottom: '0.45rem',
                              }}
                            >
                              <span className="mu-badge">
                                {note.course_filter}
                              </span>
                              {note.semester && (
                                <span className="mu-badge">{note.semester}</span>
                              )}
                              {note.unit_label && (
                                <span className="mu-badge">
                                  {note.unit_label}
                                </span>
                              )}
                            </div>
                            <h5
                              style={{
                                margin: '0 0 0.25rem',
                                color: 'var(--magenta-800)',
                                fontSize: '0.96rem',
                                lineHeight: 1.3,
                              }}
                            >
                              {note.title}
                            </h5>
                            {note.summary && (
                              <p
                                style={{
                                  margin: 0,
                                  fontSize: '0.82rem',
                                  color: 'var(--text-muted)',
                                  display: '-webkit-box',
                                  WebkitLineClamp: 2,
                                  WebkitBoxOrient: 'vertical',
                                  overflow: 'hidden',
                                }}
                              >
                                {note.summary}
                              </p>
                            )}
                          </div>

                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              paddingTop: '0.55rem',
                              borderTop: '1px solid var(--surface-soft)',
                              gap: '0.45rem',
                            }}
                          >
                            <span
                              style={{
                                fontSize: '0.75rem',
                                color: 'var(--text-muted)',
                                fontWeight: 600,
                              }}
                            >
                              {note.uploaded_by_name}
                            </span>
                            <button
                              type="button"
                              className="mu-btn mu-btn-primary mu-btn-sm"
                              onClick={() => setSelectedNote(note)}
                            >
                              <FileText size={13} />
                              Open Note
                            </button>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </main>

      <NoteViewerModal
        note={selectedNote}
        onClose={() => setSelectedNote(null)}
      />
    </div>
  );
}
