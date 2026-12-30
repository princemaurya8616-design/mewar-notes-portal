import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import DashboardHeader from '../components/DashboardHeader.jsx';
import DashboardSkeleton from '../components/DashboardSkeleton.jsx';
import NoticeBanner from '../components/NoticeBanner.jsx';
import { apiRequest } from '../services/api.js';

export default function HodDashboard() {
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('teachers');
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  // Create Teacher form (locked to HOD's assigned department)
  const [loginId, setLoginId] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [creating, setCreating] = useState(false);

  // Reset teacher password modal
  const [resetTarget, setResetTarget] = useState(null);
  const [newPassword, setNewPassword] = useState('');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest('/hod/overview');
      setOverview(res);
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

  const handleCreateTeacher = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', text: '' });
    setCreating(true);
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
      await loadOverview();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setCreating(false);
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

  const handleDeleteNote = async (noteId) => {
    setFeedback({ type: '', text: '' });
    try {
      await apiRequest(`/hod/notes/${noteId}`, { method: 'DELETE' });
      setFeedback({ type: 'success', text: 'Academic note removed.' });
      await loadOverview();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  if (loading && !overview) {
    return (
      <div className="mu-dash-shell">
        <DashboardHeader subtitle="HOD Department Console" />
        <DashboardSkeleton variant="staff" />
      </div>
    );
  }

  const dept = overview?.department;

  const navItems = [
    { id: 'teachers', label: 'Manage Teachers' },
    { id: 'notes', label: `Department Notes (${overview?.notes?.length || 0})` },
  ];

  return (
    <div className="mu-dash-shell">
      <DashboardHeader
        subtitle="Head of Department (HOD) Console"
        navItems={navItems}
        activeNav={activeTab}
        onSelectNav={setActiveTab}
      />

      <main className="mu-dash-container">
        <section className="mu-hero-banner">
          <div>
            <span style={{ fontSize: '0.82rem', opacity: 0.9, fontWeight: 600 }}>
              Head of Department
            </span>
            <h2 className="font-serif">
              {overview?.profile?.displayName || 'HOD'}
            </h2>
            <div className="mu-hero-meta">
              <span className="mu-hero-chip">
                <Building2 size={14} />
                Department: {dept?.name} ({dept?.code})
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
            <div className="mu-stat-label">Department Students</div>
            <div className="mu-stat-value">
              {overview?.stats?.departmentStudents ?? 0}
            </div>
          </div>
          <div className="mu-stat-card">
            <div className="mu-stat-label">Department Teachers</div>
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

        <div className="mu-tabs">
          <button
            type="button"
            className={`mu-tab ${activeTab === 'teachers' ? 'active' : ''}`}
            onClick={() => setActiveTab('teachers')}
          >
            Manage Department Teachers
          </button>
          <button
            type="button"
            className={`mu-tab ${activeTab === 'notes' ? 'active' : ''}`}
            onClick={() => setActiveTab('notes')}
          >
            Department Notes ({overview?.notes?.length || 0})
          </button>
        </div>

        {activeTab === 'teachers' && (
          <div className="mu-grid-2">
            <section className="mu-card">
              <div className="mu-card-header">
                <h3 className="mu-card-title">
                  <UserPlus size={18} />
                  Create Teacher Account ({dept?.code})
                </h3>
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
                  disabled={creating}
                >
                  {creating ? 'Provisioning...' : 'Create Teacher Account'}
                </button>
              </form>
            </section>

            <section className="mu-card">
              <div className="mu-card-header">
                <h3 className="mu-card-title">
                  <Users size={18} />
                  {dept?.code} Faculty Roster
                </h3>
              </div>

              <div className="mu-table-wrap">
                <table className="mu-table">
                  <thead>
                    <tr>
                      <th>Login ID</th>
                      <th>Name</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(overview?.teachers || []).length === 0 ? (
                      <tr>
                        <td colSpan={4} style={{ color: 'var(--text-muted)' }}>
                          No teachers created in {dept?.code} yet.
                        </td>
                      </tr>
                    ) : (
                      (overview?.teachers || []).map((t) => (
                        <tr key={t.id}>
                          <td style={{ fontWeight: 700 }}>{t.loginId}</td>
                          <td>{t.displayName}</td>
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
                                {t.status === 'active'
                                  ? 'Deactivate'
                                  : 'Activate'}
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
            </section>
          </div>
        )}

        {activeTab === 'notes' && (
          <section className="mu-card">
            <div className="mu-card-header">
              <h3 className="mu-card-title">
                <BookOpen size={18} />
                Published Department Notes ({dept?.code})
              </h3>
            </div>
            <div className="mu-table-wrap">
              <table className="mu-table">
                <thead>
                  <tr>
                    <th>Title</th>
                    <th>Subject</th>
                    <th>Course</th>
                    <th>Uploaded By</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {(overview?.notes || []).map((n) => (
                    <tr key={n.id}>
                      <td style={{ fontWeight: 600 }}>{n.title}</td>
                      <td>{n.subject_name}</td>
                      <td>
                        <span className="mu-badge">{n.course_filter}</span>
                      </td>
                      <td>{n.uploaded_by_name}</td>
                      <td>
                        <button
                          type="button"
                          className="mu-btn mu-btn-danger mu-btn-sm"
                          onClick={() => handleDeleteNote(n.id)}
                        >
                          <Trash2 size={13} />
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>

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
    </div>
  );
}
