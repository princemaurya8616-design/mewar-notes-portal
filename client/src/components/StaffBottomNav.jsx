import React from 'react';

export default function StaffBottomNav({
  items = [],
  activeId,
  onSelect,
  ariaLabel = 'Workspace Navigation',
}) {
  if (!items.length) return null;

  return (
    <div className="mu-staff-dock-wrap">
      <nav className="mu-staff-dock" aria-label={ariaLabel}>
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = activeId === item.id;
          const hasBadge =
            typeof item.badge === 'number'
              ? item.badge > 0
              : Boolean(item.badge);

          return (
            <button
              key={item.id}
              type="button"
              className={`mu-staff-dock-btn ${isActive ? 'active' : ''}`}
              aria-current={isActive ? 'page' : undefined}
              aria-label={item.label}
              title={item.label}
              onClick={() => onSelect?.(item.id)}
            >
              <span className="mu-staff-dock-icon-wrap">
                {Icon && <Icon size={18} strokeWidth={2.15} />}
                {hasBadge && (
                  <span className="mu-staff-dock-badge">
                    {typeof item.badge === 'number' && item.badge > 99
                      ? '99+'
                      : item.badge}
                  </span>
                )}
              </span>
              <span className="mu-staff-dock-label">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
