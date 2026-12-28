import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import UniversityCrest from '../components/UniversityCrest.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { apiRequest } from '../services/api.js';

export default function StaffLoginPage() {
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotLoginId, setForgotLoginId] = useState('');
  const [forgotMessage, setForgotMessage] = useState('');
  const [forgotLoading, setForgotLoading] = useState(false);

  const { authenticated, userType, redirectTo, loginStaff } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (authenticated && userType === 'staff' && redirectTo) {
      navigate(redirectTo, { replace: true });
    }
  }, [authenticated, userType, redirectTo, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const cleanedId = loginId.trim().toUpperCase();
    if (!cleanedId || !password) {
      setError('Please enter both Staff ID / Login ID and Password.');
      return;
    }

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

  return (
    <div className="mu-auth-shell">
      <header className="mu-navbar">
        <div className="mu-brand">
          <UniversityCrest size={42} />
          <div className="mu-brand-text">
            <h1 className="font-serif">Mewar University Notes Portal</h1>
            <span className="mu-brand-sub">
              Authorized Faculty & Administration Gateway
            </span>
          </div>
        </div>

        <nav className="mu-nav-actions">
          <Link to="/" className="mu-staff-link">
            <ArrowLeft size={15} />
            Student Login
          </Link>
        </nav>
      </header>

      <main className="mu-auth-main">
        <section className="mu-auth-card" aria-labelledby="staff-login-heading">
          <div className="mu-auth-badge">
            <ShieldCheck size={13} />
            Staff Authentication Only
          </div>

          <h2 id="staff-login-heading" className="mu-auth-heading font-serif">
            Staff Login
          </h2>
          <p className="mu-auth-desc">
            Restricted to authorized Chief Admin, HOD, and Teacher accounts.
            Your dashboard is assigned automatically from your verified database
            role.
          </p>

          {error && (
            <div className="mu-alert mu-alert-error" role="alert">
              <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate>
            <div className="mu-field">
              <label htmlFor="staff-login-id" className="mu-label">
                Staff ID / Login ID
              </label>
              <input
                id="staff-login-id"
                type="text"
                className="mu-input"
                placeholder="Enter your assigned Staff Login ID"
                value={loginId}
                onChange={(e) => setLoginId(e.target.value.toUpperCase())}
                autoComplete="username"
                autoFocus
                disabled={submitting}
              />
            </div>

            <div className="mu-field">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <label htmlFor="staff-password" className="mu-label">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setForgotLoginId(loginId);
                    setForgotMessage('');
                    setShowForgotModal(true);
                  }}
                  style={{
                    background: 'none',
                    border: 'none',
                    padding: 0,
                    fontSize: '0.8rem',
                    fontWeight: 600,
                    color: 'var(--magenta-600)',
                    cursor: 'pointer',
                    marginBottom: '0.4rem',
                  }}
                >
                  Forgot Password?
                </button>
              </div>

              <div className="mu-input-wrap">
                <input
                  id="staff-password"
                  type={showPassword ? 'text' : 'password'}
                  className="mu-input mu-input-with-icon"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  disabled={submitting}
                />
                <button
                  type="button"
                  className="mu-icon-btn"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  title={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="mu-btn mu-btn-primary mu-btn-full"
              disabled={submitting}
            >
              <Lock size={16} />
              {submitting ? 'Authenticating...' : 'Login'}
            </button>
          </form>

          <div
            style={{
              marginTop: '1.25rem',
              paddingTop: '1rem',
              borderTop: '1px solid var(--surface-soft)',
              fontSize: '0.8rem',
              color: 'var(--text-muted)',
              textAlign: 'center',
            }}
          >
            Students must use their MUR ID on the{' '}
            <Link to="/" style={{ fontWeight: 600 }}>
              Student Login homepage
            </Link>
            .
          </div>
        </section>
      </main>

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

      <footer className="mu-footer">
        <span>
          © {new Date().getFullYear()} Mewar University • Role-Verified Staff
          Access
        </span>
        <Link to="/" style={{ fontWeight: 600 }}>
          Return to Student Login
        </Link>
      </footer>
    </div>
  );
}
