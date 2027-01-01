import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bell,
  BookMarked,
  BookOpen,
  Building2,
  CheckCircle2,
  Edit3,
  Eye,
  FilePlus2,
  Home,
  Layers,
  MessageSquare,
  Paperclip,
  PlusCircle,
  Search,
  Trash2,
  UploadCloud,
  UserCircle2,
  X,
} from 'lucide-react';
import DashboardHeader from '../components/DashboardHeader.jsx';
import DashboardSkeleton from '../components/DashboardSkeleton.jsx';
import NoteViewerModal from '../components/NoteViewerModal.jsx';
import NotificationChatBoard from '../components/NotificationChatBoard.jsx';
import StaffAvatar from '../components/StaffAvatar.jsx';
import StaffBottomNav from '../components/StaffBottomNav.jsx';
import StaffProfilePhotoCard from '../components/StaffProfilePhotoCard.jsx';
import SyllabusManagerCard from '../components/SyllabusManagerCard.jsx';
import { useUploadManager } from '../context/UploadContext.jsx';
import { useRealtimeMessages } from '../hooks/useRealtimeMessages.js';
import { apiRequest } from '../services/api.js';
import { subscribePortalRealtime } from '../services/realtimeSocket.js';
import {
  prepareFileForUpload,
  uploadFileToStorageDirect,
} from '../utils/fileUpload.js';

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
  '9 SEM',
  '10 SEM',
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

async function uploadFileToSupabase(file, departmentCode, onProgress) {
  const res = await uploadFileToStorageDirect({
    file,
    urlEndpoint: '/teacher/notes/upload-url',
    urlPayload: { departmentCode, scope: 'notes' },
    fallbackEndpoint: '/teacher/notes/upload',
    fallbackFields: { departmentCode },
    onProgress,
  });
  return res.publicUrl;
}

