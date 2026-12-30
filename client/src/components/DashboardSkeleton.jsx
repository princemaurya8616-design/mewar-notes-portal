import React from 'react';

export default function DashboardSkeleton({ variant = 'student' }) {
  if (variant === 'staff') {
    return (
      <div className="mu-dash-container mu-skel-wrap" aria-busy="true" aria-label="Loading dashboard">
        <div className="mu-skel-hero" />
        <div className="mu-stats-grid">
          <div className="mu-skel-stat" />
          <div className="mu-skel-stat" />
          <div className="mu-skel-stat" />
          <div className="mu-skel-stat" />
        </div>
        <div className="mu-grid-2">
          <div className="mu-skel-panel" />
          <div className="mu-skel-panel" />
        </div>
      </div>
    );
  }

  return (
    <div className="mu-dash-container mu-student-float-main" aria-busy="true" aria-label="Loading student notes">
      <div className="mu-student-desktop-grid">
        <aside className="mu-student-sidebar mu-desktop-only" aria-hidden="true">
          <div className="mu-sidebar-card">
            <div className="mu-skel-line" style={{ width: '55%', height: 12 }} />
            <div className="mu-skel-line" style={{ width: '75%', height: 18, marginBottom: 8 }} />
            <div className="mu-skel-pill-row" />
            <div className="mu-skel-pill-row" />
            <div className="mu-skel-pill-row" />
            <div className="mu-skel-pill-row" />
          </div>
        </aside>

        <div className="mu-student-content-col">
          <div className="mu-student-content-inner mu-skel-wrap">
            <div className="mu-skel-hero" />

            <div className="mu-skel-section-head">
              <div className="mu-skel-line" style={{ width: 210, height: 24, borderRadius: 999 }} />
            </div>

            <div className="mu-subject-dir-grid">
              {[1, 2, 3, 4].map((item) => (
                <div key={item} className="mu-skel-subject-card">
                  <div className="mu-skel-subject-head" />
                  <div className="mu-skel-subject-body">
                    <div className="mu-skel-chips">
                      <span className="mu-skel-line" style={{ width: 58, height: 22, borderRadius: 999 }} />
                      <span className="mu-skel-line" style={{ width: 58, height: 22, borderRadius: 999 }} />
                      <span className="mu-skel-line" style={{ width: 58, height: 22, borderRadius: 999 }} />
                    </div>
                    <div className="mu-skel-foot">
                      <span className="mu-skel-line" style={{ width: 130, height: 24, borderRadius: 999 }} />
                      <span className="mu-skel-line" style={{ width: 72, height: 16 }} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
