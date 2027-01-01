import React, { useEffect, useRef, useState } from 'react';
import { Bell, LogOut, Search, User, UserCircle2, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import PWAInstallButton from './PWAInstallButton.jsx';
import StaffAvatar from './StaffAvatar.jsx';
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
  hideMobileMenu = false,
  hideTopNav = false,
  onOpenSearch,
  isSearchActive = false,
  searchValue = '',
  onSearchChange,
  onSearchFocus,
  onOpenNotifications,
  isNotificationsActive = false,
  notificationCount = 0,
  onOpenProfile,
  isProfileActive = false,
}) {
  const { userType, user, logout, loggingOut } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);
  const desktopSearchRef = useRef(null);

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
    if (loggingOut) return;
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
        <div className="mu-brand-crest-wrap">
          <UniversityCrest size={40} />
        </div>
        <div className="mu-brand-text">
          <span className="mu-brand-title font-serif">
            Mewar University Notes Portal
          </span>
          <span className="mu-brand-sub">
            {subtitle || 'Chittorgarh, Rajasthan • Academic Resource System'}
          </span>
        </div>
      </div>

      {/* Student Header Controls: Full-Width Search (Desktop) + Notifications Bell + Search Icon + Profile Dropdown */}
      {onOpenSearch ? (
        <div className="mu-student-header-controls">
          <div className="mu-header-search-wrap">
            {onSearchChange && (
              <div
                className={`mu-header-search-box mu-desktop-only ${
                  isSearchActive ? 'active' : ''
                }`}
              >
                <input
                  ref={desktopSearchRef}
                  type="search"
                  className="mu-header-search-input"
                  placeholder="Search any subject, note, unit, or teacher..."
                  value={searchValue}
                  onFocus={() => onSearchFocus?.()}
                  onChange={(e) => onSearchChange(e.target.value)}
                />
                {searchValue && (
                  <button
                    type="button"
                    className="mu-header-search-clear"
                    aria-label="Clear search"
                    onClick={() => {
                      onSearchChange('');
                      desktopSearchRef.current?.focus();
                    }}
                  >
                    <X size={13} strokeWidth={2.2} />
                  </button>
                )}
              </div>
            )}
            <button
              type="button"
              className={`mu-header-icon-btn ${isSearchActive ? 'active' : ''}`}
              aria-label="Search notes, subjects, or teachers"
              title="Search"
              onClick={() => {
                setMenuOpen(false);
                onOpenSearch();
                setTimeout(() => desktopSearchRef.current?.focus(), 40);
              }}
            >
              <Search size={18} strokeWidth={2.2} />
            </button>
            {onOpenNotifications && (
              <button
                type="button"
                className={`mu-header-icon-btn mu-header-bell-btn ${
                  isNotificationsActive ? 'active' : ''
                }`}
                aria-label="Department notifications and live messages"
                title="Notifications & Live Messages"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenNotifications();
                }}
              >
                <Bell size={18} strokeWidth={2.2} />
                {notificationCount > 0 && (
                  <span className="mu-header-notif-count">
                    {notificationCount > 9 ? '9+' : notificationCount}
                  </span>
                )}
              </button>
            )}
            <div className="mu-desktop-only">
              <PWAInstallButton variant="header" />
            </div>
          </div>

          {!hideMobileMenu && (
            <div className="mu-mobile-menu-wrap" ref={menuRef}>
              <button
                type="button"
                className="mu-dots-btn mu-profile-icon-btn"
                aria-label="Open profile menu"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((prev) => !prev)}
                title={identityLabel || 'Profile'}
              >
                <UserCircle2 size={22} />
              </button>

              {menuOpen && (
                <div className="mu-floating-menu" role="menu">
                  {user && (
                    <div className="mu-floating-menu-user">
                      <User size={15} style={{ flexShrink: 0, marginTop: '2px' }} />
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '0.86rem' }}>
                          {userType === 'staff' ? user.displayName : user.fullName}
                        </div>
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', fontWeight: 600 }}>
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

                  <PWAInstallButton
                    variant="menu"
                    onActionComplete={() => setMenuOpen(false)}
                  />

                  <button
                    type="button"
                    role="menuitem"
                    className="mu-floating-menu-item danger"
                    onClick={handleLogout}
                    disabled={loggingOut}
                  >
                    <LogOut size={15} />
                    {loggingOut ? 'Logging out...' : 'Logout'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="mu-staff-header-controls">
          {!hideTopNav && navItems.length > 0 && (
            <nav className="mu-staff-top-nav mu-desktop-only" aria-label="Portal Navigation">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`mu-staff-nav-pill ${
                    activeNav === item.id ? 'active' : ''
                  }`}
                  onClick={() => {
                    setMenuOpen(false);
                    onSelectNav?.(item.id);
                  }}
                >
                  {item.label}
                </button>
              ))}
            </nav>
          )}

          <div className="mu-staff-header-actions">
            {onOpenNotifications && (
              <button
                type="button"
                className={`mu-header-icon-btn mu-header-bell-btn ${
                  isNotificationsActive ? 'active' : ''
                }`}
                aria-label="Home chat and notifications"
                title="Home Chat & Notifications"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenNotifications();
                }}
              >
                <Bell size={18} strokeWidth={2.2} />
                {notificationCount > 0 && (
                  <span className="mu-header-notif-count">
                    {notificationCount > 9 ? '9+' : notificationCount}
                  </span>
                )}
              </button>
            )}

            <div className="mu-desktop-only">
              <PWAInstallButton variant="header" />
            </div>

            {!hideMobileMenu && (
              <div className="mu-mobile-menu-wrap" ref={menuRef}>
                <button
                  type="button"
                  className={`mu-dots-btn mu-profile-icon-btn mu-profile-trigger-btn ${
                    isProfileActive ? 'active' : ''
                  } ${user?.avatarUrl ? 'has-avatar' : ''}`}
                  aria-label="Open profile and navigation menu"
                  aria-expanded={menuOpen}
                  onClick={() => setMenuOpen((prev) => !prev)}
                  title={identityLabel || 'Profile & Menu'}
                >
                  <span className={`mu-header-avatar-slot ${user?.avatarUrl ? 'has-avatar' : ''}`}>
                    <StaffAvatar
                      src={user?.avatarUrl}
                      name={user?.displayName || ''}
                      fallbackIcon={UserCircle2}
                      iconSize={21}
                    />
                  </span>
                  {user?.displayName && (
                    <span className="mu-desktop-only mu-profile-trigger-name">
                      {user.displayName}
                    </span>
                  )}
                </button>

                {menuOpen && (
                  <div className="mu-floating-menu" role="menu">
                    {user && (
                      <div className="mu-floating-menu-user">
                        <span className={`mu-menu-user-avatar ${user?.avatarUrl ? 'has-avatar' : ''}`}>
                          <StaffAvatar
                            src={user?.avatarUrl}
                            name={userType === 'staff' ? user.displayName : user.fullName}
                            fallbackIcon={User}
                            iconSize={15}
                          />
                        </span>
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

                    {(onOpenProfile || navItems.length > 0) && (
                      <div className="mu-floating-menu-section">
                        {onOpenProfile && (
                          <button
                            type="button"
                            role="menuitem"
                            className={`mu-floating-menu-item ${
                              isProfileActive ? 'active' : ''
                            }`}
                            onClick={() => {
                              onOpenProfile();
                              setMenuOpen(false);
                            }}
                          >
                            <UserCircle2 size={15} />
                            My Profile
                          </button>
                        )}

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

                    <PWAInstallButton
                      variant="menu"
                      onActionComplete={() => setMenuOpen(false)}
                    />

                    <button
                      type="button"
                      role="menuitem"
                      className="mu-floating-menu-item danger"
                      onClick={handleLogout}
                      disabled={loggingOut}
                    >
                      <LogOut size={15} />
                      {loggingOut ? 'Logging out...' : 'Logout'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