export default function TeacherDashboard() {
  const { startUploadTask } = useUploadManager();
  const [overview, setOverview] = useState(null);
  const overviewRef = useRef(null);
  overviewRef.current = overview;
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState({ type: '', text: '' });
  // Tabs: 'home' (Syllabus & Subjects), 'my-notes' (All Teacher Notes), 'chat' (Live Chat), 'profile'
  const [activeTab, setActiveTab] = useState('home');
  const realtime = useRealtimeMessages();
  const [searchQuery, setSearchQuery] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('ALL');
  const [subjectsDrawerOpen, setSubjectsDrawerOpen] = useState(false);

  // Add Subject form state
  const [subjDept, setSubjDept] = useState('CSE');
  const [subjCourse, setSubjCourse] = useState('BCA');
  const [subjYear, setSubjYear] = useState('1 YEAR');
  const [subjName, setSubjName] = useState('');
  const [addingSubject, setAddingSubject] = useState(false);

  // Publish Note Modal state
  const [publishModalOpen, setPublishModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [publishing, setPublishing] = useState(false);

  // View & Edit modals
  const [viewNote, setViewNote] = useState(null);
  const [editNote, setEditNote] = useState(null);
  const [editForm, setEditForm] = useState(EMPTY_FORM);
  const [editFile, setEditFile] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const loadOverview = useCallback(async ({ silent = false } = {}) => {
    if (!silent && !overviewRef.current) setLoading(true);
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

  useEffect(() => {
    let refreshTimer = null;
    const scheduleRefresh = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        loadOverview({ silent: true });
      }, 140);
    };

    const unsubscribe = subscribePortalRealtime({
      onEvent: (payload) => {
        if (!payload?.type) return;
        if (
          payload.type.startsWith('note_') ||
          payload.type.startsWith('subject_') ||
          payload.type.startsWith('syllabus_') ||
          payload.type.startsWith('notice_')
        ) {
          scheduleRefresh();
        }
      },
    });

    const onUploadComplete = (e) => {
      if (e?.detail?.kind === 'message') return;
      scheduleRefresh();
    };
    window.addEventListener('mu:upload-complete', onUploadComplete);

    return () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      window.removeEventListener('mu:upload-complete', onUploadComplete);
      unsubscribe();
    };
  }, [loadOverview]);

  const jumpToSyllabusUpload = () => {
    setActiveTab('home');
    setTimeout(() => {
      document
        .getElementById('mu-syllabus-upload-box')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const uniqueNoteSubjects = useMemo(() => {
    const set = new Set();
    for (const n of overview?.notes || []) {
      const name = String(n.subject_name || '').trim();
      if (name) set.add(name);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [overview]);

  const filteredNotes = useMemo(() => {
    const notes = overview?.notes || [];
    const q = searchQuery.trim().toLowerCase();
    return notes.filter((n) => {
      if (
        subjectFilter !== 'ALL' &&
        String(n.subject_name || '').trim().toLowerCase() !==
          subjectFilter.toLowerCase()
      ) {
        return false;
      }
      if (!q) return true;
      return (
        n.title.toLowerCase().includes(q) ||
        n.subject_name.toLowerCase().includes(q) ||
        (n.course_filter || '').toLowerCase().includes(q) ||
        (n.semester || '').toLowerCase().includes(q)
      );
    });
  }, [overview, searchQuery, subjectFilter]);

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
      await loadOverview({ silent: true });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setAddingSubject(false);
    }
  };

  const handleDeleteSubject = async (id) => {
    try {
      await apiRequest(`/teacher/subjects/${id}`, { method: 'DELETE' });
      await loadOverview({ silent: true });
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

  const handlePickNoteFiles = (fileList) => {
    const picked = Array.from(fileList || []).filter(Boolean);
    if (picked.length === 0) return;

    const entries = picked.map((rawFile, idx) => ({
      id: `nf-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      file: rawFile,
      preparing: true,
    }));

    setSelectedFiles((prev) => [...prev, ...entries]);

    entries.forEach((entry, idx) => {
      prepareFileForUpload(picked[idx])
        .then((prepared) => {
          setSelectedFiles((prev) =>
            prev.map((item) =>
              item.id === entry.id
                ? { ...item, file: prepared || item.file, preparing: false }
                : item
            )
          );
        })
        .catch(() => {
          setSelectedFiles((prev) =>
            prev.map((item) =>
              item.id === entry.id ? { ...item, preparing: false } : item
            )
          );
        });
    });
  };

  const handlePublish = async (e) => {
    e.preventDefault();
    if (selectedFiles.some((f) => f.preparing)) return;
    setFeedback({ type: '', text: '' });
    const snapForm = { ...form };
    const snapFiles = selectedFiles.map((f) => f.file).filter(Boolean);

    // Close modal immediately and run in UploadManager so switching tabs or closing never aborts upload
    setForm((prev) => ({
      ...EMPTY_FORM,
      departmentCode: prev.departmentCode,
      courseFilter: prev.courseFilter,
      semester: prev.semester,
    }));
    setSelectedFiles([]);
    setPublishModalOpen(false);
    setPublishing(true);

    try {
      if (snapFiles.length <= 1) {
        const singleFile = snapFiles[0] || null;
        await startUploadTask({
          label: singleFile
            ? `Uploading "${snapForm.title}"`
            : `Publishing "${snapForm.title}"`,
          kind: 'note',
          file: singleFile,
          execute: async ({ preparedFile, onProgress }) => {
            let finalResourceUrl = snapForm.resourceUrl.trim();
            const readyFile = preparedFile || singleFile;
            if (readyFile) {
              finalResourceUrl = await uploadFileToSupabase(
                readyFile,
                snapForm.departmentCode,
                onProgress
              );
            }
            return apiRequest('/teacher/notes', {
              method: 'POST',
              body: JSON.stringify({
                ...snapForm,
                resourceUrl: finalResourceUrl,
              }),
            });
          },
        });
      } else {
        for (let i = 0; i < snapFiles.length; i += 1) {
          const itemFile = snapFiles[i];
          const fileBase = (itemFile.name || `Part ${i + 1}`).replace(/\.[^.]+$/, '');
          const noteTitle = `${snapForm.title.trim()} (${i + 1}/${snapFiles.length} - ${fileBase})`;
          await startUploadTask({
            label: `Uploading (${i + 1}/${snapFiles.length}) "${fileBase}"`,
            kind: 'note',
            file: itemFile,
            execute: async ({ preparedFile, onProgress }) => {
              const readyFile = preparedFile || itemFile;
              const uploadedUrl = await uploadFileToSupabase(
                readyFile,
                snapForm.departmentCode,
                onProgress
              );
              return apiRequest('/teacher/notes', {
                method: 'POST',
                body: JSON.stringify({
                  ...snapForm,
                  title: noteTitle,
                  resourceUrl: uploadedUrl,
                }),
              });
            },
          });
        }
      }

      setFeedback({
        type: 'success',
        text:
          snapFiles.length > 1
            ? `Published ${snapFiles.length} note files for ${snapForm.courseFilter} (${snapForm.semester}).`
            : `Published "${snapForm.title}" for ${snapForm.courseFilter} (${snapForm.semester}).`,
      });
      await loadOverview({ silent: true });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Failed to publish note.' });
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
    const targetId = editNote.id;
    const snapEditForm = { ...editForm };
    const snapEditFile = editFile;

    setEditNote(null);
    setEditFile(null);
    setSavingEdit(true);

    try {
      await startUploadTask({
        label: snapEditFile
          ? `Updating "${snapEditForm.title}"`
          : `Saving "${snapEditForm.title}"`,
        kind: 'note',
        file: snapEditFile,
        execute: async ({ preparedFile, onProgress }) => {
          let finalResourceUrl = snapEditForm.resourceUrl.trim();
          const readyFile = preparedFile || snapEditFile;
          if (readyFile) {
            finalResourceUrl = await uploadFileToSupabase(
              readyFile,
              snapEditForm.departmentCode,
              onProgress
            );
          }
          return apiRequest(`/teacher/notes/${targetId}`, {
            method: 'PUT',
            body: JSON.stringify({
              ...snapEditForm,
              resourceUrl: finalResourceUrl,
            }),
          });
        },
      });

      setFeedback({
        type: 'success',
        text: `Updated "${snapEditForm.title}".`,
      });
      await loadOverview({ silent: true });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Failed to update note.' });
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
      await loadOverview({ silent: true });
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
      await loadOverview({ silent: true });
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
    { id: 'home', label: 'Home' },
    { id: 'my-notes', label: `My Notes (${overview?.notes?.length || 0})` },
    { id: 'chat', label: 'Chat' },
  ];

  const departments = overview?.departments || [];
  const courseOptions = overview?.courseOptions || ['BCA', 'B.TECH', 'ALL'];

  const unreadChatCount = activeTab === 'chat' ? 0 : realtime.unreadCount || 0;

  const dockItems = [
    { id: 'home', label: 'Home', icon: Home },
    {
      id: 'my-notes',
      label: 'My Notes',
      icon: BookOpen,
      badge: overview?.notes?.length || 0,
    },
    {
      id: 'chat',
      label: 'Chat',
      icon: MessageSquare,
      badge: unreadChatCount,
    },
    { id: 'profile', label: 'Profile', icon: UserCircle2 },
  ];

  const isHomeFullScreen = activeTab === 'chat';

  return (
    <div
      className={`mu-dash-shell has-staff-dock ${
        isHomeFullScreen ? 'is-fullscreen-chat is-wa-fullscreen' : ''
      }`}
    >
      <DashboardHeader
        subtitle="Faculty Notifications & Notes Portal"
        navItems={navItems}
        activeNav={activeTab}
        onSelectNav={(tab) => {
          if (tab === 'chat') realtime.markAllSeen?.();
          setActiveTab(tab);
        }}
        hideTopNav
        onOpenNotifications={() => {
          realtime.markAllSeen?.();
          setActiveTab('chat');
        }}
        isNotificationsActive={activeTab === 'chat'}
        notificationCount={unreadChatCount}
        onOpenProfile={() => setActiveTab('profile')}
        isProfileActive={activeTab === 'profile'}
      />

      <main className={`mu-dash-container ${isHomeFullScreen ? 'is-fullscreen-chat' : ''}`}>
        {!isHomeFullScreen && feedback.text && (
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

        {/* DEDICATED CHAT VIEW: Full-Screen WhatsApp Group Chat */}
        {activeTab === 'chat' && (
          <NotificationChatBoard
            departmentCode={overview?.department?.code}
            departmentName={overview?.department?.name}
            fullScreen
            mode="chat"
            onBack={() => setActiveTab('home')}
            realtimeState={realtime}
          />
        )}

        {/* PROFILE VIEW: Faculty Identity, Stats & Quick Actions */}
        {activeTab === 'profile' && (
          <>
            <section className="mu-hero-banner">
              <div className="mu-hero-identity-row">
                <div className={`mu-hero-avatar-badge ${overview?.profile?.avatarUrl ? 'has-avatar' : ''}`}>
                  <StaffAvatar
                    src={overview?.profile?.avatarUrl}
                    name={overview?.profile?.displayName || 'Teacher'}
                    showInitials
                  />
                </div>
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
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="mu-self-teacher-btn"
                  onClick={jumpToSyllabusUpload}
                >
                  <BookMarked size={16} />
                  <span>Upload Syllabus</span>
                </button>
              </div>
            </section>

            <StaffProfilePhotoCard
              profile={overview?.profile}
              roleLabel="Faculty Member"
              onProfileUpdated={(updatedProfile) => {
                setOverview((prev) =>
                  prev ? { ...prev, profile: updatedProfile } : prev
                );
              }}
            />

            <section className="mu-stats-grid mu-stats-grid-3">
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

            <section className="mu-card">
              <div className="mu-card-header">
                <h3 className="mu-card-title">
                  <Building2 size={18} />
                  Faculty Quick Navigation
                </h3>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem' }}>
                <button
                  type="button"
                  className="mu-btn mu-btn-primary"
                  onClick={() => setActiveTab('my-notes')}
                >
                  <BookOpen size={15} />
                  My Notes ({overview?.notes?.length || 0})
                </button>
                <button
                  type="button"
                  className="mu-btn mu-btn-secondary"
                  onClick={() => setActiveTab('chat')}
                >
                  <Bell size={15} />
                  Open Live Chat
                </button>
                <button
                  type="button"
                  className="mu-btn mu-btn-secondary"
                  onClick={() => setActiveTab('home')}
                >
                  <BookMarked size={15} />
                  Syllabus &amp; Subjects
                </button>
              </div>
            </section>
          </>
        )}

        {/* DEFAULT HOME PAGE: Teaching Overview, Syllabus & Registered Subjects */}
        {activeTab === 'home' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <section className="mu-card">
              <div className="mu-card-header">
                <h3 className="mu-card-title">
                  <BookMarked size={18} />
                  Faculty Workspace ({overview?.department?.code || 'DEPT'})
                </h3>
                <div className="mu-roster-actions">
                  <button
                    type="button"
                    className="mu-btn mu-btn-secondary mu-btn-sm"
                    onClick={() => setSubjectsDrawerOpen((v) => !v)}
                  >
                    <Layers size={14} />
                    My Subjects ({overview?.subjects?.length || 0})
                  </button>
                  <button
                    type="button"
                    className="mu-btn mu-btn-secondary mu-btn-sm"
                    onClick={() => setActiveTab('my-notes')}
                  >
                    <BookOpen size={14} />
                    My Notes ({overview?.notes?.length || 0})
                  </button>
                </div>
              </div>
            </section>

            <SyllabusManagerCard
              syllabi={overview?.syllabi || []}
              departments={departments}
              courseOptions={courseOptions}
              defaultDepartmentCode={overview?.department?.code || 'CSE'}
              currentProfileId={overview?.profile?.id}
              onUploaded={() => loadOverview({ silent: true })}
              onDeleted={() => loadOverview({ silent: true })}
              onViewSyllabus={setViewNote}
            />

            {subjectsDrawerOpen && (
              <section className="mu-card">
                <div className="mu-card-header">
                  <h3 className="mu-card-title">
                    <Layers size={18} />
                    My Registered Subjects ({overview?.subjects?.length || 0})
                  </h3>
                  <button
                    type="button"
                    className="mu-btn mu-btn-secondary mu-btn-sm"
                    onClick={() => setSubjectsDrawerOpen(false)}
                  >
                    <X size={14} />
                    Close
                  </button>
                </div>

                <form
                  onSubmit={handleAddSubject}
                  className="mu-inline-subject-form"
                >
                  <select
                    className="mu-select"
                    value={subjDept}
                    onChange={(e) => setSubjDept(e.target.value)}
                    aria-label="Department"
                  >
                    {departments.map((d) => (
                      <option key={d.code} value={d.code}>
                        {d.code}
                      </option>
                    ))}
                  </select>
                  <select
                    className="mu-select"
                    value={subjCourse}
                    onChange={(e) => setSubjCourse(e.target.value)}
                    aria-label="Course"
                  >
                    {courseOptions.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <select
                    className="mu-select"
                    value={subjYear}
                    onChange={(e) => setSubjYear(e.target.value)}
                    aria-label="Year or Semester"
                  >
                    {YEAR_OPTIONS.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    className="mu-input"
                    placeholder="Subject Name (e.g. DBMS)"
                    value={subjName}
                    onChange={(e) => setSubjName(e.target.value)}
                    required
                  />
                  <button
                    type="submit"
                    className="mu-btn mu-btn-primary"
                    disabled={addingSubject}
                  >
                    <PlusCircle size={15} />
                    {addingSubject ? 'Saving...' : 'Save Subject'}
                  </button>
                </form>

                {(overview?.subjects || []).length > 0 && (
                  <div className="mu-subjects-chips-wrap">
                    {(overview?.subjects || []).map((s) => (
                      <div key={s.id} className="mu-subject-pill-chip">
                        <span
                          className={`mu-subject-chip-avatar ${
                            overview?.profile?.avatarUrl ? 'has-avatar' : ''
                          }`}
                        >
                          <StaffAvatar
                            src={overview?.profile?.avatarUrl}
                            name={overview?.profile?.displayName || 'Teacher'}
                            fallbackIcon={BookOpen}
                            iconSize={15}
                          />
                        </span>
                        <div>
                          <strong>{s.subject_name}</strong>
                          <span>
                            {s.department_code} • {s.course_name} • {s.target_year}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="mu-btn mu-btn-primary mu-btn-sm"
                          onClick={() => {
                            applySavedSubject(s.id);
                            setPublishModalOpen(true);
                          }}
                        >
                          Add Note
                        </button>
                        <button
                          type="button"
                          className="mu-btn mu-btn-danger mu-btn-sm"
                          onClick={() => handleDeleteSubject(s.id)}
                          aria-label={`Delete ${s.subject_name}`}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>
        )}

        {/* MY NOTES PAGE: Dedicated All Uploaded Notes with View, Edit, Filter & Publish */}
        {activeTab === 'my-notes' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <section className="mu-card">
              <div className="mu-card-header">
                <h3 className="mu-card-title">
                  <BookOpen size={18} />
                  My Notes ({filteredNotes.length})
                </h3>
                <div className="mu-roster-actions">
                  <div className="mu-input-wrap mu-roster-search-wrap">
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
                  {uniqueNoteSubjects.length > 1 && (
                    <select
                      className="mu-select"
                      style={{ width: 'auto', minWidth: '145px' }}
                      value={subjectFilter}
                      onChange={(e) => setSubjectFilter(e.target.value)}
                      aria-label="Filter notes by subject"
                    >
                      <option value="ALL">All Subjects</option>
                      {uniqueNoteSubjects.map((sub) => (
                        <option key={sub} value={sub}>
                          {sub}
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    type="button"
                    className="mu-btn mu-btn-primary mu-btn-sm"
                    onClick={() => setPublishModalOpen(true)}
                  >
                    <FilePlus2 size={15} />
                    Upload Note
                  </button>
                </div>
              </div>

              {filteredNotes.length === 0 ? (
                <div className="mu-alert mu-alert-info">
                  <span>
                    {searchQuery.trim() || subjectFilter !== 'ALL'
                      ? 'No notes match your search or subject filter.'
                      : 'No notes uploaded yet. Click Upload Note to publish study material for your students.'}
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
                        <div className="mu-note-card-subject-row">
                          <span
                            className={`mu-note-sub-avatar ${
                              n.uploaded_by_avatar_url || overview?.profile?.avatarUrl
                                ? 'has-avatar'
                                : ''
                            }`}
                          >
                            <StaffAvatar
                              src={n.uploaded_by_avatar_url || overview?.profile?.avatarUrl}
                              name={
                                n.uploaded_by_name ||
                                overview?.profile?.displayName ||
                                'Faculty'
                              }
                              fallbackIcon={BookOpen}
                              iconSize={13}
                            />
                          </span>
                          <span>
                            {n.subject_name} • {n.department_code}
                          </span>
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

                      <div className="mu-note-card-actions">
                        <button
                          type="button"
                          className="mu-btn mu-btn-primary mu-btn-sm"
                          onClick={() => setViewNote(n)}
                        >
                          <Eye size={13} />
                          <span>View</span>
                        </button>
                        <button
                          type="button"
                          className="mu-btn mu-btn-secondary mu-btn-sm"
                          onClick={() => openEditModal(n)}
                        >
                          <Edit3 size={13} />
                          <span>Edit</span>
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
                          aria-label={`Delete ${n.title}`}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      {/* Upload / Publish Note Modal */}
      {publishModalOpen && (
        <div
          className="mu-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="teacher-publish-title"
        >
          <div className="mu-modal">
            <div className="mu-card-header">
              <h3 id="teacher-publish-title" className="mu-card-title">
                <FilePlus2 size={18} />
                Upload / Publish Academic Note
              </h3>
              <button
                type="button"
                className="mu-btn mu-btn-secondary mu-btn-sm"
                onClick={() => setPublishModalOpen(false)}
              >
                Cancel
              </button>
            </div>

            {(overview?.subjects || []).length > 0 && (
              <div className="mu-field">
                <label className="mu-label" htmlFor="tch-quick-subject">
                  Quick-Select Registered Subject (Optional)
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
                  Upload Files (Multiple &amp; All Formats Supported — max 25MB each)
                </label>
                <label htmlFor="tch-file" className="mu-upload-dropzone">
                  <UploadCloud size={20} style={{ flexShrink: 0 }} />
                  <span>
                    {selectedFiles.length > 0
                      ? `${selectedFiles.length} ${
                          selectedFiles.length === 1 ? 'file' : 'files'
                        } selected — click to add more`
                      : 'Click to select one or multiple files from your device'}
                  </span>
                </label>
                <input
                  id="tch-file"
                  type="file"
                  accept="*/*"
                  multiple
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    if (e.target.files?.length) handlePickNoteFiles(e.target.files);
                    e.target.value = '';
                  }}
                />
                {selectedFiles.length > 0 && (
                  <div className="mu-multi-file-chips">
                    {selectedFiles.map((item) => (
                      <div key={item.id} className="mu-multi-file-chip">
                        <Paperclip size={13} />
                        <span className="mu-multi-file-name">
                          {item.file.name} (
                          {Math.max(1, Math.round((item.file.size || 0) / 1024))} KB
                          {item.preparing ? ' • Preparing...' : ''})
                        </span>
                        <button
                          type="button"
                          className="mu-multi-file-remove"
                          onClick={() =>
                            setSelectedFiles((prev) =>
                              prev.filter((f) => f.id !== item.id)
                            )
                          }
                          aria-label={`Remove ${item.file.name}`}
                        >
                          <X size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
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
                  Lecture Notes Content (Optional if uploading files)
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
                disabled={publishing || selectedFiles.some((f) => f.preparing)}
              >
                {publishing
                  ? selectedFiles.length > 0
                    ? 'Uploading Files & Publishing...'
                    : 'Publishing...'
                  : selectedFiles.length > 1
                    ? `Publish ${selectedFiles.length} Notes`
                    : 'Publish Note'}
              </button>
            </form>
          </div>
        </div>
      )}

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
                  Replace / Upload File from Computer (All Formats — Optional)
                </label>
                <input
                  id="edit-file"
                  type="file"
                  accept="*/*"
                  className="mu-input"
                  onChange={async (e) => {
                    const picked = e.target.files?.[0] || null;
                    setEditFile(picked);
                    if (picked) {
                      const prepared = await prepareFileForUpload(picked).catch(() => null);
                      if (prepared) setEditFile(prepared);
                    }
                  }}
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
      <StaffBottomNav
        items={dockItems}
        activeId={activeTab}
        onSelect={setActiveTab}
        ariaLabel="Faculty Console Navigation"
      />
    </div>
  );
}
