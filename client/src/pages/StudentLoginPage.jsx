import React, { useEffect, useState } from 'react';
import { AlertCircle, ArrowRight, BookOpen, ShieldCheck } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import UniversityCrest from '../components/UniversityCrest.jsx';
import { useAuth } from '../context/AuthContext.jsx';

const INVALID_MUR_MESSAGE =
  'Student Not Found. Please check your MUR ID or contact your department.';

export default function StudentLoginPage() {
  const [murId, setMurId] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const { authenticated, redirectTo, loginStudent } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (authenticated && redirectTo) {
      navigate(redirectTo, { replace: true });
    }
  }, [authenticated, redirectTo, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const cleaned = murId.trim().toUpperCase();
    if (!cleaned) {
      setError(INVALID_MUR_MESSAGE);
      return;
    }

    setSubmitting(true);
    try {
      const data = await loginStudent(cleaned);
      navigate(data.redirectTo || '/student-dashboard', { replace: true });
    } catch (err) {
      setError(err.message || INVALID_MUR_MESSAGE);
    } finally {
      setSubmitting(false);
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
              NH-79, Gangrar, Chittorgarh (Rajasthan) • Academic Learning Hub
            </span>
          </div>
        </div>

        <nav className="mu-nav-actions" aria-label="Staff Navigation">
          <Link to="/staff-login" className="mu-staff-link">
            <ShieldCheck size={15} />
            Staff Login
          </Link>
        </nav>
      </header>

      <main className="mu-auth-main">
        <section className="mu-auth-card" aria-labelledby="student-login-heading">
          <div className="mu-auth-badge">
            <BookOpen size={13} />
            Student Academic Portal
          </div>

          <h2 id="student-login-heading" className="mu-auth-heading font-serif">
            Student Login
          </h2>
          <p className="mu-auth-desc">
            Enter your Mewar University Registration (MUR) ID to access your
            department syllabus, lecture notes, and study materials.
          </p>

          {error && (
            <div className="mu-alert mu-alert-error" role="alert">
              <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate>
            <div className="mu-field">
              <label htmlFor="mur-id-input" className="mu-label">
                MUR ID / Enrollment Number
              </label>
              <input
                id="mur-id-input"
                type="text"
                className="mu-input"
                placeholder="e.g. MUR2601714"
                value={murId}
                onChange={(e) => setMurId(e.target.value.toUpperCase())}
                autoComplete="username"
                autoFocus
                disabled={submitting}
              />
            </div>

            <button
              type="submit"
              className="mu-btn mu-btn-primary mu-btn-full"
              disabled={submitting}
            >
              {submitting ? 'Verifying MUR ID...' : 'Continue'}
              {!submitting && <ArrowRight size={17} />}
            </button>
          </form>
        </section>
      </main>

      <footer className="mu-footer">
        <span>
          © {new Date().getFullYear()} Mewar University, Chittorgarh • Student
          Academic Notes Portal
        </span>
        <Link to="/staff-login" style={{ fontWeight: 600 }}>
          Staff Login
        </Link>
      </footer>
    </div>
  );
}
