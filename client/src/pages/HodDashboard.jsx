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
  EyeOff,
  FilePlus2,
  GraduationCap,
  Home,
  KeyRound,
  Layers,
  MessageSquare,
  Paperclip,
  Plus,
  PlusCircle,
  Search,
  Trash2,
  UploadCloud,
  UserCheck,
  UserCircle2,
  UserPlus,
  Users,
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

const COURSE_OPTIONS = [
  'BCA',
  'MCA',
  'B.TECH',
  'M.TECH',
  'BSC',
  'MSC',
  'BBA',
  'MBA',
  'B.COM',
  'BA',
  'LLB',
  'B.PHARMA',
  'D.PHARMA',
  'ALL',
];

const EMPTY_NOTE_FORM = {
  title: '',
  subjectName: '',
  unitLabel: '',
  departmentCode: '',
  courseFilter: 'BCA',
  semester: '1 YEAR',
  summary: '',
  contentMarkdown: '',
  resourceUrl: '',
};

async function uploadNoteFile(file, departmentCode, onProgress) {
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

export default function HodDashboard() {
  const { startUploadTask } = useUploadManager();
  const [overview, setOverview] = useState(null);
  const overviewRef = useRef(null);
  overviewRef.current = overview;
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('home');
  const [feedback, setFeedback] = useState({ type: '', text: '' });
  const realtime = useRealtimeMessages();

  // Faculty roster & Floating Add Teacher Modal
  const [teacherSearch, setTeacherSearch] = useState('');
  const [addTeacherOpen, setAddTeacherOpen] = useState(false);
  const [loginId, setLoginId] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [creatingTeacher, setCreatingTeacher] = useState(false);
  const [togglingSelfTeacher, setTogglingSelfTeacher] = useState(false);

  // Reset teacher password modal
  const [resetTarget, setResetTarget] = useState(null);
  const [newPassword, setNewPassword] = useState('');

  // Notes manager & HOD self-teaching controls
  const [noteSearch, setNoteSearch] = useState('');
  const [viewNote, setViewNote] = useState(null);
  const [subjectsDrawerOpen, setSubjectsDrawerOpen] = useState(false);
  const [subjCourse, setSubjCourse] = useState('BCA');
  const [subjYear, setSubjYear] = useState('1 YEAR');
  const [subjName, setSubjName] = useState('');
  const [addingSubject, setAddingSubject] = useState(false);

  const [publishModalOpen, setPublishModalOpen] = useState(false);
  const [noteForm, setNoteForm] = useState(EMPTY_NOTE_FORM);
  const [noteFiles, setNoteFiles] = useState([]);
  const [publishingNote, setPublishingNote] = useState(false);

  const [editNote, setEditNote] = useState(null);
  const [editForm, setEditForm] = useState(EMPTY_NOTE_FORM);
  const [editFile, setEditFile] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const loadOverview = useCallback(async ({ silent = false } = {}) => {
    if (!silent && !overviewRef.current) setLoading(true);
    try {
      const res = await apiRequest('/hod/overview');
      setOverview(res);
      if (res?.department?.code) {
        setNoteForm((prev) => ({
          ...prev,
          departmentCode: prev.departmentCode || res.department.code,
        }));
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.message || 'Failed to load HOD dashboard.',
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
          payload.type === 'staff_updated' ||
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
    setActiveTab('notes');
    setTimeout(() => {
      document
        .getElementById('mu-syllabus-upload-box')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleToggleSelfTeacher = async () => {
    if (!overview?.profile) return;
    setFeedback({ type: '', text: '' });
    setTogglingSelfTeacher(true);
    const nextValue = !overview.profile.isTeacher;
    try {
      const res = await apiRequest('/hod/self-teacher', {
        method: 'PATCH',
        body: JSON.stringify({ isTeacher: nextValue }),
      });
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              profile: res.profile,
            }
          : prev
      );
      setFeedback({
        type: 'success',
        text: nextValue
          ? 'Self-assigned as teaching faculty! You can now add subjects and publish notes.'
          : 'Removed self-faculty teaching assignment.',
      });
      await loadOverview({ silent: true });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setTogglingSelfTeacher(false);
    }
  };

  const handleCreateTeacher = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', text: '' });
    setCreatingTeacher(true);
    try {
      const res = await apiRequest('/hod/teachers', {
        method: 'POST',
        body: JSON.stringify({
          loginId: loginId.trim().toUpperCase(),
          displayName: displayName.trim(),
          password,
        }),
      });
      setFeedback({
        type: 'success',
        text: `Teacher "${res.teacher.loginId}" created for ${res.teacher.departmentCode}.`,
      });
      setLoginId('');
      setDisplayName('');
      setPassword('');
      setAddTeacherOpen(false);
      await loadOverview({ silent: true });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setCreatingTeacher(false);
    }
  };

  const handleToggleTeacher = async (teacher) => {
    setFeedback({ type: '', text: '' });
    const nextStatus = teacher.status === 'active' ? 'inactive' : 'active';
    try {
      await apiRequest(`/hod/teachers/${teacher.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setFeedback({
        type: 'success',
        text: `Teacher ${teacher.loginId} marked ${nextStatus}.`,
      });
      await loadOverview({ silent: true });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (!resetTarget) return;
    setFeedback({ type: '', text: '' });
    try {
      await apiRequest(`/hod/teachers/${resetTarget.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword }),
      });
      setFeedback({
        type: 'success',
        text: `Password updated for Teacher ${resetTarget.loginId}.`,
      });
      setResetTarget(null);
      setNewPassword('');
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleAddSubject = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', text: '' });
    setAddingSubject(true);
    try {
      const deptCode = overview?.department?.code || 'CSE';
      await apiRequest('/teacher/subjects', {
        method: 'POST',
        body: JSON.stringify({
          departmentCode: deptCode,
          courseName: subjCourse,
          targetYear: subjYear,
          subjectName: subjName,
        }),
      });
      setFeedback({
        type: 'success',
        text: `Added subject "${subjName}" (${subjCourse} • ${subjYear}).`,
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
    setNoteForm((prev) => ({
      ...prev,
      departmentCode: found.department_code,
      courseFilter: found.course_name,
      semester: found.target_year,
      subjectName: found.subject_name,
    }));
  };

  const handlePickHodNoteFiles = (fileList) => {
    const picked = Array.from(fileList || []).filter(Boolean);
    if (picked.length === 0) return;

    const entries = picked.map((rawFile, idx) => ({
      id: `hnf-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      file: rawFile,
      preparing: true,
    }));

    setNoteFiles((prev) => [...prev, ...entries]);

    entries.forEach((entry, idx) => {
      prepareFileForUpload(picked[idx])
        .then((prepared) => {
          setNoteFiles((prev) =>
            prev.map((item) =>
              item.id === entry.id
                ? { ...item, file: prepared || item.file, preparing: false }
                : item
            )
          );
        })
        .catch(() => {
          setNoteFiles((prev) =>
            prev.map((item) =>
              item.id === entry.id ? { ...item, preparing: false } : item
            )
          );
        });
    });
  };

  const handlePublishNote = async (e) => {
    e.preventDefault();
    if (noteFiles.some((f) => f.preparing)) return;
    setFeedback({ type: '', text: '' });
    const targetDept = noteForm.departmentCode || overview?.department?.code;
    const snapForm = { ...noteForm, departmentCode: targetDept };
    const snapFiles = noteFiles.map((f) => f.file).filter(Boolean);

    setNoteForm({
      ...EMPTY_NOTE_FORM,
      departmentCode: overview?.department?.code || '',
    });
    setNoteFiles([]);
    setPublishModalOpen(false);
    setPublishingNote(true);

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
              finalResourceUrl = await uploadNoteFile(
                readyFile,
                targetDept,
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
              const uploadedUrl = await uploadNoteFile(
                readyFile,
                targetDept,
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
      setPublishingNote(false);
    }
  };

  const openEditModal = (note) => {
    setEditNote(note);
    setEditFile(null);
    setEditForm({
      title: note.title || '',
      subjectName: note.subject_name || '',
      unitLabel: note.unit_label || '',
      departmentCode: note.department_code || overview?.department?.code || 'CSE',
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
            finalResourceUrl = await uploadNoteFile(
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
      setFeedback({ type: 'success', text: `Updated "${snapEditForm.title}".` });
      await loadOverview({ silent: true });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Failed to update note.' });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteNote = async (note) => {
    if (!window.confirm(`Delete "${note.title}"?`)) return;
    setFeedback({ type: '', text: '' });
    try {
      await apiRequest(`/hod/notes/${note.id}`, { method: 'DELETE' });
      setFeedback({ type: 'success', text: 'Academic note removed.' });
      await loadOverview({ silent: true });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const filteredTeachers = useMemo(() => {
    const list = overview?.teachers || [];
    const q = teacherSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (t) =>
        t.loginId.toLowerCase().includes(q) ||
        t.displayName.toLowerCase().includes(q)
    );
  }, [overview?.teachers, teacherSearch]);

  const filteredNotes = useMemo(() => {
    const list = overview?.notes || [];
    const q = noteSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        n.subject_name.toLowerCase().includes(q) ||
        (n.uploaded_by_name || '').toLowerCase().includes(q) ||
        (n.course_filter || '').toLowerCase().includes(q)
    );
  }, [overview?.notes, noteSearch]);

  if (loading && !overview) {
    return (
      <div className="mu-dash-shell">
        <DashboardHeader subtitle="HOD Department Console" />
        <DashboardSkeleton variant="staff" />
      </div>
    );
  }

  const dept = overview?.department;
  const profile = overview?.profile;
  const isSelfTeacher = Boolean(profile?.isTeacher);

  const navItems = [
    { id: 'home', label: 'Home' },
    { id: 'chat', label: 'Chat' },
    {
      id: 'teachers',
      label: `Faculty Roster (${overview?.stats?.departmentTeachers ?? 0})`,
    },
    { id: 'notes', label: `Notes Manager (${overview?.notes?.length || 0})` },
  ];

  const unreadChatCount = activeTab === 'chat' ? 0 : realtime.unreadCount || 0;

  const dockItems = [
    { id: 'home', label: 'Home', icon: Home },
    {
      id: 'chat',
      label: 'Chat',
      icon: MessageSquare,
      badge: unreadChatCount,
    },
    {
      id: 'teachers',
      label: 'Faculty',
      icon: Users,
      badge: overview?.stats?.departmentTeachers ?? 0,
    },
    {
      id: 'notes',
      label: 'Notes',
      icon: BookOpen,
      badge: overview?.notes?.length || 0,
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
        subtitle="Head of Department (HOD) Console"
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

        {/* PAGE 1 (DEFAULT HOME): Received Notices + Notice Drop */}
        {activeTab === 'home' && (
          <NotificationChatBoard
            departmentCode={dept?.code}
            departmentName={dept?.name}
            canDraftDepartmentNotice
            fullScreen
            hideBanner
            mode="home"
            realtimeState={realtime}
            onOpenChatTab={() => {
              realtime.markAllSeen?.();
              setActiveTab('chat');
            }}
            onNoticesChanged={() => loadOverview({ silent: true })}
          />
        )}

        {/* DEDICATED CHAT VIEW: Full-Screen WhatsApp Group Chat */}
        {activeTab === 'chat' && (
          <NotificationChatBoard
            departmentCode={dept?.code}
            departmentName={dept?.name}
            canDraftDepartmentNotice
            fullScreen
            mode="chat"
            onBack={() => setActiveTab('home')}
            realtimeState={realtime}
            onNoticesChanged={() => loadOverview({ silent: true })}
          />
        )}

        {/* PROFILE VIEW: HOD Identity, Department Stats, Self-Teaching Toggle & Quick Actions */}
        {activeTab === 'profile' && (
          <>
            <section className="mu-hero-banner">
              <div className="mu-hero-identity-row">
                <div className={`mu-hero-avatar-badge ${profile?.avatarUrl ? 'has-avatar' : ''}`}>
                  <StaffAvatar
                    src={profile?.avatarUrl}
                    name={profile?.displayName || 'HOD'}
                    showInitials
                  />
                </div>
                <div>
                  <span style={{ fontSize: '0.82rem', opacity: 0.9, fontWeight: 600 }}>
                    Head of Department{isSelfTeacher ? ' • Teaching Faculty' : ''}
                  </span>
                  <h2 className="font-serif">{profile?.displayName || 'HOD'}</h2>
                  <div className="mu-hero-meta">
                    <span className="mu-hero-chip">
                      <Building2 size={14} />
                      Department: {dept?.name} ({dept?.code})
                    </span>
                    <span className="mu-hero-chip">Login ID: {profile?.loginId}</span>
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
                <button
                  type="button"
                  className={`mu-self-teacher-btn ${isSelfTeacher ? 'is-active' : ''}`}
                  onClick={handleToggleSelfTeacher}
                  disabled={togglingSelfTeacher}
                >
                  <GraduationCap size={16} />
                  <span>
                    {togglingSelfTeacher
                      ? 'Updating...'
                      : isSelfTeacher
                        ? 'Teaching as Faculty: ON'
                        : 'Assign Myself as Teacher'}
                  </span>
                </button>
              </div>
            </section>

            <StaffProfilePhotoCard
              profile={profile}
              roleLabel="Head of Department"
              onProfileUpdated={(updatedProfile) => {
                setOverview((prev) =>
                  prev ? { ...prev, profile: updatedProfile } : prev
                );
              }}
            />

            <section className="mu-stats-grid mu-stats-grid-3">
              <div className="mu-stat-card">
                <div className="mu-stat-label">Department Students</div>
                <div className="mu-stat-value">
                  {overview?.stats?.departmentStudents ?? 0}
                </div>
              </div>
              <div className="mu-stat-card">
                <div className="mu-stat-label">Department Faculty</div>
                <div className="mu-stat-value">
                  {overview?.stats?.departmentTeachers ?? 0}
                </div>
              </div>
              <div className="mu-stat-card">
                <div className="mu-stat-label">Department Notes</div>
                <div className="mu-stat-value">
                  {overview?.stats?.departmentNotes ?? 0}
                </div>
              </div>
            </section>

            <section className="mu-card">
              <div className="mu-card-header">
                <h3 className="mu-card-title">
                  <Building2 size={18} />
                  HOD Account & Quick Navigation
                </h3>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem' }}>
                <button
                  type="button"
                  className="mu-btn mu-btn-primary"
                  onClick={() => setActiveTab('chat')}
                >
                  <Bell size={15} />
                  Open Live Chat
                </button>
                <button
                  type="button"
                  className="mu-btn mu-btn-secondary"
                  onClick={() => setActiveTab('teachers')}
                >
                  <Users size={15} />
                  Faculty Roster ({overview?.stats?.departmentTeachers ?? 0})
                </button>
                <button
                  type="button"
                  className="mu-btn mu-btn-secondary"
                  onClick={() => setActiveTab('notes')}
                >
                  <BookOpen size={15} />
                  Notes & Syllabus ({overview?.notes?.length || 0})
                </button>
              </div>
            </section>
          </>
        )}

        {/* PAGE 2: Full-Screen Faculty Roster + Floating Add Teacher Button */}
        {activeTab === 'teachers' && (
          <section className="mu-card mu-roster-fullscreen">
            <div className="mu-card-header">
              <div>
                <h3 className="mu-card-title">
                  <Users size={18} />
                  {dept?.code} Faculty Roster
                </h3>
                <p className="mu-card-subtitle">
                  Full-width roster for {dept?.name}. Use the floating{' '}
                  <strong>+ Add Teacher</strong> button to provision new faculty.
                </p>
              </div>

              <div className="mu-roster-actions">
                <div className="mu-input-wrap mu-roster-search-wrap">
                  <input
                    type="search"
                    className="mu-input mu-input-with-icon"
                    placeholder="Search faculty name or ID..."
                    value={teacherSearch}
                    onChange={(e) => setTeacherSearch(e.target.value)}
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
                  className={`mu-btn mu-btn-sm ${
                    isSelfTeacher ? 'mu-btn-primary' : 'mu-btn-secondary'
                  }`}
                  onClick={handleToggleSelfTeacher}
                  disabled={togglingSelfTeacher}
                >
                  <UserCheck size={14} />
                  {isSelfTeacher ? 'Self-Assigned: ON' : 'Teach as Faculty'}
                </button>

                <button
                  type="button"
                  className="mu-btn mu-btn-primary mu-btn-sm"
                  onClick={() => setAddTeacherOpen(true)}
                >
                  <UserPlus size={14} />
                  Add Teacher
                </button>
              </div>
            </div>

            <div className="mu-table-wrap mu-hod-roster-table-wrap">
              <table className="mu-table">
                <thead>
                  <tr>
                    <th>Login ID</th>
                    <th>Faculty Name</th>
                    <th>Designation</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {isSelfTeacher && profile && (
                    <tr className="mu-self-faculty-row">
                      <td style={{ fontWeight: 700 }}>{profile.loginId}</td>
                      <td style={{ fontWeight: 600 }}>{profile.displayName}</td>
                      <td>
                        <span className="mu-badge mu-badge-active">
                          HOD + Teaching Faculty
                        </span>
                      </td>
                      <td>
                        <span className="mu-badge mu-badge-active">active</span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="mu-btn mu-btn-primary mu-btn-sm"
                            onClick={() => setActiveTab('notes')}
                          >
                            Manage My Notes
                          </button>
                          <button
                            type="button"
                            className="mu-btn mu-btn-secondary mu-btn-sm"
                            onClick={handleToggleSelfTeacher}
                            disabled={togglingSelfTeacher}
                          >
                            Unassign Self
                          </button>
                        </div>
                      </td>
                    </tr>
                  )}

                  {filteredTeachers.length === 0 && !isSelfTeacher ? (
                    <tr>
                      <td colSpan={5} style={{ color: 'var(--text-muted)' }}>
                        No teachers found in {dept?.code}. Click{' '}
                        <strong>+ Add Teacher</strong> to create one.
                      </td>
                    </tr>
                  ) : (
                    filteredTeachers.map((t) => (
                      <tr key={t.id}>
                        <td style={{ fontWeight: 700 }}>{t.loginId}</td>
                        <td>
                          <div className="mu-inline-staff-cell">
                            <span className={`mu-row-staff-avatar ${t.avatarUrl ? 'has-avatar' : ''}`}>
                              <StaffAvatar src={t.avatarUrl} name={t.displayName} showInitials />
                            </span>
                            <span>{t.displayName}</span>
                          </div>
                        </td>
                        <td>
                          <span className="mu-badge">Teacher</span>
                        </td>
                        <td>
                          <span
                            className={`mu-badge ${
                              t.status === 'active'
                                ? 'mu-badge-active'
                                : 'mu-badge-inactive'
                            }`}
                          >
                            {t.status}
                          </span>
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: '0.4rem' }}>
                            <button
                              type="button"
                              className="mu-btn mu-btn-secondary mu-btn-sm"
                              onClick={() => handleToggleTeacher(t)}
                            >
                              {t.status === 'active' ? 'Deactivate' : 'Activate'}
                            </button>
                            <button
                              type="button"
                              className="mu-btn mu-btn-secondary mu-btn-sm"
                              title="Reset Teacher Password"
                              onClick={() => {
                                setResetTarget(t);
                                setNewPassword('');
                              }}
                            >
                              <KeyRound size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile Stacked Faculty Cards */}
            <div className="mu-hod-roster-cards">
              {isSelfTeacher && profile && (
                <article className="mu-hod-faculty-card is-self">
                  <div className="mu-hod-faculty-card-top">
                    <div className="mu-ca-staff-identity">
                      <span className="mu-ca-staff-name">
                        {profile.displayName}
                      </span>
                      <span className="mu-ca-mono-id">{profile.loginId}</span>
                    </div>
                    <span className="mu-badge mu-badge-active">active</span>
                  </div>

                  <div className="mu-hod-faculty-card-meta">
                    <span className="mu-badge mu-badge-active">
                      HOD + Teaching Faculty
                    </span>
                  </div>

                  <div className="mu-hod-faculty-card-actions">
                    <button
                      type="button"
                      className="mu-btn mu-btn-primary mu-btn-sm"
                      onClick={() => setActiveTab('notes')}
                    >
                      Manage My Notes
                    </button>
                    <button
                      type="button"
                      className="mu-btn mu-btn-secondary mu-btn-sm"
                      onClick={handleToggleSelfTeacher}
                      disabled={togglingSelfTeacher}
                    >
                      Unassign Self
                    </button>
                  </div>
                </article>
              )}

              {filteredTeachers.length === 0 && !isSelfTeacher ? (
                <div className="mu-alert mu-alert-info" style={{ marginBottom: 0 }}>
                  <span>
                    No teachers found in {dept?.code}. Tap{' '}
                    <strong>Add Teacher</strong> above to create one.
                  </span>
                </div>
              ) : (
                filteredTeachers.map((t) => (
                  <article key={t.id} className="mu-hod-faculty-card">
                    <div className="mu-hod-faculty-card-top">
                      <div className="mu-staff-card-identity-row">
                        <span className={`mu-row-staff-avatar ${t.avatarUrl ? 'has-avatar' : ''}`}>
                          <StaffAvatar src={t.avatarUrl} name={t.displayName} showInitials />
                        </span>
                        <div className="mu-ca-staff-identity">
                          <span className="mu-ca-staff-name">
                            {t.displayName}
                          </span>
                          <span className="mu-ca-mono-id">{t.loginId}</span>
                        </div>
                      </div>
                      <span
                        className={`mu-badge ${
                          t.status === 'active'
                            ? 'mu-badge-active'
                            : 'mu-badge-inactive'
                        }`}
                      >
                        {t.status}
                      </span>
                    </div>

                    <div className="mu-hod-faculty-card-meta">
                      <span className="mu-badge">Teacher</span>
                    </div>

                    <div className="mu-hod-faculty-card-actions">
                      <button
                        type="button"
                        className="mu-btn mu-btn-secondary mu-btn-sm mu-hod-mobile-status-btn"
                        onClick={() => handleToggleTeacher(t)}
                      >
                        {t.status === 'active' ? 'Deactivate' : 'Activate'}
                      </button>
                      <button
                        type="button"
                        className="mu-btn mu-btn-secondary mu-btn-sm"
                        title="Reset Teacher Password"
                        onClick={() => {
                          setResetTarget(t);
                          setNewPassword('');
                        }}
                      >
                        <KeyRound size={14} />
                        <span>Reset Password</span>
                      </button>
                    </div>
                  </article>
                ))
              )}
            </div>
          </section>
        )}

        {/* PAGE 3: Notes & Syllabus Manager (Department Notes + Syllabus + HOD Self-Teaching) */}
        {activeTab === 'notes' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <SyllabusManagerCard
              syllabi={overview?.syllabi || []}
              courseOptions={COURSE_OPTIONS}
              defaultDepartmentCode={dept?.code || 'CSE'}
              lockDepartment
              currentProfileId={profile?.id}
              isHod
              onUploaded={() => loadOverview({ silent: true })}
              onDeleted={() => loadOverview({ silent: true })}
              onViewSyllabus={setViewNote}
            />

            {!isSelfTeacher && (
              <div className="mu-alert mu-alert-info" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
                <span>
                  Want to register subjects and publish notes directly as a teacher?
                </span>
                <button
                  type="button"
                  className="mu-btn mu-btn-primary mu-btn-sm"
                  onClick={handleToggleSelfTeacher}
                  disabled={togglingSelfTeacher}
                >
                  <GraduationCap size={14} />
                  Assign Myself as Teacher
                </button>
              </div>
            )}

            {isSelfTeacher && subjectsDrawerOpen && (
              <section className="mu-card">
                <div className="mu-card-header">
                  <h3 className="mu-card-title">
                    <Layers size={18} />
                    My Teaching Subjects ({overview?.subjects?.length || 0})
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
                    value={subjCourse}
                    onChange={(e) => setSubjCourse(e.target.value)}
                    aria-label="Course"
                  >
                    {COURSE_OPTIONS.map((c) => (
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
                    placeholder="Subject Name (e.g. Computer Networks)"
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
                    {addingSubject ? 'Saving...' : 'Add Subject'}
                  </button>
                </form>

                {(overview?.subjects || []).length > 0 && (
                  <div className="mu-subjects-chips-wrap">
                    {(overview?.subjects || []).map((s) => (
                      <div key={s.id} className="mu-subject-pill-chip">
                        <span
                          className={`mu-subject-chip-avatar ${
                            profile?.avatarUrl ? 'has-avatar' : ''
                          }`}
                        >
                          <StaffAvatar
                            src={profile?.avatarUrl}
                            name={profile?.displayName || 'HOD'}
                            fallbackIcon={BookOpen}
                            iconSize={15}
                          />
                        </span>
                        <div>
                          <strong>{s.subject_name}</strong>
                          <span>
                            {s.course_name} • {s.target_year}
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

            <section className="mu-card">
              <div className="mu-card-header">
                <h3 className="mu-card-title">
                  <BookOpen size={18} />
                  Department Notes ({filteredNotes.length})
                </h3>

                <div className="mu-roster-actions">
                  <div className="mu-input-wrap mu-roster-search-wrap">
                    <input
                      type="search"
                      className="mu-input mu-input-with-icon"
                      placeholder="Search title, subject, faculty..."
                      value={noteSearch}
                      onChange={(e) => setNoteSearch(e.target.value)}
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

                  {isSelfTeacher && (
                    <button
                      type="button"
                      className="mu-btn mu-btn-secondary mu-btn-sm"
                      onClick={() => setSubjectsDrawerOpen((v) => !v)}
                    >
                      <Layers size={14} />
                      My Subjects ({overview?.subjects?.length || 0})
                    </button>
                  )}
                  <button
                    type="button"
                    className="mu-btn mu-btn-primary mu-btn-sm"
                    onClick={() => setPublishModalOpen(true)}
                  >
                    <FilePlus2 size={14} />
                    Publish Note
                  </button>
                </div>
              </div>

              {filteredNotes.length === 0 ? (
                <div className="mu-alert mu-alert-info">
                  <span>No notes published in {dept?.code} yet.</span>
                </div>
              ) : (
                <div className="mu-notes-grid">
                  {filteredNotes.map((n) => {
                    const isOwnNote = n.uploaded_by === profile?.id;
                    return (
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
                            }}
                          >
                            {n.title}
                          </h4>
                          <div className="mu-note-card-subject-row">
                            <span
                              className={`mu-note-sub-avatar ${
                                n.uploaded_by_avatar_url ? 'has-avatar' : ''
                              }`}
                            >
                              <StaffAvatar
                                src={n.uploaded_by_avatar_url}
                                name={n.uploaded_by_name || 'Faculty'}
                                fallbackIcon={BookOpen}
                                iconSize={13}
                              />
                            </span>
                            <span>
                              {n.subject_name} • {n.uploaded_by_name}
                            </span>
                          </div>
                          {n.summary && (
                            <p
                              style={{
                                margin: 0,
                                fontSize: '0.81rem',
                                color: 'var(--text-muted)',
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
                          {(isOwnNote || isSelfTeacher) && (
                            <button
                              type="button"
                              className="mu-btn mu-btn-secondary mu-btn-sm"
                              onClick={() => openEditModal(n)}
                            >
                              <Edit3 size={13} />
                              <span>Edit</span>
                            </button>
                          )}
                          <button
                            type="button"
                            className="mu-btn mu-btn-danger mu-btn-sm"
                            onClick={() => handleDeleteNote(n)}
                            aria-label={`Delete ${n.title}`}
                          >
                            <Trash2 size={13} />
                            <span>Delete</span>
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      {/* Floating Add Teacher Button (Desktop Only — Inline button used on Mobile) */}
      {activeTab === 'teachers' && (
        <button
          type="button"
          className="mu-fab-btn mu-fab-desktop-only"
          onClick={() => setAddTeacherOpen(true)}
          aria-label="Create Teacher Account"
        >
          <Plus size={19} />
          <span>Add Teacher</span>
        </button>
      )}

      {/* Modal: Create Teacher Account (Opens ONLY via Add Teacher FAB/Button) */}
      {addTeacherOpen && (
        <div className="mu-modal-backdrop" role="dialog" aria-modal="true">
          <div className="mu-modal">
            <div className="mu-card-header">
              <h3 className="mu-card-title">
                <UserPlus size={18} />
                Create Teacher Account ({dept?.code})
              </h3>
              <button
                type="button"
                className="mu-btn mu-btn-secondary mu-btn-sm"
                onClick={() => setAddTeacherOpen(false)}
              >
                Cancel
              </button>
            </div>

            <form onSubmit={handleCreateTeacher}>
              <div className="mu-field">
                <label className="mu-label" htmlFor="hod-locked-dept">
                  Assigned Department (Locked)
                </label>
                <input
                  id="hod-locked-dept"
                  type="text"
                  className="mu-input"
                  value={`${dept?.name || ''} (${dept?.code || ''})`}
                  readOnly
                  disabled
                />
              </div>

              <div className="mu-field">
                <label className="mu-label" htmlFor="hod-teacher-id">
                  Teacher Login ID
                </label>
                <input
                  id="hod-teacher-id"
                  type="text"
                  className="mu-input"
                  placeholder={`e.g. TCH_${dept?.code || 'DEPT'}_01`}
                  value={loginId}
                  onChange={(e) => setLoginId(e.target.value.toUpperCase())}
                  required
                />
              </div>

              <div className="mu-field">
                <label className="mu-label" htmlFor="hod-teacher-name">
                  Display Name
                </label>
                <input
                  id="hod-teacher-name"
                  type="text"
                  className="mu-input"
                  placeholder="Faculty Full Name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  required
                />
              </div>

              <div className="mu-field">
                <label className="mu-label" htmlFor="hod-teacher-pass">
                  Initial Password (min 8 chars)
                </label>
                <div className="mu-input-wrap">
                  <input
                    id="hod-teacher-pass"
                    type={showPassword ? 'text' : 'password'}
                    className="mu-input mu-input-with-icon"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    minLength={8}
                    required
                  />
                  <button
                    type="button"
                    className="mu-icon-btn"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label="Toggle password visibility"
                  >
                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                className="mu-btn mu-btn-primary mu-btn-full"
                disabled={creatingTeacher}
              >
                {creatingTeacher ? 'Provisioning...' : 'Create Teacher Account'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Reset Teacher Password */}
      {resetTarget && (
        <div className="mu-modal-backdrop" role="dialog" aria-modal="true">
          <div className="mu-modal">
            <div className="mu-card-header">
              <h3 className="mu-card-title">
                Reset Password — {resetTarget.loginId}
              </h3>
              <button
                type="button"
                className="mu-btn mu-btn-secondary mu-btn-sm"
                onClick={() => setResetTarget(null)}
              >
                Cancel
              </button>
            </div>
            <form onSubmit={handleResetPassword}>
              <div className="mu-field">
                <label className="mu-label" htmlFor="hod-reset-pass">
                  New Password (min 8 characters)
                </label>
                <input
                  id="hod-reset-pass"
                  type="password"
                  className="mu-input"
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                />
              </div>
              <button type="submit" className="mu-btn mu-btn-primary mu-btn-full">
                Update Password
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Publish Note as HOD */}
      {publishModalOpen && (
        <div className="mu-modal-backdrop" role="dialog" aria-modal="true">
          <div className="mu-modal">
            <div className="mu-card-header">
              <h3 className="mu-card-title">
                <FilePlus2 size={18} />
                Publish Academic Note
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
                <label className="mu-label" htmlFor="hod-quick-subj">
                  Quick-Select Registered Subject
                </label>
                <select
                  id="hod-quick-subj"
                  className="mu-select"
                  defaultValue=""
                  onChange={(e) => applySavedSubject(e.target.value)}
                >
                  <option value="">-- Choose a saved subject --</option>
                  {(overview?.subjects || []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.subject_name} ({s.course_name} • {s.target_year})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <form onSubmit={handlePublishNote}>
              <div className="mu-grid-2" style={{ gap: '0.75rem' }}>
                <div className="mu-field">
                  <label className="mu-label" htmlFor="hod-note-course">
                    Course / Program
                  </label>
                  <select
                    id="hod-note-course"
                    className="mu-select"
                    value={noteForm.courseFilter}
                    onChange={(e) =>
                      setNoteForm((p) => ({ ...p, courseFilter: e.target.value }))
                    }
                  >
                    {COURSE_OPTIONS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="mu-field">
                  <label className="mu-label" htmlFor="hod-note-year">
                    Target Year / Sem
                  </label>
                  <select
                    id="hod-note-year"
                    className="mu-select"
                    value={noteForm.semester}
                    onChange={(e) =>
                      setNoteForm((p) => ({ ...p, semester: e.target.value }))
                    }
                  >
                    {YEAR_OPTIONS.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="mu-grid-2" style={{ gap: '0.75rem' }}>
                <div className="mu-field">
                  <label className="mu-label" htmlFor="hod-note-subject">
                    Subject Name
                  </label>
                  <input
                    id="hod-note-subject"
                    type="text"
                    className="mu-input"
                    value={noteForm.subjectName}
                    onChange={(e) =>
                      setNoteForm((p) => ({ ...p, subjectName: e.target.value }))
                    }
                    required
                  />
                </div>
                <div className="mu-field">
                  <label className="mu-label" htmlFor="hod-note-unit">
                    Unit / Module
                  </label>
                  <input
                    id="hod-note-unit"
                    type="text"
                    className="mu-input"
                    placeholder="e.g. Unit 1"
                    value={noteForm.unitLabel}
                    onChange={(e) =>
                      setNoteForm((p) => ({ ...p, unitLabel: e.target.value }))
                    }
                  />
                </div>
              </div>

              <div className="mu-field">
                <label className="mu-label" htmlFor="hod-note-title">
                  Note Title
                </label>
                <input
                  id="hod-note-title"
                  type="text"
                  className="mu-input"
                  value={noteForm.title}
                  onChange={(e) =>
                    setNoteForm((p) => ({ ...p, title: e.target.value }))
                  }
                  required
                />
              </div>

              <div className="mu-field">
                <label className="mu-label" htmlFor="hod-note-file">
                  Attach Files (Multiple &amp; All Formats Supported — max 25MB each)
                </label>
                <label htmlFor="hod-note-file" className="mu-upload-dropzone">
                  <UploadCloud size={18} />
                  <span>
                    {noteFiles.length > 0
                      ? `${noteFiles.length} ${
                          noteFiles.length === 1 ? 'file' : 'files'
                        } selected — click to add more`
                      : 'Click to upload one or multiple files'}
                  </span>
                </label>
                <input
                  id="hod-note-file"
                  type="file"
                  accept="*/*"
                  multiple
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    if (e.target.files?.length) handlePickHodNoteFiles(e.target.files);
                    e.target.value = '';
                  }}
                />
                {noteFiles.length > 0 && (
                  <div className="mu-multi-file-chips">
                    {noteFiles.map((item) => (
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
                            setNoteFiles((prev) =>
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
                <label className="mu-label" htmlFor="hod-note-summary">
                  Short Summary
                </label>
                <textarea
                  id="hod-note-summary"
                  rows={2}
                  className="mu-textarea"
                  value={noteForm.summary}
                  onChange={(e) =>
                    setNoteForm((p) => ({ ...p, summary: e.target.value }))
                  }
                />
              </div>

              <div className="mu-field">
                <label className="mu-label" htmlFor="hod-note-content">
                  Lecture Notes Content
                </label>
                <textarea
                  id="hod-note-content"
                  rows={3}
                  className="mu-textarea"
                  value={noteForm.contentMarkdown}
                  onChange={(e) =>
                    setNoteForm((p) => ({
                      ...p,
                      contentMarkdown: e.target.value,
                    }))
                  }
                />
              </div>

              <button
                type="submit"
                className="mu-btn mu-btn-primary mu-btn-full"
                disabled={publishingNote || noteFiles.some((f) => f.preparing)}
              >
                {publishingNote
                  ? 'Publishing...'
                  : noteFiles.length > 1
                    ? `Publish ${noteFiles.length} Notes`
                    : 'Publish Note'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Edit HOD's Own Note */}
      {editNote && (
        <div className="mu-modal-backdrop" role="dialog" aria-modal="true">
          <div className="mu-modal">
            <div className="mu-card-header">
              <h3 className="mu-card-title">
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
              <div className="mu-field">
                <label className="mu-label" htmlFor="hod-edit-title">
                  Note Title
                </label>
                <input
                  id="hod-edit-title"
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
                <label className="mu-label" htmlFor="hod-edit-summary">
                  Summary
                </label>
                <textarea
                  id="hod-edit-summary"
                  rows={2}
                  className="mu-textarea"
                  value={editForm.summary}
                  onChange={(e) =>
                    setEditForm((p) => ({ ...p, summary: e.target.value }))
                  }
                />
              </div>
              <div className="mu-field">
                <label className="mu-label" htmlFor="hod-edit-file">
                  Replace Attachment (All Formats — Optional)
                </label>
                <input
                  id="hod-edit-file"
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
              <button
                type="submit"
                className="mu-btn mu-btn-primary mu-btn-full"
                disabled={savingEdit}
              >
                {savingEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </form>
          </div>
        </div>
      )}

      <NoteViewerModal note={viewNote} onClose={() => setViewNote(null)} />

      <StaffBottomNav
        items={dockItems}
        activeId={activeTab}
        onSelect={setActiveTab}
        ariaLabel="HOD Console Navigation"
      />
    </div>
  );
}
