import React, { useEffect, useMemo, useState } from 'react';
import { ChevronRight, MoreHorizontal, X } from 'lucide-react';

const PRIMARY_OVERFLOW_IDS = ['home', 'chat', 'staff', 'notices'];

export default function StaffBottomNav({
  items = [],
  activeId,
  onSelect,
  ariaLabel = 'Workspace Navigation',
}) {
  const [moreOpen, setMoreOpen] = useState(false);

  const { mobilePrimaryItems, mobileMoreItems, useMoreSheet } = useMemo(() => {
    if (items.length <= 5) {
      return {
        mobilePrimaryItems: items,
        mobileMoreItems: [],
        useMoreSheet: false,
      };
    }

    const preferredPrimary = items.filter((item) =>
      PRIMARY_OVERFLOW_IDS.includes(item.id)
    );
    const primary =
      preferredPrimary.length === 4 ? preferredPrimary : items.slice(0, 4);
    const primarySet = new Set(primary.map((item) => item.id));
    const more = items.filter((item) => !primarySet.has(item.id));

    return {
      mobilePrimaryItems: primary,
      mobileMoreItems: more,
      useMoreSheet: true,
    };
  }, [items]);

  const isMoreActive = useMemo(
    () => useMoreSheet && mobileMoreItems.some((item) => item.id === activeId),
    [useMoreSheet, mobileMoreItems, activeId]
  );

  useEffect(() => {
    if (!moreOpen) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') setMoreOpen(false);
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [moreOpen]);

  if (!items.length) return null;

  const isScrollable = items.length > 5;

  return (
    <>
      {/* Tablet & Desktop: Fixed Vertical Left Sidebar (Preserved + Curved Right Corners) */}
      <div className="mu-staff-dock-wrap mu-staff-dock-desktop">
        <div className="mu-staff-dock-head" aria-hidden="true">
          <span className="mu-staff-dock-kicker">Portal Menu</span>
          <span className="mu-staff-dock-title">Workspace</span>
        </div>
        <nav
          className={`mu-staff-dock ${isScrollable ? 'is-scrollable' : ''}`}
          aria-label={ariaLabel}
        >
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
                </span>
                <span className="mu-staff-dock-label">{item.label}</span>
                {hasBadge && (
                  <span className="mu-staff-dock-badge">
                    {typeof item.badge === 'number' && item.badge > 99
                      ? '99+'
                      : item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Mobile: Floating Rounded Pill Dock (Max 5 Tabs — Zero Horizontal Scroll) */}
      <div className="mu-staff-pill-wrap mu-staff-pill-mobile">
        <nav className="mu-staff-pill" aria-label={ariaLabel}>
          {mobilePrimaryItems.map((item) => {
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
                className={`mu-staff-pill-btn ${isActive ? 'active' : ''}`}
                aria-current={isActive ? 'page' : undefined}
                aria-label={item.label}
                onClick={() => {
                  setMoreOpen(false);
                  onSelect?.(item.id);
                }}
              >
                <span className="mu-staff-pill-icon">
                  {Icon && <Icon size={17} strokeWidth={2.2} />}
                </span>
                <span className="mu-staff-pill-label">{item.label}</span>
                {hasBadge && (
                  <span className="mu-staff-pill-badge">
                    {typeof item.badge === 'number' && item.badge > 99
                      ? '99+'
                      : item.badge}
                  </span>
                )}
              </button>
            );
          })}

          {useMoreSheet && (
            <button
              type="button"
              className={`mu-staff-pill-btn ${
                isMoreActive || moreOpen ? 'active' : ''
              }`}
              aria-expanded={moreOpen}
              aria-haspopup="dialog"
              aria-label="More navigation pages"
              onClick={() => setMoreOpen((v) => !v)}
            >
              <span className="mu-staff-pill-icon">
                <MoreHorizontal size={17} strokeWidth={2.2} />
              </span>
              <span className="mu-staff-pill-label">More</span>
            </button>
          )}
        </nav>
      </div>

      {/* Hierarchical Secondary Pages Bottom Sheet for Mobile */}
      {useMoreSheet && moreOpen && (
        <div
          className="mu-more-sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="More Workspace Pages"
          onClick={() => setMoreOpen(false)}
        >
          <div
            className="mu-more-sheet"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mu-more-sheet-handle" aria-hidden="true" />
            <div className="mu-more-sheet-head">
              <div>
                <span className="mu-more-sheet-kicker">Administration Menu</span>
                <h3 className="mu-more-sheet-title">More Pages</h3>
              </div>
              <button
                type="button"
                className="mu-more-sheet-close"
                aria-label="Close menu"
                onClick={() => setMoreOpen(false)}
              >
                <X size={17} />
              </button>
            </div>

            <div className="mu-more-sheet-list">
              {mobileMoreItems.map((item) => {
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
                    className={`mu-more-sheet-item ${isActive ? 'active' : ''}`}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => {
                      setMoreOpen(false);
                      onSelect?.(item.id);
                    }}
                  >
                    <span className="mu-more-sheet-item-icon">
                      {Icon && <Icon size={18} strokeWidth={2.1} />}
                    </span>
                    <span className="mu-more-sheet-item-label">
                      {item.label}
                    </span>
                    {hasBadge && (
                      <span className="mu-more-sheet-item-badge">
                        {typeof item.badge === 'number' && item.badge > 99
                          ? '99+'
                          : item.badge}
                      </span>
                    )}
                    <ChevronRight
                      size={16}
                      className="mu-more-sheet-item-arrow"
                    />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
