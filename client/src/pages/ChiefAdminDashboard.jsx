import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Bell,
  Building2,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  GraduationCap,
  Home,
  KeyRound,
  Megaphone,
  MessageSquare,
  RefreshCw,
  Search,
  Shield,
  SlidersHorizontal,
  Trash2,
  UploadCloud,
  UserCircle2,
  UserPlus,
  Users,
} from 'lucide-react';
import DashboardHeader from '../components/DashboardHeader.jsx';
import DashboardSkeleton from '../components/DashboardSkeleton.jsx';
import NotificationChatBoard from '../components/NotificationChatBoard.jsx';
import StaffAvatar from '../components/StaffAvatar.jsx';
import StaffBottomNav from '../components/StaffBottomNav.jsx';
import StaffProfilePhotoCard from '../components/StaffProfilePhotoCard.jsx';
import { useUploadManager } from '../context/UploadContext.jsx';
import { useRealtimeMessages } from '../hooks/useRealtimeMessages.js';
import { apiRequest } from '../services/api.js';
import { subscribePortalRealtime } from '../services/realtimeSocket.js';
import {
  prepareFileForUpload,
  uploadFileToStorageDirect,
} from '../utils/fileUpload.js';

const UNIVERSITY_FACULTIES = [
  {
    faculty: 'Faculty of Management and Commerce',
    codes: ['COMM', 'MGMT'],
  },
  {
    faculty: 'Faculty of Computer Science and System Studies',
    codes: ['CA'],
  },
  {
    faculty: 'Faculty of Legal Studies',
    codes: ['LAW'],
  },
  {
    faculty: 'Faculty of Education & Psychology',
    codes: ['EDU', 'PSY', 'PHYSED'],
  },
  {
    faculty: 'Faculty of Engineering and Technology',
    codes: ['CHEM', 'CIVIL', 'CSE', 'ECE', 'EE', 'MECH', 'MINING'],
  },
  {
    faculty: 'Faculty of Science & Technology',
    codes: ['CHEM_SCI', 'LIFE_SCI', 'MATHS', 'PHYSICS', 'SCI'],
  },
  {
    faculty: 'Faculty of Humanities, Social Science & Fine Arts',
    codes: ['ECON', 'GEOG', 'HIST', 'HUM', 'POLSCI', 'SOC'],
  },
  {
    faculty: 'Faculty of Agriculture & Veterinary Sciences',
    codes: ['AGRI'],
  },
  {
    faculty: 'Faculty of Paramedical and Health Science',
    codes: ['PARAMED', 'PHYSIO'],
  },
  {
    faculty: 'Faculty of Pharmaceutical Sciences',
    codes: ['PHARM'],
  },
  {
    faculty: 'Faculty of Alternative Therapy',
    codes: ['ASTRO', 'YOGA'],
  },
];

function formatProgrammesList(description) {
  const raw = String(description || '').trim();
  if (!raw) return [];
  // Split programmes cleanly on '), ' or ', ' when followed by degree/program prefix
  return raw
    .split(/\),\s*/)
    .map((part, idx, arr) => {
      const trimmed = part.trim();
      if (!trimmed) return '';
      return idx < arr.length - 1 ? `${trimmed})` : trimmed;
    })
    .filter(Boolean);
}

function generateStaffCredentials(role, deptCode) {
  const prefix = role === 'hod' ? 'MU_HOD' : 'MU_TCH';
  const dept = (deptCode || 'GEN').replace(/[^A-Z0-9]/g, '').slice(0, 6);
  const randNum = Math.floor(1000 + Math.random() * 9000);
  const loginId = `${prefix}_${dept}_${randNum}`;

  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789@#';
  let pass = 'Mu@';
  for (let i = 0; i < 7; i++) {
    pass += chars[Math.floor(Math.random() * chars.length)];
  }
  return { loginId, password: pass };
}

