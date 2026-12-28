import React, { useEffect, useRef, useState } from 'react';
import { LogOut, MoreVertical, User } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import UniversityCrest from './UniversityCrest.jsx';

const ROLE_LABELS = {
  chief_admin: 'Chief Admin',
  hod: 'Head of Department (HOD)',
  teacher: 'Faculty / Teacher',
};

export default function DashboardHeader({
  subtitle,
  navItems = [],
  activeNav,
  onSelectNav,
}) {
  const { userType, user, logout } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    function handleOutside(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    }
    if (menuOpen) {
      document.addEventListener('mousedown', handleOutside);
    }
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [menuOpen]);

  const handleLogout = async () => {
    setMenuOpen(false);
    const wasStaff = userType === 'staff';
    await logout();
    navigate(wasStaff ? '/staff-login' : '/', { replace: true });
  };

  const identityLabel = user
    ? userType === 'staff'
      ? `${ROLE_LABELS[user.role] || user.role} • ${user.displayName}`
      : `${user.murId} • ${user.fullName}`
    : '';

  return (
    <header className="mu-navbar">
      <div className="mu-brand">
        <UniversityCrest size={40} />
        <div className="mu-brand-text">
          <span className="mu-brand-title font-serif">
            Mewar University Notes Portal
          </span>
          <span className="mu-brand-sub">
            {subtitle || 'Chittorgarh, Rajasthan • Academic Resource System'}
          </span>
        </div>
      </div>

      {/* Desktop Actions */}
      <div className="mu-nav-actions mu-desktop-only">
        {user && <span className="mu-badge">{identityLabel}</span>}
        <button
          type="button"
          className="mu-btn mu-btn-danger mu-btn-sm"
          onClick={handleLogout}
        >
          <LogOut size={15} />
          Logout
        </button>
      </div>

      {/* Mobile Floating 3-Dot Menu */}
      <div className="mu-mobile-menu-wrap mu-mobile-only" ref={menuRef}>
        <button
          type="button"
          className="mu-dots-btn"
          aria-label="Open navigation menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((prev) => !prev)}
        >
          <MoreVertical size={20} />
        </button>

        {menuOpen && (
          <div className="mu-floating-menu" role="menu">
            {user && (
              <div className="mu-floating-menu-user">
                <User size={15} style={{ flexShrink: 0 }} />
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.84rem' }}>
                    {userType === 'staff' ? user.displayName : user.fullName}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    {userType === 'staff'
                      ? `${ROLE_LABELS[user.role] || user.role} (${user.loginId})`
                      : user.murId}
                  </div>
                </div>
              </div>
            )}

            {navItems.length > 0 && (
              <div className="mu-floating-menu-section">
                {navItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="menuitem"
                    className={`mu-floating-menu-item ${
                      activeNav === item.id ? 'active' : ''
                    }`}
                    onClick={() => {
                      onSelectNav?.(item.id);
                      setMenuOpen(false);
                    }}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              role="menuitem"
              className="mu-floating-menu-item danger"
              onClick={handleLogout}
            >
              <LogOut size={15} />
              Logout
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
