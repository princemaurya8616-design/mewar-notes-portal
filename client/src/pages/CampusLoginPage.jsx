import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  HelpCircle,
  KeyRound,
  Layers,
  Lock,
  ShieldCheck,
  Trophy,
  User,
  Users,
} from 'lucide-react';
import { Navigate, useNavigate } from 'react-router-dom';
import DashboardSkeleton from '../components/DashboardSkeleton.jsx';
import MewarLoaderScreen from '../components/MewarLoaderScreen.jsx';
import PWAInstallButton from '../components/PWAInstallButton.jsx';
import UniversityCrest from '../components/UniversityCrest.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { apiRequest, getStoredSessionToken } from '../services/api.js';

const INVALID_MUR_MESSAGE =
  'Student Not Found. Please check your MUR ID or contact your department.';

const REMEMBER_MUR_KEY = 'mu_remember_mur_id';
const REMEMBER_STAFF_KEY = 'mu_remember_staff_id';

function readStoredId(key) {
  try {
    return localStorage.getItem(key) || '';
  } catch {
    return '';
  }
}

function saveStoredId(key, value) {
  try {
    if (value) {
      localStorage.setItem(key, value);
    } else {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors
  }
}

export default function CampusLoginPage({ defaultMode = 'student' }) {
  const [mode, setMode] = useState(defaultMode);

  // Student form state (stores numeric digits after MUR prefix)
  const [murDigits, setMurDigits] = useState(() =>
    readStoredId(REMEMBER_MUR_KEY).replace(/^MUR/i, '').replace(/\D/g, '')
  );
  const [rememberMur, setRememberMur] = useState(() => Boolean(readStoredId(REMEMBER_MUR_KEY)));

  // Faculty / Staff form state
  const [loginId, setLoginId] = useState(() => readStoredId(REMEMBER_STAFF_KEY));
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberStaff, setRememberStaff] = useState(() =>
    Boolean(readStoredId(REMEMBER_STAFF_KEY))
  );

  // Shared submission & feedback state
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Forgot password modal state (Faculty mode)
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotLoginId, setForgotLoginId] = useState('');
  const [forgotMessage, setForgotMessage] = useState('');
  const [forgotLoading, setForgotLoading] = useState(false);

  const { loading, authenticated, redirectTo, loginStudent, loginStaff } = useAuth();
  const navigate = useNavigate();
  const hasSavedToken = Boolean(getStoredSessionToken());

  useEffect(() => {
    setMode(defaultMode);
    setError('');
  }, [defaultMode]);

  useEffect(() => {
    if (authenticated && redirectTo) {
      navigate(redirectTo, { replace: true });
    }
  }, [authenticated, redirectTo, navigate]);

  const handleModeSwitch = (nextMode) => {
    if (nextMode === mode || submitting) return;
    setMode(nextMode);
    setError('');
  };

  const handleStudentSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const digits = murDigits.replace(/\D/g, '');
    if (!digits) {
      setError('Please enter your MUR numeric digits (e.g. 2601714).');
      return;
    }

    const fullMurId = `MUR${digits}`;
    saveStoredId(REMEMBER_MUR_KEY, rememberMur ? digits : '');
    setSubmitting(true);
    try {
      const data = await loginStudent(fullMurId);
      navigate(data.redirectTo || '/student-dashboard', { replace: true });
    } catch (err) {
      setError(err.message || INVALID_MUR_MESSAGE);
    } finally {
      setSubmitting(false);
    }
  };

  const handleStaffSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const cleanedId = loginId.trim().toUpperCase();
    if (!cleanedId || !password) {
      setError('Please enter both Staff Login ID and Password.');
      return;
    }

    saveStoredId(REMEMBER_STAFF_KEY, rememberStaff ? cleanedId : '');
    setSubmitting(true);
    try {
      const data = await loginStaff(cleanedId, password);
      navigate(data.redirectTo, { replace: true });
    } catch (err) {
      setError(err.message || 'Authentication failed. Please check credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e) => {
    e.preventDefault();
    setForgotLoading(true);
    setForgotMessage('');
    try {
      const data = await apiRequest('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ loginId: forgotLoginId.trim().toUpperCase() }),
      });
      setForgotMessage(data.message);
    } catch (err) {
      setForgotMessage(err.message || 'Unable to process request right now.');
    } finally {
      setForgotLoading(false);
    }
  };

  const isStudent = mode === 'student';

  if (authenticated && redirectTo) {
    return <Navigate to={redirectTo} replace />;
  }

  if (loading && hasSavedToken) {
    return (
      <DashboardSkeleton
        variant={isStudent ? 'student' : 'staff'}
        withShell
      />
    );
  }

  return (
    <div className="mu-campus-shell">
      {submitting && (
        <MewarLoaderScreen
          overlay
          title="Aapka data search ho raha hai..."
          subtitle={
            isStudent
              ? 'Mewar University database mein aapki MUR ID check ki ja rahi hai'
              : 'Faculty / Staff account details database se verify ki ja rahi hain'
          }
        />
      )}

      {/* Atmospheric Twilight Real Campus Backdrop */}
      <div className="mu-campus-bg" aria-hidden="true">
        <picture>
          <source media="(max-width: 960px)" srcSet="/campus-twilight-mobile.jpg" />
          <img
            src="/campus-twilight-desktop.jpg"
            alt=""
            className="mu-campus-bg-img"
            referrerPolicy="no-referrer"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
          />
        </picture>
        <div className="mu-campus-scrim" />
      </div>

      {/* Top Campus Brand Header */}
      <header className="mu-campus-header">
        <div className="mu-campus-brand">
          <div className="mu-campus-crest-wrap">
            <UniversityCrest size={44} />
          </div>
          <span className="mu-campus-divider" aria-hidden="true" />
          <div className="mu-campus-brand-copy">
            <h1 className="mu-campus-wordmark font-serif">Mewar University</h1>
            <div className="mu-campus-motto">
              <span className="mu-campus-motto-line" aria-hidden="true" />
              <span>Notes &amp; Academic Portal</span>
              <span className="mu-campus-motto-line" aria-hidden="true" />
            </div>
          </div>
        </div>

        <div className="mu-campus-header-right">
          <div className="mu-campus-pillars" aria-label="Academic Pillars">
            <span className="mu-campus-pillar">
              <GraduationCap size={17} />
              <span>Learn</span>
            </span>
            <span className="mu-campus-pillar-sep" aria-hidden="true" />
            <span className="mu-campus-pillar">
              <Users size={17} />
              <span>Grow</span>
            </span>
            <span className="mu-campus-pillar-sep" aria-hidden="true" />
            <span className="mu-campus-pillar">
              <Trophy size={17} />
              <span>Excel</span>
            </span>
          </div>
          <PWAInstallButton variant="campus" />
        </div>
      </header>

      {/* Main Split Stage (Desktop Split / Mobile Stacked) */}
      <main className="mu-campus-main">
        <section className="mu-campus-hero" aria-labelledby="campus-welcome-heading">
          <p className="mu-campus-kicker">Welcome to</p>
          <h2 id="campus-welcome-heading" className="mu-campus-title">
            Mewar <span className="mu-campus-title-accent">Notes Portal</span>
          </h2>
          <p className="mu-campus-tagline">
            Building Knowledge... Shaping Future...
          </p>

          <div className="mu-campus-arc" aria-hidden="true" />

          <div className="mu-campus-badges mu-desktop-badges">
            <div className="mu-campus-badge-item">
              <div className="mu-campus-badge-circle">
                <BookOpen size={24} />
              </div>
              <span>Academic Notes</span>
            </div>

            <div className="mu-campus-badge-item">
              <div className="mu-campus-badge-circle">
                <Layers size={24} />
              </div>
              <span>Unit-Wise Syllabus</span>
            </div>

            <div className="mu-campus-badge-item">
              <div className="mu-campus-badge-circle">
                <Users size={24} />
              </div>
              <span>Faculty Verified</span>
            </div>
          </div>
        </section>

        {/* Frosted Glass Sign-In Card with Mode Toggle */}
        <section
          className="mu-glass-card-wrap"
          aria-label={isStudent ? 'Student Sign In' : 'Faculty Sign In'}
        >
          <div className="mu-glass-card">
            {/* Overlapping Top Ribbon Tab */}
            <div className="mu-glass-tab">
              {isStudent ? <GraduationCap size={20} /> : <ShieldCheck size={20} />}
              <span>{isStudent ? 'Student Sign In' : 'Faculty Sign In'}</span>
            </div>

            {/* Student / Faculty Toggle Mode Switcher */}
            <div className="mu-mode-toggle" role="tablist" aria-label="Select Login Portal">
              <button
                type="button"
                role="tab"
                aria-selected={isStudent}
                className={`mu-mode-btn ${isStudent ? 'is-active' : ''}`}
                onClick={() => handleModeSwitch('student')}
              >
                <GraduationCap size={15} />
                <span>Student Login</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={!isStudent}
                className={`mu-mode-btn ${!isStudent ? 'is-active' : ''}`}
                onClick={() => handleModeSwitch('staff')}
              >
                <ShieldCheck size={15} />
                <span>Faculty Login</span>
              </button>
            </div>

            <p className="mu-glass-helper">
              {isStudent
                ? 'Sirf apna MUR number (digits) daalein — MUR pehle se laga hai.'
                : 'Teacher, HOD aur Chief Admin apne Staff ID aur Password se login karein.'}
            </p>

            {error && (
              <div className="mu-glass-error" role="alert">
                <AlertCircle size={17} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{error}</span>
              </div>
            )}

            {isStudent ? (
              <form
                key="student-form"
                className="mu-glass-form mu-page-view"
                onSubmit={handleStudentSubmit}
                noValidate
              >
                <div className="mu-pill-input-box mu-mur-input-box">
                  <span className="mu-pill-icon" aria-hidden="true">
                    <User size={18} />
                  </span>
                  <label htmlFor="mur-id-input" className="mu-mur-prefix">
                    MUR
                  </label>
                  <input
                    id="mur-id-input"
                    type="tel"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    enterKeyHint="go"
                    className="mu-pill-input mu-mur-digits-input"
                    placeholder="2601714"
                    value={murDigits}
                    onChange={(e) => {
                      const digitsOnly = e.target.value.replace(/\D/g, '');
                      setMurDigits(digitsOnly);
                    }}
                    autoComplete="off"
                    autoFocus
                    disabled={submitting}
                    aria-label="MUR ID Number (enter digits after MUR)"
                  />
                </div>

                <div className="mu-glass-meta-row">
                  <label className="mu-remember-label">
                    <input
                      type="checkbox"
                      checked={rememberMur}
                      onChange={(e) => setRememberMur(e.target.checked)}
                    />
                    <span>Remember Me</span>
                  </label>

                  <button
                    type="button"
                    className="mu-glass-text-link"
                    onClick={() => handleModeSwitch('staff')}
                  >
                    <span>Faculty Portal?</span>
                    <HelpCircle size={14} />
                  </button>
                </div>

                <button
                  type="submit"
                  className="mu-pill-submit-btn"
                  disabled={submitting}
                >
                  <span>{submitting ? 'Searching MUR ID...' : 'Sign In'}</span>
                  <span className="mu-pill-submit-circle" aria-hidden="true">
                    <ArrowRight size={15} />
                  </span>
                </button>
              </form>
            ) : (
              <form
                key="staff-form"
                className="mu-glass-form mu-page-view"
                onSubmit={handleStaffSubmit}
                noValidate
              >
                <div className="mu-pill-input-box">
                  <span className="mu-pill-icon" aria-hidden="true">
                    <User size={18} />
                  </span>
                  <input
                    id="staff-login-id"
                    type="text"
                    className="mu-pill-input"
                    placeholder="Staff ID / Login ID"
                    value={loginId}
                    onChange={(e) => setLoginId(e.target.value.toUpperCase())}
                    autoComplete="username"
                    autoFocus
                    disabled={submitting}
                    aria-label="Staff ID or Login ID"
                  />
                </div>

                <div className="mu-pill-input-box">
                  <span className="mu-pill-icon" aria-hidden="true">
                    <Lock size={18} />
                  </span>
                  <input
                    id="staff-password"
                    type={showPassword ? 'text' : 'password'}
                    className="mu-pill-input mu-pill-input-pass"
                    placeholder="Password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    disabled={submitting}
                    aria-label="Password"
                  />
                  <button
                    type="button"
                    className="mu-pill-eye-btn"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    title={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>

                <div className="mu-glass-meta-row">
                  <label className="mu-remember-label">
                    <input
                      type="checkbox"
                      checked={rememberStaff}
                      onChange={(e) => setRememberStaff(e.target.checked)}
                    />
                    <span>Remember Me</span>
                  </label>

                  <button
                    type="button"
                    className="mu-glass-text-link"
                    onClick={() => {
                      setForgotLoginId(loginId);
                      setForgotMessage('');
                      setShowForgotModal(true);
                    }}
                  >
                    <span>Forgot Password?</span>
                    <HelpCircle size={14} />
                  </button>
                </div>

                <button
                  type="submit"
                  className="mu-pill-submit-btn"
                  disabled={submitting}
                >
                  <span>{submitting ? 'Authenticating...' : 'Sign In'}</span>
                  <span className="mu-pill-submit-circle" aria-hidden="true">
                    <ArrowRight size={15} />
                  </span>
                </button>
              </form>
            )}
          </div>
        </section>

        {/* Mobile Highlights Strip (rendered below glass card on mobile) */}
        <div className="mu-campus-badges mu-mobile-badges" aria-label="Portal Highlights">
          <div className="mu-campus-badge-item">
            <div className="mu-campus-badge-circle">
              <BookOpen size={17} />
            </div>
            <span>Academic Notes</span>
          </div>

          <div className="mu-campus-badge-item">
            <div className="mu-campus-badge-circle">
              <Layers size={17} />
            </div>
            <span>Unit-Wise Syllabus</span>
          </div>

          <div className="mu-campus-badge-item">
            <div className="mu-campus-badge-circle">
              <Users size={17} />
            </div>
            <span>Faculty Verified</span>
          </div>
        </div>
      </main>

      {/* Bottom Magenta-Pink Sweeping Wave */}
      <div className="mu-campus-wave-wrap" aria-hidden="true">
        <svg
          className="mu-campus-wave-svg"
          viewBox="0 0 1440 130"
          preserveAspectRatio="none"
        >
          <defs>
            <linearGradient id="muWavePinkGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#ec4899" />
              <stop offset="48%" stopColor="#a21caf" />
              <stop offset="100%" stopColor="#d946ef" />
            </linearGradient>
            <linearGradient id="muWaveWhiteGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#fdf4ff" />
              <stop offset="65%" stopColor="#fce7f3" />
              <stop offset="100%" stopColor="#ffffff" />
            </linearGradient>
          </defs>
          <path
            d="M0,14 C360,98 860,94 1440,4 L1440,130 L0,130 Z"
            fill="url(#muWavePinkGrad)"
          />
          <path
            d="M0,78 C400,114 880,106 1440,26 L1440,130 L0,130 Z"
            fill="url(#muWaveWhiteGrad)"
          />
        </svg>
      </div>

      <footer className="mu-campus-footer">
        <span>
          © {new Date().getFullYear()} Mewar University, Chittorgarh • Notes Portal
        </span>
      </footer>

      {/* Forgot Password Modal for Faculty / Staff */}
      {showForgotModal && (
        <div
          className="mu-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="forgot-title"
        >
          <div className="mu-modal">
            <div className="mu-card-header">
              <h3 id="forgot-title" className="mu-card-title">
                <KeyRound size={18} />
                Staff Password Recovery
              </h3>
              <button
                type="button"
                className="mu-btn mu-btn-secondary mu-btn-sm"
                onClick={() => setShowForgotModal(false)}
              >
                Close
              </button>
            </div>

            <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)', marginTop: 0 }}>
              For institutional security, staff password resets are verified and
              issued by your Department HOD or the Chief Admin Office.
            </p>

            {forgotMessage && (
              <div className="mu-alert mu-alert-success">
                <CheckCircle2 size={18} style={{ flexShrink: 0 }} />
                <span>{forgotMessage}</span>
              </div>
            )}

            <form onSubmit={handleForgotSubmit}>
              <div className="mu-field">
                <label htmlFor="forgot-login-id" className="mu-label">
                  Staff ID / Login ID
                </label>
                <input
                  id="forgot-login-id"
                  type="text"
                  className="mu-input"
                  placeholder="Enter your Staff Login ID"
                  value={forgotLoginId}
                  onChange={(e) => setForgotLoginId(e.target.value.toUpperCase())}
                  required
                />
              </div>
              <button
                type="submit"
                className="mu-btn mu-btn-primary mu-btn-full"
                disabled={forgotLoading}
              >
                {forgotLoading ? 'Submitting Request...' : 'Request Password Reset'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