export default function ChiefAdminDashboard() {
  const { startUploadTask } = useUploadManager();
  const [overview, setOverview] = useState(null);
  const overviewRef = useRef(null);
  overviewRef.current = overview;
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('home');
  const [feedback, setFeedback] = useState({ type: '', text: '' });
  const realtime = useRealtimeMessages();

  // Create HOD / Teacher form state (auto-generates Employee ID & Password)
  const [role, setRole] = useState('teacher');
  const [departmentCode, setDepartmentCode] = useState('CSE');
  const [loginId, setLoginId] = useState(() => generateStaffCredentials('teacher', 'CSE').loginId);
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState(() => generateStaffCredentials('teacher', 'CSE').password);
  const [showPassword, setShowPassword] = useState(true);
  const [creating, setCreating] = useState(false);
  const [createdCreds, setCreatedCreds] = useState(null);

  // Student search & Excel import state
  const [studentQuery, setStudentQuery] = useState('');
  const [studentDept, setStudentDept] = useState('');
  const [students, setStudents] = useState([]);
  const [searchingStudents, setSearchingStudents] = useState(false);

  const [excelFile, setExcelFile] = useState(null);
  const [excelTargetDept, setExcelTargetDept] = useState('');
  const [importingExcel, setImportingExcel] = useState(false);
  const [importSummary, setImportSummary] = useState(null);

  // Departments & HOD assignment state
  const [deptCodeInput, setDeptCodeInput] = useState('');
  const [deptNameInput, setDeptNameInput] = useState('');
  const [deptDescInput, setDeptDescInput] = useState('');
  const [creatingDept, setCreatingDept] = useState(false);

  // Edit / Delete Departments tab state
  const [editingDept, setEditingDept] = useState(null); // null | { code, name, description }
  const [savingDept, setSavingDept] = useState(false);
  const [deletingDeptCode, setDeletingDeptCode] = useState('');

  // Timed Notices state
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeMsg, setNoticeMsg] = useState('');
  const [noticeAudience, setNoticeAudience] = useState('both');
  const [noticeDept, setNoticeDept] = useState('');
  const [noticeIsEmergency, setNoticeIsEmergency] = useState(false);
  const [noticeHours, setNoticeHours] = useState('24');
  const [publishingNotice, setPublishingNotice] = useState(false);

  // Student edit/add modal
  const [studentModal, setStudentModal] = useState(null); // null | { mode: 'create' | 'edit', data: {...} }
  const [savingStudent, setSavingStudent] = useState(false);

  // Password reset modal
  const [resetTarget, setResetTarget] = useState(null);
  const [newPassword, setNewPassword] = useState('');

  const loadOverview = useCallback(async ({ silent = false } = {}) => {
    if (!silent && !overviewRef.current) {
      setLoading(true);
    }
    try {
      const res = await apiRequest('/chief-admin/overview');
      setOverview(res);
      if (res.departments?.length) {
        setDepartmentCode((prev) => prev || res.departments[0].code);
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.message || 'Failed to load Chief Admin dashboard.',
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
      }, 180);
    };

    const unsubscribe = subscribePortalRealtime({
      onEvent: (payload) => {
        if (!payload?.type) return;
        if (
          payload.type.startsWith('notice_') ||
          payload.type === 'staff_updated'
        ) {
          scheduleRefresh();
        }
      },
    });

    const onUploadDone = (e) => {
      if (e?.detail?.kind === 'message') return;
      scheduleRefresh();
    };
    window.addEventListener('mu:upload-complete', onUploadDone);

    return () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      window.removeEventListener('mu:upload-complete', onUploadDone);
      unsubscribe();
    };
  }, [loadOverview]);

  const regenerateCreds = (nextRole = role, nextDept = departmentCode) => {
    const creds = generateStaffCredentials(nextRole, nextDept);
    setLoginId(creds.loginId);
    setPassword(creds.password);
  };

  const handleCreateStaff = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', text: '' });
    setCreatedCreds(null);
    setCreating(true);
    try {
      const submittedLoginId = loginId.trim().toUpperCase();
      const submittedPassword = password;
      const res = await apiRequest('/chief-admin/staff', {
        method: 'POST',
        body: JSON.stringify({
          loginId: submittedLoginId,
          displayName: displayName.trim(),
          role,
          departmentCode,
          password: submittedPassword,
        }),
      });
      setCreatedCreds({
        displayName: res.staff.displayName,
        role: res.staff.role,
        departmentCode: res.staff.departmentCode,
        loginId: res.staff.loginId,
        password: submittedPassword,
      });
      setFeedback({
        type: 'success',
        text: `Created ${res.staff.role.toUpperCase()} account "${res.staff.loginId}" for ${res.staff.departmentCode}.`,
      });
      setDisplayName('');
      regenerateCreds(role, departmentCode);
      await loadOverview();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setCreating(false);
    }
  };

  const handleToggleStatus = async (staff) => {
    setFeedback({ type: '', text: '' });
    const nextStatus = staff.status === 'active' ? 'inactive' : 'active';
    try {
      await apiRequest(`/chief-admin/staff/${staff.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setFeedback({
        type: 'success',
        text: `Updated ${staff.loginId} status to ${nextStatus}.`,
      });
      await loadOverview();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (!resetTarget) return;
    setFeedback({ type: '', text: '' });
    try {
      await apiRequest(`/chief-admin/staff/${resetTarget.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword }),
      });
      setFeedback({
        type: 'success',
        text: `Password updated for ${resetTarget.loginId}.`,
      });
      setResetTarget(null);
      setNewPassword('');
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleDeleteStaff = async (staff) => {
    const confirmed = window.confirm(
      `Permanently delete ${staff.role.toUpperCase()} "${staff.displayName}" (${staff.loginId})? This cannot be undone.`
    );
    if (!confirmed) return;

    setFeedback({ type: '', text: '' });
    try {
      await apiRequest(`/chief-admin/staff/${staff.id}`, {
        method: 'DELETE',
      });
      setFeedback({
        type: 'success',
        text: `Deleted staff account ${staff.loginId}.`,
      });
      await loadOverview();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleSearchStudents = useCallback(
    async (e) => {
      if (e) e.preventDefault();
      setSearchingStudents(true);
      try {
        const params = new URLSearchParams();
        if (studentQuery.trim()) params.set('q', studentQuery.trim());
        if (studentDept) params.set('department', studentDept);
        params.set('limit', '40');
        const res = await apiRequest(
          `/chief-admin/students?${params.toString()}`
        );
        setStudents(res.students || []);
      } catch (err) {
        setFeedback({ type: 'error', text: err.message });
      } finally {
        setSearchingStudents(false);
      }
    },
    [studentQuery, studentDept]
  );

  useEffect(() => {
    if (activeTab === 'students' && students.length === 0) {
      handleSearchStudents();
    }
  }, [activeTab, students.length, handleSearchStudents]);

  const handleExcelImport = async (e) => {
    e.preventDefault();
    if (!excelFile) return;
    setFeedback({ type: '', text: '' });
    setImportSummary(null);
    setImportingExcel(true);

    const fileSnapshot = excelFile;
    const targetDeptSnapshot = excelTargetDept;

    try {
      const data = await startUploadTask({
        label: `Importing ${fileSnapshot.name}`,
        kind: 'excel_import',
        file: fileSnapshot,
        execute: async ({ preparedFile, onProgress }) => {
          const readyFile = preparedFile || (await prepareFileForUpload(fileSnapshot));
          const uploaded = await uploadFileToStorageDirect({
            file: readyFile,
            urlEndpoint: '/chief-admin/students/import-url',
            fallbackEndpoint: '/chief-admin/students/import',
            fallbackFields: targetDeptSnapshot
              ? { targetDepartment: targetDeptSnapshot }
              : {},
            onProgress,
          });

          if (uploaded?.summary) {
            return uploaded;
          }

          onProgress?.(98);
          return apiRequest('/chief-admin/students/import', {
            method: 'POST',
            timeoutMs: 30000,
            body: JSON.stringify({
              storagePath: uploaded.path,
              fileName: uploaded.fileName || fileSnapshot.name,
              targetDepartment: targetDeptSnapshot || undefined,
            }),
          });
        },
      });

      setImportSummary(data.summary);
      setExcelFile(null);
      setFeedback({
        type: 'success',
        text: `Imported ${data.summary.processed} students (${data.summary.insertedCount} new added, ${data.summary.updatedCount} updated with zero duplicates).`,
      });
      await Promise.all([loadOverview(), handleSearchStudents()]);
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Excel import failed.' });
    } finally {
      setImportingExcel(false);
    }
  };

  const handleSaveStudent = async (e) => {
    e.preventDefault();
    if (!studentModal) return;
    setFeedback({ type: '', text: '' });
    setSavingStudent(true);
    try {
      const { mode, data } = studentModal;
      if (mode === 'create') {
        await apiRequest('/chief-admin/students', {
          method: 'POST',
          body: JSON.stringify(data),
        });
        setFeedback({
          type: 'success',
          text: `Saved student ${data.murId} (inserted or updated without duplicates).`,
        });
      } else {
        await apiRequest(`/chief-admin/students/${data.id}`, {
          method: 'PUT',
          body: JSON.stringify(data),
        });
        setFeedback({
          type: 'success',
          text: `Updated student ${data.murId}.`,
        });
      }
      setStudentModal(null);
      await Promise.all([loadOverview(), handleSearchStudents()]);
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSavingStudent(false);
    }
  };

  const handleCreateDepartment = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', text: '' });
    setCreatingDept(true);
    try {
      const res = await apiRequest('/chief-admin/departments', {
        method: 'POST',
        body: JSON.stringify({
          code: deptCodeInput.trim().toUpperCase(),
          name: deptNameInput.trim(),
          description: deptDescInput.trim(),
        }),
      });
      setFeedback({
        type: 'success',
        text: `Department "${res.department.name} (${res.department.code})" created.`,
      });
      setDeptCodeInput('');
      setDeptNameInput('');
      setDeptDescInput('');
      await loadOverview();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setCreatingDept(false);
    }
  };

  const handleAssignHod = async (deptCode, staffId) => {
    setFeedback({ type: '', text: '' });
    try {
      const res = await apiRequest(
        `/chief-admin/departments/${deptCode}/assign-hod`,
        {
          method: 'PATCH',
          body: JSON.stringify({ staffId: staffId || null }),
        }
      );
      setFeedback({
        type: 'success',
        text: res.removed
          ? `Removed HOD from ${deptCode}.`
          : `Assigned ${res.staff.displayName} (${res.staff.loginId}) as the sole HOD of ${deptCode}.`,
      });
      await loadOverview();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handlePublishNotice = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', text: '' });
    setPublishingNotice(true);
    try {
      const res = await apiRequest('/chief-admin/notices', {
        method: 'POST',
        body: JSON.stringify({
          title: noticeTitle,
          message: noticeMsg,
          audience: noticeAudience,
          departmentCode: noticeDept || null,
          isEmergency: noticeIsEmergency,
          durationHours: Number(noticeHours),
        }),
      });
      if (res?.notice) {
        realtime.mergeNotice?.(res.notice);
      }
      setFeedback({
        type: 'success',
        text: noticeIsEmergency
          ? 'Emergency timed notice published.'
          : 'Timed notice published.',
      });
      setNoticeTitle('');
      setNoticeMsg('');
      setNoticeDept('');
      setNoticeIsEmergency(false);
      await loadOverview({ silent: true });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setPublishingNotice(false);
    }
  };

  const handleDeleteNotice = async (noticeId) => {
    try {
      await apiRequest(`/chief-admin/notices/${noticeId}`, { method: 'DELETE' });
      realtime.removeNotice?.(noticeId);
      await loadOverview({ silent: true });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleUpdateDepartment = async (e) => {
    e.preventDefault();
    if (!editingDept) return;
    setFeedback({ type: '', text: '' });
    setSavingDept(true);
    try {
      const res = await apiRequest(
        `/chief-admin/departments/${editingDept.code}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            name: editingDept.name,
            description: editingDept.description,
          }),
        }
      );
      setFeedback({
        type: 'success',
        text: `Department "${res.department.code}" updated to "${res.department.name}".`,
      });
      setEditingDept(null);
      await loadOverview();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSavingDept(false);
    }
  };

  const handleDeleteDepartment = async (dept) => {
    if (
      !window.confirm(
        `Delete department "${dept.name}" (${dept.code})? This only succeeds if no students, staff, or notes are assigned to it.`
      )
    ) {
      return;
    }
    setFeedback({ type: '', text: '' });
    setDeletingDeptCode(dept.code);
    try {
      await apiRequest(`/chief-admin/departments/${dept.code}`, {
        method: 'DELETE',
      });
      setFeedback({
        type: 'success',
        text: `Department "${dept.name}" (${dept.code}) deleted.`,
      });
      await loadOverview();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setDeletingDeptCode('');
    }
  };

  if (loading && !overview) {
    return (
      <div className="mu-dash-shell">
        <DashboardHeader subtitle="Chief Admin Control Center" />
        <DashboardSkeleton variant="staff" />
      </div>
    );
  }

  const navItems = [
    { id: 'home', label: 'Home' },
    { id: 'chat', label: 'Chat' },
    { id: 'staff', label: 'HOD & Staff' },
    { id: 'departments', label: 'Departments' },
    { id: 'manage-departments', label: 'Manage Depts' },
    { id: 'notices', label: `Notices (${overview?.notices?.length || 0})` },
    { id: 'students', label: 'Students' },
    { id: 'audit', label: 'Audit Logs' },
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
    { id: 'staff', label: 'Staff', icon: UserPlus },
    { id: 'departments', label: 'Depts', icon: Building2 },
    { id: 'manage-departments', label: 'Manage', icon: SlidersHorizontal },
    {
      id: 'notices',
      label: 'Notices',
      icon: Megaphone,
      badge: overview?.notices?.length || 0,
    },
    { id: 'students', label: 'Students', icon: GraduationCap },
    { id: 'audit', label: 'Audit', icon: Shield },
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
        subtitle="Chief Admin Control Center"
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

        {activeTab === 'home' && (
          <NotificationChatBoard
            departments={overview?.departments || []}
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

        {activeTab === 'chat' && (
          <NotificationChatBoard
            departments={overview?.departments || []}
            canDraftDepartmentNotice
            fullScreen
            mode="chat"
            onBack={() => setActiveTab('home')}
            realtimeState={realtime}
            onNoticesChanged={() => loadOverview({ silent: true })}
          />
        )}

        {activeTab === 'profile' && (
          <>
            <section className="mu-hero-banner">
              <div className="mu-hero-identity-row">
                <div className={`mu-hero-avatar-badge ${overview?.profile?.avatarUrl ? 'has-avatar' : ''}`}>
                  <StaffAvatar
                    src={overview?.profile?.avatarUrl}
                    name={overview?.profile?.displayName || 'Chief Admin'}
                    showInitials
                  />
                </div>
                <div>
                  <span style={{ fontSize: '0.82rem', opacity: 0.9, fontWeight: 600 }}>
                    University Chief Administration
                  </span>
                  <h2 className="font-serif">
                    {overview?.profile?.displayName || 'Chief Admin'}
                  </h2>
                  <div className="mu-hero-meta">
                    <span className="mu-hero-chip">
                      <Shield size={14} />
                      Role: Chief Admin
                    </span>
                    <span className="mu-hero-chip">
                      Login ID: {overview?.profile?.loginId}
                    </span>
                  </div>
                </div>
              </div>
            </section>

            <StaffProfilePhotoCard
              profile={overview?.profile}
              roleLabel="Chief Admin"
              onProfileUpdated={(updatedProfile) => {
                setOverview((prev) =>
                  prev ? { ...prev, profile: updatedProfile } : prev
                );
              }}
            />

            <section className="mu-stats-grid">
              <div className="mu-stat-card">
                <div className="mu-stat-label">Enrolled Students</div>
                <div className="mu-stat-value">
                  {overview?.stats?.totalStudents ?? 0}
                </div>
              </div>
              <div className="mu-stat-card">
                <div className="mu-stat-label">Department HODs</div>
                <div className="mu-stat-value">{overview?.stats?.totalHods ?? 0}</div>
              </div>
              <div className="mu-stat-card">
                <div className="mu-stat-label">Faculty / Teachers</div>
                <div className="mu-stat-value">
                  {overview?.stats?.totalTeachers ?? 0}
                </div>
              </div>
              <div className="mu-stat-card">
                <div className="mu-stat-label">Academic Notes</div>
                <div className="mu-stat-value">
                  {overview?.stats?.totalNotes ?? 0}
                </div>
              </div>
            </section>

            <section className="mu-card">
              <div className="mu-card-header">
                <h3 className="mu-card-title">
                  <Shield size={18} />
                  Quick Administration Links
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
                  onClick={() => setActiveTab('staff')}
                >
                  <Users size={15} />
                  HOD & Staff
                </button>
                <button
                  type="button"
                  className="mu-btn mu-btn-secondary"
                  onClick={() => setActiveTab('departments')}
                >
                  <Building2 size={15} />
                  Departments & HODs
                </button>
                <button
                  type="button"
                  className="mu-btn mu-btn-secondary"
                  onClick={() => setActiveTab('students')}
                >
                  <FileSpreadsheet size={15} />
                  Students & Excel
                </button>
              </div>
            </section>
          </>
        )}

        {activeTab === 'staff' && (
          <div className="mu-ca-staff-grid">
            <section className="mu-card mu-ca-provision-card">
              <div className="mu-card-header">
                <h3 className="mu-card-title">
                  <UserPlus size={18} />
                  Provision HOD / Teacher Account
                </h3>
                <button
                  type="button"
                  className="mu-btn mu-btn-secondary mu-btn-sm"
                  onClick={() => regenerateCreds()}
                >
                  <RefreshCw size={13} />
                  New ID & Password
                </button>
              </div>

              {createdCreds && (
                <div className="mu-alert mu-alert-success" style={{ flexDirection: 'column', gap: '0.45rem' }}>
                  <div style={{ fontWeight: 700 }}>
                    Shareable Login Credentials ({createdCreds.displayName}):
                  </div>
                  <div style={{ fontSize: '0.84rem' }}>
                    Employee Login ID: <strong className="mu-ca-mono-id">{createdCreds.loginId}</strong>
                    <br />
                    Password: <strong className="mu-ca-mono-id">{createdCreds.password}</strong>
                  </div>
                  <button
                    type="button"
                    className="mu-btn mu-btn-secondary mu-btn-sm"
                    onClick={() => {
                      navigator.clipboard?.writeText(
                        `Mewar University Staff Login\nLogin ID: ${createdCreds.loginId}\nPassword: ${createdCreds.password}`
                      );
                    }}
                  >
                    <Copy size={13} />
                    Copy Credentials
                  </button>
                </div>
              )}

              <form onSubmit={handleCreateStaff}>
                <div className="mu-ca-form-pair">
                  <div className="mu-field">
                    <label className="mu-label" htmlFor="ca-role">
                      Assigned Role
                    </label>
                    <select
                      id="ca-role"
                      className="mu-select"
                      value={role}
                      onChange={(e) => {
                        const nextRole = e.target.value;
                        setRole(nextRole);
                        regenerateCreds(nextRole, departmentCode);
                      }}
                    >
                      <option value="teacher">Teacher / Faculty</option>
                      <option value="hod">Head of Department (HOD)</option>
                    </select>
                  </div>

                  <div className="mu-field">
                    <label className="mu-label" htmlFor="ca-dept">
                      Department
                    </label>
                    <select
                      id="ca-dept"
                      className="mu-select"
                      value={departmentCode}
                      onChange={(e) => {
                        const nextDept = e.target.value;
                        setDepartmentCode(nextDept);
                        regenerateCreds(role, nextDept);
                      }}
                      required
                    >
                      {(overview?.departments || []).map((d) => (
                        <option key={d.code} value={d.code}>
                          {d.name} ({d.code})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="mu-field">
                  <label className="mu-label" htmlFor="ca-name">
                    Display Name
                  </label>
                  <input
                    id="ca-name"
                    type="text"
                    className="mu-input"
                    placeholder="Full Name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    required
                  />
                </div>

                <div className="mu-ca-creds-box">
                  <div className="mu-ca-creds-box-title">
                    Generated Login Credentials
                  </div>

                  <div className="mu-field">
                    <label className="mu-label" htmlFor="ca-login-id">
                      Auto-Generated Employee Login ID
                    </label>
                    <input
                      id="ca-login-id"
                      type="text"
                      className="mu-input mu-ca-mono-input"
                      value={loginId}
                      onChange={(e) => setLoginId(e.target.value.toUpperCase())}
                      required
                    />
                  </div>

                  <div className="mu-field" style={{ marginBottom: 0 }}>
                    <label className="mu-label" htmlFor="ca-pass">
                      Initial Password (min 8 chars)
                    </label>
                    <div className="mu-input-wrap">
                      <input
                        id="ca-pass"
                        type={showPassword ? 'text' : 'password'}
                        className="mu-input mu-input-with-icon mu-ca-mono-input"
                        placeholder="Strong initial password"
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
                </div>

                <button
                  type="submit"
                  className="mu-btn mu-btn-primary mu-btn-full"
                  disabled={creating}
                >
                  {creating ? 'Creating Account...' : 'Create Staff Account'}
                </button>
              </form>
            </section>

            <section className="mu-card mu-ca-accounts-card">
              <div className="mu-card-header">
                <h3 className="mu-card-title">
                  <Users size={18} />
                  Registered Staff Accounts ({overview?.staff?.length || 0})
                </h3>
              </div>

              {/* Tablet & Desktop 5-Column Clean Table */}
              <div className="mu-table-wrap mu-ca-staff-table-wrap">
                <table className="mu-table mu-ca-staff-table">
                  <thead>
                    <tr>
                      <th>Staff Member &amp; Login ID</th>
                      <th>Role</th>
                      <th>Dept</th>
                      <th>Status</th>
                      <th className="mu-ca-th-actions">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(overview?.staff || []).map((s) => (
                      <tr key={s.id}>
                        <td>
                          <div className="mu-staff-card-identity-row">
                            <span className={`mu-row-staff-avatar ${s.avatarUrl ? 'has-avatar' : ''}`}>
                              <StaffAvatar src={s.avatarUrl} name={s.displayName} showInitials />
                            </span>
                            <div className="mu-ca-staff-identity">
                              <span className="mu-ca-staff-name">{s.displayName}</span>
                              <span className="mu-ca-mono-id">{s.loginId}</span>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span className="mu-badge mu-ca-role-badge">{s.role}</span>
                        </td>
                        <td>
                          <span className="mu-ca-dept-cell">{s.departmentCode || 'ALL'}</span>
                        </td>
                        <td>
                          <span
                            className={`mu-badge ${
                              s.status === 'active'
                                ? 'mu-badge-active'
                                : 'mu-badge-inactive'
                            }`}
                          >
                            {s.status}
                          </span>
                        </td>
                        <td>
                          {s.role !== 'chief_admin' ? (
                            <div className="mu-ca-table-actions">
                              <button
                                type="button"
                                className="mu-btn mu-btn-secondary mu-btn-sm"
                                onClick={() => handleToggleStatus(s)}
                              >
                                {s.status === 'active'
                                  ? 'Deactivate'
                                  : 'Activate'}
                              </button>
                              <button
                                type="button"
                                className="mu-btn mu-btn-secondary mu-btn-sm"
                                title="Reset Password"
                                aria-label={`Reset password for ${s.displayName}`}
                                onClick={() => {
                                  setResetTarget(s);
                                  setNewPassword('');
                                }}
                              >
                                <KeyRound size={14} />
                              </button>
                              <button
                                type="button"
                                className="mu-btn mu-btn-danger mu-btn-sm"
                                title="Delete Staff Account"
                                aria-label={`Delete ${s.displayName}`}
                                onClick={() => handleDeleteStaff(s)}
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          ) : (
                            <span className="mu-ca-protected-label">
                              Protected
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Stacked Staff Cards */}
              <div className="mu-ca-staff-cards">
                {(overview?.staff || []).map((s) => (
                  <article key={s.id} className="mu-ca-staff-card">
                    <div className="mu-ca-staff-card-top">
                      <div className="mu-staff-card-identity-row">
                        <span className={`mu-row-staff-avatar ${s.avatarUrl ? 'has-avatar' : ''}`}>
                          <StaffAvatar src={s.avatarUrl} name={s.displayName} showInitials />
                        </span>
                        <div className="mu-ca-staff-identity">
                          <span className="mu-ca-staff-name">{s.displayName}</span>
                          <span className="mu-ca-mono-id">{s.loginId}</span>
                        </div>
                      </div>
                      <span
                        className={`mu-badge ${
                          s.status === 'active'
                            ? 'mu-badge-active'
                            : 'mu-badge-inactive'
                        }`}
                      >
                        {s.status}
                      </span>
                    </div>

                    <div className="mu-ca-staff-card-meta">
                      <span className="mu-badge mu-ca-role-badge">{s.role}</span>
                      <span className="mu-ca-dept-tag">
                        Dept: {s.departmentCode || 'ALL'}
                      </span>
                    </div>

                    <div className="mu-ca-staff-card-actions">
                      {s.role !== 'chief_admin' ? (
                        <>
                          <button
                            type="button"
                            className="mu-btn mu-btn-secondary mu-btn-sm mu-ca-mobile-status-btn"
                            onClick={() => handleToggleStatus(s)}
                          >
                            {s.status === 'active' ? 'Deactivate' : 'Activate'}
                          </button>
                          <button
                            type="button"
                            className="mu-btn mu-btn-secondary mu-btn-sm"
                            title="Reset Password"
                            aria-label={`Reset password for ${s.displayName}`}
                            onClick={() => {
                              setResetTarget(s);
                              setNewPassword('');
                            }}
                          >
                            <KeyRound size={15} />
                            <span>Reset</span>
                          </button>
                          <button
                            type="button"
                            className="mu-btn mu-btn-danger mu-btn-sm"
                            title="Delete Staff Account"
                            aria-label={`Delete ${s.displayName}`}
                            onClick={() => handleDeleteStaff(s)}
                          >
                            <Trash2 size={15} />
                          </button>
                        </>
                      ) : (
                        <span className="mu-ca-protected-label">
                          Protected System Account
                        </span>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            </section>
          </div>
        )}

        {activeTab === 'students' && (
          <>
            {/* Excel / CSV Direct Import Card */}
            <section className="mu-card">
              <div className="mu-card-header">
                <h3 className="mu-card-title">
                  <FileSpreadsheet size={18} />
                  Import / Update Students via Excel (.xlsx / .xls / .csv)
                </h3>
                <button
                  type="button"
                  className="mu-btn mu-btn-secondary mu-btn-sm"
                  onClick={() =>
                    setStudentModal({
                      mode: 'create',
                      data: {
                        murId: '',
                        rollNo: '',
                        fullName: '',
                        courseBranchSemYear: '',
                        departmentCode:
                          overview?.departments?.[0]?.code || 'CSE',
                        roomNo: '',
                        status: 'active',
                      },
                    })
                  }
                >
                  <UserPlus size={14} />
                  Add / Update Single Student
                </button>
              </div>

              <p
                style={{
                  margin: '0 0 1rem',
                  fontSize: '0.88rem',
                  color: 'var(--text-muted)',
                }}
              >
                Upload a new enrollment sheet anytime (e.g., next semester or
                next academic year). Students are matched by{' '}
                <strong>MUR ID (Enrollment No.)</strong> — existing students are
                updated in-place (such as Semester 1 → Semester 2) with{' '}
                <strong>zero duplicates</strong>.
              </p>

              <form
                onSubmit={handleExcelImport}
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '0.85rem',
                  alignItems: 'center',
                }}
              >
                <label
                  htmlFor="ca-excel-input"
                  style={{
                    flex: '1 1 280px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.6rem',
                    padding: '0.75rem 1rem',
                    border: '1.5px dashed var(--border-strong)',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--surface-soft)',
                    cursor: 'pointer',
                    fontWeight: 600,
                    fontSize: '0.88rem',
                    color: 'var(--magenta-800)',
                  }}
                >
                  <UploadCloud size={19} style={{ flexShrink: 0 }} />
                  <span>
                    {excelFile
                      ? excelFile.name
                      : 'Select Excel (.xlsx, .xls) or CSV file from computer'}
                  </span>
                </label>
                <input
                  id="ca-excel-input"
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  style={{ display: 'none' }}
                  onChange={async (e) => {
                    const picked = e.target.files?.[0] || null;
                    if (!picked) {
                      setExcelFile(null);
                      return;
                    }
                    setExcelFile(picked);
                    try {
                      const prepared = await prepareFileForUpload(picked);
                      if (prepared) setExcelFile(prepared);
                    } catch {
                      // Keep original file if browser buffer read fails
                    }
                  }}
                />

                <select
                  className="mu-select mu-ca-excel-dept-select"
                  value={excelTargetDept}
                  onChange={(e) => setExcelTargetDept(e.target.value)}
                >
                  <option value="">Auto-detect Dept from Course</option>
                  {(overview?.departments || []).map((d) => (
                    <option key={d.code} value={d.code}>
                      Import into: {d.code}
                    </option>
                  ))}
                </select>

                <button
                  type="submit"
                  className="mu-btn mu-btn-primary"
                  disabled={!excelFile || importingExcel}
                >
                  {importingExcel ? 'Importing & Updating...' : 'Upload & Sync Database'}
                </button>
              </form>

              {importSummary && (
                <div
                  className="mu-alert mu-alert-success"
                  style={{ marginTop: '1rem', marginBottom: 0 }}
                >
                  <CheckCircle2 size={18} style={{ flexShrink: 0 }} />
                  <span>
                    <strong>{importSummary.fileName}</strong>: Processed{' '}
                    {importSummary.processed} unique MUR IDs —{' '}
                    <strong>{importSummary.insertedCount}</strong> new added,{' '}
                    <strong>{importSummary.updatedCount}</strong> existing
                    updated (no duplicates), {importSummary.skippedBlank} blank
                    rows skipped.
                  </span>
                </div>
              )}
            </section>

            {/* Student Directory Search + Edit */}
            <section className="mu-card">
              <div className="mu-card-header">
                <h3 className="mu-card-title">
                  <Search size={18} />
                  University Student Directory
                </h3>

                <form
                  onSubmit={handleSearchStudents}
                  className="mu-ca-student-search-form"
                >
                  <input
                    type="search"
                    className="mu-input mu-ca-student-search-input"
                    placeholder="MUR ID, Name, Roll No..."
                    value={studentQuery}
                    onChange={(e) => setStudentQuery(e.target.value)}
                  />
                  <select
                    className="mu-select mu-ca-student-dept-select"
                    value={studentDept}
                    onChange={(e) => setStudentDept(e.target.value)}
                  >
                    <option value="">All Departments</option>
                    {(overview?.departments || []).map((d) => (
                      <option key={d.code} value={d.code}>
                        {d.code} — {d.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className="mu-btn mu-btn-primary"
                    disabled={searchingStudents}
                  >
                    Search
                  </button>
                </form>
              </div>

              {searchingStudents ? (
                <DashboardSkeleton variant="table" />
              ) : (
              <div className="mu-table-wrap">
                <table className="mu-table">
                  <thead>
                    <tr>
                      <th>MUR ID</th>
                      <th>Roll No.</th>
                      <th>Student Name</th>
                      <th>Course / Branch / Sem / Year</th>
                      <th>Dept</th>
                      <th>Room</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {students.map((st) => (
                      <tr key={st.id}>
                        <td style={{ fontWeight: 700 }}>{st.mur_id}</td>
                        <td>{st.roll_no || '—'}</td>
                        <td>{st.full_name}</td>
                        <td>{st.course_branch_sem_year || '—'}</td>
                        <td>
                          <span className="mu-badge">{st.department_code}</span>
                        </td>
                        <td>{st.room_no || '—'}</td>
                        <td>
                          <button
                            type="button"
                            className="mu-btn mu-btn-secondary mu-btn-sm"
                            onClick={() =>
                              setStudentModal({
                                mode: 'edit',
                                data: {
                                  id: st.id,
                                  murId: st.mur_id,
                                  rollNo: st.roll_no || '',
                                  fullName: st.full_name || '',
                                  courseBranchSemYear:
                                    st.course_branch_sem_year || '',
                                  departmentCode: st.department_code || 'GEN',
                                  roomNo: st.room_no || '',
                                  status: st.status || 'active',
                                },
                              })
                            }
                          >
                            <Edit3 size={13} />
                            Edit
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              )}
            </section>
          </>
        )}

        {activeTab === 'departments' && (() => {
          const allDepts = overview?.departments || [];
          const deptByCode = new Map(allDepts.map((d) => [d.code, d]));
          const assignedCodes = new Set(
            UNIVERSITY_FACULTIES.flatMap((f) => f.codes)
          );
          const extraDepts = allDepts.filter((d) => !assignedCodes.has(d.code));
          const assignableStaff = (overview?.staff || []).filter(
            (s) => s.role !== 'chief_admin' && s.status === 'active'
          );

          const renderDeptBox = (dept) => {
            const deptHods = (overview?.staff || []).filter(
              (s) =>
                s.role === 'hod' &&
                s.departmentCode === dept.code &&
                s.status === 'active'
            );
            const currentHod = deptHods[0] || null;
            const programmes = formatProgrammesList(dept.description);

            return (
              <div key={dept.code} className="mu-ca-dept-box">
                <div>
                  <div className="mu-ca-dept-box-head">
                    <span className="mu-ca-dept-box-name">{dept.name}</span>
                    <span className="mu-badge" style={{ fontSize: '0.72rem' }}>
                      {dept.code}
                    </span>
                  </div>

                  <div className="mu-ca-dept-box-body">
                    {programmes.length > 0 ? (
                      <ul
                        style={{
                          margin: 0,
                          paddingLeft: '1rem',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.2rem',
                        }}
                      >
                        {programmes.map((prog, idx) => (
                          <li key={idx}>{prog}</li>
                        ))}
                      </ul>
                    ) : (
                      <span style={{ color: 'var(--text-light)' }}>
                        No programmes listed.
                      </span>
                    )}
                  </div>
                </div>

                <div className="mu-ca-dept-box-foot">
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.4rem',
                      flexWrap: 'wrap',
                    }}
                  >
                    <span
                      style={{
                        fontSize: '0.74rem',
                        fontWeight: 700,
                        color: 'var(--text-muted)',
                        textTransform: 'uppercase',
                      }}
                    >
                      Department HOD
                    </span>
                    {currentHod ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <span className="mu-badge mu-badge-active" style={{ fontSize: '0.72rem' }}>
                          {currentHod.displayName}
                        </span>
                        <button
                          type="button"
                          className="mu-btn mu-btn-danger"
                          style={{ padding: '0.15rem 0.45rem', fontSize: '0.7rem' }}
                          onClick={() => handleAssignHod(dept.code, '')}
                          title="Remove HOD from this department"
                        >
                          Remove
                        </button>
                      </div>
                    ) : (
                      <span style={{ fontSize: '0.76rem', color: 'var(--text-light)' }}>
                        Unassigned
                      </span>
                    )}
                  </div>

                  <select
                    className="mu-select mu-ca-hod-assign-select"
                    value={currentHod?.id || ''}
                    onChange={(e) => handleAssignHod(dept.code, e.target.value)}
                    aria-label={`Assign HOD for ${dept.name}`}
                  >
                    <option value="">-- Assign HOD (Unassigned) --</option>
                    {assignableStaff.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.displayName} ({s.loginId})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            );
          };

          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
              <section className="mu-card mu-ca-depts-card">
                <div className="mu-card-header" style={{ marginBottom: '0.5rem' }}>
                  <div>
                    <h3 className="mu-card-title font-serif mu-ca-depts-title">
                      <Building2 size={20} />
                      <span>Faculty, Departments and Programmes ({allDepts.length})</span>
                    </h3>
                    <p style={{ margin: '0.25rem 0 0', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                      Official Mewar University structure grouped by Faculty, Department, Programmes &amp; Assigned HODs.
                    </p>
                  </div>
                </div>

                <div className="mu-ca-faculty-stack">
                  {UNIVERSITY_FACULTIES.map((group) => {
                    const groupDepts = group.codes
                      .map((code) => deptByCode.get(code))
                      .filter(Boolean);
                    if (groupDepts.length === 0) return null;

                    return (
                      <div key={group.faculty} className="mu-ca-faculty-group">
                        <div className="mu-ca-faculty-head">
                          <span>{group.faculty}</span>
                          <span className="mu-ca-faculty-count">
                            {groupDepts.length}{' '}
                            {groupDepts.length === 1 ? 'Department' : 'Departments'}
                          </span>
                        </div>

                        <div className="mu-ca-faculty-grid">
                          {groupDepts.map(renderDeptBox)}
                        </div>
                      </div>
                    );
                  })}

                  {extraDepts.length > 0 && (
                    <div className="mu-ca-faculty-group is-extra">
                      <div className="mu-ca-faculty-head is-extra">
                        University-Wide &amp; Custom Departments
                      </div>
                      <div className="mu-ca-faculty-grid">
                        {extraDepts.map(renderDeptBox)}
                      </div>
                    </div>
                  )}
                </div>
              </section>

              <section className="mu-card">
                <div className="mu-card-header">
                  <h3 className="mu-card-title">
                    <Building2 size={18} />
                    Create New Department
                  </h3>
                </div>

                <form
                  onSubmit={handleCreateDepartment}
                  className="mu-ca-create-dept-form"
                >
                  <div className="mu-field" style={{ marginBottom: 0 }}>
                    <label className="mu-label" htmlFor="dept-code">
                      Department Code
                    </label>
                    <input
                      id="dept-code"
                      type="text"
                      className="mu-input"
                      placeholder="e.g. AI_DS, BIOTECH"
                      value={deptCodeInput}
                      onChange={(e) =>
                        setDeptCodeInput(e.target.value.toUpperCase())
                      }
                      required
                    />
                  </div>

                  <div className="mu-field" style={{ marginBottom: 0 }}>
                    <label className="mu-label" htmlFor="dept-name">
                      Department Name
                    </label>
                    <input
                      id="dept-name"
                      type="text"
                      className="mu-input"
                      placeholder="e.g. Dept. of Biotechnology"
                      value={deptNameInput}
                      onChange={(e) => setDeptNameInput(e.target.value)}
                      required
                    />
                  </div>

                  <div className="mu-field" style={{ marginBottom: 0 }}>
                    <label className="mu-label" htmlFor="dept-desc">
                      Programmes / Description (Optional)
                    </label>
                    <input
                      id="dept-desc"
                      type="text"
                      className="mu-input"
                      placeholder="e.g. B.Sc. (Bio-Tech) (3 yrs.), M.Sc. (2 yrs.)"
                      value={deptDescInput}
                      onChange={(e) => setDeptDescInput(e.target.value)}
                    />
                  </div>

                  <button
                    type="submit"
                    className="mu-btn mu-btn-primary"
                    disabled={creatingDept}
                  >
                    {creatingDept ? 'Creating...' : 'Create Department'}
                  </button>
                </form>
              </section>
            </div>
          );
        })()}

        {activeTab === 'manage-departments' && (
          <section className="mu-card">
            <div className="mu-card-header">
              <h3 className="mu-card-title">
                <Building2 size={18} />
                Edit or Delete Departments ({overview?.departments?.length || 0})
              </h3>
            </div>
            <p className="mu-card-subtitle" style={{ marginBottom: '1rem' }}>
              Update any department&apos;s display name or description, or delete unused departments.
            </p>

            {/* Tablet & Desktop Table */}
            <div className="mu-table-wrap mu-ca-manage-table-wrap">
              <table className="mu-table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Department Name</th>
                    <th>Courses / Description</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {(overview?.departments || []).map((dept) => (
                    <tr key={dept.code}>
                      <td style={{ fontWeight: 700 }}>{dept.code}</td>
                      <td style={{ fontWeight: 600 }}>{dept.name}</td>
                      <td style={{ color: 'var(--text-light)', fontSize: '0.86rem' }}>
                        {dept.description || '—'}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="mu-btn mu-btn-secondary mu-btn-sm"
                            onClick={() =>
                              setEditingDept({
                                code: dept.code,
                                name: dept.name || '',
                                description: dept.description || '',
                              })
                            }
                          >
                            <Edit3 size={14} />
                            Edit Name
                          </button>
                          <button
                            type="button"
                            className="mu-btn mu-btn-danger mu-btn-sm"
                            disabled={deletingDeptCode === dept.code}
                            onClick={() => handleDeleteDepartment(dept)}
                          >
                            <Trash2 size={14} />
                            {deletingDeptCode === dept.code ? 'Deleting...' : 'Delete'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {(!overview?.departments || overview.departments.length === 0) && (
                    <tr>
                      <td colSpan={4} style={{ textAlign: 'center', color: 'var(--text-light)' }}>
                        No departments found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile Stacked Department Cards */}
            <div className="mu-ca-manage-cards">
              {(overview?.departments || []).map((dept) => (
                <article key={dept.code} className="mu-ca-manage-card">
                  <div className="mu-ca-manage-card-top">
                    <span className="mu-badge mu-ca-manage-code">{dept.code}</span>
                    <h4 className="mu-ca-manage-name">{dept.name}</h4>
                  </div>

                  <p className="mu-ca-manage-desc">
                    {dept.description || 'No courses or programmes description listed.'}
                  </p>

                  <div className="mu-ca-manage-actions">
                    <button
                      type="button"
                      className="mu-btn mu-btn-secondary mu-btn-sm mu-ca-manage-edit-btn"
                      onClick={() =>
                        setEditingDept({
                          code: dept.code,
                          name: dept.name || '',
                          description: dept.description || '',
                        })
                      }
                    >
                      <Edit3 size={14} />
                      Edit Name
                    </button>
                    <button
                      type="button"
                      className="mu-btn mu-btn-danger mu-btn-sm"
                      disabled={deletingDeptCode === dept.code}
                      onClick={() => handleDeleteDepartment(dept)}
                    >
                      <Trash2 size={14} />
                      {deletingDeptCode === dept.code ? 'Deleting...' : 'Delete'}
                    </button>
                  </div>
                </article>
              ))}
              {(!overview?.departments || overview.departments.length === 0) && (
                <div className="mu-alert mu-alert-info" style={{ marginBottom: 0 }}>
                  <span>No departments found.</span>
                </div>
              )}
            </div>
          </section>
        )}

        {activeTab === 'notices' && (
          <div className="mu-grid-2" style={{ alignItems: 'start' }}>
            <section className="mu-card">
              <div className="mu-card-header">
                <h3 className="mu-card-title">
                  <Megaphone size={18} />
                  Publish Timed Notice
                </h3>
              </div>

              <form onSubmit={handlePublishNotice}>
                <div className="mu-field">
                  <label className="mu-label" htmlFor="notice-title">
                    Notice Title
                  </label>
                  <input
                    id="notice-title"
                    type="text"
                    className="mu-input"
                    placeholder="e.g. Mid-Term Examination Schedule"
                    value={noticeTitle}
                    onChange={(e) => setNoticeTitle(e.target.value)}
                    required
                  />
                </div>

                <div className="mu-grid-2" style={{ gap: '0.75rem' }}>
                  <div className="mu-field">
                    <label className="mu-label" htmlFor="notice-audience">
                      Target Audience
                    </label>
                    <select
                      id="notice-audience"
                      className="mu-select"
                      value={noticeAudience}
                      onChange={(e) => setNoticeAudience(e.target.value)}
                    >
                      <option value="both">
                        Both Teachers & Students
                      </option>
                      <option value="teachers_only">
                        Teachers / Faculty Only
                      </option>
                    </select>
                  </div>

                  <div className="mu-field">
                    <label className="mu-label" htmlFor="notice-dept">
                      Department Scope
                    </label>
                    <select
                      id="notice-dept"
                      className="mu-select"
                      value={noticeDept}
                      onChange={(e) => setNoticeDept(e.target.value)}
                    >
                      <option value="">All University Departments</option>
                      {(overview?.departments || []).map((d) => (
                        <option key={d.code} value={d.code}>
                          {d.code} — {d.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="mu-field">
                  <label
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                      fontWeight: 700,
                      color: noticeIsEmergency ? '#b91c1c' : 'var(--text-main)',
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={noticeIsEmergency}
                      onChange={(e) => setNoticeIsEmergency(e.target.checked)}
                    />
                    <span>Mark as Emergency Alert (Priority Banner)</span>
                  </label>
                </div>

                <div className="mu-field">
                  <label className="mu-label" htmlFor="notice-duration">
                    Visible Timer Duration
                  </label>
                  <select
                    id="notice-duration"
                    className="mu-select"
                    value={noticeHours}
                    onChange={(e) => setNoticeHours(e.target.value)}
                  >
                    <option value="1">1 Hour</option>
                    <option value="6">6 Hours</option>
                    <option value="12">12 Hours</option>
                    <option value="24">24 Hours (1 Day)</option>
                    <option value="72">3 Days</option>
                    <option value="168">7 Days</option>
                  </select>
                </div>

                <div className="mu-field">
                  <label className="mu-label" htmlFor="notice-msg">
                    Notice Message
                  </label>
                  <textarea
                    id="notice-msg"
                    rows={3}
                    className="mu-textarea"
                    placeholder="Write official university announcement..."
                    value={noticeMsg}
                    onChange={(e) => setNoticeMsg(e.target.value)}
                    required
                  />
                </div>

                <button
                  type="submit"
                  className="mu-btn mu-btn-primary mu-btn-full"
                  disabled={publishingNotice}
                >
                  {publishingNotice ? 'Publishing Notice...' : 'Publish Timed Notice'}
                </button>
              </form>
            </section>

            <section className="mu-card">
              <div className="mu-card-header">
                <h3 className="mu-card-title">
                  <Clock size={18} />
                  Published Notices ({overview?.notices?.length || 0})
                </h3>
              </div>

              {(overview?.notices || []).length === 0 ? (
                <div className="mu-alert mu-alert-info">
                  <span>No notices published yet.</span>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  {(overview?.notices || []).map((n) => {
                    const expired = new Date(n.expires_at).getTime() <= Date.now();
                    return (
                      <div key={n.id} className="mu-note-card">
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            gap: '0.5rem',
                            flexWrap: 'wrap',
                          }}
                        >
                          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                            {n.is_emergency && (
                              <span className="mu-badge mu-badge-emergency">
                                EMERGENCY
                              </span>
                            )}
                            <span className="mu-badge">
                              {n.department_code
                                ? `Dept • ${n.department_code}`
                                : 'Campus-Wide'}
                            </span>
                            <span className="mu-badge">
                              {n.audience === 'teachers_only'
                                ? 'Teachers Only'
                                : 'Teachers & Students'}
                            </span>
                            <span
                              className={`mu-badge ${
                                expired ? 'mu-badge-inactive' : 'mu-badge-active'
                              }`}
                            >
                              {expired ? 'Expired' : 'Active'}
                            </span>
                          </div>
                          <button
                            type="button"
                            className="mu-btn mu-btn-danger mu-btn-sm"
                            onClick={() => handleDeleteNotice(n.id)}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                        <h4 style={{ margin: '0.2rem 0', color: 'var(--magenta-800)' }}>
                          {n.title}
                        </h4>
                        <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                          {n.message}
                        </p>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-light)' }}>
                          Expires: {new Date(n.expires_at).toLocaleString()}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        {activeTab === 'audit' && (
          <section className="mu-card">
            <div className="mu-card-header">
              <h3 className="mu-card-title">
                <Shield size={18} />
                Recent Security & Account Audit Logs
              </h3>
            </div>
            <div className="mu-table-wrap">
              <table className="mu-table">
                <thead>
                  <tr>
                    <th>Timestamp</th>
                    <th>Actor</th>
                    <th>Role</th>
                    <th>Action</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {(overview?.auditLogs || []).map((log) => (
                    <tr key={log.id}>
                      <td>{new Date(log.created_at).toLocaleString()}</td>
                      <td style={{ fontWeight: 600 }}>
                        {log.actor_login_id || 'SYSTEM'}
                      </td>
                      <td>
                        <span className="mu-badge">
                          {log.actor_role || 'system'}
                        </span>
                      </td>
                      <td>{log.action}</td>
                      <td
                        style={{
                          fontSize: '0.8rem',
                          color: 'var(--text-muted)',
                        }}
                      >
                        {JSON.stringify(log.metadata)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>

      {/* Edit / Add Student Modal */}
      {studentModal && (
        <div className="mu-modal-backdrop" role="dialog" aria-modal="true">
          <div className="mu-modal">
            <div className="mu-card-header">
              <h3 className="mu-card-title">
                {studentModal.mode === 'create'
                  ? 'Add / Update Student Record'
                  : `Edit Student — ${studentModal.data.murId}`}
              </h3>
              <button
                type="button"
                className="mu-btn mu-btn-secondary mu-btn-sm"
                onClick={() => setStudentModal(null)}
              >
                Cancel
              </button>
            </div>

            <form onSubmit={handleSaveStudent}>
              <div className="mu-field">
                <label className="mu-label" htmlFor="st-mur">
                  MUR ID (Enrollment No.)
                </label>
                <input
                  id="st-mur"
                  type="text"
                  className="mu-input"
                  value={studentModal.data.murId}
                  disabled={studentModal.mode === 'edit'}
                  onChange={(e) =>
                    setStudentModal((m) => ({
                      ...m,
                      data: { ...m.data, murId: e.target.value.toUpperCase() },
                    }))
                  }
                  required
                />
              </div>

              <div className="mu-field">
                <label className="mu-label" htmlFor="st-name">
                  Full Name
                </label>
                <input
                  id="st-name"
                  type="text"
                  className="mu-input"
                  value={studentModal.data.fullName}
                  onChange={(e) =>
                    setStudentModal((m) => ({
                      ...m,
                      data: { ...m.data, fullName: e.target.value },
                    }))
                  }
                  required
                />
              </div>

              <div className="mu-field">
                <label className="mu-label" htmlFor="st-course">
                  Course-Branch-Sem-Year
                </label>
                <input
                  id="st-course"
                  type="text"
                  className="mu-input"
                  placeholder="e.g. BCA--2 SEM-1 YEAR"
                  value={studentModal.data.courseBranchSemYear}
                  onChange={(e) =>
                    setStudentModal((m) => ({
                      ...m,
                      data: {
                        ...m.data,
                        courseBranchSemYear: e.target.value.toUpperCase(),
                      },
                    }))
                  }
                />
              </div>

              <div className="mu-grid-2" style={{ gap: '0.75rem' }}>
                <div className="mu-field">
                  <label className="mu-label" htmlFor="st-dept">
                    Department
                  </label>
                  <select
                    id="st-dept"
                    className="mu-select"
                    value={studentModal.data.departmentCode}
                    onChange={(e) =>
                      setStudentModal((m) => ({
                        ...m,
                        data: { ...m.data, departmentCode: e.target.value },
                      }))
                    }
                  >
                    {(overview?.departments || []).map((d) => (
                      <option key={d.code} value={d.code}>
                        {d.code} — {d.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="mu-field">
                  <label className="mu-label" htmlFor="st-room">
                    Room No.
                  </label>
                  <input
                    id="st-room"
                    type="text"
                    className="mu-input"
                    value={studentModal.data.roomNo}
                    onChange={(e) =>
                      setStudentModal((m) => ({
                        ...m,
                        data: { ...m.data, roomNo: e.target.value },
                      }))
                    }
                  />
                </div>
              </div>

              <div className="mu-grid-2" style={{ gap: '0.75rem' }}>
                <div className="mu-field">
                  <label className="mu-label" htmlFor="st-roll">
                    Roll No. (Admin Only)
                  </label>
                  <input
                    id="st-roll"
                    type="text"
                    className="mu-input"
                    value={studentModal.data.rollNo}
                    onChange={(e) =>
                      setStudentModal((m) => ({
                        ...m,
                        data: { ...m.data, rollNo: e.target.value },
                      }))
                    }
                  />
                </div>

                <div className="mu-field">
                  <label className="mu-label" htmlFor="st-status">
                    Status
                  </label>
                  <select
                    id="st-status"
                    className="mu-select"
                    value={studentModal.data.status}
                    onChange={(e) =>
                      setStudentModal((m) => ({
                        ...m,
                        data: { ...m.data, status: e.target.value },
                      }))
                    }
                  >
                    <option value="active">active</option>
                    <option value="inactive">inactive</option>
                  </select>
                </div>
              </div>

              <button
                type="submit"
                className="mu-btn mu-btn-primary mu-btn-full"
                disabled={savingStudent}
              >
                {savingStudent ? 'Saving...' : 'Save Student Record'}
              </button>
            </form>
          </div>
        </div>
      )}

      {editingDept && (
        <div className="mu-modal-backdrop" role="dialog" aria-modal="true">
          <div className="mu-modal">
            <div className="mu-card-header">
              <h3 className="mu-card-title">
                <Edit3 size={18} />
                Edit Department — {editingDept.code}
              </h3>
              <button
                type="button"
                className="mu-btn mu-btn-secondary mu-btn-sm"
                onClick={() => setEditingDept(null)}
              >
                Cancel
              </button>
            </div>
            <form onSubmit={handleUpdateDepartment}>
              <div className="mu-field">
                <label className="mu-label" htmlFor="edit-dept-name">
                  Department Name
                </label>
                <input
                  id="edit-dept-name"
                  type="text"
                  className="mu-input"
                  value={editingDept.name}
                  onChange={(e) =>
                    setEditingDept((prev) => ({ ...prev, name: e.target.value }))
                  }
                  required
                />
              </div>
              <div className="mu-field">
                <label className="mu-label" htmlFor="edit-dept-desc">
                  Courses / Description (Optional)
                </label>
                <input
                  id="edit-dept-desc"
                  type="text"
                  className="mu-input"
                  value={editingDept.description}
                  onChange={(e) =>
                    setEditingDept((prev) => ({
                      ...prev,
                      description: e.target.value,
                    }))
                  }
                  placeholder="e.g. B.Tech CSE, BCA, MCA"
                />
              </div>
              <button
                type="submit"
                className="mu-btn mu-btn-primary mu-btn-full"
                disabled={savingDept}
              >
                {savingDept ? 'Saving...' : 'Save Department'}
              </button>
            </form>
          </div>
        </div>
      )}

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
                <label className="mu-label" htmlFor="reset-pass-input">
                  New Password (min 8 characters)
                </label>
                <input
                  id="reset-pass-input"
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
      <StaffBottomNav
        items={dockItems}
        activeId={activeTab}
        onSelect={setActiveTab}
        ariaLabel="Chief Admin Console Navigation"
      />
    </div>
  );
}
